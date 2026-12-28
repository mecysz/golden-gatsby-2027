const express = require('express');
const os = require('os');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const app = express();
const http = require('http').Server(app);
const io = require('socket.io')(http, {
    pingInterval: 15000,
    pingTimeout: 45000,
    connectionStateRecovery: {
        maxDisconnectionDuration: 2 * 60 * 1000,
        skipMiddlewares: true
    }
});
const { WIELKA_BAZA_PYTAN, PYTANIA_PF, KATEGORIE } = require('./public/pytania');

const IS_PROD = process.env.NODE_ENV === 'production';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const MAX_ROOMS = 80;
const ROOM_IDLE_MS = 30 * 60 * 1000;
const RECONNECT_GRACE_MS = 120 * 1000;
const REACTION_COOLDOWN_MS = 600;
const MAX_HOF_SCORE_PER_SUBMIT = 6000;

// Zabezpieczenie procesu — pojedynczy niespodziewany błąd nie wywali serwera i aktywnych pokojów
process.on('unhandledRejection', (err) => {
    console.error('[UNHANDLED REJECTION]', err);
});
process.on('uncaughtException', (err) => {
    console.error('[UNCAUGHT EXCEPTION]', err);
});

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Podstawowe nagłówki bezpieczeństwa HTTP
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
});

// Prosty rate-limiter per IP dla /api/*
const rateBuckets = new Map();
function createRateLimiter(maxReqs, windowMs) {
    return (req, res, next) => {
        const key = (req.ip || 'unknown') + ':' + maxReqs;
        const now = Date.now();
        let entry = rateBuckets.get(key);
        if (!entry || now - entry.start > windowMs) {
            entry = { count: 0, start: now };
            rateBuckets.set(key, entry);
        }
        entry.count++;
        if (entry.count > maxReqs) {
            return res.status(429).json({ ok: false, error: 'Zbyt wiele żądań — spróbuj za chwilę.' });
        }
        next();
    };
}
setInterval(() => {
    const now = Date.now();
    for (const [k, v] of rateBuckets.entries()) {
        if (now - v.start > 120000) rateBuckets.delete(k);
    }
}, 60000).unref();

const apiLimiter = createRateLimiter(60, 60000);
const writeLimiter = createRateLimiter(15, 60000);

function requireAdminIfConfigured(req, res, next) {
    if (!ADMIN_PASSWORD) return next();
    const provided = String(req.headers['x-admin-password'] || '');
    if (provided !== ADMIN_PASSWORD) {
        return res.status(401).json({ ok: false, error: 'Wymagane hasło administratora.' });
    }
    next();
}

app.use(express.json({ limit: '64kb' }));

// Lekki endpoint health-check pod Render i darmowy ping (np. UptimeRobot) — bez rate-limitera
app.get('/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send('ok');
});

// Czytelna trasa /admin do panelu statystyk
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.use('/api', apiLimiter);
// Serwujemy WYŁĄCZNIE folder public/ — brak dostępu do server.js, *.json, package.json
app.use(express.static(path.join(__dirname, 'public')));

const CUSTOM_FILE = path.join(__dirname, 'custom_questions.json');
const HOF_FILE = path.join(__dirname, 'hall_of_fame.json');
const STATS_FILE = path.join(__dirname, 'stats.json');
const MAX_HOF_ENTRIES = 10;
const MAX_UNIQUE_VISITORS = 5000;
const SERVER_STARTED_AT = Date.now();

function getTodayKey() {
    return new Date().toISOString().slice(0, 10);
}

function createFreshStats() {
    return {
        startedAt: new Date().toISOString(),
        totalVisits: 0,
        uniqueVisitors: [],
        gamesStarted: 0,
        gamesCompleted: 0,
        modes: { onlineAbcd: 0, onlinePf: 0, localAbcd: 0, localPf: 0 },
        totalAnswers: 0,
        correctAnswers: 0,
        reactionsSent: 0,
        lifelines5050Used: 0,
        categoryPlays: {},
        peakOnline: 0,
        peakPlayersInRooms: 0,
        daily: {}
    };
}

function loadStats() {
    try {
        if (!fs.existsSync(STATS_FILE)) return createFreshStats();
        const raw = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
        const fresh = createFreshStats();
        return {
            ...fresh,
            ...raw,
            modes: { ...fresh.modes, ...(raw.modes || {}) },
            categoryPlays: raw.categoryPlays && typeof raw.categoryPlays === 'object' ? raw.categoryPlays : {},
            daily: raw.daily && typeof raw.daily === 'object' ? raw.daily : {},
            uniqueVisitors: Array.isArray(raw.uniqueVisitors) ? raw.uniqueVisitors.slice(-MAX_UNIQUE_VISITORS) : []
        };
    } catch (e) {
        return createFreshStats();
    }
}

let stats = loadStats();
let statsSaveTimer = null;

function saveStatsSoon() {
    if (statsSaveTimer) return;
    statsSaveTimer = setTimeout(() => {
        statsSaveTimer = null;
        try {
            fs.writeFileSync(STATS_FILE, JSON.stringify(stats, null, 2), 'utf8');
        } catch (e) {
            console.error('Nie udało się zapisać stats.json:', e.message);
        }
    }, 1500);
    if (statsSaveTimer.unref) statsSaveTimer.unref();
}

function getDayBucket(dayKey = getTodayKey()) {
    if (!stats.daily[dayKey]) {
        stats.daily[dayKey] = { visits: 0, games: 0 };
        // Zachowuj tylko ostatnie 30 dni, żeby stats.json nie rósł bez końca
        const keys = Object.keys(stats.daily).sort();
        while (keys.length > 30) {
            delete stats.daily[keys.shift()];
        }
    }
    return stats.daily[dayKey];
}

function countNonAdminOnline() {
    let count = 0;
    for (const s of io.sockets.sockets.values()) {
        if (!s.data.ignoreStats) count++;
    }
    return count;
}

function countNonAdminInRooms() {
    let count = 0;
    for (const room of rooms.values()) {
        for (const p of room.players) {
            if (p.connected !== false && !p.ignoreStats) count++;
        }
    }
    return count;
}

function updateLivePeaks() {
    const online = countNonAdminOnline();
    const inRooms = countNonAdminInRooms();
    let changed = false;
    if (online > stats.peakOnline) { stats.peakOnline = online; changed = true; }
    if (inRooms > stats.peakPlayersInRooms) { stats.peakPlayersInRooms = inRooms; changed = true; }
    if (changed) saveStatsSoon();
}

function trackCategoryPlay(category) {
    const catKey = (category && KATEGORIE[category]) ? category : 'all';
    stats.categoryPlays[catKey] = (stats.categoryPlays[catKey] || 0) + 1;
}
const ALLOWED_AVATARS = [
    '🥂', '👑', '🪩', '😎', '🔥', '💎', '🎆', '🎇', '🧨',
    '🤠', '🧙', '🥷', '🤖', '👽', '🧛', '🦸', '🧚', '🧜', '🤡',
    '🦊', '🐼', '🐸', '🦁'
];

