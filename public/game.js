/* =========================================================
   GOLDEN GATSBY 2027 — LOGIKA KLIENTA (LOKALNY + ONLINE)
   ========================================================= */

// --- WYKLUCZENIE WŁAŚCICIELA / ADMINA ZE STATYSTYK ---
(function applyNoStatsParam() {
    try {
        const p = new URLSearchParams(window.location.search).get('nostats');
        if (p === '1') localStorage.setItem('gg2027_ignore_stats', '1');
        else if (p === '0') localStorage.removeItem('gg2027_ignore_stats');
    } catch (e) {}
})();

function isIgnoringStats() {
    try {
        return localStorage.getItem('gg2027_ignore_stats') === '1';
    } catch (e) {
        return false;
    }
}

function getOrCreateVisitorId() {
    try {
        let id = localStorage.getItem('gg2027_vid');
        if (!id) {
            id = 'v_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
            localStorage.setItem('gg2027_vid', id);
        }
        return id;
    } catch (e) {
        return '';
    }
}

function trackStat(type, payload = {}) {
    if (isIgnoringStats()) return;
    fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, ...payload }),
        keepalive: true
    }).catch(() => {});
}

const socket = typeof io === 'function' ? io({
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
    timeout: 20000,
    auth: { ignoreStats: isIgnoringStats() }
}) : null;

// --- DŹWIĘK (Web Audio API: SFX + MUZYKA GATSBY) ---
let audioCtx = null;
let isMuted = localStorage.getItem('gg2027_muted') === '1';
let isMusicMuted = localStorage.getItem('gg2027_music_muted') === '1';

function ensureAudio() {
    if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
    }
    music.initMaster();
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().then(() => {
            if (!isMusicMuted && !music.timer) {
                music.play(music.currentTrack || 'lobby');
            }
        }).catch(() => {});
    } else if (audioCtx && audioCtx.state === 'running' && !isMusicMuted && !music.timer) {
        music.play(music.currentTrack || 'lobby');
    }
}

function updateMuteUI() {
    const btn = document.getElementById('mute-btn');
    const sfxLbl = document.getElementById('mute-btn-label');
    const sfxIcon = document.getElementById('sfx-icon');
    if (btn) btn.classList.toggle('is-muted', isMuted);
    if (sfxLbl) sfxLbl.innerText = isMuted ? 'Wyciszono' : 'Efekty';
    if (sfxIcon) {
        sfxIcon.innerHTML = isMuted
            ? '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>'
            : '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
    }

    const mbtn = document.getElementById('music-btn');
    const eq = document.getElementById('eq-bars');
    const mLbl = document.getElementById('music-btn-label');
    if (mbtn) mbtn.classList.toggle('is-muted', isMusicMuted);
    if (eq) eq.classList.toggle('playing', !isMusicMuted);
    if (mLbl) mLbl.innerText = isMusicMuted ? 'Cisza' : 'Muzyka';
}

function renderQuestionStepper(currentIndex, total) {
    const wrap = document.getElementById('q-stepper');
    if (!wrap) return;
    wrap.innerHTML = '';
    for (let i = 0; i < total; i++) {
        const dot = document.createElement('div');
        dot.className = 'q-step';
        if (i < currentIndex) dot.classList.add('done');
        else if (i === currentIndex) dot.classList.add('current');
        if (isFinalRoundLocal(i, total)) dot.classList.add('is-final');
        wrap.appendChild(dot);
    }
}

function initGoldDust() {
    const layer = document.getElementById('gold-dust-layer');
    if (!layer || layer.children.length > 0) return;
    const count = window.innerWidth < 560 ? 16 : 28;
    for (let i = 0; i < count; i++) {
        const d = document.createElement('span');
        d.className = 'dust-dot';
        const size = 2 + Math.random() * 4.5;
        d.style.width = `${size}px`;
        d.style.height = `${size}px`;
        d.style.left = `${Math.random() * 100}%`;
        d.style.animationDuration = `${11 + Math.random() * 15}s`;
        d.style.animationDelay = `${-Math.random() * 20}s`;
        d.style.setProperty('--dust-op', (0.22 + Math.random() * 0.42).toFixed(2));
        d.style.setProperty('--dust-drift', `${(Math.random() - 0.5) * 60}px`);
        layer.appendChild(d);
    }
}

// Delikatny efekt spotlight pod kursorem na kartach głównych
document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.gold-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    card.style.setProperty('--mx', `${x.toFixed(1)}%`);
    card.style.setProperty('--my', `${y.toFixed(1)}%`);
});

function toggleMute() {
    isMuted = !isMuted;
    localStorage.setItem('gg2027_muted', isMuted ? '1' : '0');
    updateMuteUI();
    if (!isMuted) playTone(523.25, 0.08, 'sine', 0.08);
}

function toggleMusic() {
    isMusicMuted = !isMusicMuted;
    localStorage.setItem('gg2027_music_muted', isMusicMuted ? '1' : '0');
    updateMuteUI();
    ensureAudio();
    if (isMusicMuted) {
        music.stop();
    } else {
        music.play(music.currentTrack || 'lobby');
    }
}

function setMusicVolume(val) {
    const num = Math.max(0, Math.min(100, Number(val)));
    localStorage.setItem('gg2027_music_vol', String(num));
    if (music.masterGain && audioCtx) {
        music.masterGain.gain.setTargetAtTime(num / 100, audioCtx.currentTime, 0.04);
    }
}

// --- PROCEDURALNY SILNIK MUZYCZNY GOLDEN GATSBY (STEREO L+R) ---
const music = {
    currentTrack: 'lobby',
    timer: null,
    step: 0,
    bus: null,
    reverb: null,
    masterGain: null,
    noiseBuffer: null,

    initMaster() {
        if (!audioCtx || this.masterGain) return;

        // Jawne stereo (L+R) + kompresor, żeby było równo i soczyście w obu słuchawkach
        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.12;

        const savedVol = localStorage.getItem('gg2027_music_vol');
        const volVal = savedVol !== null ? Math.max(0, Math.min(100, Number(savedVol))) / 100 : 0.36;
        this.masterGain = audioCtx.createGain();
        this.masterGain.gain.value = volVal;
        this.masterGain.channelCount = 2;
        this.masterGain.channelCountMode = 'explicit';
        this.masterGain.channelInterpretation = 'speakers';

        // Tor stereo (L+R) + kompresor
        this.bus = audioCtx.createGain();
        this.bus.gain.value = 1;
        this.bus.channelCount = 2;
        this.bus.channelCountMode = 'explicit';
        this.bus.channelInterpretation = 'speakers';

        this.bus.connect(comp);
        comp.connect(this.masterGain);
        this.masterGain.connect(audioCtx.destination);

        // Krótki pogłos klubowy / balowy (stereo impulse response)
        try {
            const sr = audioCtx.sampleRate;
            const irLen = Math.floor(sr * 1.15);
            const ir = audioCtx.createBuffer(2, irLen, sr);
            for (let ch = 0; ch < 2; ch++) {
                const d = ir.getChannelData(ch);
                for (let i = 0; i < irLen; i++) {
                    d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.8);
                }
            }
            const conv = audioCtx.createConvolver();
            conv.buffer = ir;
            const revGain = audioCtx.createGain();
            revGain.gain.value = 0.22;
            conv.connect(revGain);
            revGain.connect(this.bus);
            this.reverb = conv;
        } catch (e) {
            this.reverb = null;
        }

        // Bufor szumu pod hi-haty i clapy
        const len = Math.floor(audioCtx.sampleRate * 0.35);
        this.noiseBuffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    },

    makePan(panVal = 0) {
        if (typeof audioCtx.createStereoPanner === 'function') {
            const p = audioCtx.createStereoPanner();
            p.pan.value = Math.max(-0.55, Math.min(0.55, panVal));
            p.connect(this.bus);
            return p;
        }
        return this.bus;
    },

    kick(start, vol = 0.65) {
        if (!audioCtx || !this.bus || isMusicMuted) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(165, start);
        osc.frequency.exponentialRampToValueAtTime(46, start + 0.14);
        gain.gain.setValueAtTime(vol, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
        osc.connect(gain);
        gain.connect(this.bus);
        osc.start(start);
        osc.stop(start + 0.28);
    },

    clap(start, vol = 0.24) {
        if (!audioCtx || !this.bus || !this.noiseBuffer || isMusicMuted) return;
        [0, 0.011, 0.022].forEach((offset, i) => {
            const src = audioCtx.createBufferSource();
            src.buffer = this.noiseBuffer;
            const bp = audioCtx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 1750 + i * 250;
            bp.Q.value = 1.2;
            const gain = audioCtx.createGain();
            gain.gain.setValueAtTime(vol * (i === 2 ? 1 : 0.7), start + offset);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + (i === 2 ? 0.16 : 0.05));
            src.connect(bp);
            bp.connect(gain);
            gain.connect(this.bus);
            if (this.reverb) gain.connect(this.reverb);
            src.start(start + offset);
            src.stop(start + offset + 0.18);
        });
    },

    hat(start, dur = 0.05, vol = 0.12, open = false, pan = 0) {
        if (!audioCtx || !this.bus || !this.noiseBuffer || isMusicMuted) return;
        const src = audioCtx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = audioCtx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = open ? 6200 : 8800;
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(vol, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        src.connect(hp);
        hp.connect(gain);
        gain.connect(this.makePan(pan));
        src.start(start);
        src.stop(start + dur + 0.03);
    },

    bass(freq, start, dur = 0.22, vol = 0.28, cutoff = 520) {
        if (!audioCtx || !this.bus || isMusicMuted) return;
        const osc = audioCtx.createOscillator();
        const sub = audioCtx.createOscillator();
        const flt = audioCtx.createBiquadFilter();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        sub.type = 'sine';
        sub.frequency.setValueAtTime(freq / 2, start);
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(cutoff * 1.8, start);
        flt.frequency.exponentialRampToValueAtTime(cutoff * 0.55, start + dur);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(vol, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(flt);
        sub.connect(flt);
        flt.connect(gain);
        gain.connect(this.bus);
        osc.start(start);
        sub.start(start);
        osc.stop(start + dur + 0.03);
        sub.stop(start + dur + 0.03);
    },

    pad(freqs, start, dur = 1.6, vol = 0.06, cutoff = 1100) {
        if (!audioCtx || !this.bus || isMusicMuted) return;
        const flt = audioCtx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(cutoff, start);
        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(vol, start + 0.09);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        flt.connect(gain);
        gain.connect(this.bus);
        if (this.reverb) gain.connect(this.reverb);

        freqs.forEach((f, idx) => {
            const osc = audioCtx.createOscillator();
            osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
            osc.frequency.setValueAtTime(f, start);
            osc.detune.value = (idx - (freqs.length - 1) / 2) * 7;
            osc.connect(flt);
            osc.start(start);
            osc.stop(start + dur + 0.05);
        });
    },

    pluck(freq, start, dur = 0.24, vol = 0.11, pan = 0) {
        if (!audioCtx || !this.bus || isMusicMuted) return;
        const osc = audioCtx.createOscillator();
        const flt = audioCtx.createBiquadFilter();
        const gain = audioCtx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(2800, start);
        flt.frequency.exponentialRampToValueAtTime(650, start + dur);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(vol, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(flt);
        flt.connect(gain);
        const dest = this.makePan(pan);
        gain.connect(dest);
        if (this.reverb) gain.connect(this.reverb);
        osc.start(start);
        osc.stop(start + dur + 0.03);
    },

    play(track) {
        this.currentTrack = track;
        if (isMusicMuted || !audioCtx || audioCtx.state !== 'running') return;
        this.initMaster();
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        this.step = 0;

        if (track === 'lobby') {
            // Champagne Deep/Nu-Disco House — 116 BPM (ciepły sylwestrowy klimat)
            const stepMs = Math.round((60 / 116 / 4) * 1000); // szesnastki
            const chordSeq = [
                [261.63, 329.63, 392.00, 493.88], // Cmaj7
                [220.00, 261.63, 329.63, 392.00], // Am7
                [174.61, 220.00, 261.63, 329.63], // Fmaj7
                [196.00, 246.94, 293.66, 392.00]  // G6
            ];
            const bassRoots = [130.81, 110.00, 87.31, 98.00];
            const sparkleNotes = [523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 659.25, 783.99];

            this.timer = setInterval(() => {
                if (isMusicMuted || !audioCtx || audioCtx.state !== 'running') return;
                const s16 = this.step % 16;
                const bar = Math.floor(this.step / 16) % 4;
                const now = audioCtx.currentTime;
                const root = bassRoots[bar];

                // 4-on-the-floor kick
                if (s16 % 4 === 0) this.kick(now, 0.56);
                // Clap na 2 i 4
                if (s16 === 4 || s16 === 12) this.clap(now, 0.19);
                // Off-beat open hat + zamknięte szesnastki
                if (s16 % 4 === 2) this.hat(now, 0.14, 0.11, true, s16 === 2 ? -0.25 : 0.25);
                else if (s16 % 2 === 1) this.hat(now, 0.04, 0.045, false, (s16 % 4 === 1 ? 0.2 : -0.2));

                // Bouncy bassline
                if (s16 === 0 || s16 === 6 || s16 === 10 || s16 === 14) {
                    const f = s16 === 14 ? root * 1.5 : root;
                    this.bass(f, now, 0.22, 0.25, 480);
                }

                // Ciepły pad na początek taktu
                if (s16 === 0) this.pad(chordSeq[bar], now, 1.95, 0.052, 980);

                // Iskrzące dźwięki szampana
                if (s16 === 3 || s16 === 9 || s16 === 13) {
                    const sp = sparkleNotes[(bar * 2 + s16) % sparkleNotes.length];
                    this.pluck(sp, now, 0.28, 0.06, s16 === 3 ? -0.35 : 0.35);
                }

                this.step++;
            }, stepMs);
        } else if (track === 'quiz') {
            // Sylwester Midnight Party — 128 BPM (energiczny taneczny beat!)
            const stepMs = Math.round((60 / 128 / 4) * 1000);
            const chordSeq = [
                [261.63, 311.13, 392.00, 466.16], // Cm7
                [207.65, 261.63, 311.13, 392.00], // Abmaj7
                [155.56, 196.00, 233.08, 293.66], // Ebmaj7
                [233.08, 293.66, 349.23, 466.16]  // Bb
            ];
            const bassRoots = [130.81, 103.83, 155.56, 116.54];
            const arp = [523.25, 622.25, 783.99, 932.33, 783.99, 622.25, 587.33, 783.99];

            this.timer = setInterval(() => {
                if (isMusicMuted || !audioCtx || audioCtx.state !== 'running') return;
                const s16 = this.step % 16;
                const bar = Math.floor(this.step / 16) % 4;
                const now = audioCtx.currentTime;
                const root = bassRoots[bar];

                // Mocny klubowy kick
                if (s16 % 4 === 0) this.kick(now, 0.68);
                // Wyraźny clap na 2 i 4
                if (s16 === 4 || s16 === 12) this.clap(now, 0.25);
                // Hi-haty
                if (s16 % 4 === 2) this.hat(now, 0.14, 0.13, true, s16 === 2 ? -0.3 : 0.3);
                else if (s16 % 2 === 1) this.hat(now, 0.04, 0.055, false, s16 % 4 === 1 ? 0.22 : -0.22);

                // Pompujący bas (sidechain feel na off-beatach)
                if (s16 % 4 === 2 || s16 % 4 === 3) {
                    const f = (s16 === 15) ? root * 1.5 : root;
                    this.bass(f, now, 0.13, 0.29, 760);
                }

                // Akordy na uderzeniach tanecznych
                if (s16 === 0 || s16 === 6 || s16 === 12) {
                    this.pad(chordSeq[bar], now, s16 === 0 ? 0.45 : 0.28, 0.058, 1750);
                }

                // Sylwestrowy arpeggiator
                if (s16 % 2 === 0) {
                    const n = arp[(s16 / 2 + bar) % arp.length];
                    this.pluck(n, now, 0.17, 0.075, (s16 % 4 === 0) ? -0.28 : 0.28);
                }

                this.step++;
            }, stepMs);
        }
    },

    stop() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
};

// Uruchom muzykę lobby po pierwszym kliknięciu/dotknięciu (działa też gdy audioCtx.resume() jest async)
document.addEventListener('pointerdown', () => {
    if (!isMusicMuted && !music.timer) {
        ensureAudio();
    }
});
document.addEventListener('keydown', () => {
    if (!isMusicMuted && !music.timer) {
        ensureAudio();
    }
});

function playTone(freq, duration = 0.14, type = 'triangle', gainVal = 0.1, delay = 0) {
    if (isMuted) return;
    ensureAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
}

const sfx = {
    correct() {
        playTone(523.25, 0.14, 'triangle', 0.12, 0);
        playTone(659.25, 0.14, 'triangle', 0.12, 0.08);
        playTone(783.99, 0.25, 'triangle', 0.13, 0.16);
    },
    wrong() {
        playTone(210, 0.18, 'sawtooth', 0.08, 0);
        playTone(165, 0.28, 'sawtooth', 0.08, 0.12);
    },
    tick() {
        playTone(880, 0.05, 'sine', 0.05, 0);
    },
    click() {
        playTone(440, 0.04, 'sine', 0.04, 0);
    },
    fanfare() {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => playTone(n, 0.32, 'triangle', 0.12, i * 0.11));
    },
    crackle() {
        if (isMuted) return;
        if (!audioCtx || audioCtx.state !== 'running' || !music.noiseBuffer) return;
        // Realistyczne, miękkie trzaski szumowe (bez wysokich pisków sawtooth!)
        const pops = 2 + Math.floor(Math.random() * 3);
        const dest = music.bus || audioCtx.destination;
        for (let i = 0; i < pops; i++) {
            const start = audioCtx.currentTime + Math.random() * 0.28;
            const src = audioCtx.createBufferSource();
            src.buffer = music.noiseBuffer;
            const bp = audioCtx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 3200 + Math.random() * 2400;
            bp.Q.value = 2.4;
            const gain = audioCtx.createGain();
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.linearRampToValueAtTime(0.022, start + 0.004);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.032 + Math.random() * 0.025);
            src.connect(bp);
            bp.connect(gain);
            gain.connect(dest);
            src.start(start);
            src.stop(start + 0.07);
        }
    },
    lastBoomAt: 0,
    boom(power = 1) {
        if (isMuted) return;
        ensureAudio();
        if (!audioCtx || audioCtx.state !== 'running') return;
        const nowMs = performance.now();
        if (nowMs - this.lastBoomAt < 280) return;
        this.lastBoomAt = nowMs;

        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(92, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);
        const vol = Math.min(0.14, 0.065 * power);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.45);
    }
};

