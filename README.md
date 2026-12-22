# ✨ Golden Gatsby Quiz 2027

Sylwestrowy quiz imprezowy na przeglądarkę (komputer, TV i telefon) z trybem lokalnym, pokojami na kod QR, kolejką online bez kodu, własnymi pytaniami, Hall of Fame, muzyką stereo i pokazem fajerwerków.

## 🚀 Uruchomienie na swoim komputerze (i Wi-Fi na imprezie)

```bash
npm install
npm start
```

W konsoli pojawią się dwa adresy:
- **Komputer:** `http://localhost:3000`
- **Telefony w tej samej sieci Wi-Fi:** `http://<TWOJE_IP>:3000`

W lobby online generuje się **kod QR** działający w 100% offline na lokalnym Wi-Fi — znajomi skanują go telefonem i od razu wchodzą do pokoju.

## 🌍 Wystawienie gry przez internet (dla znajomych spoza Twojego Wi-Fi)

### Opcja A — Darmowy hosting na Render (2 minuty)
1. Wrzuć ten folder do repozytorium na GitHub.
2. Wejdź na [render.com](https://render.com) → **New → Blueprint** (lub **Web Service**).
3. Wybierz repozytorium — plik `render.yaml` automatycznie ustawi build (`npm install`) i start (`npm start`).
4. Po uruchomieniu dostaniesz publiczny link `https://...onrender.com` z pełną obsługą Socket.IO.

### Opcja B — Railway
1. Wrzuć projekt na GitHub.
2. Na [railway.app](https://railway.app) wybierz **New Project → Deploy from GitHub**.
3. Plik `Procfile` (`web: node server.js`) automatycznie wystartuje serwer.

### Opcja C — Szybki tunel z własnego komputera (bez wrzucania na GitHub)
Jeśli masz zainstalowane `cloudflared` (Cloudflare Tunnel):
```bash
cloudflared tunnel --url http://localhost:3000
```
Dostaniesz chwilowy publiczny link `https://....trycloudflare.com`, który od razu przekazuje graczy do Twojego uruchomionego serwera.

## 🎮 Funkcje
- **Tryb lokalny (2–6 graczy)** i **online (2–8 graczy)** — prywatny pokój z kodem QR albo **kolejka online bez kodu**.
- **2 formaty gry:** Klasyczny Quiz (`A/B/C/D`) oraz szybki tryb **Prawda czy Fałsz (10s)**.
- **135 pytań ABCD** w 6 kategoriach + **30 pytań Prawda/Fałsz** + **edytor własnych pytań „O nas / Nasz 2026”** (`custom_questions.json`).
- **Runda Finałowa ×2 punkty**, premie za szybkość i serię, koła ratunkowe (`50/50`, `+10s`), **20 awatarów postaci** i reakcje emoji.
- **Hall of Fame** (`hall_of_fame.json`) — Top 10 wyników wieczoru zapisywanych na serwerze.
- **Losowe wyzwanie sylwestrowe** na ekranie podium.
- **Muzyka stereo** (osobna dla lobby i rozgrywki + suwak głośności), efekty SFX i **odliczanie o północy 10 → 0**.
- **Pokaz fajerwerków** — 10 kształtów, 7 stref wybuchów, talia bez powtórzeń, zmienne tempo, długie smugi, crackling i basowe „bum”.