function loadCustomQuestions() {
    try {
        if (!fs.existsSync(CUSTOM_FILE)) return [];
        const raw = fs.readFileSync(CUSTOM_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

let customQuestions = loadCustomQuestions();

function loadHallOfFame() {
    try {
        if (!fs.existsSync(HOF_FILE)) return [];
        const raw = fs.readFileSync(HOF_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

let hallOfFame = loadHallOfFame();

function saveHallOfFame() {
    try {
        fs.writeFileSync(HOF_FILE, JSON.stringify(hallOfFame, null, 2), 'utf8');
    } catch (e) {
        console.error('Nie udało się zapisać hall_of_fame.json:', e.message);
    }
}

function recordScoresToHallOfFame(entries, modeLabel = 'online') {
    if (!Array.isArray(entries)) return;
    let changed = false;
    const nowIso = new Date().toISOString();
    entries.forEach(e => {
        const score = Number(e?.score);
        if (!Number.isFinite(score) || score <= 0 || score > MAX_HOF_SCORE_PER_SUBMIT) return;
        const name = sanitizeName(e?.name);
        const avatar = sanitizeAvatar(e?.avatar);
        const accuracy = Math.max(0, Math.min(100, Math.round(Number(e?.accuracy) || 0)));
        const maxStreak = Math.max(0, Math.round(Number(e?.maxStreak) || 0));
        hallOfFame.push({
            id: 'hof_' + Date.now() + '_' + Math.floor(Math.random() * 10000),
            name,
            avatar,
            score: Math.round(score),
            accuracy,
            maxStreak,
            mode: modeLabel === 'local' ? 'lokalnie' : 'online',
            date: nowIso
        });
        changed = true;
    });
    if (changed) {
        hallOfFame.sort((a, b) => b.score - a.score || b.accuracy - a.accuracy);
        hallOfFame = hallOfFame.slice(0, MAX_HOF_ENTRIES);
        saveHallOfFame();
        io.emit('hallOfFameUpdated', hallOfFame);
    }
}

function saveCustomQuestions() {
    try {
        fs.writeFileSync(CUSTOM_FILE, JSON.stringify(customQuestions, null, 2), 'utf8');
    } catch (e) {
        console.error('Nie udało się zapisać custom_questions.json:', e.message);
    }
}

function validateCustomQuestion(body) {
    const q = String(body?.q || '').trim().slice(0, 220);
    const o = Array.isArray(body?.o) ? body.o.map(x => String(x || '').trim().slice(0, 100)) : [];
    const a = Number(body?.a);
    if (!q || q.length < 3) return { error: 'Wpisz treść pytania (min. 3 znaki).' };
    if (o.length !== 4 || o.some(x => x.length === 0)) return { error: 'Uzupełnij wszystkie 4 odpowiedzi.' };
    if (!Number.isInteger(a) || a < 0 || a > 3) return { error: 'Wybierz poprawną odpowiedź (A–D).' };
    return { q, o, a, k: 'onas', d: 'srednie' };
}

function sanitizeAvatar(av) {
    return ALLOWED_AVATARS.includes(av) ? av : ALLOWED_AVATARS[0];
}

function isFinalRound(index, total) {
    if (total >= 6) return index >= total - 2;
    if (total >= 3) return index >= total - 1;
    return false;
}

// --- API: QR (TYLKO DLA ISTNIEJĄCYCH POKOI), INFO, WŁASNE PYTANIA ---
app.get('/api/info', (req, res) => {
    const ips = getLocalIPs();
    res.json({
        lanIp: IS_PROD ? null : (ips[0] || null),
        port: Number(process.env.PORT || 3000),
        customCount: customQuestions.length,
        adminProtected: Boolean(ADMIN_PASSWORD)
    });
});

app.get('/api/qr/:code', async (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code) || !rooms.has(code)) {
        return res.status(404).send('Room not found');
    }
    const ips = getLocalIPs();
    const isLocalHost = ['localhost', '127.0.0.1'].includes(req.hostname);
    const baseUrl = (!IS_PROD && isLocalHost && ips[0])
        ? `http://${ips[0]}:${Number(process.env.PORT || 3000)}`
        : `${req.protocol}://${req.get('host')}`;
    const joinUrl = `${baseUrl}/?room=${code}`;

    try {
        const svg = await QRCode.toString(joinUrl, {
            type: 'svg',
            margin: 1,
            width: 220,
            color: { dark: '#0b0b0f', light: '#fcf6ba' }
        });
        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cache-Control', 'no-store');
        res.send(svg);
    } catch (e) {
        res.status(500).send('QR error');
    }
});

app.get('/api/custom-questions', (req, res) => {
    res.json(customQuestions);
});

app.post('/api/custom-questions', writeLimiter, requireAdminIfConfigured, (req, res) => {
    const check = validateCustomQuestion(req.body);
    if (check.error) return res.status(400).json({ ok: false, error: check.error });
    const entry = {
        id: 'cq_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        ...check
    };
    customQuestions.push(entry);
    saveCustomQuestions();
    io.emit('customQuestionsUpdated', customQuestions);
    res.status(201).json({ ok: true, question: entry, questions: customQuestions });
});

app.put('/api/custom-questions/:id', writeLimiter, requireAdminIfConfigured, (req, res) => {
    const idx = customQuestions.findIndex(item => item.id === req.params.id);
    if (idx === -1) return res.status(404).json({ ok: false, error: 'Nie znaleziono pytania.' });
    const check = validateCustomQuestion(req.body);
    if (check.error) return res.status(400).json({ ok: false, error: check.error });
    customQuestions[idx] = { id: req.params.id, ...check };
    saveCustomQuestions();
    io.emit('customQuestionsUpdated', customQuestions);
    res.json({ ok: true, question: customQuestions[idx], questions: customQuestions });
});

app.delete('/api/custom-questions/:id', writeLimiter, requireAdminIfConfigured, (req, res) => {
    const before = customQuestions.length;
    customQuestions = customQuestions.filter(item => item.id !== req.params.id);
    if (customQuestions.length === before) {
        return res.status(404).json({ ok: false, error: 'Nie znaleziono pytania.' });
    }
    saveCustomQuestions();
    io.emit('customQuestionsUpdated', customQuestions);
    res.json({ ok: true, questions: customQuestions });
});

app.get('/api/hall-of-fame', (req, res) => {
    res.json(hallOfFame);
});

app.post('/api/hall-of-fame', writeLimiter, (req, res) => {
    // Na produkcji publiczny Hall of Fame przyjmuje wyłącznie wyniki online liczone przez serwer
    // (blokuje fałszywe wpisy wysyłane z przeglądarki / curl).
    if (IS_PROD) {
        return res.status(403).json({
            ok: false,
            error: 'Publiczny Hall of Fame zapisuje wyłącznie wyniki gier online.'
        });
    }
    const entries = Array.isArray(req.body?.entries) ? req.body.entries.slice(0, 8) : [];
    if (entries.length === 0) {
        return res.status(400).json({ ok: false, error: 'Brak wyników do zapisania.' });
    }
    recordScoresToHallOfFame(entries, req.body?.mode === 'local' ? 'local' : 'online');
    res.json({ ok: true, hallOfFame });
});

app.delete('/api/hall-of-fame', writeLimiter, requireAdminIfConfigured, (req, res) => {
    hallOfFame = [];
    saveHallOfFame();
    io.emit('hallOfFameUpdated', hallOfFame);
    res.json({ ok: true, hallOfFame });
});

// --- STATYSTYKI & PANEL ADMINA ---
app.post('/api/track', apiLimiter, (req, res) => {
    // Wyklucz właściciela / admina ze statystyk!
    if (String(req.headers['x-ignore-stats'] || '') === '1' || req.body?.ignoreStats === true) {
        return res.json({ ok: true, ignored: true });
    }
    const type = String(req.body?.type || '');
    const day = getDayBucket();

    if (type === 'visit') {
        stats.totalVisits++;
        day.visits++;
        const vid = String(req.body?.visitorId || '').trim().slice(0, 64);
        if (vid && !stats.uniqueVisitors.includes(vid)) {
            stats.uniqueVisitors.push(vid);
            if (stats.uniqueVisitors.length > MAX_UNIQUE_VISITORS) {
                stats.uniqueVisitors.shift();
            }
        }
        saveStatsSoon();
    } else if (type === 'localGameStart') {
        const fmt = req.body?.format === 'pf' ? 'localPf' : 'localAbcd';
        stats.gamesStarted++;
        stats.modes[fmt] = (stats.modes[fmt] || 0) + 1;
        day.games++;
        trackCategoryPlay(req.body?.category);
        saveStatsSoon();
    } else if (type === 'localGameComplete') {
        stats.gamesCompleted++;
        saveStatsSoon();
    } else if (type === 'localAnswer') {
        stats.totalAnswers++;
        if (req.body?.correct === true) stats.correctAnswers++;
        saveStatsSoon();
    } else if (type === 'local5050') {
        stats.lifelines5050Used++;
        saveStatsSoon();
    }
    res.json({ ok: true });
});

app.post('/api/admin/login', writeLimiter, (req, res) => {
    if (!ADMIN_PASSWORD) {
        return res.json({ ok: true, protected: false });
    }
    const pw = String(req.body?.password || '');
    if (pw !== ADMIN_PASSWORD) {
        return res.status(401).json({ ok: false, error: 'Nieprawidłowe hasło administratora.' });
    }
    res.json({ ok: true, protected: true });
});

app.get('/api/admin/stats', requireAdminIfConfigured, (req, res) => {
    const activeRooms = [];
    for (const room of rooms.values()) {
        const host = room.players.find(p => p.id === room.hostId) || room.players[0];
        activeRooms.push({
            code: room.code,
            status: room.status,
            isPublic: !!room.isPublic,
            tvMode: Boolean(room.tvMode),
            hasPassword: Boolean(room.password),
            hostName: room.tvMode ? '📺 Ekran TV' : (host ? host.name : '—'),
            playersCount: room.players.length,
            connectedCount: room.players.filter(p => p.connected !== false).length,
            format: room.settings.format || 'abcd',
            category: room.settings.category || 'all',
            qCount: room.settings.qCount || 10
        });
    }

    // Ostatnie 7 dni do wykresu słupkowego
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });
        const bucket = stats.daily[key] || { visits: 0, games: 0 };
        last7Days.push({ key, label, visits: bucket.visits || 0, games: bucket.games || 0 });
    }

    const accuracy = stats.totalAnswers > 0
        ? Math.round((stats.correctAnswers / stats.totalAnswers) * 100)
        : 0;
    const completionRate = stats.gamesStarted > 0
        ? Math.round((stats.gamesCompleted / stats.gamesStarted) * 100)
        : 0;

    res.json({
        ok: true,
        adminProtected: Boolean(ADMIN_PASSWORD),
        isProd: IS_PROD,
        live: {
            onlineNow: countNonAdminOnline(),
            totalSockets: io.sockets.sockets.size,
            activeRoomsCount: activeRooms.length,
            publicRoomsCount: activeRooms.filter(r => r.isPublic && r.status === 'lobby').length,
            playersInRooms: countNonAdminInRooms(),
            uptimeSec: Math.floor((Date.now() - SERVER_STARTED_AT) / 1000)
        },
        totals: {
            startedAt: stats.startedAt,
            totalVisits: stats.totalVisits,
            uniqueVisitors: stats.uniqueVisitors.length,
            gamesStarted: stats.gamesStarted,
            gamesCompleted: stats.gamesCompleted,
            completionRate,
            modes: stats.modes,
            totalAnswers: stats.totalAnswers,
            correctAnswers: stats.correctAnswers,
            accuracy,
            reactionsSent: stats.reactionsSent,
            lifelines5050Used: stats.lifelines5050Used,
            peakOnline: stats.peakOnline,
            peakPlayersInRooms: stats.peakPlayersInRooms,
            categoryPlays: stats.categoryPlays
        },
        last7Days,
        activeRooms,
        hallOfFame
    });
});

app.post('/api/admin/stats/reset', writeLimiter, requireAdminIfConfigured, (req, res) => {
    stats = createFreshStats();
    saveStatsSoon();
    res.json({ ok: true, message: 'Statystyki zostały wyzerowane.' });
});

app.delete('/api/admin/rooms/:code', writeLimiter, requireAdminIfConfigured, (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return res.status(404).json({ ok: false, error: 'Nie znaleziono pokoju.' });
    clearRoomTimers(room);
    io.to(code).emit('kickedFromRoom', 'Administrator zamknął ten pokój.');
    rooms.delete(code);
    broadcastPublicRooms();
    res.json({ ok: true });
});

const MAX_PLAYERS = 8;
const QUEUE_COUNTDOWN_SEC = 10;
const PREGAME_COUNTDOWN_MS = 3500;
const REVEAL_DELAY_MS = 3600;

const PARTY_CHALLENGES = [
    'Wygłoś 10-sekundowy, bardzo patetyczny toast za rok 2027! 🥂',
    'Powiedz 1 kompletnie szalone postanowienie noworoczne!',
    'Zrób grupowe selfie całej ekipy z najdziwniejszą miną!',
    'Wymień 3 najlepsze rzeczy, które wydarzyły się w 2026 roku!',
    'Zatańcz przez 5 sekund jak na gali u Wielkiego Gatsby’ego!',
    'Powiedz komplement osobie siedzącej najbliżej Ciebie!',
    'Zaśpiewaj refren swojej ulubionej piosenki imprezowej!',
    'Wymyśl nowe hasło motywacyjne dla ekipy na 2027 rok!',
    'Zaproponuj kolejkę pytań lub kategorię do następnej rundy!',
    'Opowiedz swoją najzabawniejszą krótką wpadkę z minionego roku!',
    'Wymień 5 słów kojarzących się z Sylwestrem w 5 sekund!',
    'Przybij piątkę lub stuknij się szklanką z każdym w pokoju!',
    'Przepowiedz jedną śmieszną rzecz, która wydarzy się w 2027!',
    'Pokaż swoją najlepszą pozę na okładkę magazynu!'
];

function pickChallenge(excludeIdx = -1) {
    let idx;
    do {
        idx = Math.floor(Math.random() * PARTY_CHALLENGES.length);
    } while (PARTY_CHALLENGES.length > 1 && idx === excludeIdx);
    return { idx, text: PARTY_CHALLENGES[idx] };
}

const rooms = new Map();

function sanitizeSettings(input, base) {
    const out = { ...base };
    const allowedCounts = [5, 10, 15, 20];
    const allowedTimes = [10, 15, 20, 30, 45];
    if (allowedCounts.includes(Number(input?.qCount))) out.qCount = Number(input.qCount);
    if (allowedTimes.includes(Number(input?.timePerQ))) out.timePerQ = Number(input.timePerQ);
    if (input?.category && KATEGORIE[input.category]) out.category = input.category;
    if (input?.format === 'pf' || input?.format === 'abcd') out.format = input.format;
    return out;
}

function getPublicRoomsList() {
    const list = [];
    for (const room of rooms.values()) {
        if (!room.isPublic) continue;
        // Nie pokazuj otwartego pokoju, w którym chwilowo wszyscy są rozłączeni
        if (!room.players.some(p => p.connected !== false)) continue;
        const host = room.players.find(p => p.id === room.hostId) || room.players[0];
        const totalQ = room.questions && room.questions.length > 0
            ? room.questions.length
            : (room.settings?.qCount || 10);
        const currentQ = Math.min(totalQ, (room.currentIndex || 0) + 1);
        const isLobby = room.status === 'lobby';
        const isFull = room.players.length >= MAX_PLAYERS;
        // Szacowany czas do końca gry (pozostałe pytania × śr. czas rundy, maks. w minutach)
        let estWaitSec = 0;
        if (room.status === 'countdown' || room.status === 'playing' || room.status === 'reveal') {
            const remainingQs = Math.max(0, totalQ - (room.currentIndex || 0) - (room.status === 'reveal' ? 1 : 0));
            const avgPerQ = Math.min(room.settings?.timePerQ || 20, 18) + (REVEAL_DELAY_MS / 1000);
            estWaitSec = Math.round(remainingQs * avgPerQ);
        }
        list.push({
            code: room.code,
            status: room.status,
            isJoinable: isLobby && !isFull,
            isFull,
            currentQ,
            totalQ,
            estWaitSec,
            hostName: host ? host.name : 'Gospodarz',
            hostAvatar: host ? sanitizeAvatar(host.avatar) : '🥂',
            count: room.players.length,
            max: MAX_PLAYERS,
            hasPassword: Boolean(room.password),
            settings: room.settings
        });
    }
    // Najpierw pokoje, do których można od razu dołączyć, potem trwające/pełne
    list.sort((a, b) => Number(b.isJoinable) - Number(a.isJoinable));
    return list;
}

function broadcastPublicRooms() {
    io.emit('publicRoomsUpdate', getPublicRoomsList());
}

function fisherYatesShuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code;
    do {
        code = '';
        for (let i = 0; i < 4; i++) {
            code += chars[Math.floor(Math.random() * chars.length)];
        }
    } while (rooms.has(code));
    return code;
}