// --- ODLICZANIE DO NOWEGO ROKU 2027 ---
let midnightAutoTriggered = false;
let midnightInterval = null;

function updateCountdown() {
    const now = Date.now();
    const target = new Date(2027, 0, 1, 0, 0, 0).getTime();
    const diff = target - now;
    const el = document.getElementById('countdown-timer');
    if (diff <= 0) {
        if (el) el.innerText = 'SZCZĘŚLIWEGO 2027! 🥂';
        if (!midnightAutoTriggered && Math.abs(diff) < 15000) {
            midnightAutoTriggered = true;
            triggerMidnightShow(false, 0);
        }
        return;
    }
    if (!midnightAutoTriggered && diff <= 60500 && diff > 0) {
        midnightAutoTriggered = true;
        triggerMidnightShow(false, Math.max(1, Math.min(60, Math.ceil(diff / 1000))));
    }
    if (!el) return;
    const d = Math.floor(diff / (1000 * 60 * 60 * 24));
    const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const m = Math.floor((diff / (1000 * 60)) % 60);
    const s = Math.floor((diff / 1000) % 60);
    const hh = String(h).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    if (d > 0) {
        const dayWord = d === 1 ? 'DZIEŃ' : 'DNI';
        el.innerText = `${d} ${dayWord}  ${hh}:${mm}:${ss}`;
    } else {
        el.innerText = `${hh}:${mm}:${ss}`;
    }
}

let midnightFinaleTimers = [];

function clearMidnightTimers() {
    clearInterval(midnightInterval);
    midnightInterval = null;
    midnightFinaleTimers.forEach(id => clearTimeout(id));
    midnightFinaleTimers = [];
}

function launchPanoramicSalvo(count = 5, spreadMin = 0.08, spreadMax = 0.92, yMin = 0.14, yMax = 0.44, forcedType = null) {
    for (let i = 0; i < count; i++) {
        const t = setTimeout(() => {
            const frac = count > 1 ? i / (count - 1) : 0.5;
            const x = canvas.width * (spreadMin + frac * (spreadMax - spreadMin) + (Math.random() - 0.5) * 0.06);
            const y = canvas.height * (yMin + Math.random() * (yMax - yMin));
            fwArray.push(new Firework(x, y, forcedType));
        }, i * 110);
        midnightFinaleTimers.push(t);
    }
}

function triggerMidnightFinaleChoreography() {
    const flash = document.getElementById('midnight-flash');
    const content = document.getElementById('midnight-content');
    if (flash) {
        flash.classList.remove('is-flashing');
        void flash.offsetWidth;
        flash.classList.add('is-flashing');
    }
    if (content) {
        content.classList.remove('is-shaking');
        void content.offsetWidth;
        content.classList.add('is-shaking');
    }

    // Fala 1 (0ms): panoramiczna salwa otwarcia 5 rakiet przez całe niebo!
    launchPanoramicSalvo(5, 0.10, 0.90, 0.16, 0.40);
    // Fala 2 (550ms): wielkie serce na środku + 2 symetryczne rozbłyski
    midnightFinaleTimers.push(setTimeout(() => {
        fwArray.push(new Firework(canvas.width * 0.5, canvas.height * 0.28, 'heart'));
        fwArray.push(new Firework(canvas.width * 0.24, canvas.height * 0.24));
        fwArray.push(new Firework(canvas.width * 0.76, canvas.height * 0.24));
    }, 550));
    // Fala 3 (1250ms): zmasowany ostrzał 7 rakiet (pełna panorama!)
    midnightFinaleTimers.push(setTimeout(() => {
        launchPanoramicSalvo(7, 0.07, 0.93, 0.13, 0.46);
    }, 1250));
    // Fala 4 (2200ms): druga fala wysokich koron
    midnightFinaleTimers.push(setTimeout(() => {
        launchBurst(6);
        if (content) {
            content.classList.remove('is-shaking');
            void content.offsetWidth;
            content.classList.add('is-shaking');
        }
    }, 2200));
    // Fale 5–9: nieprzerwany pokaz sylwestrowy przez kolejne ~9 sekund!
    [3300, 4400, 5600, 6900, 8300, 9800].forEach((delay, idx) => {
        midnightFinaleTimers.push(setTimeout(() => {
            if (idx % 2 === 0) {
                launchPanoramicSalvo(5, 0.12, 0.88, 0.14, 0.45);
            } else {
                launchBurst(4);
                fwArray.push(new Firework(canvas.width * (0.25 + Math.random() * 0.5), canvas.height * 0.22, idx === 3 ? 'heart' : null));
            }
        }, delay));
    });
}

function triggerMidnightShow(isPreview = false, initialRemaining = 60) {
    ensureAudio();
    const overlay = document.getElementById('midnight-overlay');
    const sub = document.getElementById('midnight-sub');
    const numEl = document.getElementById('midnight-num');
    const ring = document.getElementById('midnight-ring');
    const cel = document.getElementById('midnight-celebrate');
    const replayBtn = document.getElementById('btn-midnight-replay');
    if (!overlay || !sub || !numEl) return;

    clearMidnightTimers();
    document.body.classList.add('midnight-active');
    overlay.classList.remove('hidden');
    if (ring) ring.classList.remove('is-urgent', 'is-finale');
    if (cel) cel.classList.add('hidden');
    if (replayBtn) replayBtn.classList.add('hidden');
    numEl.classList.remove('is-year');

    // Prawdziwa północ zawsze liczy z realnego zegara (zero rozjazdu i poprawne wejście np. o 23:59:35!)
    const realTarget = new Date(2027, 0, 1, 0, 0, 0).getTime();
    const targetEnd = isPreview ? (Date.now() + initialRemaining * 1000) : realTarget;
    let lastRenderedSec = null;
    sub.innerText = isPreview ? 'PODGLĄD ODLICZANIA DO 2027' : 'ODLICZANIE DO NOWEGO ROKU 2027';

    function paintStep() {
        const remainingMs = targetEnd - Date.now();
        const n = remainingMs <= 0 ? 0 : Math.min(60, Math.ceil(remainingMs / 1000));
        if (n === lastRenderedSec) return;
        lastRenderedSec = n;

        if (n > 0) {
            numEl.innerText = String(n);
            numEl.style.animation = 'none';
            void numEl.offsetWidth;
            numEl.style.animation = 'midnightPop 0.6s cubic-bezier(0.18, 1.35, 0.32, 1)';
            if (ring) ring.classList.toggle('is-urgent', n <= 10);

            // Budowanie napięcia przez całą minutę: spokojnie -> przyspieszenie -> finał!
            if (n <= 3) {
                playTone(n === 1 ? 880 : (n === 2 ? 660 : 523.25), 0.16, 'triangle', 0.16);
                launchBurst(n === 1 ? 4 : (n === 2 ? 3 : 2));
            } else if (n <= 10) {
                sfx.tick();
                if (n % 2 === 0) launchBurst(1);
            } else if (n % 4 === 0) {
                launchBurst(1);
            }
        } else {
            sub.innerText = '✨ SZCZĘŚLIWEGO NOWEGO ROKU! ✨';
            numEl.innerText = '2027 🥂';
            numEl.classList.add('is-year');
            numEl.style.animation = 'none';
            void numEl.offsetWidth;
            numEl.style.animation = 'midnightPop 0.75s cubic-bezier(0.18, 1.35, 0.32, 1)';
            if (ring) {
                ring.classList.remove('is-urgent');
                ring.classList.add('is-finale');
            }
            if (cel) cel.classList.remove('hidden');
            if (replayBtn) replayBtn.classList.remove('hidden');
            sfx.fanfare();
            triggerMidnightFinaleChoreography();
            clearInterval(midnightInterval);
            midnightInterval = null;
        }
    }
    paintStep();
    midnightInterval = setInterval(paintStep, 200);
}

function closeMidnightOverlay() {
    clearMidnightTimers();
    document.body.classList.remove('midnight-active');
    document.getElementById('midnight-overlay').classList.add('hidden');
}
updateCountdown();
setInterval(updateCountdown, 1000);

// --- FAJERWERKI WOW ENGINE (CANVAS: 7 TYPÓW + SMUGI + ROZBŁYSK + STROBE) ---
const canvas = document.getElementById('fwCanvas');
const ctx = canvas.getContext('2d');
let fwArray = [];
let ptArray = [];
let flashArray = [];
let gameEnded = false;

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const FW_PALETTES = [
    [45, 50, 38],       // Szampańskie złoto
    [335, 355, 45],     // Rose gold + rubin
    [195, 215, 50],     // Szafir + złoto
    [275, 305, 48],     // Królewski fiolet + złoto
    [155, 180, 48],     // Szmaragd + cyjan
    [18, 34, 52]        // Koralowy zachód + złoto
];

const FW_TYPES = [
    'chrysanthemum', 'willow', 'ring', 'heart', 'double',
    'star', 'crossette', 'palm', 'spiral', 'confetti'
];

// Strefy wybuchów na całym ekranie (boki, góra, rogi, środek, niższe partie)
const FW_ZONES = [
    { xMin: 0.06, xMax: 0.22, yMin: 0.08, yMax: 0.28 }, // lewy górny róg
    { xMin: 0.05, xMax: 0.24, yMin: 0.34, yMax: 0.62 }, // lewy bok
    { xMin: 0.08, xMax: 0.28, yMin: 0.64, yMax: 0.80 }, // lewy dół
    { xMin: 0.28, xMax: 0.72, yMin: 0.06, yMax: 0.24 }, // środek góra
    { xMin: 0.78, xMax: 0.94, yMin: 0.08, yMax: 0.28 }, // prawy górny róg
    { xMin: 0.76, xMax: 0.95, yMin: 0.34, yMax: 0.62 }, // prawy bok
    { xMin: 0.72, xMax: 0.92, yMin: 0.64, yMax: 0.80 }  // prawy dół
];

// Talia losowań bez powtórzeń (shuffle bag) — kształty, palety i miejsca wybuchów
let fwTypeBag = [];
let lastFwType = null;
let fwPaletteBag = [];
let lastFwPaletteIdx = -1;
let fwZoneBag = [];
let lastFwZoneIdx = -1;

function nextFromBag(source, bag, lastVal) {
    if (bag.length === 0) {
        const fresh = [...source];
        for (let i = fresh.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
        }
        if (fresh.length > 1 && fresh[fresh.length - 1] === lastVal) {
            [fresh[0], fresh[fresh.length - 1]] = [fresh[fresh.length - 1], fresh[0]];
        }
        bag.push(...fresh);
    }
    return bag.pop();
}

function nextFwType() {
    const picked = nextFromBag(FW_TYPES, fwTypeBag, lastFwType);
    lastFwType = picked;
    return picked;
}

function pickPalette() {
    const idx = nextFromBag(FW_PALETTES.map((_, i) => i), fwPaletteBag, lastFwPaletteIdx);
    lastFwPaletteIdx = idx;
    return FW_PALETTES[idx];
}

function pickZone() {
    const idx = nextFromBag(FW_ZONES.map((_, i) => i), fwZoneBag, lastFwZoneIdx);
    lastFwZoneIdx = idx;
    return FW_ZONES[idx];
}