function prepareQuestions(category, count, format = 'abcd') {
    if (format === 'pf') {
        let pool = PYTANIA_PF;
        if (category && category !== 'all' && KATEGORIE[category]) {
            const filtered = PYTANIA_PF.filter(q => q.k === category);
            if (filtered.length > 0) pool = filtered;
        }
        return fisherYatesShuffle(pool).slice(0, Math.min(count, pool.length)).map(item => ({
            k: item.k,
            d: 'szybkie',
            q: item.q,
            o: ['Prawda', 'Fałsz'],
            a: item.a,
            format: 'pf'
        }));
    }

    const allWithCustom = [...WIELKA_BAZA_PYTAN, ...customQuestions];
    let pool = allWithCustom;
    if (category && category !== 'all' && KATEGORIE[category]) {
        pool = allWithCustom.filter(q => q.k === category);
    }
    if (pool.length === 0) pool = allWithCustom;

    const shuffled = fisherYatesShuffle(pool).slice(0, Math.min(count, pool.length));
    // Tasujemy również kolejność odpowiedzi, żeby nie zapamiętywać pozycji
    return shuffled.map(item => {
        const tagged = item.o.map((text, idx) => ({ text, isCorrect: idx === item.a }));
        const mixed = fisherYatesShuffle(tagged);
        return {
            k: item.k,
            d: item.d || 'srednie',
            q: item.q,
            o: mixed.map(x => x.text),
            a: mixed.findIndex(x => x.isCorrect),
            format: 'abcd'
        };
    });
}