class FlashGlow {
    constructor(x, y, hue, radius = 140) {
        this.x = x;
        this.y = y;
        this.hue = hue;
        this.radius = radius;
        this.alpha = 0.55;
    }
    update() {
        this.alpha -= 0.045;
        this.radius *= 1.04;
        return this.alpha > 0;
    }
    draw() {
        const g = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, this.radius);
        g.addColorStop(0, `hsla(${this.hue}, 100%, 88%, ${this.alpha})`);
        g.addColorStop(0.35, `hsla(${this.hue}, 100%, 65%, ${this.alpha * 0.45})`);
        g.addColorStop(1, `hsla(${this.hue}, 100%, 50%, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
    }
}

class Particle {
    constructor(x, y, vx, vy, hue, opts = {}) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.hue = hue + (Math.random() - 0.5) * 14;
        this.sat = opts.sat ?? 100;
        this.light = opts.light ?? 68;
        this.alpha = 1;
        this.decay = opts.decay ?? (Math.random() * 0.013 + 0.0085);
        this.drag = opts.drag ?? 0.968;
        this.gravity = opts.gravity ?? 0.065;
        this.size = opts.size ?? (Math.random() * 2.1 + 1.1);
        this.twinkle = opts.twinkle ?? (Math.random() < 0.35);
        this.split = opts.split ?? false;
        this.crackle = opts.crackle ?? false;
        this.crackleDone = false;
        this.isSub = opts.isSub ?? false;
        this.confetti = opts.confetti ?? false;
        this.rot = Math.random() * Math.PI * 2;
        this.rotSpeed = (Math.random() - 0.5) * 0.25;
        this.trail = [];
        this.maxTrail = opts.maxTrail ?? 5;
    }
    update() {
        this.trail.push({ x: this.x, y: this.y });
        if (this.trail.length > this.maxTrail) this.trail.shift();

        this.vx *= this.drag;
        this.vy = this.vy * this.drag + this.gravity;
        if (this.confetti) {
            this.vx += Math.sin(this.rot) * 0.08;
            this.rot += this.rotSpeed;
        }
        this.x += this.vx;
        this.y += this.vy;
        this.alpha -= this.decay;

        if (this.crackle && !this.crackleDone && !this.isSub && this.alpha < 0.34 && ptArray.length < 1100) {
            this.crackleDone = true;
            const sparks = 2 + Math.floor(Math.random() * 2);
            for (let i = 0; i < sparks; i++) {
                const a = Math.random() * Math.PI * 2;
                const sp = 0.8 + Math.random() * 1.9;
                ptArray.push(new Particle(
                    this.x, this.y,
                    Math.cos(a) * sp,
                    Math.sin(a) * sp + 0.2,
                    48,
                    { decay: 0.036 + Math.random() * 0.02, drag: 0.92, gravity: 0.06, size: 1.25, light: 90, maxTrail: 2, isSub: true, twinkle: true }
                ));
            }
        }

        if (this.split && !this.isSub && this.alpha < 0.38) {
            this.split = false;
            const n = 4;
            for (let i = 0; i < n; i++) {
                const a = (Math.PI * 2 * i) / n + Math.random() * 0.5;
                const sp = 2.2 + Math.random() * 1.4;
                ptArray.push(new Particle(
                    this.x, this.y,
                    this.vx * 0.4 + Math.cos(a) * sp,
                    this.vy * 0.4 + Math.sin(a) * sp,
                    this.hue + 25,
                    { decay: 0.028, drag: 0.95, gravity: 0.09, size: 1.4, maxTrail: 3, isSub: true, twinkle: true }
                ));
            }
            return false;
        }
        return this.alpha > 0;
    }
    draw() {
        let a = Math.max(0, this.alpha);
        if (this.twinkle && a < 0.7 && Math.random() < 0.35) {
            a *= 0.25;
        }

        if (this.confetti) {
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(this.rot);
            ctx.fillStyle = `hsla(${this.hue}, 95%, 68%, ${a})`;
            ctx.fillRect(-this.size * 1.4, -this.size * 0.65, this.size * 2.8, this.size * 1.3);
            ctx.restore();
            return;
        }

        if (this.trail.length > 1) {
            ctx.beginPath();
            ctx.moveTo(this.trail[0].x, this.trail[0].y);
            for (let i = 1; i < this.trail.length; i++) {
                ctx.lineTo(this.trail[i].x, this.trail[i].y);
            }
            ctx.lineTo(this.x, this.y);
            ctx.strokeStyle = `hsla(${this.hue}, ${this.sat}%, ${this.light}%, ${a * 0.65})`;
            ctx.lineWidth = this.size * 0.9;
            ctx.lineCap = 'round';
            ctx.stroke();
        }

        ctx.fillStyle = `hsla(${this.hue}, ${this.sat}%, ${Math.min(95, this.light + 18)}%, ${a})`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
    }
}

class Firework {
    constructor(x = null, targetY = null, forcedType = null) {
        if (x !== null && targetY !== null) {
            this.tX = x;
            this.tY = targetY;
            this.x = x + (Math.random() - 0.5) * 140;
            this.y = canvas.height + 12;
        } else {
            const z = pickZone();
            this.tX = canvas.width * (z.xMin + Math.random() * (z.xMax - z.xMin));
            this.tY = canvas.height * (z.yMin + Math.random() * (z.yMax - z.yMin));
            // Różne miejsca startu rakiet (skos z lewej, prawej lub spod celu)
            const launchRoll = Math.random();
            if (launchRoll < 0.35) {
                this.x = this.tX + (Math.random() - 0.5) * 160;
            } else if (launchRoll < 0.67) {
                this.x = canvas.width * (0.04 + Math.random() * 0.25);
            } else {
                this.x = canvas.width * (0.71 + Math.random() * 0.25);
            }
            this.y = canvas.height + 12;
        }
        const angle = Math.atan2(this.tY - this.y, this.tX - this.x);
        const speed = 8.5 + Math.random() * 8.0; // zmienne tempo lotu (od dostojnych po szybkie rakiety)
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        this.palette = pickPalette();
        this.type = forcedType || nextFwType();
        this.scale = 0.78 + Math.random() * 0.52; // różne rozmiary wybuchów (małe akcenty + wielkie salwy)
        this.trail = [];
    }
    update() {
        this.trail.push({ x: this.x, y: this.y });
        if (this.trail.length > 9) this.trail.shift();

        this.x += this.vx;
        this.y += this.vy;

        // Drobne iskry z ogona rakiety
        if (Math.random() < 0.55) {
            ptArray.push(new Particle(
                this.x, this.y,
                (Math.random() - 0.5) * 0.9,
                Math.random() * 1.4 + 0.3,
                46,
                { decay: 0.045, drag: 0.94, gravity: 0.05, size: 1.1, maxTrail: 2, isSub: true }
            ));
        }

        if (this.y <= this.tY) {
            this.explode();
            return false;
        }
        return true;
    }
    explode() {
        const [h1, h2, h3] = this.palette;
        const power = (gameEnded ? 1.15 : 1.0) * this.scale;
        // Czasami wybuch utrzymuje się wyraźnie dłużej na niebie (dłuższy "hang time")
        const longHang = Math.random() < 0.42;
        const decayMult = longHang ? 0.62 : 0.92;
        const withCrackle = (this.type === 'crossette') || (Math.random() < 0.34);
        if (withCrackle && ptArray.length < 950) {
            setTimeout(() => sfx.crackle(), 650 + Math.random() * 450);
        }
        if (this.scale >= 1.02 || gameEnded) {
            sfx.boom(this.scale);
        }
        flashArray.push(new FlashGlow(this.x, this.y, h1, (this.type === 'willow' ? 195 : 148) * power));

        // Ograniczenie liczby cząsteczek dla płynnego 60 FPS
        if (ptArray.length > 980) return;

        if (this.type === 'chrysanthemum') {
            const count = 82;
            for (let i = 0; i < count; i++) {
                const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.08;
                const sp = (3.5 + Math.random() * 4.5) * power;
                const h = i % 3 === 0 ? h1 : (i % 3 === 1 ? h2 : h3);
                ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, h, {
                    maxTrail: longHang ? 9 : 7,
                    decay: (0.010 + Math.random() * 0.005) * decayMult,
                    drag: 0.966,
                    crackle: withCrackle && i % 4 === 0
                }));
            }
        } else if (this.type === 'willow') {
            const count = 74;
            for (let i = 0; i < count; i++) {
                const a = Math.random() * Math.PI * 2;
                const sp = (2.2 + Math.random() * 4.8) * power;
                ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, 44 + (Math.random() - 0.5) * 10, {
                    decay: (0.0065 + Math.random() * 0.0028) * decayMult,
                    drag: 0.945,
                    gravity: 0.072,
                    maxTrail: 10,
                    light: 74,
                    twinkle: true,
                    crackle: withCrackle && i % 5 === 0
                }));
            }
        } else if (this.type === 'ring') {
            const count = 56;
            const tilt = 0.45 + Math.random() * 0.5;
            const rot = (Math.random() - 0.5) * 0.7;
            for (let i = 0; i < count; i++) {
                const a = (Math.PI * 2 * i) / count;
                const rx = Math.cos(a) * 5.6 * power;
                const ry = Math.sin(a) * 5.6 * tilt * power;
                const vx = rx * Math.cos(rot) - ry * Math.sin(rot);
                const vy = rx * Math.sin(rot) + ry * Math.cos(rot);
                ptArray.push(new Particle(this.x, this.y, vx, vy, i % 2 === 0 ? h1 : h3, {
                    decay: 0.013, drag: 0.965, gravity: 0.045, maxTrail: 6, size: 2.2
                }));
            }
        } else if (this.type === 'heart') {
            const count = 64;
            const hHeart = Math.random() < 0.7 ? 342 : 46; // różowo-czerwone lub złote serce
            for (let i = 0; i < count; i++) {
                const t = (Math.PI * 2 * i) / count;
                const hx = 16 * Math.pow(Math.sin(t), 3);
                const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
                const scale = 0.34 * power;
                ptArray.push(new Particle(this.x, this.y, hx * scale, hy * scale, hHeart, {
                    decay: 0.0115, drag: 0.962, gravity: 0.03, maxTrail: 5, size: 2.3, twinkle: true
                }));
            }
        } else if (this.type === 'double') {
            for (let i = 0; i < 64; i++) {
                const a = (Math.PI * 2 * i) / 64;
                const sp = 6.2 * power;
                ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, h1, {
                    decay: 0.011 * decayMult, drag: 0.964, maxTrail: longHang ? 8 : 6, size: 2.0,
                    crackle: withCrackle && i % 5 === 0
                }));
            }
            for (let i = 0; i < 36; i++) {
                const a = (Math.PI * 2 * i) / 36;
                const sp = 3.1 * power;
                ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, h2, {
                    decay: 0.013, drag: 0.964, maxTrail: 5, size: 2.1, twinkle: true
                }));
            }
        } else if (this.type === 'star') {
            const points = 5;
            const total = 70;
            for (let i = 0; i < total; i++) {
                const a = (Math.PI * 2 * i) / total - Math.PI / 2;
                const wave = Math.abs(Math.cos((a * points) / 2));
                const sp = (2.4 + 4.4 * Math.pow(wave, 2.2)) * power;
                ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 === 0 ? 48 : h1, {
                    decay: 0.012, drag: 0.964, gravity: 0.04, maxTrail: 6, size: 2.1, twinkle: true
                }));
            }
        } else if (this.type === 'palm') {
            // Palma — 8–10 grubych, łukowatych złotych/kolorowych ramion
            const fronds = 9;
            for (let f = 0; f < fronds; f++) {
                const a = (Math.PI * 2 * f) / fronds + (Math.random() - 0.5) * 0.14;
                for (let s = 1; s <= 7; s++) {
                    const sp = (s * 0.92 + 0.5) * power;
                    ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, s % 2 === 0 ? 48 : h1, {
                        decay: 0.011 + (7 - s) * 0.001,
                        drag: 0.952,
                        gravity: 0.11,
                        maxTrail: 9,
                        size: 2.3,
                        twinkle: s > 4
                    }));
                }
            }
        } else if (this.type === 'spiral') {
            // Spirala galaktyczna — 3 zakręcone ramiona
            const arms = 3;
            const perArm = 24;
            for (let arm = 0; arm < arms; arm++) {
                const baseAngle = (Math.PI * 2 * arm) / arms;
                for (let i = 0; i < perArm; i++) {
                    const frac = i / perArm;
                    const a = baseAngle + frac * 2.4;
                    const sp = (1.4 + frac * 5.8) * power;
                    ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, arm === 0 ? h1 : (arm === 1 ? h2 : h3), {
                        decay: 0.0125, drag: 0.964, gravity: 0.035, maxTrail: 6, size: 2.0, twinkle: true
                    }));
                }
            }
        } else if (this.type === 'confetti') {
            // Deszcz konfetti z wybuchu
            const count = 68;
            for (let i = 0; i < count; i++) {
                const a = Math.random() * Math.PI * 2;
                const sp = (1.8 + Math.random() * 5.2) * power;
                const h = [46, 340, 195, 155, 280, 22][i % 6];
                ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp - 1.2, h, {
                    decay: 0.0065 + Math.random() * 0.003,
                    drag: 0.935,
                    gravity: 0.068,
                    size: 2.4 + Math.random() * 1.1,
                    maxTrail: 0,
                    twinkle: false,
                    confetti: true
                }));
            }
        } else {
            // crossette / crackling
            const count = 20;
            for (let i = 0; i < count; i++) {
                const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.15;
                const sp = (4.8 + Math.random() * 1.8) * power;
                ptArray.push(new Particle(this.x, this.y, Math.cos(a) * sp, Math.sin(a) * sp, i % 2 === 0 ? h1 : h2, {
                    decay: 0.0125, drag: 0.965, maxTrail: 6, size: 2.5, split: true
                }));
            }
        }
    }
    draw() {
        if (this.confetti) {
            ctx.save();
            ctx.translate(this.x, this.y);
            ctx.rotate(this.rot);
            ctx.fillStyle = `hsla(${this.hue}, 95%, 68%, ${a})`;
            ctx.fillRect(-this.size * 1.4, -this.size * 0.65, this.size * 2.8, this.size * 1.3);
            ctx.restore();
            return;
        }

        if (this.trail.length > 1) {
            ctx.beginPath();
            ctx.moveTo(this.trail[0].x, this.trail[0].y);
            for (let i = 1; i < this.trail.length; i++) {
                ctx.lineTo(this.trail[i].x, this.trail[i].y);
            }
            ctx.lineTo(this.x, this.y);
            ctx.strokeStyle = 'rgba(252, 246, 186, 0.75)';
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            ctx.stroke();
        }
        ctx.fillStyle = '#fff9d6';
        ctx.beginPath();
        ctx.arc(this.x, this.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
    }
}

function launchBurst(count = 3) {
    for (let i = 0; i < count; i++) {
        setTimeout(() => {
            const z = pickZone();
            const type = (count >= 4 && i === 0) ? 'heart' : null;
            fwArray.push(new Firework(
                canvas.width * (z.xMin + Math.random() * (z.xMax - z.xMin)),
                canvas.height * (z.yMin + Math.random() * (z.yMax - z.yMin)),
                type
            ));
        }, i * 160);
    }
}

// Interaktywne kliknięcie/dotknięcie w tło odpala fajerwerk!
document.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, select, .gold-card, .modal-card, .top-bar')) return;
    fwArray.push(new Firework(e.clientX, e.clientY));
});

// Choreografia zmiennego tempa pokazu fajerwerków (spokojnie -> przyspieszenie -> salwa!)
let fwNextSpawnAt = 0;
let fwPhase = 'build';
let fwPhaseUntil = 0;

function updateFireworkTempo(now) {
    if (now >= fwPhaseUntil) {
        const roll = Math.random();
        if (gameEnded) {
            fwPhase = roll < 0.65 ? 'salvo' : 'build';
            fwPhaseUntil = now + (fwPhase === 'salvo' ? 3200 : 2800);
        } else {
            if (roll < 0.42) {
                fwPhase = 'calm';
                fwPhaseUntil = now + 5000 + Math.random() * 4000;
            } else if (roll < 0.78) {
                fwPhase = 'build';
                fwPhaseUntil = now + 4000 + Math.random() * 3000;
            } else {
                fwPhase = 'salvo';
                fwPhaseUntil = now + 2200 + Math.random() * 1400;
            }
        }
    }

    const maxActive = gameEnded ? 11 : (fwPhase === 'salvo' ? 8 : 5);
    if (now < fwNextSpawnAt || fwArray.length >= maxActive) return;

    if (fwPhase === 'calm') {
        fwArray.push(new Firework());
        fwNextSpawnAt = now + 1150 + Math.random() * 1050;
    } else if (fwPhase === 'build') {
        fwArray.push(new Firework());
        if (Math.random() < 0.32) {
            setTimeout(() => fwArray.push(new Firework()), 140 + Math.random() * 180);
        }
        fwNextSpawnAt = now + 520 + Math.random() * 520;
    } else {
        // Salwa — szybka seria 2 rakiet w różnych strefach
        fwArray.push(new Firework());
        if (fwArray.length < maxActive) {
            setTimeout(() => fwArray.push(new Firework()), 90 + Math.random() * 140);
        }
        fwNextSpawnAt = now + (gameEnded ? 240 : 320) + Math.random() * 240;
    }
}

function animateFireworks(now = performance.now()) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(7, 7, 9, 0.24)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.globalCompositeOperation = 'lighter';
    flashArray = flashArray.filter(fl => (fl.update() ? (fl.draw(), true) : false));
    fwArray = fwArray.filter(f => (f.update() ? (f.draw(), true) : false));
    ptArray = ptArray.filter(p => (p.update() ? (p.draw(), true) : false));
    ctx.globalCompositeOperation = 'source-over';

    updateFireworkTempo(now);
    requestAnimationFrame(animateFireworks);
}
animateFireworks();

// --- STAN APLIKACJI ---
const LETTERS = ['A', 'B', 'C', 'D'];
const AVATARS = [
    '🥂', '👑', '🪩', '😎', '🔥', '💎', '🎆', '🎇', '🧨',
    '🤠', '🧙', '🥷', '🤖', '👽', '🧛', '🦸', '🧚', '🧜', '🤡',
    '🦊', '🐼', '🐸', '🦁'
];
let selectedAvatar = localStorage.getItem('gg2027_avatar') || AVATARS[0];
if (!AVATARS.includes(selectedAvatar)) selectedAvatar = AVATARS[0];
let serverInfo = { lanIp: null, port: 3000 };
let customQuestions = [];
let editingCustomId = null;
let hallOfFame = [];
let lastChallengeIdx = -1;
let lastPlacePlayerName = '';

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

function showPointsPopup(text) {
    const el = document.createElement('div');
    el.className = 'points-pop';
    el.innerText = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1400);
}

let currentOnlineChallenge = null;

let passwordModalResolver = null;

function askPasswordModal(title, desc) {
    return new Promise((resolve) => {
        passwordModalResolver = resolve;
        const modal = document.getElementById('password-modal');
        const tEl = document.getElementById('pw-modal-title');
        const dEl = document.getElementById('pw-modal-desc');
        const inp = document.getElementById('pw-modal-input');
        if (tEl) tEl.innerText = title || 'Podaj hasło';
        if (dEl) dEl.innerText = desc || '';
        if (inp) inp.value = '';
        if (modal) modal.classList.remove('hidden');
        setTimeout(() => inp && inp.focus(), 40);
    });
}

function resolvePasswordModal(val) {
    const modal = document.getElementById('password-modal');
    if (modal) modal.classList.add('hidden');
    if (passwordModalResolver) {
        const fn = passwordModalResolver;
        passwordModalResolver = null;
        fn(val === null ? null : String(val));
    }
}

function renderChallengeUI(ch) {
    const box = document.getElementById('challenge-box');
    const lbl = document.getElementById('challenge-label');
    const txt = document.getElementById('challenge-text');
    const note = document.getElementById('challenge-note');
    const btn = document.getElementById('btn-reroll-challenge');
    if (!lbl || !txt || !btn) return;

    if (mode === 'online' && ch === null) {
        // Gra solo online — nie ma przegranego, więc ukrywamy karę/zadanie
        if (box) box.classList.add('hidden');
        return;
    }
    if (box) box.classList.remove('hidden');

    if (mode === 'online' && ch) {
        currentOnlineChallenge = ch;
        lbl.innerText = ch.isTie
            ? '🎲 REMIS — WSPÓLNE WYZWANIE'
            : (ch.targetName ? `🎲 ZADANIE DLA: ${ch.targetName.toUpperCase()}` : '🎲 WYZWANIE SYLWESTROWE');
        txt.innerText = ch.text;

        const allowedWinners = Array.isArray(ch.winnerIds) ? ch.winnerIds : [ch.winnerId];
        const isWinner = socket && allowedWinners.includes(socket.id);
        btn.classList.toggle('hidden', !isWinner);
        if (note) {
            if (isWinner) {
                note.innerText = ch.isTie
                    ? '👑 Remis na szczycie — możesz zmienić wspólne zadanie!'
                    : '👑 Jako zwycięzca możesz zmienić zadanie dla przegranego!';
            } else {
                note.innerText = ch.isTie
                    ? `Tylko remisujący zwycięzcy (${ch.winnerName}) mogą zmienić to zadanie.`
                    : (ch.winnerName
                        ? `Tylko zwycięzca (${ch.winnerName}) może zmienić to zadanie.`
                        : 'To zadanie wylosował serwer — wszyscy widzą to samo.');
            }
        }
    } else {
        lbl.innerText = lastPlacePlayerName
            ? `🎲 ZADANIE DLA: ${lastPlacePlayerName.toUpperCase()}`
            : '🎲 WYZWANIE SYLWESTROWE';
        btn.classList.remove('hidden');
        if (note) note.innerText = '';
    }
}

function rollPartyChallenge() {
    if (mode === 'online') {
        const allowed = currentOnlineChallenge
            ? (Array.isArray(currentOnlineChallenge.winnerIds) ? currentOnlineChallenge.winnerIds : [currentOnlineChallenge.winnerId])
            : [];
        if (socket && allowed.includes(socket.id)) {
            socket.emit('rerollChallenge');
            sfx.click();
        }
        return;
    }
    let idx;
    do {
        idx = Math.floor(Math.random() * PARTY_CHALLENGES.length);
    } while (PARTY_CHALLENGES.length > 1 && idx === lastChallengeIdx);
    lastChallengeIdx = idx;
    const lbl = document.getElementById('challenge-label');
    const txt = document.getElementById('challenge-text');
    const note = document.getElementById('challenge-note');
    const btn = document.getElementById('btn-reroll-challenge');
    if (lbl) {
        lbl.innerText = lastPlacePlayerName
            ? `🎲 ZADANIE DLA: ${lastPlacePlayerName.toUpperCase()}`
            : '🎲 WYZWANIE SYLWESTROWE';
    }
    if (txt) txt.innerText = PARTY_CHALLENGES[idx];
    if (note) note.innerText = '';
    if (btn) btn.classList.remove('hidden');
}

// --- EFEKTOWNE ODLICZANIE 3-2-1 PRZED STARTEM KAŻDEGO TRYBU ---
let pregameTimer = null;

function cancelPregameCountdown() {
    if (pregameTimer) {
        clearTimeout(pregameTimer);
        pregameTimer = null;
    }
    const ov = document.getElementById('pregame-overlay');
    if (ov) ov.classList.add('hidden');
}

function runPregameCountdown(onDone) {
    cancelPregameCountdown();
    const ov = document.getElementById('pregame-overlay');
    const lbl = document.getElementById('pregame-label');
    const num = document.getElementById('pregame-num');
    if (!ov || !lbl || !num) {
        if (onDone) onDone();
        return;
    }

    ov.classList.remove('hidden');
    const steps = [
        { text: '3', label: 'PRZYGOTUJCIE SIĘ!', go: false, wait: 850 },
        { text: '2', label: 'JESZCZE CHWILKA…', go: false, wait: 850 },
        { text: '1', label: 'UWAGA!', go: false, wait: 850 },
        { text: 'START! 🥂', label: 'POWODZENIA!', go: true, wait: 850 }
    ];

    let i = 0;
    function step() {
        const cur = steps[i];
        lbl.innerText = cur.label;
        num.innerText = cur.text;
        num.classList.toggle('is-go', cur.go);
        num.style.animation = 'none';
        void num.offsetWidth;
        num.style.animation = 'pregamePop 0.65s cubic-bezier(0.2, 1.35, 0.35, 1)';

        if (cur.go) {
            sfx.fanfare();
            launchBurst(3);
        } else {
            sfx.tick();
        }

        i++;
        if (i < steps.length) {
            pregameTimer = setTimeout(step, cur.wait);
        } else {
            pregameTimer = setTimeout(() => {
                ov.classList.add('hidden');
                pregameTimer = null;
                if (onDone) onDone();
            }, cur.wait);
        }
    }
    step();
}

function openHallOfFame() {
    document.getElementById('hof-modal').classList.remove('hidden');
    fetch('/api/hall-of-fame').then(r => r.json()).then(list => {
        if (Array.isArray(list)) {
            hallOfFame = list;
            renderHallOfFame();
        }
    }).catch(() => renderHallOfFame());
}

function closeHallOfFame() {
    document.getElementById('hof-modal').classList.add('hidden');
}

function renderHallOfFame() {
    const list = document.getElementById('hof-list');
    if (!list) return;
    list.innerHTML = '';
    if (hallOfFame.length === 0) {
        list.innerHTML = '<div style="color: var(--text-muted); font-size: 0.88rem; text-align: center; padding: 18px;">Brak zapisanych wyników — zagrajcie pierwszą rundę, żeby trafić do Top 10! 🏆</div>';
        return;
    }
    const medals = ['🥇', '🥈', '🥉'];
    hallOfFame.forEach((p, idx) => {
        const row = document.createElement('div');
        row.className = `podium-row rank-${idx + 1}`;
        const dateStr = p.date
            ? new Date(p.date).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
            : '';
        row.innerHTML = `
            <div class="pod-medal">${medals[idx] || '#' + (idx + 1)}</div>
            <div>
                <div class="pod-name">${escapeHtml(p.avatar || '🥂')} ${escapeHtml(p.name)}</div>
                <div class="pod-stats">Skuteczność: ${p.accuracy}% • Seria: ${p.maxStreak} 🔥 • ${escapeHtml(p.mode || '')} ${escapeHtml(dateStr)}</div>
            </div>
            <div class="pod-score">${p.score}</div>
        `;
        list.appendChild(row);
    });
}

let adminPasswordCache = '';

async function getAdminHeaders(extra = {}) {
    const headers = { ...extra };
    if (serverInfo.adminProtected) {
        if (!adminPasswordCache) {
            const entered = await askPasswordModal('Panel administratora', 'Podaj hasło administratora (ADMIN_PASSWORD):');
            if (entered === null) return null;
            adminPasswordCache = entered;
        }
        headers['x-admin-password'] = adminPasswordCache;
    }
    return headers;
}

async function clearHallOfFame() {
    const headers = await getAdminHeaders();
    if (!headers) return;
    try {
        const res = await fetch('/api/hall-of-fame', { method: 'DELETE', headers });
        const data = await res.json();
        if (res.status === 401) {
            adminPasswordCache = '';
            showToast('Nieprawidłowe hasło administratora.');
            return;
        }
        if (res.ok && data.ok) {
            hallOfFame = [];
            renderHallOfFame();
            showToast('Tablica rekordów wyczyszczona!');
        }
    } catch (e) {
        showToast('Nie udało się wyczyścić tablicy.');
    }
}

let mode = 'local'; // 'local' | 'online'
let localNames = ['Gracz 1', 'Gracz 2'];
let timerInterval = null;
let localNextTimer = null;
let timeLeft = 20;
let maxTimeForQ = 20;
let answeredLocked = false;
let currentQuestionData = null;

// Lokalny stan gry
let localState = null;

// Online stan gry
let onlineRoomCode = null;
let onlineState = null;
let onlineUsed5050 = false;
let onlineQuestionIndex = -1;
let onlineClockOffsetMs = 0;
let syncWatchdogTimer = null;
let hasConnectedOnce = false;
let wasDisconnected = false;

const PLAYER_TOKEN = (() => {
    try {
        let t = sessionStorage.getItem('gg2027_ptoken');
        if (!t) {
            t = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
            sessionStorage.setItem('gg2027_ptoken', t);
        }
        return t;
    } catch (e) {
        return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    }
})();

function clearSyncWatchdog() {
    if (syncWatchdogTimer) {
        clearTimeout(syncWatchdogTimer);
        syncWatchdogTimer = null;
    }
}

function scheduleSyncWatchdog(endsAtClient) {
    clearSyncWatchdog();
    if (mode !== 'online' || !socket || !onlineRoomCode) return;
    const waitMs = Math.max(2500, (endsAtClient - Date.now()) + 3200);
    syncWatchdogTimer = setTimeout(() => {
        if (mode === 'online' && onlineRoomCode && socket && socket.connected) {
            socket.emit('syncRoom');
        }
    }, waitMs);
}

// --- POMOCNICZE ---
function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function updateQuizBackButton() {
    const btn = document.getElementById('btn-quiz-back');
    if (!btn) return;
    if (mode === 'local') {
        btn.innerText = '← Menu';
    } else if (onlineState && onlineState.hostId === socket?.id) {
        btn.innerText = '← Lobby';
    } else {
        btn.innerText = '← Wyjdź';
    }
}

function openLeaveModal() {
    const modal = document.getElementById('leave-modal');
    const title = document.getElementById('leave-modal-title');
    const desc = document.getElementById('leave-modal-desc');
    const actions = document.getElementById('leave-modal-actions');
    actions.innerHTML = '';

    const isPrivateHost = mode === 'online' && onlineState && onlineState.hostId === socket?.id;

    if (mode === 'local') {
        title.innerText = 'Wrócić do menu?';
        desc.innerText = 'Postęp obecnej rozgrywki lokalnej zostanie utracony.';
        actions.innerHTML = `
            <button class="btn-gold" onclick="confirmLeaveToMenu()">Tak, wróć do menu</button>
            <button class="btn-outline" onclick="closeLeaveModal()">Zostań w grze</button>
        `;
    } else if (isPrivateHost) {
        title.innerText = 'Powrót do lobby';
        desc.innerText = 'Jako gospodarz możesz cofnąć wszystkich graczy do lobby pokoju albo wyjść tylko sam.';
        actions.innerHTML = `
            <button class="btn-gold" onclick="confirmHostReturnToLobby()">Wróć z wszystkimi do lobby</button>
            <button class="btn-outline" onclick="confirmLeaveToMenu()">Wyjdź tylko sam</button>
            <button class="btn-outline" onclick="closeLeaveModal()">Anuluj (zostań w grze)</button>
        `;
    } else {
        title.innerText = 'Opuścić rozgrywkę?';
        desc.innerText = 'Wyjdziesz z obecnej gry i wrócisz do menu głównego.';
        actions.innerHTML = `
            <button class="btn-gold" onclick="confirmLeaveToMenu()">Tak, wyjdź</button>
            <button class="btn-outline" onclick="closeLeaveModal()">Zostań w grze</button>
        `;
    }
    modal.classList.remove('hidden');
}

function closeLeaveModal() {
    document.getElementById('leave-modal').classList.add('hidden');
}

function confirmHostReturnToLobby() {
    closeLeaveModal();
    clearInterval(timerInterval);
    if (socket) socket.emit('returnToLobby');
}

function setOnlineRoomCode(code) {
    onlineRoomCode = code || null;
    try {
        if (onlineRoomCode) sessionStorage.setItem('gg2027_room', onlineRoomCode);
        else sessionStorage.removeItem('gg2027_room');
    } catch (e) {}
}

function getSavedRoomCode() {
    try {
        return sessionStorage.getItem('gg2027_room') || null;
    } catch (e) {
        return null;
    }
}

function confirmLeaveToMenu() {
    closeLeaveModal();
    cancelPregameCountdown();
    clearSyncWatchdog();
    clearInterval(timerInterval);
    clearTimeout(localNextTimer);
    localNextTimer = null;
    setFinalRoundUI(false);
    clearTvModeUI();
    gameEnded = false;
    if (mode === 'online' && socket) {
        socket.emit('leaveRoom');
        setOnlineRoomCode(null);
        onlineState = null;
        if (socket.connected) socket.emit('getPublicRooms');
    }
    showScreen('screen-start');
}

function showScreen(id) {
    ['screen-start', 'screen-lobby', 'screen-quiz', 'screen-end'].forEach(s => {
        const el = document.getElementById(s);
        if (el) el.classList.toggle('hidden', s !== id);
    });
    const badge = document.getElementById('room-badge');
    if (onlineRoomCode && (id === 'screen-lobby' || id === 'screen-quiz' || id === 'screen-end')) {
        badge.innerText = `POKÓJ: ${onlineRoomCode}`;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
    if (id === 'screen-quiz') {
        updateQuizBackButton();
    }

    // Automatyczne przełączanie muzyki (lobby <-> quiz)
    const desiredTrack = (id === 'screen-quiz') ? 'quiz' : 'lobby';
    if (music.currentTrack !== desiredTrack) {
        music.play(desiredTrack);
    }
}

function setStatus(msg, isError = false) {
    const el = document.getElementById('status-msg');
    el.innerText = msg || '';
    el.classList.toggle('status-error', isError);
}

let toastTimer = null;
function showToast(msg) {
    const container = document.getElementById('toast-container');
    container.innerHTML = `<div class="toast">${escapeHtml(msg)}</div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { container.innerHTML = ''; }, 2600);
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function isFinalRoundLocal(roundIdx, totalRounds) {
    if (totalRounds >= 6) return roundIdx >= totalRounds - 2;
    if (totalRounds >= 3) return roundIdx >= totalRounds - 1;
    return false;
}

function setFinalRoundUI(isFinal) {
    const banner = document.getElementById('final-round-banner');
    const card = document.getElementById('screen-quiz');
    if (banner) banner.classList.toggle('hidden', !isFinal);
    if (card) card.classList.toggle('is-final-round', !!isFinal);
}

function getAllQuestionsPool() {
    return [...WIELKA_BAZA_PYTAN, ...customQuestions];
}

function populateCategories() {
    const localFmt = document.getElementById('local-format')?.value || 'abcd';
    const onlineFmt = document.getElementById('online-format')?.value || 'abcd';
    const abcdPool = getAllQuestionsPool();
    const configs = [
        { id: 'local-category', pool: localFmt === 'pf' ? PYTANIA_PF : abcdPool },
        { id: 'online-category', pool: onlineFmt === 'pf' ? PYTANIA_PF : abcdPool }
    ];
    configs.forEach(({ id, pool }) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        const prev = sel.value || 'all';
        sel.innerHTML = '';
        Object.values(KATEGORIE).forEach(cat => {
            const count = cat.id === 'all'
                ? pool.length
                : pool.filter(q => q.k === cat.id).length;
            const opt = document.createElement('option');
            opt.value = cat.id;
            opt.innerText = count > 0
                ? `${cat.ikona} ${cat.nazwa} (${count})`
                : `${cat.ikona} ${cat.nazwa} (0 — brak)`;
            opt.disabled = (cat.id !== 'all' && count === 0);
            sel.appendChild(opt);
        });
        const match = [...sel.options].find(o => o.value === prev && !o.disabled);
        sel.value = match ? prev : 'all';
    });
    const cl = document.getElementById('custom-count-local');
    const co = document.getElementById('custom-count-online');
    if (cl) cl.innerText = String(customQuestions.length);
    if (co) co.innerText = String(customQuestions.length);
}

function renderAvatarPicker() {
    const wrap = document.getElementById('avatar-picker');
    if (!wrap) return;
    wrap.innerHTML = '';
    AVATARS.forEach(av => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'avatar-opt' + (av === selectedAvatar ? ' selected' : '');
        b.innerText = av;
        b.onclick = () => {
            selectedAvatar = av;
            localStorage.setItem('gg2027_avatar', av);
            renderAvatarPicker();
            sfx.click();
        };
        wrap.appendChild(b);
    });
}

// --- EDYTOR WŁASNYCH PYTAŃ ("O NAS / NASZ 2026") ---
function openCustomEditor() {
    document.getElementById('custom-editor-modal').classList.remove('hidden');
    const adminNote = document.getElementById('cq-admin-note');
    if (adminNote) adminNote.classList.toggle('hidden', !serverInfo.adminProtected);
    renderCustomQuestionsList();
}

function closeCustomEditor() {
    document.getElementById('custom-editor-modal').classList.add('hidden');
    resetCustomForm();
}

function resetCustomForm() {
    editingCustomId = null;
    document.getElementById('cq-question').value = '';
    [0, 1, 2, 3].forEach(i => { document.getElementById(`cq-o${i}`).value = ''; });
    document.getElementById('cq-correct').value = '0';
    document.getElementById('cq-error').innerText = '';
    document.getElementById('cq-save-btn').innerText = '+ Dodaj pytanie';
    document.getElementById('cq-cancel-edit').classList.add('hidden');
}