function publicRoomState(room) {
    return {
        code: room.code,
        hostId: room.hostId,
        tvMode: Boolean(room.tvMode),
        hostConnected: room.tvMode ? (room.hostConnected !== false) : true,
        status: room.status,
        isPublic: !!room.isPublic,
        hasPassword: Boolean(room.password),
        settings: room.settings,
        players: room.players.map(p => ({
            id: p.id,
            name: p.name,
            avatar: sanitizeAvatar(p.avatar),
            score: p.score,
            streak: p.streak,
            maxStreak: p.maxStreak,
            correctCount: p.correctCount,
            answered: room.roundAnswers.has(p.id),
            connected: p.connected !== false,
            isHost: p.id === room.hostId
        }))
    };
}

function sanitizePlayerToken(token) {
    const t = String(token || '').trim().slice(0, 64);
    return t || null;
}

function clearPlayerDisconnectTimer(player) {
    if (player && player.disconnectTimer) {
        clearTimeout(player.disconnectTimer);
        player.disconnectTimer = null;
    }
}

function allConnectedPlayersAnswered(room) {
    const active = room.players.filter(p => p.connected !== false);
    if (active.length === 0) return false;
    return active.every(p => room.roundAnswers.has(p.id));
}

function buildQuestionPayload(room) {
    const q = room.questions[room.currentIndex];
    if (!q) return null;
    const finalRound = isFinalRound(room.currentIndex, room.questions.length);
    const endsAt = room.roundStartedAt + room.settings.timePerQ * 1000;
    return {
        index: room.currentIndex,
        total: room.questions.length,
        category: q.k,
        difficulty: q.d,
        q: q.q,
        o: q.o,
        format: q.format || 'abcd',
        timePerQ: room.settings.timePerQ,
        serverNow: Date.now(),
        endsAt,
        isFinalRound: finalRound,
        multiplier: finalRound ? 2 : 1,
        state: publicRoomState(room)
    };
}