function renderCustomQuestionsList() {
    const list = document.getElementById('cq-list');
    if (!list) return;
    list.innerHTML = '';
    if (customQuestions.length === 0) {
        list.innerHTML = '<div style="color: var(--text-muted); font-size: 0.85rem; text-align: center; padding: 12px;">Brak własnych pytań — dodaj pierwsze pytanie o swoją ekipę!</div>';
        return;
    }
    customQuestions.forEach(item => {
        const row = document.createElement('div');
        row.className = 'cq-item';
        const correctTxt = item.o[item.a] || '';
        row.innerHTML = `
            <div>
                <div class="cq-item-q">${escapeHtml(item.q)}</div>
                <div class="cq-item-a">✅ ${LETTERS[item.a]}: ${escapeHtml(correctTxt)}</div>
            </div>
            <div class="cq-item-actions">
                <button class="cq-mini-btn" title="Edytuj">✏️</button>
                <button class="cq-mini-btn del" title="Usuń">🗑️</button>
            </div>
        `;
        const [editBtn, delBtn] = row.querySelectorAll('button');
        editBtn.onclick = () => startEditCustomQuestion(item);
        delBtn.onclick = () => deleteCustomQuestion(item.id);
        list.appendChild(row);
    });
}

function startEditCustomQuestion(item) {
    editingCustomId = item.id;
    document.getElementById('cq-question').value = item.q;
    [0, 1, 2, 3].forEach(i => { document.getElementById(`cq-o${i}`).value = item.o[i] || ''; });
    document.getElementById('cq-correct').value = String(item.a);
    document.getElementById('cq-save-btn').innerText = '💾 Zapisz zmiany';
    document.getElementById('cq-cancel-edit').classList.remove('hidden');
    document.getElementById('cq-error').innerText = '';
}

async function saveCustomQuestion() {
    const q = document.getElementById('cq-question').value.trim();
    const o = [0, 1, 2, 3].map(i => document.getElementById(`cq-o${i}`).value.trim());
    const a = Number(document.getElementById('cq-correct').value);
    const errEl = document.getElementById('cq-error');
    errEl.innerText = '';

    const url = editingCustomId ? `/api/custom-questions/${editingCustomId}` : '/api/custom-questions';
    const method = editingCustomId ? 'PUT' : 'POST';

    const headers = await getAdminHeaders({ 'Content-Type': 'application/json' });
    if (!headers) return;

    try {
        const res = await fetch(url, {
            method,
            headers,
            body: JSON.stringify({ q, o, a })
        });
        const data = await res.json();
        if (res.status === 401) {
            adminPasswordCache = '';
            errEl.innerText = 'Nieprawidłowe hasło administratora.';
            return;
        }
        if (!res.ok || !data.ok) {
            errEl.innerText = data.error || 'Nie udało się zapisać pytania.';
            return;
        }
        customQuestions = data.questions || customQuestions;
        populateCategories();
        renderCustomQuestionsList();
        resetCustomForm();
        showToast(method === 'POST' ? 'Dodano własne pytanie! 🎉' : 'Zapisano zmiany!');
    } catch (e) {
        errEl.innerText = 'Błąd połączenia z serwerem.';
    }
}

async function deleteCustomQuestion(id) {
    const headers = await getAdminHeaders();
    if (!headers) return;
    try {
        const res = await fetch(`/api/custom-questions/${id}`, { method: 'DELETE', headers });
        const data = await res.json();
        if (res.status === 401) {
            adminPasswordCache = '';
            showToast('Nieprawidłowe hasło administratora.');
            return;
        }
        if (res.ok && data.ok) {
            customQuestions = data.questions || [];
            populateCategories();
            renderCustomQuestionsList();
            showToast('Usunięto pytanie.');
        }
    } catch (e) {
        showToast('Błąd usuwania pytania.');
    }
}

// --- ZAKŁADKI I INPUTY ---
function switchTab(newTab) {
    sfx.click();
    mode = newTab;
    document.getElementById('tab-local').classList.toggle('active', newTab === 'local');
    document.getElementById('tab-online').classList.toggle('active', newTab === 'online');
    document.getElementById('panel-local').classList.toggle('hidden', newTab !== 'local');
    document.getElementById('panel-online').classList.toggle('hidden', newTab !== 'online');
    setStatus('');
    if (newTab === 'online' && socket && socket.connected) {
        socket.emit('getPublicRooms');
    }
}

function renderLocalPlayersInputs() {
    const list = document.getElementById('local-players-list');
    list.innerHTML = '';
    localNames.forEach((name, idx) => {
        const row = document.createElement('div');
        row.className = 'local-player-row';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'input-gold';
        input.maxLength = 18;
        input.placeholder = `Gracz ${idx + 1}`;
        input.value = name;
        input.oninput = (e) => { localNames[idx] = e.target.value; };
        row.appendChild(input);

        if (localNames.length > 2) {
            const rm = document.createElement('button');
            rm.className = 'remove-player-btn';
            rm.innerText = '×';
            rm.title = 'Usuń gracza';
            rm.onclick = () => {
                localNames.splice(idx, 1);
                renderLocalPlayersInputs();
            };
            row.appendChild(rm);
        }
        list.appendChild(row);
    });
    document.getElementById('btn-add-player').disabled = localNames.length >= 8;
}

function addLocalPlayer() {
    if (localNames.length >= 8) return;
    localNames.push(`Gracz ${localNames.length + 1}`);
    renderLocalPlayersInputs();
}

let publicRoomsCache = [];

function onOnlineInput() {
    const nameOk = document.getElementById('online-name').value.trim().length >= 2;
    const codeVal = document.getElementById('join-code-input').value.trim().toUpperCase();
    document.getElementById('join-code-input').value = codeVal;
    const pubBtn = document.getElementById('btn-create-public-room');
    if (pubBtn) pubBtn.disabled = !nameOk;
    document.getElementById('btn-create-room').disabled = !nameOk;
    document.getElementById('btn-join-room').disabled = !(nameOk && codeVal.length === 4);
    renderPublicRooms(publicRoomsCache);
}

function renderPublicRooms(list) {
    publicRoomsCache = Array.isArray(list) ? list : [];
    const badge = document.getElementById('public-rooms-badge');
    const wrap = document.getElementById('public-rooms-list');
    const createBtn = document.getElementById('btn-create-public-room');
    const nameInput = document.getElementById('online-name');
    const nameOk = nameInput ? nameInput.value.trim().length >= 2 : false;

    const joinableCount = publicRoomsCache.filter(r => r.isJoinable !== false && (!r.status || r.status === 'lobby') && !r.isFull).length;
    const playingCount = publicRoomsCache.filter(r => r.status && r.status !== 'lobby').length;

    if (badge) {
        if (joinableCount > 0 && playingCount > 0) {
            badge.innerText = `🟢 Otwarte: ${joinableCount}  •  🔥 W trakcie gry: ${playingCount}`;
        } else if (joinableCount > 0) {
            badge.innerText = `🟢 Otwarte pokoje: ${joinableCount}`;
        } else if (playingCount > 0) {
            badge.innerText = `🔥 Aktywne gry: ${playingCount} (wolne miejsca wkrótce)`;
        } else {
            badge.innerText = '⚪ Otwarte pokoje: 0';
        }
    }
    if (createBtn) {
        createBtn.innerText = publicRoomsCache.length > 0
            ? '+ Stwórz własny otwarty pokój'
            : '⚡ Stwórz otwarty pokój (bez kodu)';
    }
    if (!wrap) return;
    wrap.innerHTML = '';

    if (publicRoomsCache.length === 0) {
        wrap.innerHTML = '<div class="public-room-empty">Brak otwartych pokojów — stwórz pierwszy!</div>';
        return;
    }

    publicRoomsCache.forEach(room => {
        const isJoinable = room.isJoinable !== false && (!room.status || room.status === 'lobby') && !room.isFull;
        const row = document.createElement('div');
        row.className = 'public-room-item' + (isJoinable ? '' : ' is-busy');
        const fmt = room.settings?.format === 'pf' ? '⚡ P/F' : '🎯 ABCD';
        const catObj = KATEGORIE[room.settings?.category] || KATEGORIE.all;
        const qCount = room.totalQ || room.settings?.qCount || 10;
        const t = room.settings?.timePerQ || 20;

        let subLine = `${fmt} • ${catObj.ikona} ${escapeHtml(catObj.nazwa)} • ${qCount} pyt. • ${t}s`;
        let rightAction = `<button class="public-join-btn" ${nameOk ? '' : 'disabled'}>Dołącz</button>`;

        if (!isJoinable) {
            if (room.status === 'lobby' && room.isFull) {
                rightAction = `<span class="public-status-pill">Pełny</span>`;
            } else if (room.status === 'ended') {
                subLine = `🏁 Koniec rundy • ${fmt} • ${catObj.ikona} ${escapeHtml(catObj.nazwa)}`;
                rightAction = `<span class="public-status-pill is-soon">Zaraz lobby</span>`;
            } else {
                const waitMin = room.estWaitSec > 0 ? Math.max(1, Math.ceil(room.estWaitSec / 60)) : 1;
                const progressText = room.status === 'countdown'
                    ? '⏳ Startuje…'
                    : `🔥 Pyt. ${room.currentQ || 1}/${qCount}`;
                subLine = `${progressText} • ~${waitMin} min • ${fmt}`;
                rightAction = `<span class="public-status-pill">W trakcie</span>`;
            }
        }

        row.innerHTML = `
            <div>
                <div class="public-room-host">👑 ${escapeHtml(room.hostAvatar || '🥂')} ${escapeHtml(room.hostName)}${room.hasPassword ? ' 🔒' : ''}</div>
                <div class="public-room-meta">${subLine}</div>
            </div>
            <div class="public-room-right">
                <span class="public-room-count">${room.count}/${room.max}</span>
                ${rightAction}
            </div>
        `;
        if (isJoinable) {
            const joinBtn = row.querySelector('.public-join-btn');
            if (joinBtn) joinBtn.onclick = () => joinPublicRoom(room.code, room.hasPassword);
        }
        wrap.appendChild(row);
    });
}

function onLocalFormatChange() {
    const fmt = document.getElementById('local-format').value;
    const tSel = document.getElementById('local-time');
    if (fmt === 'pf') tSel.value = '10';
    else if (tSel.value === '10') tSel.value = '20';
    populateCategories();
}

// --- GRA LOKALNA ---
function prepareLocalPool(category, totalNeeded, format = 'abcd') {
    if (format === 'pf') {
        let pool = [...PYTANIA_PF];
        if (category !== 'all') {
            const filtered = PYTANIA_PF.filter(q => q.k === category);
            if (filtered.length > 0) pool = filtered;
        }
        let picked = [];
        while (picked.length < totalNeeded) {
            picked = picked.concat(shuffle(pool));
        }
        return picked.slice(0, totalNeeded).map(item => ({
            k: item.k,
            d: 'szybkie',
            q: item.q,
            o: ['Prawda', 'Fałsz'],
            a: item.a,
            format: 'pf'
        }));
    }

    const allPool = getAllQuestionsPool();
    let pool = category === 'all'
        ? [...allPool]
        : allPool.filter(q => q.k === category);
    if (pool.length === 0) pool = [...allPool];

    let picked = [];
    while (picked.length < totalNeeded) {
        picked = picked.concat(shuffle(pool));
    }
    return picked.slice(0, totalNeeded).map(item => {
        const tagged = item.o.map((text, idx) => ({ text, isCorrect: idx === item.a }));
        const mixed = shuffle(tagged);
        return {
            k: item.k,
            d: item.d || 'srednie',
            q: item.q,
            o: mixed.map(x => x.text),
            a: mixed.findIndex(x => x.isCorrect)
        };
    });
}

function startLocalGame() {
    ensureAudio();
    sfx.click();
    clearTvModeUI();
    clearInterval(timerInterval);
    clearTimeout(localNextTimer);
    localNextTimer = null;
    mode = 'local';
    onlineRoomCode = null;
    gameEnded = false;

    const cleanPlayers = localNames.map((n, i) => {
        const trimmed = (n || '').trim().slice(0, 18);
        return {
            name: trimmed || `Gracz ${i + 1}`,
            avatar: AVATARS[i % AVATARS.length],
            score: 0,
            streak: 0,
            maxStreak: 0,
            correctCount: 0,
            used5050: false,
            usedTime: false
        };
    });

    const category = document.getElementById('local-category').value;
    const format = document.getElementById('local-format').value;
    const qPerPlayer = parseInt(document.getElementById('local-qcount').value, 10);
    const timePerQ = parseInt(document.getElementById('local-time').value, 10);
    const allQs = prepareLocalPool(category, qPerPlayer * cleanPlayers.length, format);

    trackStat('localGameStart', { format, category });

    localState = {
        players: cleanPlayers,
        qPerPlayer,
        timePerQ,
        category,
        format,
        turn: 0,
        round: 0,
        pools: cleanPlayers.map((_, idx) => allQs.slice(idx * qPerPlayer, (idx + 1) * qPerPlayer))
    };

    document.getElementById('reactions-bar').classList.add('hidden');
    document.getElementById('btn-extra-time').classList.remove('hidden');
    showScreen('screen-quiz');
    renderLocalScoreboard();
    document.getElementById('question').innerText = 'Przygotujcie się…';
    document.getElementById('options').innerHTML = '';
    runPregameCountdown(() => {
        showLocalQuestion();
    });
}

function renderLocalScoreboard() {
    const sb = document.getElementById('scoreboard');
    sb.innerHTML = '';
    localState.players.forEach((pl, idx) => {
        const chip = document.createElement('div');
        chip.className = 'score-chip' + (idx === localState.turn ? ' active' : '');
        const streakHtml = pl.streak >= 2 ? `<div class="sc-streak">🔥 x${pl.streak}</div>` : '';
        chip.innerHTML = `
            <div class="sc-name">${escapeHtml(pl.avatar || '🥂')} ${escapeHtml(pl.name)}</div>
            <span class="sc-val">${pl.score}</span>
            ${streakHtml}
        `;
        sb.appendChild(chip);
    });
}

function showLocalQuestion() {
    clearInterval(timerInterval);
    clearTimeout(localNextTimer);
    localNextTimer = null;
    answeredLocked = false;
    const pl = localState.players[localState.turn];
    const q = localState.pools[localState.turn][localState.round];
    currentQuestionData = q;

    renderLocalScoreboard();
    renderQuestionStepper(localState.round, localState.qPerPlayer);
    const isFinal = isFinalRoundLocal(localState.round, localState.qPerPlayer);
    setFinalRoundUI(isFinal);
    const catInfo = KATEGORIE[q.k] || KATEGORIE.all;
    document.getElementById('q-category').innerText = `${catInfo.ikona} ${catInfo.nazwa}`;
    document.getElementById('q-progress').innerText = `Runda ${localState.round + 1} / ${localState.qPerPlayer}`;
    document.getElementById('turn-indicator').innerText = `TERAZ ODPOWIADA: ${pl.name.toUpperCase()}`;
    document.getElementById('question').innerText = q.q;
    document.getElementById('feedback-banner').innerText = '';
    document.getElementById('feedback-banner').className = '';

    document.getElementById('btn-5050').classList.toggle('hidden', q.format === 'pf');
    document.getElementById('btn-5050').disabled = pl.used5050 || q.format === 'pf';
    document.getElementById('btn-extra-time').disabled = pl.usedTime;

    renderOptions(q.o, handleLocalAnswer, q.format || 'abcd');
    startTimer(localState.timePerQ, () => handleLocalAnswer(-1));
}

function handleLocalAnswer(choice) {
    if (answeredLocked || mode !== 'local') return;
    answeredLocked = true;
    clearInterval(timerInterval);

    const pl = localState.players[localState.turn];
    const q = currentQuestionData;
    const fb = document.getElementById('feedback-banner');
    const btns = document.querySelectorAll('#options .opt-btn');
    btns.forEach(b => { b.disabled = true; });

    document.getElementById('btn-5050').disabled = true;
    document.getElementById('btn-extra-time').disabled = true;

    if (btns[q.a]) btns[q.a].classList.add('correct');

    if (choice >= 0) {
        trackStat('localAnswer', { correct: choice === q.a });
    }

    if (choice === q.a) {
        pl.streak++;
        pl.maxStreak = Math.max(pl.maxStreak, pl.streak);
        pl.correctCount++;
        const timeRatio = Math.max(0, timeLeft / maxTimeForQ);
        const speedBonus = Math.round(timeRatio * 100);
        const streakBonus = pl.streak >= 3 ? 50 : (pl.streak === 2 ? 25 : 0);
        const multiplier = isFinalRoundLocal(localState.round, localState.qPerPlayer) ? 2 : 1;
        const gained = (100 + speedBonus + streakBonus) * multiplier;
        pl.score += gained;
        fb.className = 'feedback-ok';
        const bonusInfo = streakBonus > 0 ? ` (seria +${streakBonus})` : '';
        const finalInfo = multiplier === 2 ? ' • FINAŁ ×2!' : '';
        fb.innerText = `✅ Świetnie! +${gained} pkt${bonusInfo}${finalInfo}`;
        showPointsPopup(multiplier === 2 ? `+${gained} ×2! 🔥` : `+${gained} pkt`);
        sfx.correct();
        launchBurst(multiplier === 2 ? 3 : 1);
    } else {
        pl.streak = 0;
        if (choice >= 0 && btns[choice]) btns[choice].classList.add('wrong');
        fb.className = 'feedback-bad';
        fb.innerText = choice === -1 ? '⏱️ Koniec czasu!' : '❌ Niestety nie tym razem!';
        sfx.wrong();
    }

    renderLocalScoreboard();

    localNextTimer = setTimeout(() => {
        localNextTimer = null;
        localState.turn++;
        if (localState.turn >= localState.players.length) {
            localState.turn = 0;
            localState.round++;
        }
        if (localState.round < localState.qPerPlayer) {
            showLocalQuestion();
        } else {
            finishLocalGame();
        }
    }, 1850);
}

function finishLocalGame() {
    clearInterval(timerInterval);
    gameEnded = true;
    trackStat('localGameComplete');
    sfx.fanfare();
    launchBurst(5);

    const ranking = [...localState.players]
        .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount)
        .map((pl, idx) => ({
            rank: idx + 1,
            name: pl.name,
            avatar: pl.avatar || '🥂',
            score: pl.score,
            correctCount: pl.correctCount,
            maxStreak: pl.maxStreak,
            accuracy: Math.round((pl.correctCount / localState.qPerPlayer) * 100)
        }));

    // Lokalne wyniki zapisujemy w przeglądarce (localStorage) — publiczny Hall of Fame na produkcji
    // przyjmuje wyłącznie wyniki online liczone po stronie serwera (ochrona przed fałszowaniem rekordów).
    try {
        const key = 'gg2027_local_hof';
        const prev = JSON.parse(localStorage.getItem(key) || '[]');
        const next = [
            ...(Array.isArray(prev) ? prev : []),
            ...ranking.map(p => ({ ...p, mode: 'lokalnie', date: new Date().toISOString() }))
        ]
            .sort((a, b) => b.score - a.score)
            .slice(0, 10);
        localStorage.setItem(key, JSON.stringify(next));
    } catch (e) {}

    // W środowisku deweloperskim (localhost) nadal możesz zapisywać lokalne testy na serwerze
    if (['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        fetch('/api/hall-of-fame', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'local', entries: ranking })
        }).catch(() => {});
    }

    renderEndScreen(ranking, localState.qPerPlayer, null, true);
}

// --- WSPÓLNE ELEMENTY QUIZU ---
function renderOptions(options, onSelect, format = 'abcd') {
    const grid = document.getElementById('options');
    grid.innerHTML = '';
    grid.classList.toggle('pf-mode', format === 'pf');
    options.forEach((optText, idx) => {
        const b = document.createElement('button');
        b.className = 'opt-btn';
        if (format === 'pf') {
            b.classList.add(idx === 0 ? 'pf-true' : 'pf-false');
            b.innerHTML = `<span>${idx === 0 ? '✅ PRAWDA' : '❌ FAŁSZ'}</span>`;
        } else {
            b.innerHTML = `<span class="opt-key">${LETTERS[idx]}</span><span>${escapeHtml(optText)}</span>`;
        }
        b.dataset.index = idx;
        b.onclick = () => onSelect(idx);
        grid.appendChild(b);
    });
}

function startTimer(seconds, onExpire, endsAtServer = null, serverNow = null) {
    clearInterval(timerInterval);
    maxTimeForQ = seconds;
    if (serverNow) {
        onlineClockOffsetMs = Date.now() - serverNow;
    }
    const targetEndClient = endsAtServer
        ? (endsAtServer + onlineClockOffsetMs)
        : (Date.now() + seconds * 1000);
    timeLeft = Math.max(0, (targetEndClient - Date.now()) / 1000);

    const bar = document.getElementById('q-timer-bar');
    const num = document.getElementById('q-timer-num');
    let lastWholeSec = Math.ceil(timeLeft);

    function paint() {
        timeLeft = Math.max(0, (targetEndClient - Date.now()) / 1000);
        const pct = Math.max(0, (timeLeft / maxTimeForQ) * 100);
        bar.style.width = `${pct}%`;
        const whole = Math.ceil(timeLeft);
        num.innerText = `${whole}s`;
        const danger = timeLeft <= 5;
        bar.classList.toggle('danger', danger);
        num.classList.toggle('danger', danger);
        if (whole !== lastWholeSec) {
            lastWholeSec = whole;
            if (whole > 0 && whole <= 5) sfx.tick();
        }
    }
    paint();

    timerInterval = setInterval(() => {
        paint();
        if (timeLeft <= 0) {
            clearInterval(timerInterval);
            if (onExpire) onExpire();
        }
    }, 250);
}

function useLifeline5050() {
    if (answeredLocked) return;
    if (mode === 'local') {
        const pl = localState.players[localState.turn];
        if (pl.used5050) return;
        pl.used5050 = true;
        trackStat('local5050');
        document.getElementById('btn-5050').disabled = true;
        const wrong = [0, 1, 2, 3].filter(i => i !== currentQuestionData.a);
        const toHide = shuffle(wrong).slice(0, 2);
        eliminateOptions(toHide);
        sfx.click();
    } else if (socket && !onlineUsed5050) {
        socket.emit('use5050', (res) => {
            if (res && res.ok) {
                onlineUsed5050 = true;
                document.getElementById('btn-5050').disabled = true;
                eliminateOptions(res.hideIndices);
                sfx.click();
            }
        });
    }
}

function eliminateOptions(indices) {
    const btns = document.querySelectorAll('#options .opt-btn');
    indices.forEach(i => {
        if (btns[i]) {
            btns[i].classList.add('eliminated');
            btns[i].disabled = true;
        }
    });
}

function useLifelineTime() {
    if (answeredLocked || mode !== 'local') return;
    const pl = localState.players[localState.turn];
    if (pl.usedTime) return;
    if (timeLeft > maxTimeForQ - 2) {
        showToast('Poczekaj chwilę zanim użyjesz +10s!');
        return;
    }
    pl.usedTime = true;
    timeLeft += 10;
    maxTimeForQ = Math.max(maxTimeForQ, timeLeft);
    document.getElementById('btn-extra-time').disabled = true;
    showToast('⏱️ Dodano +10 sekund!');
    sfx.click();
}

// Skróty klawiszowe 1-4 / A-D oraz Escape do zamykania okien
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        resolvePasswordModal(null);
        closeLeaveModal();
        closeCustomEditor();
        closeHallOfFame();
        closeMidnightOverlay();
        return;
    }
    if (document.getElementById('screen-quiz').classList.contains('hidden')) return;
    if (answeredLocked) return;
    const map = { '1': 0, '2': 1, '3': 2, '4': 3, 'a': 0, 'b': 1, 'c': 2, 'd': 3 };
    const idx = map[e.key.toLowerCase()];
    if (idx === undefined) return;
    const btns = document.querySelectorAll('#options .opt-btn');
    if (btns[idx] && !btns[idx].disabled) {
        btns[idx].click();
    }
});

// --- TRYB ONLINE (SOCKET.IO) ---
function saveOnlineName() {
    const val = document.getElementById('online-name').value.trim();
    if (val) localStorage.setItem('gg2027_name', val);
    return val;
}

function isTvHostView(state = onlineState) {
    return Boolean(state && state.tvMode && socket && state.hostId === socket.id);
}

function isTvRemoteView(state = onlineState) {
    return Boolean(state && state.tvMode && socket && state.hostId !== socket.id);
}

function clearTvModeUI() {
    const lobby = document.getElementById('screen-lobby');
    const quiz = document.getElementById('screen-quiz');
    const pill = document.getElementById('tv-answered-pill');
    const wait = document.getElementById('tv-remote-wait');
    const ll = document.getElementById('lifelines-bar');
    if (lobby) lobby.classList.remove('tv-host-lobby');
    if (quiz) quiz.classList.remove('tv-host-mode', 'tv-remote-mode');
    if (pill) pill.classList.add('hidden');
    if (wait) wait.classList.add('hidden');
    if (ll) ll.classList.remove('hidden');
}

function createOnlineRoom(isPublic = false, tvMode = false) {
    if (!socket) return setStatus('Brak połączenia z serwerem.', true);
    ensureAudio();
    const name = tvMode ? 'Ekran TV' : saveOnlineName();
    const pwInput = document.getElementById('public-room-password');
    const password = (isPublic && !tvMode && pwInput) ? pwInput.value.trim() : '';
    setStatus(tvMode ? 'Tworzenie ekranu na TV...' : (isPublic ? 'Tworzenie otwartego pokoju...' : 'Tworzenie prywatnego pokoju...'));
    socket.emit('createRoom', { name, avatar: selectedAvatar, isPublic: tvMode ? false : !!isPublic, password, playerToken: PLAYER_TOKEN, tvMode: !!tvMode }, (res) => {
        if (res && res.ok) {
            if (pwInput) pwInput.value = '';
            setOnlineRoomCode(res.code);
            mode = 'online';
            setStatus('');
            showScreen('screen-lobby');
        } else {
            setStatus(res?.error || 'Nie udało się utworzyć pokoju.', true);
        }
    });
}

async function joinPublicRoom(code, hasPassword = false) {
    if (!socket) return setStatus('Brak połączenia z serwerem.', true);
    ensureAudio();
    const name = saveOnlineName();
    if (name.length < 2) {
        setStatus('Najpierw wpisz swoje imię (min. 2 znaki)!', true);
        return;
    }
    let password = '';
    if (hasPassword) {
        const entered = await askPasswordModal('Pokój chroniony hasłem', 'Podaj hasło, aby dołączyć do tego otwartego pokoju:');
        if (entered === null) return;
        password = entered.trim();
    }
    setStatus('Dołączanie do pokoju...');
    socket.emit('joinRoom', { name, code, avatar: selectedAvatar, password, playerToken: PLAYER_TOKEN }, (res) => {
        if (res && res.ok) {
            setOnlineRoomCode(res.code);
            mode = 'online';
            setStatus('');
            showScreen('screen-lobby');
        } else if (res && res.needPassword && !hasPassword) {
            joinPublicRoom(code, true);
        } else {
            setStatus(res?.error || 'Nie udało się dołączyć.', true);
        }
    });
}

async function joinOnlineRoom(retryWithPassword = false) {
    if (!socket) return setStatus('Brak połączenia z serwerem.', true);
    ensureAudio();
    const name = saveOnlineName();
    const code = document.getElementById('join-code-input').value.trim().toUpperCase();
    let password = '';
    if (retryWithPassword) {
        const entered = await askPasswordModal('Pokój chroniony hasłem', 'Podaj hasło do pokoju:');
        if (entered === null) return;
        password = entered.trim();
    }
    setStatus('Dołączanie...');
    socket.emit('joinRoom', { name, code, avatar: selectedAvatar, password, playerToken: PLAYER_TOKEN }, (res) => {
        if (res && res.ok) {
            setOnlineRoomCode(res.code);
            mode = 'online';
            setStatus('');
            showScreen('screen-lobby');
        } else if (res && res.needPassword && !retryWithPassword) {
            joinOnlineRoom(true);
        } else {
            setStatus(res?.error || 'Nie udało się dołączyć.', true);
        }
    });
}