function buildRevealPayload(room) {
    const q = room.questions[room.currentIndex];
    if (!q) return null;
    const results = room.players.map(p => {
        const ans = room.roundAnswers.get(p.id);
        return {
            id: p.id,
            name: p.name,
            avatar: sanitizeAvatar(p.avatar),
            choice: ans ? ans.choice : -1,
            correct: ans ? ans.correct : false,
            pointsEarned: ans ? ans.pointsEarned : 0,
            elapsedSec: (ans && ans.choice >= 0 && typeof ans.elapsedSec === 'number') ? ans.elapsedSec : null,
            score: p.score,
            streak: p.streak
        };
    });
    const finalRound = isFinalRound(room.currentIndex, room.questions.length);
    return {
        index: room.currentIndex,
        correctIndex: q.a,
        isFinalRound: finalRound,
        multiplier: finalRound ? 2 : 1,
        results,
        state: publicRoomState(room)
    };
}

function buildEndPayload(room, reason = null) {
    const ranking = [...room.players]
        .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount)
        .map((p, idx) => ({
            rank: idx + 1,
            id: p.id,
            name: p.name,
            avatar: sanitizeAvatar(p.avatar),
            score: p.score,
            correctCount: p.correctCount,
            maxStreak: p.maxStreak,
            accuracy: room.questions.length > 0
                ? Math.round((p.correctCount / room.questions.length) * 100)
                : 0
        }));
    return {
        ranking,
        totalQuestions: room.questions.length,
        reason,
        challenge: room.currentChallenge || null,
        state: publicRoomState(room)
    };
}

function sendSyncSnapshot(socket, room) {
    const player = room.players.find(p => p.id === socket.id);
    const myAnswer = room.roundAnswers.get(socket.id) || null;
    const base = {
        ok: true,
        status: room.status,
        state: publicRoomState(room),
        myUsed5050: Boolean(player && player.used5050),
        myChoice: myAnswer ? myAnswer.choice : null,
        myAnswered: Boolean(myAnswer)
    };
    if (room.status === 'countdown') {
        base.countdownEndsAt = room.countdownEndsAt || Date.now();
        base.serverNow = Date.now();
    } else if (room.status === 'playing') {
        base.question = buildQuestionPayload(room);
    } else if (room.status === 'reveal') {
        base.question = buildQuestionPayload(room);
        base.reveal = buildRevealPayload(room);
    } else if (room.status === 'ended') {
        base.end = buildEndPayload(room);
    }
    socket.emit('roomSync', base);
}

function clearRoomTimers(room) {
    if (room.roundTimer) {
        clearTimeout(room.roundTimer);
        room.roundTimer = null;
    }
    if (room.nextTimer) {
        clearTimeout(room.nextTimer);
        room.nextTimer = null;
    }
}

function clearHostDisconnectTimer(room) {
    if (room && room.hostDisconnectTimer) {
        clearTimeout(room.hostDisconnectTimer);
        room.hostDisconnectTimer = null;
    }
}

function createRoom(hostSocket, hostName, hostAvatar = '🥂', isPublic = false, password = '', hostToken = null, tvMode = false) {
    const code = generateRoomCode();
    const isTv = Boolean(tvMode);
    const cleanToken = sanitizePlayerToken(hostToken);
    const room = {
        code,
        hostId: hostSocket.id,
        hostToken: cleanToken,
        hostConnected: true,
        hostDisconnectTimer: null,
        tvMode: isTv,
        status: 'lobby', // lobby | countdown | playing | reveal | ended
        isPublic: isTv ? false : !!isPublic,
        password: String(password || '').trim().slice(0, 24),
        lastActiveAt: Date.now(),
        countdownEndsAt: 0,
        settings: {
            qCount: 10,
            category: 'all',
            timePerQ: 20,
            format: 'abcd'
        },
        players: isTv ? [] : [{
            id: hostSocket.id,
            token: cleanToken,
            name: sanitizeName(hostName),
            avatar: sanitizeAvatar(hostAvatar),
            score: 0,
            streak: 0,
            maxStreak: 0,
            correctCount: 0,
            used5050: false,
            connected: true,
            ignoreStats: Boolean(hostSocket.data.ignoreStats),
            disconnectTimer: null
        }],
        questions: [],
        currentIndex: 0,
        roundStartedAt: 0,
        roundAnswers: new Map(),
        roundTimer: null,
        nextTimer: null,
        currentChallenge: null
    };
    rooms.set(code, room);
    hostSocket.join(code);
    hostSocket.data.roomCode = code;
    return room;
}

function sanitizeName(name) {
    let cleaned = String(name || '').replace(/[<>]/g, '').trim().slice(0, 18);
    const blocked = ['kurw', 'chuj', 'pizd', 'jebac', 'jebać', 'pierdol', 'skurw', 'cwel'];
    const lower = cleaned.toLowerCase();
    if (blocked.some(w => lower.includes(w))) {
        cleaned = 'Gość';
    }
    return cleaned || 'Gość';
}

// Automatyczne sprzątanie nieaktywnych lobby (> 30 min)
setInterval(() => {
    const now = Date.now();
    let changedPublic = false;
    for (const [code, room] of rooms.entries()) {
        if (room.status === 'lobby' && now - (room.lastActiveAt || now) > ROOM_IDLE_MS) {
            clearRoomTimers(room);
            io.to(code).emit('toast', 'Pokój został zamknięty z powodu bezczynności.');
            if (room.isPublic) changedPublic = true;
            rooms.delete(code);
        }
    }
    if (changedPublic) broadcastPublicRooms();
}, 5 * 60 * 1000).unref();

function removePlayerFromRoom(room, playerId, reasonText = 'opuścił(a) pokój') {
    const idx = room.players.findIndex(p => p.id === playerId);
    if (idx === -1) return;
    const leaving = room.players[idx];
    clearPlayerDisconnectTimer(leaving);
    room.players.splice(idx, 1);
    room.roundAnswers.delete(playerId);

    if (room.players.length === 0) {
        if (room.tvMode) {
            clearRoomTimers(room);
            room.roundAnswers = new Map();
            if (room.status !== 'lobby') {
                room.status = 'lobby';
                io.to(room.code).emit('toast', `${leaving.name} ${reasonText} — wracam do lobby TV.`);
                io.to(room.code).emit('backToLobby', publicRoomState(room));
            } else {
                io.to(room.code).emit('toast', `${leaving.name} ${reasonText}`);
                io.to(room.code).emit('roomState', publicRoomState(room));
            }
            return;
        }
        clearRoomTimers(room);
        clearHostDisconnectTimer(room);
        rooms.delete(room.code);
        if (room.isPublic) broadcastPublicRooms();
        return;
    }

    if (!room.tvMode && room.hostId === playerId) {
        const connectedNext = room.players.find(p => p.connected !== false) || room.players[0];
        room.hostId = connectedNext.id;
    }

    io.to(room.code).emit('toast', `${leaving.name} ${reasonText}`);
    io.to(room.code).emit('roomState', publicRoomState(room));
    if (room.isPublic) broadcastPublicRooms();

    if (room.status === 'playing' && allConnectedPlayersAnswered(room)) {
        revealRound(room);
    }
}