function hostUpdateSettings(formatChanged = false) {
    if (!socket || !onlineState || onlineState.hostId !== socket.id) return;
    const fmt = document.getElementById('online-format').value;
    const tSel = document.getElementById('online-time');
    if (formatChanged) {
        if (fmt === 'pf') tSel.value = '10';
        else if (tSel.value === '10') tSel.value = '20';
        populateCategories();
    }
    socket.emit('updateSettings', {
        format: fmt,
        category: document.getElementById('online-category').value,
        qCount: Number(document.getElementById('online-qcount').value),
        timePerQ: Number(tSel.value)
    });
}

function hostStartGame() {
    if (!socket) return;
    ensureAudio();
    socket.emit('startGame');
}

function leaveOnlineRoom() {
    if (socket) {
        socket.emit('leaveRoom');
        if (socket.connected) socket.emit('getPublicRooms');
    }
    setOnlineRoomCode(null);
    onlineState = null;
    clearTvModeUI();
    clearInterval(timerInterval);
    clearSyncWatchdog();
    gameEnded = false;
    showScreen('screen-start');
}

function copyRoomCode() {
    if (!onlineRoomCode) return;
    navigator.clipboard?.writeText(onlineRoomCode);
    showToast(`Skopiowano kod: ${onlineRoomCode}`);
}

function getShareableJoinUrl(code) {
    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (isLocalHost && serverInfo.lanIp) {
        return `http://${serverInfo.lanIp}:${serverInfo.port || window.location.port || 3000}/?room=${code}`;
    }
    return `${window.location.origin}${window.location.pathname}?room=${code}`;
}

function copyRoomLink() {
    if (!onlineRoomCode) return;
    const url = getShareableJoinUrl(onlineRoomCode);
    navigator.clipboard?.writeText(url);
    showToast('Skopiowano link zaproszenia!');
}

function sendReaction(emoji) {
    if (socket && onlineRoomCode) {
        socket.emit('sendReaction', emoji);
    }
}

let reactionSideToggle = 0;

function spawnFloatingEmoji(emoji, name) {
    const layer = document.getElementById('reactions-layer');
    if (!layer) return;

    // Limit jednoczesnych reakcji, żeby nie zaśmiecać ekranu
    while (layer.children.length >= 10) {
        layer.firstElementChild.remove();
    }

    const wrap = document.createElement('div');
    wrap.className = 'floating-emoji';

    const vw = window.innerWidth;
    const activeCard = document.querySelector('.gold-card:not(.hidden)');
    const side = (reactionSideToggle++ % 2 === 0) ? 'left' : 'right';

    if (activeCard && vw >= 920) {
        // Desktop / szeroki tablet: układaj reakcje po obu bokach karty (nigdy nie zasłaniają pytań!)
        const rect = activeCard.getBoundingClientRect();
        const leftMargin = rect.left;
        const rightMargin = vw - rect.right;
        if (leftMargin >= 110 && rightMargin >= 110) {
            const x = side === 'left'
                ? Math.max(48, Math.min(leftMargin - 52, leftMargin * (0.28 + Math.random() * 0.45)))
                : Math.min(vw - 48, Math.max(rect.right + 52, rect.right + rightMargin * (0.28 + Math.random() * 0.45)));
            wrap.style.left = `${x}px`;
        } else {
            wrap.style.left = side === 'left' ? `${8 + Math.random() * 8}%` : `${84 + Math.random() * 8}%`;
        }
        const vhSlot = 18 + ((reactionSideToggle * 17) % 52); // 18vh .. 69vh (równomierne odstępy)
        wrap.style.setProperty('--em-rest-bottom', `${vhSlot}vh`);
    } else if (vw >= 600) {
        // Tablet: wąskie pasy przy lewej i prawej krawędzi
        wrap.style.left = side === 'left'
            ? `${7 + Math.random() * 7}%`
            : `${86 + Math.random() * 7}%`;
        const vhSlot = 16 + ((reactionSideToggle * 19) % 54);
        wrap.style.setProperty('--em-rest-bottom', `${vhSlot}vh`);
    } else {
        // Telefon: lewa / prawa krawędź na górze lub przy dole, bez zasłaniania środka pytań
        wrap.style.left = side === 'left'
            ? `${10 + Math.random() * 10}%`
            : `${80 + Math.random() * 10}%`;
        const vhSlot = 12 + ((reactionSideToggle * 16) % 22);
        wrap.style.setProperty('--em-rest-bottom', `${vhSlot}vh`);
    }

    wrap.style.transform = 'translateX(-50%)';
    wrap.innerHTML = `<span class="em">${escapeHtml(emoji)}</span><span class="em-name">${escapeHtml(name)}</span>`;
    layer.appendChild(wrap);
    setTimeout(() => wrap.remove(), 3100);
}

function renderLobby(state) {
    onlineState = state;
    onlineRoomCode = state.code;
    const isHost = socket && state.hostId === socket.id;
    const isTvHost = isTvHostView(state);
    const isTvRemote = isTvRemoteView(state);

    const lobbyCard = document.getElementById('screen-lobby');
    if (lobbyCard) lobbyCard.classList.toggle('tv-host-lobby', isTvHost);

    document.getElementById('lobby-code').innerText = state.code;
    document.getElementById('lobby-player-count').innerText = state.players.length;
    const typeLbl = document.getElementById('lobby-type-label');
    if (typeLbl) {
        if (state.tvMode) {
            typeLbl.innerText = isTvHost
                ? '📺 Ekran TV (Główny) — znajomi skanują kod QR telefonami'
                : '📱 Pilot połączony z Ekranem TV';
        } else if (state.isPublic) {
            typeLbl.innerText = state.hasPassword
                ? '🌍 Otwarty pokój • 🔒 Z hasłem'
                : '🌍 Otwarty pokój (widoczny dla wszystkich)';
        } else {
            typeLbl.innerText = '🔒 Prywatny pokój (tylko na kod / QR)';
        }
    }

    const joinUrl = getShareableJoinUrl(state.code);
    const qrImg = document.getElementById('lobby-qr-img');
    const urlLabel = document.getElementById('lobby-join-url');
    if (qrImg) qrImg.src = `/api/qr/${encodeURIComponent(state.code)}`;
    if (urlLabel) urlLabel.innerText = joinUrl.replace(/^https?:\/\//, '');

    const list = document.getElementById('lobby-players');
    list.innerHTML = '';
    state.players.forEach(p => {
        const chip = document.createElement('div');
        chip.className = 'lobby-player-chip' + (p.isHost ? ' host' : '');
        const label = document.createElement('span');
        label.innerText = `${p.isHost ? '👑 ' : ''}${p.avatar || '🥂'} ${p.name}`;
        chip.appendChild(label);
        if (isHost && p.id !== socket.id) {
            const kick = document.createElement('button');
            kick.type = 'button';
            kick.className = 'kick-btn';
            kick.innerText = '×';
            kick.title = `Usuń gracza ${p.name}`;
            kick.onclick = () => socket.emit('kickPlayer', p.id);
            chip.appendChild(kick);
        }
        list.appendChild(chip);
    });

    const fmtSel = document.getElementById('online-format');
    const catSel = document.getElementById('online-category');
    const qSel = document.getElementById('online-qcount');
    const tSel = document.getElementById('online-time');
    if (fmtSel) {
        fmtSel.value = state.settings.format || 'abcd';
        fmtSel.disabled = !isHost;
    }
    populateCategories();
    catSel.value = state.settings.category;
    qSel.value = String(state.settings.qCount);
    tSel.value = String(state.settings.timePerQ);
    catSel.disabled = !isHost;
    qSel.disabled = !isHost;
    tSel.disabled = !isHost;

    const startBtn = document.getElementById('btn-host-start');
    startBtn.classList.toggle('hidden', !isHost);
    startBtn.disabled = isTvHost && state.players.length === 0;
    document.getElementById('lobby-wait-msg').innerText = isTvHost
        ? (state.players.length === 0
            ? '📱 Zeskanuj kod QR telefonem lub wpisz kod pokoju, aby dołączyć jako pilot (min. 1 gracz).'
            : `Gotowe! Połączonych pilotów: ${state.players.length}. Możesz zaczynać!`)
        : (isHost
            ? (state.players.length < 2 ? 'Możesz zaprosić znajomych albo wystartować solo dla testu.' : 'Wszyscy gotowi? Zaczynajcie!')
            : (isTvRemote ? 'Czekaj, aż gospodarz uruchomi grę na Ekranie TV…' : 'Czekaj, aż gospodarz rozpocznie grę…'));
}

function renderOnlineScoreboard(state) {
    const sb = document.getElementById('scoreboard');
    sb.innerHTML = '';
    const sorted = [...state.players].sort((a, b) => b.score - a.score);
    sorted.forEach(pl => {
        const chip = document.createElement('div');
        chip.className = 'score-chip'
            + (pl.id === socket?.id ? ' active' : '')
            + (pl.answered ? ' answered' : '');
        const check = pl.answered ? ' ✓' : (pl.connected === false ? ' 📡' : '');
        const streakHtml = pl.streak >= 2 ? `<div class="sc-streak">🔥 x${pl.streak}</div>` : '';
        chip.innerHTML = `
            <div class="sc-name">${escapeHtml(pl.avatar || '🥂')} ${escapeHtml(pl.name)}${check}</div>
            <span class="sc-val">${pl.score}</span>
            ${streakHtml}
        `;
        sb.appendChild(chip);
    });
}

function applyQuestionStart(data, opts = {}) {
    cancelPregameCountdown();
    clearSyncWatchdog();
    const alreadyAnswered = Boolean(opts.alreadyAnswered);
    const prevChoice = (opts.prevChoice !== undefined && opts.prevChoice !== null) ? opts.prevChoice : null;

    const isTvHost = isTvHostView(data.state);
    const isTvRemote = isTvRemoteView(data.state);
    const quizCard = document.getElementById('screen-quiz');
    if (quizCard) {
        quizCard.classList.toggle('tv-host-mode', isTvHost);
        quizCard.classList.toggle('tv-remote-mode', isTvRemote);
    }

    const tvPill = document.getElementById('tv-answered-pill');
    const tvWait = document.getElementById('tv-remote-wait');
    const llBar = document.getElementById('lifelines-bar');
    if (llBar) llBar.classList.toggle('hidden', isTvHost);
    if (tvWait) tvWait.classList.toggle('hidden', !(isTvRemote && alreadyAnswered));
    if (tvPill) {
        if (isTvHost) {
            const connected = data.state.players.filter(p => p.connected !== false);
            const answeredCnt = connected.filter(p => p.answered).length;
            tvPill.innerText = `Odpowiedziało: ${answeredCnt} / ${connected.length} graczy`;
            tvPill.classList.remove('hidden');
        } else {
            tvPill.classList.add('hidden');
        }
    }

    answeredLocked = isTvHost ? true : alreadyAnswered;
    onlineQuestionIndex = data.index;
    onlineState = data.state;
    document.getElementById('reactions-bar').classList.toggle('hidden', isTvHost);
    document.getElementById('btn-extra-time').classList.add('hidden');
    showScreen('screen-quiz');
    renderOnlineScoreboard(data.state);
    renderQuestionStepper(data.index, data.total);
    setFinalRoundUI(!!data.isFinalRound);

    const catInfo = KATEGORIE[data.category] || KATEGORIE.all;
    document.getElementById('q-category').innerText = `${catInfo.ikona} ${catInfo.nazwa}`;
    document.getElementById('q-progress').innerText = `Pytanie ${data.index + 1} / ${data.total}`;
    document.getElementById('turn-indicator').innerText = isTvHost
        ? '📺 PATRZ NA EKRAN I ODPOWIADAJ NA TELEFONIE!'
        : (isTvRemote ? '📱 TWÓJ PILOT — WYBIERZ ODPOWIEDŹ!' : 'WSZYSCY ODPOWIADAJĄ JEDNOCZEŚNIE!');
    document.getElementById('question').innerText = isTvRemote ? '' : data.q;

    const fb = document.getElementById('feedback-banner');
    if (isTvHost) {
        fb.innerText = '';
        fb.className = '';
    } else if (alreadyAnswered) {
        fb.className = 'feedback-wait';
        fb.innerText = isTvRemote ? 'Czekamy na wyniki na ekranie TV…' : 'Czekamy na pozostałych graczy…';
    } else {
        fb.innerText = '';
        fb.className = '';
    }

    const isPf = data.format === 'pf';
    document.getElementById('btn-5050').classList.toggle('hidden', isPf || isTvHost);
    document.getElementById('btn-5050').disabled = onlineUsed5050 || isPf || alreadyAnswered || isTvHost;

    renderOptions(data.o, (idx) => {
        if (answeredLocked || isTvHost) return;
        answeredLocked = true;
        const btns = document.querySelectorAll('#options .opt-btn');
        btns.forEach((b, i) => {
            b.disabled = true;
            if (i === idx) b.classList.add('selected');
        });
        document.getElementById('btn-5050').disabled = true;
        if (isTvRemote && tvWait) tvWait.classList.remove('hidden');
        document.getElementById('feedback-banner').className = 'feedback-wait';
        document.getElementById('feedback-banner').innerText = isTvRemote
            ? 'Czekamy na wyniki na ekranie TV…'
            : 'Czekamy na pozostałych graczy…';
        sfx.click();
        socket.emit('submitAnswer', { choice: idx, index: onlineQuestionIndex });
    }, data.format || 'abcd');

    // W trybie pilota chowamy treść odpowiedzi na telefonie (są na TV) i zostawiamy duże kolorowe przyciski A/B/C/D!
    if (isTvRemote) {
        const btns = document.querySelectorAll('#options .opt-btn');
        btns.forEach((b, i) => {
            b.setAttribute('data-remote-idx', String(i));
            if (isPf) {
                b.innerHTML = `<span class="opt-text" style="font-size:1.35rem;font-weight:800;letter-spacing:1px;">${i === 0 ? '✓ PRAWDA' : '✕ FAŁSZ'}</span>`;
            } else {
                const letter = ['A', 'B', 'C', 'D'][i] || '?';
                b.innerHTML = `<span class="remote-big-letter">${letter}</span>`;
            }
        });
    }

    if (isTvHost) {
        document.querySelectorAll('#options .opt-btn').forEach(b => {
            b.disabled = true;
            b.classList.add('tv-showcase-opt');
        });
    } else if (alreadyAnswered) {
        const btns = document.querySelectorAll('#options .opt-btn');
        btns.forEach((b, i) => {
            b.disabled = true;
            if (prevChoice !== null && i === prevChoice) b.classList.add('selected');
        });
    }

    const endsAtClient = data.endsAt
        ? (data.endsAt + (data.serverNow ? (Date.now() - data.serverNow) : onlineClockOffsetMs))
        : (Date.now() + data.timePerQ * 1000);
    scheduleSyncWatchdog(endsAtClient);

    startTimer(data.timePerQ, () => {
        if (!answeredLocked && !isTvHost) {
            answeredLocked = true;
            document.querySelectorAll('#options .opt-btn').forEach(b => { b.disabled = true; });
            document.getElementById('btn-5050').disabled = true;
            socket.emit('submitAnswer', { choice: -1, index: onlineQuestionIndex });
        }
    }, data.endsAt || null, data.serverNow || null);
}

function applyRoundReveal(data, isResync = false) {
    clearInterval(timerInterval);
    clearSyncWatchdog();
    cancelPregameCountdown();
    answeredLocked = true;
    onlineState = data.state;
    renderOnlineScoreboard(data.state);

    const btns = document.querySelectorAll('#options .opt-btn');
    btns.forEach(b => { b.disabled = true; });
    if (btns[data.correctIndex]) btns[data.correctIndex].classList.add('correct');

    // Pokaż przy każdej odpowiedzi, kto co zaznaczył (już po ujawnieniu poprawnej odpowiedzi!)
    const noAnswerPlayers = [];
    data.results.forEach(r => {
        if (r.choice >= 0 && btns[r.choice]) {
            let votersWrap = btns[r.choice].querySelector('.opt-voters');
            if (!votersWrap) {
                votersWrap = document.createElement('div');
                votersWrap.className = 'opt-voters';
                btns[r.choice].appendChild(votersWrap);
            }
            const chip = document.createElement('span');
            chip.className = 'voter-chip ' + (r.correct ? 'ok' : 'bad');
            const timeStr = (typeof r.elapsedSec === 'number') ? ` • ${r.elapsedSec.toFixed(1)}s` : '';
            chip.innerText = `${r.avatar || '🥂'} ${r.name}${timeStr}`;
            votersWrap.appendChild(chip);
        } else {
            noAnswerPlayers.push(`${r.avatar || '🥂'} ${r.name}`);
        }
    });

    const isTvHost = isTvHostView(data.state);
    const isTvRemote = isTvRemoteView(data.state);
    const tvWait = document.getElementById('tv-remote-wait');
    if (tvWait) tvWait.classList.add('hidden');
    const tvPill = document.getElementById('tv-answered-pill');
    if (tvPill) tvPill.classList.add('hidden');

    const me = data.results.find(r => r.id === socket.id);
    const fb = document.getElementById('feedback-banner');
    if (isTvHost) {
        const okCount = data.results.filter(r => r.correct).length;
        const multTag = data.multiplier === 2 ? ' • FINAŁ ×2!' : '';
        fb.className = okCount > 0 ? 'feedback-ok' : 'feedback-bad';
        fb.innerText = `📊 Poprawnie odpowiedziało: ${okCount} / ${data.results.length} graczy${multTag}`;
        if (noAnswerPlayers.length > 0) {
            fb.innerText += `  •  ⏱️ Bez odpowiedzi: ${noAnswerPlayers.join(', ')}`;
        }
        if (!isResync) {
            if (okCount > 0) { sfx.correct(); launchBurst(data.multiplier === 2 ? 3 : 2); }
            else sfx.wrong();
        }
    } else if (me) {
        if (me.choice >= 0 && me.choice !== data.correctIndex && btns[me.choice]) {
            btns[me.choice].classList.add('wrong');
        }
        if (me.correct) {
            fb.className = 'feedback-ok';
            const multTag = data.multiplier === 2 ? ' • FINAŁ ×2!' : '';
            fb.innerText = `✅ Brawo! +${me.pointsEarned} pkt${multTag}`;
            if (!isResync) {
                showPointsPopup(data.multiplier === 2 ? `+${me.pointsEarned} ×2! 🔥` : `+${me.pointsEarned} pkt`);
                sfx.correct();
                launchBurst(data.multiplier === 2 ? 3 : 1);
            }
        } else {
            fb.className = 'feedback-bad';
            fb.innerText = me.choice === -1 ? '⏱️ Koniec czasu!' : '❌ Błędna odpowiedź!';
            if (!isResync) sfx.wrong();
        }
        if (!isTvRemote && noAnswerPlayers.length > 0) {
            fb.innerText += `  •  ⏱️ Bez odpowiedzi: ${noAnswerPlayers.join(', ')}`;
        }
    }
}

// Po powrocie z innej karty / odblokowaniu telefonu od razu zsynchronizuj stan gry lub listę pokojów!
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && socket && socket.connected) {
        if (mode === 'online' && onlineRoomCode) {
            socket.emit('syncRoom');
        } else {
            socket.emit('getPublicRooms');
        }
    }
});