function leaveCurrentRoom(socket, isDisconnect = false) {
    const code = socket.data.roomCode;
    if (!code) return;
    socket.data.roomCode = null;
    socket.leave(code);

    const room = rooms.get(code);
    if (!room) return;

    // Obsługa wyjścia / rozłączenia samego Ekranu TV (hosta niebędącego graczem)
    if (room.tvMode && room.hostId === socket.id) {
        if (!isDisconnect) {
            clearRoomTimers(room);
            clearHostDisconnectTimer(room);
            io.to(code).emit('kickedFromRoom', 'Ekran TV zakończył grę.');
            rooms.delete(code);
            return;
        }
        room.hostConnected = false;
        clearHostDisconnectTimer(room);
        io.to(code).emit('roomState', publicRoomState(room));
        room.hostDisconnectTimer = setTimeout(() => {
            if (room.hostConnected === false && rooms.has(code)) {
                clearRoomTimers(room);
                io.to(code).emit('kickedFromRoom', 'Ekran TV rozłączył się.');
                rooms.delete(code);
            }
        }, RECONNECT_GRACE_MS);
        return;
    }

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    if (!isDisconnect) {
        removePlayerFromRoom(room, socket.id, 'opuścił(a) pokój');
        return;
    }

    // Daj 2 minuty na ponowne połączenie (blokada ekranu na telefonie / słabe Wi-Fi / przypadkowe F5)
    player.connected = false;
    clearPlayerDisconnectTimer(player);

    // Jeśli gospodarz rozłączył się w lobby i są inni aktywni gracze — przekaż od razu hosta (bez 45s martwego pokoju!)
    if (!room.tvMode && room.status === 'lobby' && room.hostId === socket.id) {
        const nextConnected = room.players.find(p => p.connected !== false);
        if (nextConnected) {
            room.hostId = nextConnected.id;
            io.to(code).emit('toast', `${nextConnected.name} przejął(ęła) rolę gospodarza 👑`);
        }
    }

    io.to(code).emit('roomState', publicRoomState(room));
    if (room.isPublic) broadcastPublicRooms();

    // Jeśli to była aktywna runda i wszyscy POZOSTALI podłączeni już odpowiedzieli — nie blokuj ich!
    if (room.status === 'playing' && allConnectedPlayersAnswered(room)) {
        revealRound(room);
    }

    player.disconnectTimer = setTimeout(() => {
        if (player.connected === false && rooms.has(code)) {
            removePlayerFromRoom(room, player.id, 'rozłączył(a) się');
        }
    }, RECONNECT_GRACE_MS);
}

function startGame(room) {
    clearRoomTimers(room);
    room.lastActiveAt = Date.now();
    room.questions = prepareQuestions(room.settings.category, room.settings.qCount, room.settings.format);
    room.currentIndex = 0;
    room.status = 'countdown';
    room.countdownEndsAt = Date.now() + PREGAME_COUNTDOWN_MS;
    room.players.forEach(p => {
        p.score = 0;
        p.streak = 0;
        p.maxStreak = 0;
        p.correctCount = 0;
        p.used5050 = false;
    });
    // Liczymy grę tylko jeśli uczestniczy w niej przynajmniej 1 gracz spoza admina!
    room.hasTrackedPlayers = room.players.some(p => !p.ignoreStats);
    if (room.hasTrackedPlayers) {
        stats.gamesStarted++;
        const modeKey = room.settings.format === 'pf' ? 'onlinePf' : 'onlineAbcd';
        stats.modes[modeKey] = (stats.modes[modeKey] || 0) + 1;
        getDayBucket().games++;
        trackCategoryPlay(room.settings.category);
        updateLivePeaks();
        saveStatsSoon();
    }
    io.to(room.code).emit('gameStarted', {
        total: room.questions.length,
        settings: room.settings,
        countdownMs: PREGAME_COUNTDOWN_MS,
        countdownEndsAt: room.countdownEndsAt,
        serverNow: Date.now(),
        state: publicRoomState(room)
    });
    if (room.isPublic) broadcastPublicRooms();
    room.nextTimer = setTimeout(() => {
        sendCurrentQuestion(room);
    }, PREGAME_COUNTDOWN_MS);
}

function sendCurrentQuestion(room) {
    clearRoomTimers(room);
    const q = room.questions[room.currentIndex];
    if (!q) {
        finishGame(room);
        return;
    }

    room.status = 'playing';
    room.roundAnswers = new Map();
    room.roundStartedAt = Date.now();

    io.to(room.code).emit('questionStart', buildQuestionPayload(room));
    if (room.isPublic) broadcastPublicRooms();

    // Zapas 1s na opóźnienia sieciowe
    room.roundTimer = setTimeout(() => {
        revealRound(room);
    }, (room.settings.timePerQ + 1) * 1000);
}

function revealRound(room) {
    if (room.status !== 'playing') return;
    clearRoomTimers(room);
    room.status = 'reveal';

    io.to(room.code).emit('roundReveal', buildRevealPayload(room));

    room.nextTimer = setTimeout(() => {
        room.currentIndex++;
        if (room.currentIndex < room.questions.length) {
            sendCurrentQuestion(room);
        } else {
            finishGame(room);
        }
    }, REVEAL_DELAY_MS);
}

function finishGame(room, reason = null) {
    clearRoomTimers(room);
    room.status = 'ended';
    const endPayload = buildEndPayload(room, reason);
    if (room.hasTrackedPlayers && !reason) {
        stats.gamesCompleted++;
        saveStatsSoon();
    }
    // Nie wpisujemy do publicznego Hall of Fame graczy z flagą ignoreStats (admina/właściciela)
    const eligibleForHof = endPayload.ranking.filter(r => {
        const pl = room.players.find(p => p.id === r.id);
        return pl ? !pl.ignoreStats : true;
    });
    recordScoresToHallOfFame(eligibleForHof, 'online');

    // W grze solo (1 gracz) nie ma przegranego — nie losujemy „kary” dla samego siebie!
    if (endPayload.ranking.length >= 2) {
        const picked = pickChallenge();
        const topScore = endPayload.ranking[0].score;
        const tiedWinners = endPayload.ranking.filter(p => p.score === topScore);
        const isTie = tiedWinners.length >= 2;
        const loser = endPayload.ranking[endPayload.ranking.length - 1];
        room.currentChallenge = {
            idx: picked.idx,
            text: picked.text,
            targetName: isTie ? '' : loser.name,
            winnerIds: tiedWinners.map(p => p.id),
            winnerId: tiedWinners[0].id,
            winnerName: isTie ? tiedWinners.map(p => p.name).join(' & ') : tiedWinners[0].name,
            isTie
        };
    } else {
        room.currentChallenge = null;
    }
    endPayload.challenge = room.currentChallenge;

    io.to(room.code).emit('gameEnded', endPayload);
    if (room.isPublic) broadcastPublicRooms();
}