if (socket) {
    socket.on('disconnect', () => {
        if (onlineRoomCode) {
            wasDisconnected = true;
            showToast('⚠️ Utracono połączenie — ponowne łączenie…');
        }
    });

    socket.on('connect', () => {
        socket.emit('getPublicRooms');
        const rejoinCode = onlineRoomCode || getSavedRoomCode();
        if (rejoinCode) {
            socket.emit('rejoinRoom', { code: rejoinCode, playerToken: PLAYER_TOKEN }, (res) => {
                if (res && res.ok) {
                    setOnlineRoomCode(res.code);
                    mode = 'online';
                    if (wasDisconnected) {
                        showToast('✅ Połączono ponownie!');
                        wasDisconnected = false;
                    } else if (!hasConnectedOnce) {
                        showToast('✅ Wróciłeś do aktywnej gry!');
                    }
                } else {
                    setOnlineRoomCode(null);
                    if (hasConnectedOnce && onlineRoomCode) {
                        onlineState = null;
                        clearInterval(timerInterval);
                        clearSyncWatchdog();
                        showToast('Pokój został już zamknięty — wróciłeś do menu.');
                        showScreen('screen-start');
                    }
                }
            });
        }
        hasConnectedOnce = true;
    });

    socket.on('roomSync', (sync) => {
        if (!sync || !sync.ok) return;
        onlineState = sync.state;
        onlineUsed5050 = Boolean(sync.myUsed5050);

        if (sync.status === 'lobby') {
            cancelPregameCountdown();
            clearInterval(timerInterval);
            clearSyncWatchdog();
            gameEnded = false;
            renderLobby(sync.state);
            showScreen('screen-lobby');
        } else if (sync.status === 'countdown') {
            document.getElementById('reactions-bar').classList.remove('hidden');
            document.getElementById('btn-extra-time').classList.add('hidden');
            showScreen('screen-quiz');
            renderOnlineScoreboard(sync.state);
            document.getElementById('question').innerText = 'Przygotujcie się…';
            document.getElementById('options').innerHTML = '';
        } else if (sync.status === 'playing' && sync.question) {
            applyQuestionStart(sync.question, {
                alreadyAnswered: sync.myAnswered,
                prevChoice: sync.myChoice
            });
        } else if (sync.status === 'reveal' && sync.question && sync.reveal) {
            applyQuestionStart(sync.question, {
                alreadyAnswered: true,
                prevChoice: sync.myChoice
            });
            applyRoundReveal(sync.reveal, true);
        } else if (sync.status === 'ended' && sync.end) {
            clearInterval(timerInterval);
            clearSyncWatchdog();
            gameEnded = true;
            const isHost = sync.state.hostId === socket.id;
            renderEndScreen(sync.end.ranking, sync.end.totalQuestions, sync.end.reason, isHost, sync.end.challenge || null);
        }
    });

    socket.on('roomState', (state) => {
        onlineState = state;
        if (state.status === 'lobby') {
            renderLobby(state);
        } else if (state.status === 'playing' || state.status === 'reveal') {
            renderOnlineScoreboard(state);
            updateQuizBackButton();
            if (state.status === 'playing') {
                const connected = state.players.filter(p => p.connected !== false);
                const answeredCnt = connected.filter(p => p.answered).length;
                if (isTvHostView(state)) {
                    const pill = document.getElementById('tv-answered-pill');
                    if (pill) pill.innerText = `Odpowiedziało: ${answeredCnt} / ${connected.length} graczy`;
                } else if (answeredLocked) {
                    document.getElementById('feedback-banner').innerText =
                        `Odpowiedziało ${answeredCnt} / ${connected.length} graczy…`;
                }
            }
        }
    });

    socket.on('kickedFromRoom', (msg) => {
        cancelPregameCountdown();
        clearSyncWatchdog();
        clearInterval(timerInterval);
        clearTvModeUI();
        setOnlineRoomCode(null);
        onlineState = null;
        gameEnded = false;
        showScreen('screen-start');
        showToast(msg || 'Zostałeś usunięty z pokoju.');
        if (socket.connected) socket.emit('getPublicRooms');
    });

    socket.on('publicRoomsUpdate', (list) => {
        renderPublicRooms(list);
    });

    socket.on('gameStarted', (data) => {
        gameEnded = false;
        onlineUsed5050 = false;
        currentOnlineChallenge = null;
        mode = 'online';
        document.getElementById('reactions-bar').classList.remove('hidden');
        document.getElementById('btn-extra-time').classList.add('hidden');
        showScreen('screen-quiz');
        renderOnlineScoreboard(data.state);
        document.getElementById('question').innerText = 'Przygotujcie się…';
        document.getElementById('options').innerHTML = '';
        runPregameCountdown();
    });

    socket.on('challengeUpdated', (ch) => {
        if (mode === 'online' && ch) {
            renderChallengeUI(ch);
            showToast('Zwycięzca zmienił wyzwanie! 🎲');
        }
    });

    socket.on('questionStart', (data) => {
        applyQuestionStart(data);
    });

    socket.on('playerAnswered', (info) => {
        if (onlineState) {
            const p = onlineState.players.find(pl => pl.id === info.playerId);
            if (p) p.answered = true;
            renderOnlineScoreboard(onlineState);
        }
        if (isTvHostView(onlineState)) {
            const pill = document.getElementById('tv-answered-pill');
            if (pill) pill.innerText = `Odpowiedziało: ${info.answeredCount} / ${info.totalPlayers} graczy`;
        } else if (answeredLocked) {
            document.getElementById('feedback-banner').innerText =
                `Odpowiedziało ${info.answeredCount} / ${info.totalPlayers} graczy…`;
        }
    });

    socket.on('roundReveal', (data) => {
        applyRoundReveal(data, false);
    });

    socket.on('gameEnded', (data) => {
        clearInterval(timerInterval);
        clearSyncWatchdog();
        clearTvModeUI();
        gameEnded = true;
        onlineState = data.state;
        sfx.fanfare();
        launchBurst(5);
        const isHost = data.state.hostId === socket.id;
        renderEndScreen(data.ranking, data.totalQuestions, data.reason, isHost, data.challenge || null);
    });

    socket.on('backToLobby', (state) => {
        cancelPregameCountdown();
        clearSyncWatchdog();
        clearInterval(timerInterval);
        closeLeaveModal();
        gameEnded = false;
        renderLobby(state);
        showScreen('screen-lobby');
    });

    socket.on('reaction', (data) => {
        spawnFloatingEmoji(data.emoji, data.name);
    });

    socket.on('customQuestionsUpdated', (list) => {
        if (Array.isArray(list)) {
            customQuestions = list;
            populateCategories();
            if (!document.getElementById('custom-editor-modal').classList.contains('hidden')) {
                renderCustomQuestionsList();
            }
        }
    });

    socket.on('hallOfFameUpdated', (list) => {
        if (Array.isArray(list)) {
            hallOfFame = list;
            if (!document.getElementById('hof-modal').classList.contains('hidden')) {
                renderHallOfFame();
            }
        }
    });

    socket.on('toast', (msg) => showToast(msg));
}

// --- EKRAN KOŃCOWY / PODIUM ---
function renderEndScreen(ranking, totalQuestions, reason, canRematch, syncedChallenge = null) {
    cancelPregameCountdown();
    showScreen('screen-end');
    const medals = ['🥇', '🥈', '🥉'];
    const top = ranking[0];
    const isTie = ranking.length >= 2 && ranking[0].score === ranking[1].score;
    document.getElementById('winner-name').innerText = isTie
        ? 'REMIS NA SZCZYCIE! 🥂'
        : (top ? `🏆 ${top.name}` : 'Koniec gry!');
    document.getElementById('end-reason').innerText = reason || '';

    const stage = document.getElementById('podium-stage');
    if (stage) {
        stage.innerHTML = '';
        const top3 = ranking.slice(0, 3);
        const order = top3.length === 1
            ? [{ p: top3[0], place: 1 }]
            : (top3.length === 2
                ? [{ p: top3[1], place: 2 }, { p: top3[0], place: 1 }]
                : [{ p: top3[1], place: 2 }, { p: top3[0], place: 1 }, { p: top3[2], place: 3 }]);
        order.forEach(({ p, place }) => {
            const col = document.createElement('div');
            col.className = `pod-col place-${place}`;
            col.innerHTML = `
                <div class="pod-avatar-wrap">${place === 1 ? '<span class="pod-crown">👑</span>' : ''}${escapeHtml(p.avatar || '🥂')}</div>
                <div class="pod-player-name">${escapeHtml(p.name)}</div>
                <div class="pod-player-pts">${p.score}</div>
                <div class="pod-block">
                    <div class="pod-rank-num">${place}</div>
                    <div class="pod-block-sub">${p.correctCount}/${totalQuestions} (${p.accuracy}%)</div>
                </div>
            `;
            stage.appendChild(col);
        });
    }

    const list = document.getElementById('podium-list');
    list.innerHTML = '';
    ranking.slice(3).forEach((p, idx) => {
        const realRank = idx + 4;
        const row = document.createElement('div');
        row.className = `podium-row rank-${realRank}`;
        row.innerHTML = `
            <div class="pod-medal">#${realRank}</div>
            <div>
                <div class="pod-name">${escapeHtml(p.avatar || '🥂')} ${escapeHtml(p.name)}</div>
                <div class="pod-stats">Poprawne: ${p.correctCount}/${totalQuestions} (${p.accuracy}%) • Max seria: ${p.maxStreak} 🔥</div>
            </div>
            <div class="pod-score">${p.score}</div>
        `;
        list.appendChild(row);
    });

    const rematchBtn = document.getElementById('btn-rematch');
    if (mode === 'online') {
        rematchBtn.classList.toggle('hidden', !canRematch);
        rematchBtn.innerText = 'Wróć do lobby (Rewanż)';
    } else {
        rematchBtn.classList.remove('hidden');
        rematchBtn.innerText = 'Rewanż 🥂';
    }

    // Wyzwanie sylwestrowe (online: zsynchronizowane z serwera, solo online: ukryte, lokalnie: losowe) + salwa konfetti!
    lastPlacePlayerName = (ranking.length >= 2) ? ranking[ranking.length - 1].name : '';
    if (mode === 'online') {
        renderChallengeUI(syncedChallenge);
    } else {
        currentOnlineChallenge = null;
        rollPartyChallenge();
    }
    fwArray.push(new Firework(canvas.width * 0.25, canvas.height * 0.22, 'confetti'));
    fwArray.push(new Firework(canvas.width * 0.75, canvas.height * 0.22, 'confetti'));
}

function rematch() {
    gameEnded = false;
    if (mode === 'local') {
        startLocalGame();
    } else if (socket) {
        socket.emit('playAgain');
    }
}

function backToMenu() {
    cancelPregameCountdown();
    clearSyncWatchdog();
    clearInterval(timerInterval);
    clearTimeout(localNextTimer);
    localNextTimer = null;
    setFinalRoundUI(false);
    clearTvModeUI();
    gameEnded = false;
    if (mode === 'online' && socket) {
        socket.emit('leaveRoom');
        setOnlineRoomCode(null);
        onlineState = null;
        if (socket.connected) socket.emit('getPublicRooms');
    }
    showScreen('screen-start');
}

// --- INICJALIZACJA ---
(function init() {
    updateMuteUI();
    initGoldDust();
    populateCategories();
    renderAvatarPicker();
    renderLocalPlayersInputs();

    const savedVol = localStorage.getItem('gg2027_music_vol');
    const slider = document.getElementById('music-volume');
    if (slider && savedVol !== null) slider.value = savedVol;

    const savedName = localStorage.getItem('gg2027_name');
    if (savedName) {
        document.getElementById('online-name').value = savedName;
    }

    fetch('/api/info').then(r => r.json()).then(info => {
        serverInfo = info;
    }).catch(() => {});

    fetch('/api/custom-questions').then(r => r.json()).then(list => {
        if (Array.isArray(list)) {
            customQuestions = list;
            populateCategories();
        }
    }).catch(() => {});

    fetch('/api/hall-of-fame').then(r => r.json()).then(list => {
        if (Array.isArray(list)) hallOfFame = list;
    }).catch(() => {});

    // Zlicz jedną wizytę na sesję (z pominięciem właściciela/admina)
    try {
        if (!isIgnoringStats() && sessionStorage.getItem('gg2027_visit_sent') !== '1') {
            sessionStorage.setItem('gg2027_visit_sent', '1');
            trackStat('visit', { visitorId: getOrCreateVisitorId() });
        }
    } catch (e) {}

    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
        switchTab('online');
        document.getElementById('join-code-input').value = roomParam.toUpperCase().slice(0, 4);
    }
    onOnlineInput();
})();