io.on('connection', (socket) => {
    socket.data.ignoreStats = Boolean(socket.handshake.auth && socket.handshake.auth.ignoreStats);
    updateLivePeaks();

    socket.on('setIgnoreStats', (flag) => {
        socket.data.ignoreStats = Boolean(flag);
        const room = rooms.get(socket.data.roomCode);
        if (room) {
            const p = room.players.find(pl => pl.id === socket.id);
            if (p) p.ignoreStats = Boolean(flag);
        }
        updateLivePeaks();
    });

    // Wyślij aktualną listę otwartych pokojów i własnych pytań od razu po połączeniu
    socket.emit('publicRoomsUpdate', getPublicRoomsList());
    socket.emit('customQuestionsUpdated', customQuestions);
    socket.emit('hallOfFameUpdated', hallOfFame);

    socket.on('getPublicRooms', () => {
        socket.emit('publicRoomsUpdate', getPublicRoomsList());
    });

    socket.on('createRoom', (data, cb) => {
        if (rooms.size >= MAX_ROOMS) {
            if (typeof cb === 'function') cb({ ok: false, error: 'Serwer ma maksymalną liczbę pokoi — spróbuj za chwilę.' });
            return;
        }
        leaveCurrentRoom(socket);
        const isPublic = Boolean(data?.isPublic);
        const tvMode = Boolean(data?.tvMode);
        const room = createRoom(socket, data?.name, data?.avatar, isPublic, data?.password, data?.playerToken, tvMode);
        if (typeof cb === 'function') cb({ ok: true, code: room.code, tvMode: room.tvMode });
        io.to(room.code).emit('roomState', publicRoomState(room));
        if (room.isPublic) broadcastPublicRooms();
    });

    socket.on('joinRoom', (data, cb) => {
        const code = String(data?.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
            if (typeof cb === 'function') cb({ ok: false, error: 'Nie znaleziono pokoju o tym kodzie.' });
            return;
        }
        if (room.status !== 'lobby') {
            if (typeof cb === 'function') cb({ ok: false, error: 'Gra w tym pokoju już trwa!' });
            return;
        }
        if (room.players.length >= MAX_PLAYERS) {
            if (typeof cb === 'function') cb({ ok: false, error: `Pokój jest pełny (maks. ${MAX_PLAYERS} osób).` });
            return;
        }
        if (room.password) {
            const supplied = String(data?.password || '').trim();
            if (supplied !== room.password) {
                if (typeof cb === 'function') {
                    cb({ ok: false, needPassword: true, error: supplied ? 'Nieprawidłowe hasło do pokoju!' : 'Ten pokój wymaga hasła.' });
                }
                return;
            }
        }

        leaveCurrentRoom(socket);
        room.players.push({
            id: socket.id,
            token: sanitizePlayerToken(data?.playerToken),
            name: sanitizeName(data?.name),
            avatar: sanitizeAvatar(data?.avatar),
            score: 0,
            streak: 0,
            maxStreak: 0,
            correctCount: 0,
            used5050: false,
            connected: true,
            ignoreStats: Boolean(socket.data.ignoreStats),
            disconnectTimer: null
        });
        room.lastActiveAt = Date.now();
        socket.join(code);
        socket.data.roomCode = code;
        updateLivePeaks();

        if (typeof cb === 'function') cb({ ok: true, code });
        io.to(code).emit('roomState', publicRoomState(room));
        if (room.isPublic) broadcastPublicRooms();
    });

    socket.on('rejoinRoom', (data, cb) => {
        const code = String(data?.code || '').trim().toUpperCase();
        const token = sanitizePlayerToken(data?.playerToken);
        const room = rooms.get(code);
        if (!room || !token) {
            if (typeof cb === 'function') cb({ ok: false });
            return;
        }
        // Ponowne połączenie Ekranu TV
        if (room.tvMode && room.hostToken && room.hostToken === token) {
            clearHostDisconnectTimer(room);
            room.hostId = socket.id;
            room.hostConnected = true;
            socket.join(code);
            socket.data.roomCode = code;
            room.lastActiveAt = Date.now();
            if (typeof cb === 'function') cb({ ok: true, code, tvMode: true });
            io.to(code).emit('roomState', publicRoomState(room));
            sendSyncSnapshot(socket, room);
            return;
        }
        const existing = room.players.find(p => p.token && p.token === token);
        if (!existing) {
            if (typeof cb === 'function') cb({ ok: false });
            return;
        }

        const oldId = existing.id;
        clearPlayerDisconnectTimer(existing);
        existing.id = socket.id;
        existing.connected = true;

        // Przenieś rolę gospodarza, zwycięzcy wyzwania i odpowiedź z bieżącej rundy na nowy socket.id
        if (room.hostId === oldId) room.hostId = socket.id;
        if (room.currentChallenge) {
            if (room.currentChallenge.winnerId === oldId) room.currentChallenge.winnerId = socket.id;
            if (Array.isArray(room.currentChallenge.winnerIds)) {
                room.currentChallenge.winnerIds = room.currentChallenge.winnerIds.map(id => id === oldId ? socket.id : id);
            }
        }
        if (room.roundAnswers.has(oldId)) {
            const ans = room.roundAnswers.get(oldId);
            room.roundAnswers.delete(oldId);
            room.roundAnswers.set(socket.id, ans);
        }

        socket.join(code);
        socket.data.roomCode = code;
        room.lastActiveAt = Date.now();

        if (typeof cb === 'function') cb({ ok: true, code });
        io.to(code).emit('roomState', publicRoomState(room));
        sendSyncSnapshot(socket, room);
    });

    socket.on('syncRoom', () => {
        const room = rooms.get(socket.data.roomCode);
        if (!room) {
            socket.emit('roomSync', { ok: false });
            return;
        }
        sendSyncSnapshot(socket, room);
    });

    socket.on('updateSettings', (data) => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.hostId !== socket.id || room.status !== 'lobby') return;
        room.settings = sanitizeSettings(data, room.settings);
        room.lastActiveAt = Date.now();
        io.to(room.code).emit('roomState', publicRoomState(room));
        if (room.isPublic) broadcastPublicRooms();
    });

    socket.on('rerollChallenge', () => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.status !== 'ended' || !room.currentChallenge) return;
        const allowed = Array.isArray(room.currentChallenge.winnerIds)
            ? room.currentChallenge.winnerIds
            : [room.currentChallenge.winnerId];
        // Wyzwanie może zmienić wyłącznie zwycięzca (lub którykolwiek z remisujących zwycięzców)!
        if (!allowed.includes(socket.id)) return;
        const picked = pickChallenge(room.currentChallenge.idx);
        room.currentChallenge.idx = picked.idx;
        room.currentChallenge.text = picked.text;
        io.to(room.code).emit('challengeUpdated', room.currentChallenge);
    });

    socket.on('kickPlayer', (targetId) => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.hostId !== socket.id) return;
        if (!targetId || targetId === socket.id) return;
        const target = room.players.find(p => p.id === targetId);
        if (!target) return;

        const targetSocket = io.sockets.sockets.get(targetId);
        if (targetSocket) {
            targetSocket.data.roomCode = null;
            targetSocket.leave(room.code);
            targetSocket.emit('kickedFromRoom', 'Gospodarz usunął Cię z pokoju.');
        }
        removePlayerFromRoom(room, targetId, 'został(a) usunięty(a) z pokoju');
    });

    socket.on('startGame', () => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.hostId !== socket.id || room.status !== 'lobby') return;
        if (room.tvMode && room.players.length === 0) {
            socket.emit('toast', 'Poczekaj, aż przynajmniej 1 gracz zeskanuje QR i dołączy!');
            return;
        }
        startGame(room);
    });

    socket.on('submitAnswer', (data) => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.status !== 'playing') return;
        // Odrzuć spóźnioną odpowiedź z poprzedniego pytania!
        if (data?.index !== undefined && Number(data.index) !== room.currentIndex) return;
        if (room.roundAnswers.has(socket.id)) return;

        const player = room.players.find(p => p.id === socket.id);
        const q = room.questions[room.currentIndex];
        if (!player || !q) return;

        const rawChoice = Number(data?.choice);
        const choice = (Number.isInteger(rawChoice) && rawChoice >= 0 && rawChoice <= 3) ? rawChoice : -1;
        room.lastActiveAt = Date.now();
        const elapsedSec = Math.max(0, (Date.now() - room.roundStartedAt) / 1000);
        const timeRatio = Math.max(0, 1 - elapsedSec / room.settings.timePerQ);
        const correct = choice === q.a;

        let pointsEarned = 0;
        const multiplier = isFinalRound(room.currentIndex, room.questions.length) ? 2 : 1;
        if (correct) {
            player.streak++;
            player.maxStreak = Math.max(player.maxStreak, player.streak);
            player.correctCount++;
            const base = 100;
            const speedBonus = Math.round(timeRatio * 100);
            const streakBonus = player.streak >= 3 ? 50 : (player.streak === 2 ? 25 : 0);
            pointsEarned = (base + speedBonus + streakBonus) * multiplier;
            player.score += pointsEarned;
        } else {
            player.streak = 0;
        }

        const savedElapsed = choice >= 0 ? Math.max(0.1, Number(elapsedSec.toFixed(1))) : null;
        room.roundAnswers.set(socket.id, { choice, correct, pointsEarned, multiplier, elapsedSec: savedElapsed });
        if (!player.ignoreStats && choice >= 0) {
            stats.totalAnswers++;
            if (correct) stats.correctAnswers++;
            saveStatsSoon();
        }
        socket.emit('answerAck', {
            choice,
            locked: true
        });
        io.to(room.code).emit('playerAnswered', {
            playerId: socket.id,
            answeredCount: room.roundAnswers.size,
            totalPlayers: room.players.filter(p => p.connected !== false).length
        });

        if (allConnectedPlayersAnswered(room)) {
            revealRound(room);
        }
    });

    socket.on('use5050', (cb) => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.status !== 'playing') return;
        const player = room.players.find(p => p.id === socket.id);
        const q = room.questions[room.currentIndex];
        if (!player || !q || player.used5050 || q.format === 'pf') return;

        player.used5050 = true;
        if (!player.ignoreStats) {
            stats.lifelines5050Used++;
            saveStatsSoon();
        }
        const wrongIndices = [0, 1, 2, 3].filter(i => i !== q.a);
        const hideIndices = fisherYatesShuffle(wrongIndices).slice(0, 2);
        if (typeof cb === 'function') cb({ ok: true, hideIndices });
    });

    socket.on('sendReaction', (emoji) => {
        const now = Date.now();
        if (socket.data.lastReactionAt && now - socket.data.lastReactionAt < REACTION_COOLDOWN_MS) return;
        socket.data.lastReactionAt = now;
        const allowed = ['🍾', '🎉', '🔥', '😂', '😱', '👏'];
        if (!allowed.includes(emoji)) return;
        const room = rooms.get(socket.data.roomCode);
        if (!room) return;
        const player = room.players.find(p => p.id === socket.id);
        if (!socket.data.ignoreStats) {
            stats.reactionsSent++;
            saveStatsSoon();
        }
        io.to(room.code).emit('reaction', {
            emoji,
            name: player ? player.name : (room.tvMode && socket.id === room.hostId ? 'Ekran TV' : 'Gość')
        });
    });

    socket.on('playAgain', () => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.hostId !== socket.id) return;
        clearRoomTimers(room);
        room.status = 'lobby';
        room.lastActiveAt = Date.now();
        room.roundAnswers = new Map();
        room.players.forEach(p => {
            p.score = 0;
            p.streak = 0;
            p.maxStreak = 0;
            p.correctCount = 0;
            p.used5050 = false;
        });
        io.to(room.code).emit('backToLobby', publicRoomState(room));
        if (room.isPublic) broadcastPublicRooms();
    });

    socket.on('returnToLobby', () => {
        const room = rooms.get(socket.data.roomCode);
        if (!room || room.hostId !== socket.id) return;
        clearRoomTimers(room);
        room.status = 'lobby';
        room.lastActiveAt = Date.now();
        room.roundAnswers = new Map();
        room.players.forEach(p => {
            p.score = 0;
            p.streak = 0;
            p.maxStreak = 0;
            p.correctCount = 0;
            p.used5050 = false;
        });
        io.to(room.code).emit('toast', 'Gospodarz wrócił do lobby');
        io.to(room.code).emit('backToLobby', publicRoomState(room));
        if (room.isPublic) broadcastPublicRooms();
    });

    socket.on('leaveRoom', () => {
        leaveCurrentRoom(socket, false);
    });

    socket.on('disconnect', () => {
        leaveCurrentRoom(socket, true);
    });
});

function getLocalIPs() {
    const interfaces = os.networkInterfaces();
    const ips = [];
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                ips.push(iface.address);
            }
        }
    }
    return ips;
}

const PORT = process.env.PORT || 3000;
http.listen(PORT, '0.0.0.0', () => {
    console.log('');
    console.log('===============================================');
    console.log('  ✨ GOLDEN GATSBY QUIZ 2027 URUCHOMIONY ✨');
    console.log(`  Komputer: http://localhost:${PORT}`);
    getLocalIPs().forEach(ip => {
        console.log(`  Telefon (ta sama sieć Wi-Fi): http://${ip}:${PORT}`);
    });
    console.log('===============================================');
    console.log('');
});
