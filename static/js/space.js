/* =====================================================================
   SPACOCK INVADERS · Entrenador de Misión para Astronautas Junior
   ZTARSNOVA · NASA Space Apps · "Build a Junior Astronaut Mission Trainer"
   ---------------------------------------------------------------------
   Tripulación:  Gigi  → COMBATE   (pilotea, esquiva, dispara)
                 Ceece → DETECCIÓN (lee radar y datos NASA, avisa rutas)
                 Uki   → RECURSOS  (reparte energía solar y oxígeno)
   El jugador maneja una sección; las otras dos las maneja la IA.
   ===================================================================== */
(() => {
    'use strict';

    /* ------------------------------------------------------------------
       Utilidades
       ------------------------------------------------------------------ */
    const $ = s => document.querySelector(s);
    const $$ = s => Array.from(document.querySelectorAll(s));
    const rand = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
    const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const mmss = s => { s = Math.max(0, Math.ceil(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

    const LANES = ['LEFT', 'MID', 'RIGHT'];
    const LANE_FULL = ['LEFT', 'MIDDLE', 'RIGHT'];
    const SECS = ['gigi', 'ceece', 'uki'];

    /* ------------------------------------------------------------------
       Rutas (mapa). 1 segundo de juego ≈ 1 hora de misión.
       Dosis base por "hora": ISS ~0,2–0,5 mSv/día (NASA) → ~0,02 mSv/h.
       Fuera de la magnetosfera la dosis es 2–3 veces mayor que en la ISS.
       ------------------------------------------------------------------ */
    const ROUTES = {
        tierra: {
            id: 'tierra', name: 'Earth Orbit', short: 'Test flight', icon: '🌍', toName: 'Earth orbit',
            from: '🌍 Launch', to: '🌍 Orbit', dur: 180, delay: 0, delayTxt: 'almost 0 s',
            baseDose: 0.01, flareMul: 0.35, sciMul: 1, flares: 2, shower: [24, 32],
            radLvl: 'LOW', radWhy: 'Earth\'s magnetic field (the magnetosphere) pushes away most of the radiation.'
        },
        estacion: {
            id: 'estacion', name: 'Space Station', short: 'Dock with the station', icon: '🛰', toName: 'the Space Station',
            from: '🌍 Earth', to: '🛰 Station', dur: 300, delay: 0.25, delayTxt: '~0.25 s (via satellites)',
            baseDose: 0.02, flareMul: 0.6, sciMul: 1.5, flares: 3, shower: [21, 29],
            radLvl: 'MEDIUM', radWhy: 'Still inside the magnetosphere, but higher up. On the real ISS, astronauts get ~0.2–0.5 mSv per day.'
        },
        luna: {
            id: 'luna', name: 'The Moon', short: 'Lunar trip', icon: '🌕', toName: 'the Moon',
            from: '🌍 Earth', to: '🌕 Moon', dur: 420, delay: 1.3, delayTxt: '1.3 s one way (384,400 km)',
            baseDose: 0.06, flareMul: 1.6, sciMul: 2.5, flares: 4, shower: [18, 26],
            radLvl: 'HIGH', radWhy: 'Outside the magnetosphere there is no natural shield: radiation is 2–3 times higher than on the ISS.'
        }
    };

    const SEC = {
        gigi: { name: 'Gigi', role: 'COMBAT', img: './static/images/Gigi.png' },
        ceece: { name: 'Ceece', role: 'DETECTION', img: './static/images/Ceece.png' },
        uki: { name: 'Uki', role: 'RESOURCES', img: './static/images/Uki.png' }
    };

    const SYS = [
        { id: 'vital', ico: '🫁', name: 'Life support', eff: p => `+${fmt1(p * CFG.vitalPer)} O₂/s to tank` },
        { id: 'shield', ico: '🛡', name: 'Shields', eff: p => `−${Math.round(Math.min(0.9, p * CFG.shieldPer) * 100)}% radiation` },
        { id: 'comms', ico: '📡', name: 'Comms', eff: p => p === 0 ? 'no alerts from Earth!' : `−${Math.round(Math.min(1, p * CFG.commsPer) * 100)}% dropouts` },
        { id: 'science', ico: '🔬', name: 'Science', eff: p => `+${fmt1(p * CFG.sciPer * (G ? G.R.sciMul : 1))} pts/s` }
    ];

    const CFG = {
        budget: 10, o2Drain: 0.3, enDrain: { gigi: 0.18, ceece: 0.22, uki: 0.22 },
        shotCost: 0.8, packet: 25, battPerFree: 0.6, vitalPer: 0.1, sciPer: 0.5,
        shieldPer: 0.09, commsPer: 0.12, blackout: 30, linkLoss: 30, doseLimit: 150,
        autopilotCost: 0.5, relayCost: 3, hull: 6, delegWindow: 6
    };

    /* ------------------------------------------------------------------
       Estado global
       ------------------------------------------------------------------ */
    let G = null;
    let audio = null;
    let soundOn = true;
    let chosenRoute = 'luna';
    let mapHL = 'luna';
    let lastRole = 'gigi';
    let dataReady = null;   // promesa de SpaceData.init
    const bootLines = [];

    const IMG = {};
    SECS.forEach(k => { IMG[k] = new Image(); IMG[k].src = SEC[k].img; });

    /* ------------------------------------------------------------------
       Escalado de la ventana del juego (1200x720 → ancho disponible)
       ------------------------------------------------------------------ */
    const stage = $('#spStage');
    const game = $('#game');
    function fit() {
        const w = stage.clientWidth;
        const maxH = Math.max(320, window.innerHeight - 60);
        const scale = Math.min(w / 1200, maxH / 720);
        game.style.transform = `scale(${scale})`;
        game.style.left = ((w - 1200 * scale) / 2) + 'px';
        stage.style.height = (720 * scale) + 'px';
    }
    window.addEventListener('resize', fit);
    if (window.ResizeObserver) new ResizeObserver(fit).observe(stage);
    fit();

    /* ------------------------------------------------------------------
       Sonido (WebAudio, sin archivos)
       ------------------------------------------------------------------ */
    function beep(f = 440, d = 0.08, type = 'square', v = 0.035) {
        if (!soundOn || !audio) return;
        try {
            const o = audio.createOscillator(), g = audio.createGain();
            o.type = type; o.frequency.value = f;
            g.gain.setValueAtTime(v, audio.currentTime);
            g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + d);
            o.connect(g).connect(audio.destination);
            o.start(); o.stop(audio.currentTime + d + 0.02);
        } catch (e) { /* sin audio */ }
    }
    const sfx = {
        shot: () => beep(980, 0.05, 'square', 0.02),
        boom: () => { beep(120, 0.25, 'sawtooth', 0.06); beep(70, 0.35, 'triangle', 0.06); },
        alarm: () => { beep(880, 0.12, 'sawtooth', 0.05); setTimeout(() => beep(660, 0.12, 'sawtooth', 0.05), 140); },
        ok: () => { beep(660, 0.06); setTimeout(() => beep(990, 0.08), 70); },
        err: () => beep(160, 0.15, 'square', 0.04),
        tick: () => beep(1400, 0.02, 'square', 0.02),
        msg: () => beep(1200, 0.05, 'sine', 0.04)
    };

    /* ------------------------------------------------------------------
       Pantallas
       ------------------------------------------------------------------ */
    function show(id) {
        $$('.scr').forEach(s => s.classList.toggle('active', s.id === id));
    }

    /* ---------- 0. Encendido (como encender un monitor viejo) ---------- */
    dataReady = SpaceData.init(line => bootLines.push(line));

    $('#powerBtn').addEventListener('click', async () => {
        try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; }
        beep(90, 0.4, 'sine', 0.08);
        $('#powerLed').classList.add('on');
        stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
        $('#monitorLed').classList.add('on');
        await wait(350);
        $('#bootOff').classList.add('hidden');
        $('#bootOn').classList.remove('hidden');
        const out = $('#bootLog');
        const type = async (txt, ms = 26) => {
            for (const ch of txt) { out.textContent += ch; if (ch !== ' ') await wait(ms / 3); }
            out.textContent += '\n';
        };
        await wait(700);
        await type('ZTARS·TRON  BIOS v20.26   (c) ZTARSNOVA');
        await type('Memory ........... 640K OK');
        await type('Crew ............. CEECE · GIGI · UKI  OK');
        await type('UPLINK › api.nasa.gov  (DONKI + NeoWs) …');
        let shown = 0;
        const flush = async () => { while (shown < bootLines.length) await type('  ' + bootLines[shown++]); };
        let done = false;
        dataReady.then(() => { done = true; });
        const t0 = performance.now();
        while (!done && performance.now() - t0 < 16000) { await flush(); await wait(120); }
        await flush();
        await type('Loading SPACOCK INVADERS ………… OK');
        await wait(500);
        sfx.ok();
        show('scrTitle');
        updateTitleData();
    });

    function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

    function srcTxt(src) { return src === 'live' ? 'LIVE' : 'ARCHIVE'; }
    function updateTitleData() {
        const s = SpaceData.state;
        $('#titleData').innerHTML =
            `☀ DONKI: <b>${srcTxt(s.flareSource)}</b> · ${s.flares.length} real solar flares &nbsp;|&nbsp; ` +
            `☄ NeoWs: <b>${srcTxt(s.neoSource)}</b> · ${s.neos.length} real asteroids`;
    }

    /* ---------- 1. Título ---------- */
    $('#btnStart').addEventListener('click', () => { sfx.ok(); show('scrMap'); buildMap(); });

    /* ---------- 2. Mapa de rutas ---------- */
    function buildMap() {
        const wrap = $('#routeCards');
        wrap.innerHTML = '';
        Object.values(ROUTES).forEach(R => {
            const b = document.createElement('button');
            b.className = 'route-card';
            b.dataset.route = R.id;
            b.innerHTML = `
                <h4>${R.icon} ${R.name}</h4>
                <div class="rc-time">${R.dur / 60} min</div>
                <ul>
                    <li>☢ Radiation: <span class="lvl">${R.radLvl}</span></li>
                    <li>📡 Message delay: <span class="lvl">${R.delayTxt}</span></li>
                    <li>☀ Solar flares: <span class="lvl">${R.flares}</span> · ☄ meteor showers</li>
                    <li>🔬 Science: <span class="lvl">×${R.sciMul}</span></li>
                </ul>
                <span class="why">${R.radWhy}</span>`;
            b.addEventListener('mouseenter', () => { mapHL = R.id; });
            b.addEventListener('focus', () => { mapHL = R.id; });
            b.addEventListener('click', () => { chosenRoute = R.id; sfx.ok(); show('scrRole'); });
            wrap.appendChild(b);
        });
        const s = SpaceData.state;
        const last = s.flares.slice().sort((a, b) => new Date(b.peakTime) - new Date(a.peakTime))[0];
        const xs = s.flares.filter(f => /^X/i.test(f.classType)).length;
        $('#mapWeather').innerHTML = `
            <span>☀ SPACE WEATHER · NASA DONKI <b>${srcTxt(s.flareSource)}</b></span>
            <span>Latest flare: <b>${last ? last.classType : '—'}</b> · ${last ? SpaceData.fmtDate(last.peakTime) : ''}</span>
            <span>X-class flares in the list: <b>${xs}</b> of ${s.flares.length}</span>
            <span>☄ NeoWs asteroids: <b>${srcTxt(s.neoSource)}</b></span>`;
        mapHL = chosenRoute;
        drawMap(mapHL);
    }

    function drawMap(hl) {
        const c = $('#mapCanvas'), x = c.getContext('2d');
        const W = c.width, H = c.height;
        x.clearRect(0, 0, W, H);
        // estrellas
        x.fillStyle = '#fff';
        for (let i = 0; i < 120; i++) { const sx = (i * 97.3) % W, sy = (i * 53.7) % H; x.globalAlpha = 0.25 + (i % 5) / 8; x.fillRect(sx, sy, 1.5, 1.5); }
        x.globalAlpha = 1;
        const E = { x: 170, y: 120 }, M = { x: 1000, y: 110 };
        // magnetosfera
        const mg = x.createRadialGradient(E.x, E.y, 40, E.x + 40, E.y, 170);
        mg.addColorStop(0, 'rgba(56,160,255,.25)'); mg.addColorStop(1, 'rgba(56,160,255,0)');
        x.fillStyle = mg; x.beginPath(); x.ellipse(E.x + 40, E.y, 175, 105, 0, 0, Math.PI * 2); x.fill();
        x.fillStyle = 'rgba(160,210,255,.8)'; x.font = '13px "Share Tech Mono", monospace';
        x.fillText('magnetosphere (natural shield)', E.x - 20, E.y + 100);
        // rutas
        const line = (id, draw) => {
            x.save();
            x.setLineDash([8, 7]);
            x.lineWidth = id === hl ? 4 : 2;
            x.strokeStyle = id === hl ? '#ffc72c' : 'rgba(255,90,31,.6)';
            x.shadowColor = '#ffc72c'; x.shadowBlur = id === hl ? 14 : 0;
            x.beginPath(); draw(); x.stroke();
            x.restore();
        };
        line('tierra', () => x.ellipse(E.x, E.y, 62, 50, 0, 0, Math.PI * 2));
        line('estacion', () => x.ellipse(E.x, E.y, 92, 78, 0.3, 0, Math.PI * 2));
        line('luna', () => { x.moveTo(E.x + 92, E.y - 30); x.bezierCurveTo(420, -40, 760, -10, M.x - 40, M.y - 10); });
        // Tierra
        const eg = x.createRadialGradient(E.x - 12, E.y - 12, 6, E.x, E.y, 44);
        eg.addColorStop(0, '#7fd3ff'); eg.addColorStop(0.6, '#1a6fd4'); eg.addColorStop(1, '#0a2a66');
        x.fillStyle = eg; x.beginPath(); x.arc(E.x, E.y, 42, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#3fb46a'; x.beginPath(); x.ellipse(E.x - 10, E.y - 6, 14, 10, 0.5, 0, Math.PI * 2); x.ellipse(E.x + 14, E.y + 12, 10, 7, -0.4, 0, Math.PI * 2); x.fill();
        // estación
        const sa = performance.now() / 2000;
        const sxp = E.x + Math.cos(sa) * 92, syp = E.y + Math.sin(sa) * 78;
        x.fillStyle = '#ddd'; x.fillRect(sxp - 10, syp - 2, 20, 4); x.fillStyle = '#4a7fd6'; x.fillRect(sxp - 14, syp - 7, 6, 14); x.fillRect(sxp + 8, syp - 7, 6, 14);
        // Luna
        const mgr = x.createRadialGradient(M.x - 10, M.y - 10, 5, M.x, M.y, 40);
        mgr.addColorStop(0, '#f4f1e6'); mgr.addColorStop(1, '#8b877b');
        x.fillStyle = mgr; x.beginPath(); x.arc(M.x, M.y, 36, 0, Math.PI * 2); x.fill();
        x.fillStyle = 'rgba(0,0,0,.15)'; [[-10, -8, 7], [12, 6, 9], [-4, 14, 5]].forEach(([a, b, r]) => { x.beginPath(); x.arc(M.x + a, M.y + b, r, 0, Math.PI * 2); x.fill(); });
        // etiquetas
        x.font = 'bold 15px Orbitron, sans-serif'; x.fillStyle = '#fff';
        x.fillText('EARTH', E.x - 28, E.y - 60);
        x.fillText('MOON', M.x - 22, M.y + 60);
        x.font = '13px "Share Tech Mono", monospace'; x.fillStyle = '#ffb347';
        x.fillText('384,400 km · light takes 1.3 s', 520, 30);
        // Sol (fuente de ráfagas) a la derecha arriba
        const sg = x.createRadialGradient(W - 70, 62, 4, W - 70, 62, 56);
        sg.addColorStop(0, 'rgba(255,240,150,1)'); sg.addColorStop(0.35, 'rgba(255,170,40,.75)'); sg.addColorStop(1, 'rgba(255,90,31,0)');
        x.fillStyle = sg; x.beginPath(); x.arc(W - 70, 62, 56, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#ffd27a'; x.fillText('☀ Sun', W - 92, 140);
    }

    /* ---------- 3. Roles ---------- */
    $$('.role-card').forEach(b => b.addEventListener('click', () => {
        lastRole = b.dataset.role;
        sfx.ok();
        startMission(chosenRoute, lastRole);
    }));
    $('#btnBackMap').addEventListener('click', () => { show('scrMap'); buildMap(); });

    /* ------------------------------------------------------------------
       4. MISIÓN
       ------------------------------------------------------------------ */
    const cv = $('#gameCanvas'), ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    const LW = W / 3;
    const laneOf = x => clamp(Math.floor(x / LW), 0, 2);
    const laneX = l => (l + 0.5) * LW;
    const rv = $('#radarCanvas'), rctx = rv.getContext('2d');

    const stars = Array.from({ length: 110 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.6 + 0.4, v: rand(20, 90) }));

    function buildSchedule(R) {
        const ev = [];
        let id = 1;
        for (let k = 0; k < R.flares; k++) {
            let t = R.dur * (k + 0.5) / R.flares + rand(-12, 12);
            t = clamp(t, 28, R.dur - 14);
            const flare = SpaceData.pickFlare();
            const info = SpaceData.flareInfo(flare.classType);
            ev.push({ id: id++, type: 'flare', t, dur: 5, lanes: shuffle([0, 1, 2]).slice(0, info.lanes), flare, info });
        }
        let t = 14;
        while (t < R.dur - 9) {
            if (ev.some(e => e.type === 'flare' && Math.abs(e.t - t) < 11)) { t += 6; continue; }
            const late = R.id === 'luna' && t > R.dur * 0.5;
            const nl = late && Math.random() < 0.5 ? 2 : 1;
            const neo = SpaceData.pickNeo();
            ev.push({
                id: id++, type: 'shower', t, dur: 7, lanes: shuffle([0, 1, 2]).slice(0, nl), neo,
                count: Math.round(rand(26, 38)), acc: 0, named: false,
                blips: Array.from({ length: 9 }, () => ({ a: Math.random(), j: rand(-12, 12) }))
            });
            t += rand(R.shower[0], R.shower[1]);
        }
        ev.forEach(e => { e.aiAt = rand(5.2, 6.8); });
        return ev.sort((a, b) => a.t - b.t);
    }

    function startMission(routeId, role) {
        const R = ROUTES[routeId];
        G = {
            running: true, role, R, t: 0, paused: true, pausedByUser: false, over: false, rouletteOn: false,
            sec: {
                gigi: { o2: 60, en: 70, blackout: 0, link: 0, was: true },
                ceece: { o2: 60, en: 70, blackout: 0, link: 0, was: true },
                uki: { o2: 60, en: 70, blackout: 0, link: 0, was: true }
            },
            budget: { vital: R.id === 'luna' ? 4 : (R.id === 'estacion' ? 2 : 1), shield: 2, comms: 2, science: 3 },
            battery: 80, tank: 120, hull: CFG.hull, lowLogT: -99, dose: 0, science: 0,
            ship: { x: W / 2, y: 370, inv: 0 },
            asteroids: [], bullets: [], parts: [], holes: [],
            events: buildSchedule(R), advice: null, warns: [], mcAlert: null, pending: [],
            requests: [], reqId: 1, log: [],
            delegated: false, delegWindow: 0, aiDelegAt: 0, aiDelegTried: false,
            fireCd: 0, trickle: 2, holeCheck: 1, aiTick: 0, aiDir: 0, aiDirT: 0,
            keys: {}, pointerX: null, touchDir: 0, fireHeld: false, shake: 0,
            stats: {
                hits: 0, shots: 0, destroyed: 0, linkLoss: 0, badAdvice: 0, goodAdvice: 0, delegations: 0, drift: 0,
                packets: 0, denied: 0, reqLost: 0, o2Recycled: 0, flareContacts: 0, mcLost: 0, holes: 0, doseFlare: 0,
                acc: { vital: 0, shield: 0, comms: 0, science: 0, free: 0 }, flares: []
            },
            ui: { reqSig: '', tkSig: '' }
        };
        // ajustar presupuesto a 10
        while (budgetUsed() > CFG.budget) G.budget.science--;

        show('scrMission');
        stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
        $('#ovEnd').classList.add('hidden');
        $('#ovPause').classList.add('hidden');
        $('#ovManual').classList.add('hidden');
        $('#rpFrom').textContent = R.from;
        $('#rpTo').textContent = R.to;
        setupPanels();
        log(`Mission "${R.name}" · ${R.dur / 60} min · you are ${SEC[role].name} (${SEC[role].role})`, 'mc');
        log(`Data: DONKI ${srcTxt(SpaceData.state.flareSource)} · NeoWs ${srcTxt(SpaceData.state.neoSource)} · 1 s of game ≈ 1 h of mission`, 'mc');
        updateUI(true);
        game.focus();
        countdown();
    }

    async function countdown() {
        const myG = G;
        const tips = {
            gigi: '← → to move · SPACE to shoot (uses ⚡) · follow Ceece\'s green arrow',
            ceece: 'Watch the radar: tell Gigi which lane is clear (buttons or keys 1, 2, 3)',
            uki: 'Share the 10 ⚡ with + and −. Answer requests. If Gigi goes blind, YOU fly!'
        };
        for (const n of ['3', '2', '1']) {
            bigAlert(n, tips[G.role], 'info', 900);
            beep(500, 0.1, 'square', 0.05);
            await wait(1000);
            if (G !== myG || G.over) return;
        }
        bigAlert('LIFTOFF!', '', 'good', 900);
        beep(900, 0.25, 'square', 0.05);
        G.paused = false;
    }

    function setupPanels() {
        const map = { gigi: '#panelGigi', ceece: '#panelCeece', uki: '#panelUki' };
        const who = { gigi: '#whoGigi', ceece: '#whoCeece', uki: '#whoUki' };
        SECS.forEach(k => {
            const mine = G.role === k;
            $(map[k]).classList.toggle('mine', mine);
            const w = $(who[k]);
            w.textContent = mine ? 'YOU' : 'AI';
            w.classList.toggle('you', mine);
        });
        // filas del presupuesto
        $('#budgetRows').innerHTML = SYS.map(s => `
            <div class="budget-row" data-sys="${s.id}">
                <span class="ico">${s.ico}</span>
                <span class="nm">${s.name}<small class="eff"></small></span>
                <button class="cbtn" data-act="budget" data-sys="${s.id}" data-d="-1">−</button>
                <span class="pips">${'<i></i>'.repeat(10)}</span>
                <button class="cbtn" data-act="budget" data-sys="${s.id}" data-d="1">+</button>
            </div>`).join('');
        // tarjetas de tripulación
        $('#crewCards').innerHTML = SECS.map(k => `
            <div class="crew-card ${G.role === k ? 'mine' : ''}" data-sec="${k}">
                <div class="ch"><img src="${SEC[k].img}" alt=""><b>${SEC[k].name}</b><span>${SEC[k].role}</span></div>
                <div class="cb"><span>O₂</span><div class="bar o2"><i class="b-o2"></i></div><em class="t-o2"></em></div>
                <div class="cb"><span>⚡</span><div class="bar"><i class="b-en"></i></div><em class="t-en"></em></div>
                <span class="status">OK</span>
            </div>`).join('');
        G.ui.reqSig = '-'; G.ui.tkSig = '-';
        enableControls();
    }

    function enableControls() {
        $$('.panel').forEach(p => {
            const mine = p.dataset.sec === G.role;
            p.querySelectorAll('.cbtn').forEach(b => {
                if (b.dataset.act === 'manual') return;
                b.disabled = !mine;
            });
        });
    }

    /* ---------- Estado de secciones ---------- */
    const online = k => G.sec[k].blackout <= 0 && G.sec[k].en > 0;
    const ceeceCanSend = () => online('ceece') && G.sec.ceece.link <= 0;
    const ukiLinked = () => online('uki') && G.sec.uki.link <= 0;
    const budgetUsed = () => G.budget.vital + G.budget.shield + G.budget.comms + G.budget.science;
    const freePts = () => CFG.budget - budgetUsed();
    const activeFlares = () => G.events.filter(e => e.type === 'flare' && e.started && !e.ended);
    const warnActive = () => G.warns.some(w => w.until > G.t) || (G.mcAlert && G.t - G.mcAlert.at < 11) || activeFlares().length > 0;

    function controller() {
        if (online('gigi')) return 'gigi';
        if (G.delegated && ukiLinked() && G.battery > 0) return 'uki';
        return 'none';
    }

    /* ---------- Registro y alertas ---------- */
    function log(msg, cls = '') {
        if (!G) return;
        G.log.push({ t: G.t, msg, cls });
        if (G.log.length > 60) G.log.shift();
    }
    let alertTimer = null;
    function bigAlert(title, sub = '', cls = '', ms = 2200) {
        const el = $('#bigAlert');
        el.className = 'big-alert ' + cls;
        el.innerHTML = title + (sub ? `<small>${sub}</small>` : '');
        el.classList.remove('hidden');
        clearTimeout(alertTimer);
        alertTimer = setTimeout(() => el.classList.add('hidden'), ms);
    }

    /* ---------- Mensajes entre secciones ---------- */
    function sendSafe(lane, by) {
        if (by === 'ceece' && !ceeceCanSend()) { log('📡 Ceece\'s message lost: Detection has no link', 'bad'); sfx.err(); return false; }
        if (by === 'uki' && !ukiLinked()) { log('📡 Uki can\'t relay: no link or no power', 'bad'); sfx.err(); return false; }
        G.advice = { lane, t: G.t, by };
        log(`${by === 'ceece' ? 'Ceece' : 'Uki (relay)'} → Gigi: safe route ${LANE_FULL[lane]}`, by === 'ceece' ? '' : 'mc');
        sfx.msg();
        return true;
    }
    function sendWarn(lane, by) {
        if (by === 'ceece' && !ceeceCanSend()) { log('📡 Ceece\'s alert lost: Detection has no link', 'bad'); sfx.err(); return false; }
        if (by === 'uki' && !ukiLinked()) return false;
        G.warns.push({ lane, until: G.t + 11, by });
        log(`${by === 'ceece' ? 'Ceece' : 'Uki'} → all: ☀ solar flare in ${LANE_FULL[lane]} lane!`, 'warn');
        sfx.msg();
        return true;
    }

    function missionControl(e) {
        if (G.budget.comms <= 0) {
            G.stats.mcLost++;
            log('📡 Comms at 0 ⚡: the alert from Mission Control (Earth) never arrived', 'bad');
            return;
        }
        G.pending.push({
            at: G.t + G.R.delay, fn: () => {
                G.mcAlert = { e, at: G.t };
                const eta = Math.max(0, Math.round(e.t - G.t));
                const d = G.R.delay > 0 ? ` (arrived ${G.R.delay} s late)` : '';
                log(`🌍 MISSION CONTROL: ${e.flare.classType} flare (NASA DONKI ${SpaceData.fmtDate(e.flare.peakTime)}) · radiation in ~${eta} s${d}`, 'mc');
                sfx.msg();
            }
        });
    }

    function aiCeeceAdvise(e) {
        if (G.role === 'ceece' || !ceeceCanSend()) return;
        const busy = l => G.events.some(o => o !== e && o.type === 'flare' && o.lanes.includes(l) && Math.abs(o.t - e.t) < 8);
        if (e.type === 'shower') {
            const safe = [0, 1, 2].filter(l => !e.lanes.includes(l) && !busy(l));
            const lane = Math.random() < 0.85 && safe.length ? pick(safe) : pick(e.lanes);
            sendSafe(lane, 'ceece');
        } else {
            e.lanes.forEach(l => {
                const others = [0, 1, 2].filter(x => !e.lanes.includes(x));
                sendWarn(Math.random() < 0.9 ? l : pick(others), 'ceece');
            });
            const safe = [0, 1, 2].filter(l => !e.lanes.includes(l));
            if (safe.length) { const myG = G; setTimeout(() => G === myG && !G.over && sendSafe(pick(safe), 'ceece'), 500); }
        }
    }

    function aiUkiRelay(e) {
        if (G.role === 'uki' || ceeceCanSend() || !ukiLinked()) return;
        if (G.battery < CFG.relayCost) return;
        G.battery -= CFG.relayCost;
        const safe = [0, 1, 2].filter(l => !e.lanes.includes(l));
        const lane = Math.random() < 0.75 && safe.length ? pick(safe) : pick([0, 1, 2]);
        if (e.type === 'flare') e.lanes.forEach(l => sendWarn(l, 'uki'));
        sendSafe(lane, 'uki');
    }

    function relay(lane) {
        if (G.role !== 'uki') return;
        if (ceeceCanSend()) { log('Ceece is fine: she sends the routes', 'warn'); return; }
        if (G.battery < CFG.relayCost) { log('🔋 Not enough battery for the relay', 'bad'); sfx.err(); return; }
        if (sendSafe(lane, 'uki')) G.battery -= CFG.relayCost;
    }

    /* ---------- Peticiones y paquetes ---------- */
    function requestRes(sec, res, auto) {
        if (!online(sec)) return;
        if (auto && (G.sec[sec].reqCd || 0) > G.t) return;
        if (G.requests.some(r => r.sec === sec && r.res === res)) { if (!auto) log('Already requested: wait for Uki', 'warn'); return; }
        if (G.sec[sec].link > 0 || (sec !== 'uki' && G.sec.uki.link > 0)) {
            G.stats.reqLost++;
            if (auto) { G.sec[sec].reqCd = G.t + 6; if (G.t - (G.sec[sec].lostLogT || -99) < 6) return; G.sec[sec].lostLogT = G.t; }
            log(`📡 ${SEC[sec].name}: request didn't arrive (no link with Resources)`, 'bad');
            if (!auto) sfx.err();
            return;
        }
        G.requests.push({ id: G.reqId++, sec, res, t: G.t });
        log(`${SEC[sec].name} asks Uki for ${res === 'en' ? '⚡ energy' : 'O₂ oxygen'}`);
        if (!auto) sfx.msg();
    }

    function deliver(to, res, quiet) {
        if (!online('uki')) { if (!quiet) { log('Resources has no power: Uki can\'t send', 'bad'); sfx.err(); } return false; }
        if (to !== 'uki' && (G.sec.uki.link > 0 || G.sec[to].link > 0)) { if (!quiet) { log(`📡 No link with ${SEC[to].name}: the package didn't arrive`, 'bad'); sfx.err(); } return false; }
        const pool = res === 'en' ? 'battery' : 'tank';
        const amt = Math.min(CFG.packet, G[pool], 100 - G.sec[to][res]);
        if (G[pool] < 3) { if (!quiet) { log(`Uki: ${res === 'en' ? 'the battery is empty' : 'the O₂ tank is empty'}`, 'bad'); sfx.err(); } return false; }
        if (amt < 1) { if (!quiet) log(`${SEC[to].name} is already full`, 'warn'); return false; }
        G[pool] -= amt;
        G.sec[to][res] += amt;
        G.stats.packets++;
        log(`Uki → ${to === 'uki' ? 'herself' : SEC[to].name}: +${Math.round(amt)} ${res === 'en' ? '⚡' : 'O₂'}`);
        if (!quiet) sfx.ok();
        return true;
    }

    function answer(id, ok) {
        if (!online('uki')) return;
        const r = G.requests.find(q => q.id === id);
        if (!r) return;
        G.requests = G.requests.filter(q => q !== r);
        if (ok) deliver(r.sec, r.res, G.role !== 'uki');
        else { G.stats.denied++; G.sec[r.sec].reqCd = G.t + 8; log(`Uki denied ${SEC[r.sec].name}'s request`, 'warn'); }
    }

    function changeBudget(sys, d) {
        if (G.role !== 'uki') return;
        if (!online('uki')) return;
        const nv = G.budget[sys] + d;
        if (nv < 0 || (d > 0 && freePts() <= 0)) { sfx.err(); return; }
        G.budget[sys] = nv;
        sfx.tick();
    }

    /* ---------- Delegar el mando ---------- */
    function delegate() {
        if (online('gigi')) { log('Gigi has power: no need to hand over', 'warn'); return; }
        if (G.delegated) return;
        if (G.delegWindow <= 0) { log('⌛ Too late to hand over', 'bad'); sfx.err(); return; }
        if (!ukiLinked()) { log('Uki isn\'t answering (no link or no power): she can\'t fly', 'bad'); sfx.err(); return; }
        G.delegated = true;
        G.stats.delegations++;
        log('🕹 Gigi hands over control → Uki flies the ship', 'mc');
        sfx.ok();
        if (G.role === 'uki') bigAlert('UKI, YOU FLY!', 'Use ← → or drag on the combat screen', 'info', 2600);
    }

    /* ---------- Disparo ---------- */
    function tryFire() {
        if (G.fireCd > 0 || controller() !== 'gigi') return;
        if (G.sec.gigi.en < CFG.shotCost) return;
        G.bullets.push({ x: G.ship.x, y: G.ship.y - 22 });
        G.sec.gigi.en -= CFG.shotCost;
        G.fireCd = 0.22;
        G.stats.shots++;
        sfx.shot();
    }

    /* ---------- Asteroides ---------- */
    function spawnAst(x, big, name, neo) {
        const r = big ? rand(18, 26) : rand(8, 15);
        const n = 9;
        const pts = Array.from({ length: n }, (_, i) => ({ a: i / n * Math.PI * 2, r: r * rand(0.72, 1.08) }));
        const speedBoost = neo && neo.speed ? clamp(neo.speed, 2, 25) * 3 : 18;
        G.asteroids.push({
            x, y: -30, r, vy: rand(115, 180) + (big ? 0 : speedBoost), vx: rand(-14, 14),
            rot: Math.random() * 6, vr: rand(-1.5, 1.5), pts, hp: r < 13 ? 1 : (r < 20 ? 2 : 3), name: name || null,
            craters: Array.from({ length: 3 }, () => ({ a: Math.random() * 6.28, d: Math.random() * r * 0.5, s: rand(2, r / 4) }))
        });
    }

    function explode(x, y, color, n = 14) {
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, s = rand(40, 200);
            G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.3, 0.8), color });
        }
    }

    function hitShip(dmg, why) {
        G.hull = Math.max(0, G.hull - dmg);
        G.ship.inv = 2.2;
        G.stats.hits++;
        G.shake = 0.4;
        explode(G.ship.x, G.ship.y, '#ffb347', 26);
        sfx.boom();
        log(`💥 ${why} · hull ${G.hull}/${CFG.hull}`, 'bad');
        if (G.hull <= 0) { endMission('hull'); return; }
        startRoulette();
    }

    /* ---------- Ruleta de secciones ---------- */
    async function startRoulette() {
        const myG = G;
        G.rouletteOn = true;
        const ov = $('#ovRoulette');
        const items = $$('#ovRoulette .roulette-items div');
        ov.classList.remove('hidden');
        const pool = SECS.filter(k => G.sec[k].blackout <= 0);
        if (!pool.length) { ov.classList.add('hidden'); G.rouletteOn = false; return; }
        const target = pick(pool);
        const ti = SECS.indexOf(target);
        let i = 0;
        const steps = 12 + ti + 3 * Math.floor(Math.random() * 2);
        for (let s = 0; s <= steps; s++) {
            i = s % 3;
            items.forEach((el, k) => el.classList.toggle('hl', k === i));
            sfx.tick();
            await wait(60 + s * s * 1.6);
        }
        // asegurar que cae en el objetivo
        items.forEach((el, k) => el.classList.toggle('hl', k === ti));
        sfx.alarm();
        await wait(700);
        ov.classList.add('hidden');
        if (G !== myG || G.over) return;
        G.sec[target].blackout = CFG.blackout;
        log(`⚠ The ${SEC[target].role} section (${SEC[target].name}) lost power · 30 s with no screen`, 'bad');
        G.rouletteOn = false;
    }

    function onOffline(k) {
        const s = G.sec[k];
        if (s.en <= 0) log(`🔋 ${SEC[k].name} ran out of power: ask Uki for ⚡!`, 'bad');
        if (k === 'gigi') {
            G.delegated = false;
            G.delegWindow = CFG.delegWindow;
            G.aiDelegAt = G.t + rand(1, 2.4);
            G.aiDelegTried = false;
            if (G.role === 'gigi') bigAlert('COMBAT IS BLIND!', 'Press U (or the button) to hand control to Uki · 6 s', '', 3000);
            if (G.role === 'uki') bigAlert('GIGI CAN\'T SEE!', 'If Gigi hands you control, you fly for 30 s', '', 2600);
            sfx.alarm();
        }
        if (k === 'ceece' && G.role === 'uki') bigAlert('CEECE IS DOWN!', 'Use the RELAY on your panel to send routes to Gigi', 'info', 2600);
    }
    function onOnline(k) {
        if (k === 'gigi') {
            if (G.delegated) log('🕹 Gigi takes back control of the ship', 'mc');
            G.delegated = false;
            G.delegWindow = 0;
        }
        log(`✅ ${SEC[k].name} is back online`);
    }

    /* ------------------------------------------------------------------
       PASO DE SIMULACIÓN
       ------------------------------------------------------------------ */
    function step(dt) {
        const R = G.R;
        G.t += dt;

        // mensajes con retraso (distancia a la Tierra)
        G.pending = G.pending.filter(p => { if (G.t >= p.at) { p.fn(); return false; } return true; });

        // eventos programados
        for (const e of G.events) {
            const dE = e.t - G.t;
            if (e.type === 'flare' && !e.mcDone && dE <= 9) { e.mcDone = true; missionControl(e); }
            if (!e.aiDone && dE <= e.aiAt) { e.aiDone = true; aiCeeceAdvise(e); }
            if (!e.relayDone && dE <= 4.6) { e.relayDone = true; aiUkiRelay(e); }
            if (!e.started && dE <= 0) { e.started = true; startEvent(e); }
            if (e.started && !e.ended && G.t >= e.t + e.dur) { e.ended = true; }
        }

        // secciones: oxígeno, energía, apagones, enlaces
        SECS.forEach(k => {
            const s = G.sec[k];
            s.o2 = Math.max(0, s.o2 - CFG.o2Drain * dt);
            if (s.blackout > 0) s.blackout = Math.max(0, s.blackout - dt);
            else if (s.en > 0) s.en = Math.max(0, s.en - CFG.enDrain[k] * dt);
            if (s.link > 0) { s.link = Math.max(0, s.link - dt); if (s.link === 0) log(`📡 Link with ${SEC[k].role} restored`, 'mc'); }
            const on = online(k);
            if (s.was && !on) onOffline(k);
            if (!s.was && on) onOnline(k);
            s.was = on;
        });
        if (G.delegWindow > 0) G.delegWindow = Math.max(0, G.delegWindow - dt);

        // IA de Gigi decide delegar
        if (G.role !== 'gigi' && !online('gigi') && !G.delegated && !G.aiDelegTried && G.delegWindow > 0 && G.t >= G.aiDelegAt) {
            G.aiDelegTried = true;
            if (Math.random() < 0.85) delegate();
            else log('Gigi didn\'t hand over control in time…', 'bad');
        }

        // presupuesto de energía solar (Uki)
        const b = G.budget, free = freePts();
        const rec = b.vital * CFG.vitalPer * dt;
        G.tank = Math.min(150, G.tank + rec);
        G.stats.o2Recycled += rec;
        G.battery = Math.min(100, G.battery + free * CFG.battPerFree * dt);
        G.science += b.science * CFG.sciPer * R.sciMul * dt;
        ['vital', 'shield', 'comms', 'science'].forEach(k => { G.stats.acc[k] += b[k] * dt; });
        G.stats.acc.free += free * dt;

        // control de la nave
        const c = controller();
        const ship = G.ship;
        const playerPilot = (c === 'gigi' && G.role === 'gigi') || (c === 'uki' && G.role === 'uki');
        let dir = 0;
        if (playerPilot) {
            dir = (G.keys.left ? -1 : 0) + (G.keys.right ? 1 : 0) + G.touchDir;
            if (G.pointerX != null) { const d = G.pointerX - ship.x; dir = Math.abs(d) < 6 ? 0 : Math.sign(d); }
            if (G.keys.up) ship.y -= 160 * dt;
            if (G.keys.down) ship.y += 160 * dt;
            if (c === 'gigi' && (G.keys.fire || G.fireHeld)) tryFire();
        } else if (c === 'gigi' || c === 'uki') {
            dir = aiPilot(c, dt);
        } else {
            G.stats.drift += dt;
            ship.x += Math.sin(G.t * 0.6) * 25 * dt;
        }
        if (c === 'uki') G.battery = Math.max(0, G.battery - CFG.autopilotCost * dt);
        ship.x = clamp(ship.x + clamp(dir, -1, 1) * 270 * dt, 18, W - 18);
        ship.y = clamp(ship.y, 300, 400);
        if (ship.inv > 0) ship.inv -= dt;
        if (G.fireCd > 0) G.fireCd -= dt;

        // radiación
        const red = Math.min(0.9, b.shield * CFG.shieldPer);
        let flareRate = 0;
        const sl = laneOf(ship.x);
        activeFlares().forEach(e => {
            const ph = G.t - e.t;
            flareRate += e.info.power * R.flareMul * 0.08;
            if (ph > 0.8 && e.lanes.includes(sl)) {
                flareRate += e.info.power * R.flareMul * 0.6;
                if (!e.contacted) flareContact(e);
            }
        });
        const rate = (R.baseDose + flareRate) * (1 - red);
        G.dose += rate * dt;
        G.stats.doseFlare += flareRate * (1 - red) * dt;

        // estrellas
        stars.forEach(s => { s.y += s.v * dt; if (s.y > H) { s.y = 0; s.x = Math.random() * W; } });

        // asteroides sueltos
        G.trickle -= dt;
        if (G.trickle <= 0) {
            spawnAst(rand(20, W - 20), false);
            G.trickle = rand(1.7, 2.9) * (R.id === 'tierra' ? 1.25 : 1);
        }
        // lluvias de meteoritos
        G.events.forEach(e => {
            if (e.type !== 'shower' || !e.started || e.ended) return;
            e.acc += dt;
            while (e.acc >= 0.23) {
                e.acc -= 0.23;
                const l = pick(e.lanes);
                const big = !e.named || Math.random() < 0.25;
                spawnAst(rand(l * LW + 16, (l + 1) * LW - 16), big, !e.named ? e.neo.name : null, e.neo);
                e.named = true;
            }
        });

        G.asteroids.forEach(a => { a.y += a.vy * dt; a.x += a.vx * dt; a.rot += a.vr * dt; });
        G.asteroids = G.asteroids.filter(a => a.y < H + 40 && a.x > -40 && a.x < W + 40);

        // balas
        G.bullets.forEach(bl => { bl.y -= 540 * dt; });
        G.bullets = G.bullets.filter(bl => {
            if (bl.y < -10) return false;
            for (const a of G.asteroids) {
                if (Math.hypot(a.x - bl.x, a.y - bl.y) < a.r + 3) {
                    a.hp--;
                    explode(bl.x, bl.y, '#9fe0ff', 4);
                    if (a.hp <= 0) { a.dead = true; G.stats.destroyed++; explode(a.x, a.y, '#c8b49a', 12); beep(220, 0.08, 'triangle', 0.04); }
                    return false;
                }
            }
            return true;
        });
        G.asteroids = G.asteroids.filter(a => !a.dead);

        // choque con la nave
        if (ship.inv <= 0 && !G.rouletteOn) {
            for (const a of G.asteroids) {
                if (Math.hypot(a.x - ship.x, a.y - ship.y) < a.r + 10) {
                    a.dead = true;
                    hitShip(1, `Crashed into ${a.name ? 'asteroid ' + a.name : 'an asteroid'}`);
                    break;
                }
            }
            G.asteroids = G.asteroids.filter(a => !a.dead);
        }

        // agujeros negros (solo si la nave vuela sin detección)
        G.holeCheck -= dt;
        const noDetection = !ceeceCanSend() && !(G.advice && G.advice.by === 'uki' && G.t - G.advice.t < 10);
        if (G.holeCheck <= 0) {
            G.holeCheck = 1;
            if (noDetection && G.holes.length === 0 && Math.random() < 0.05) {
                G.holes.push({ x: rand(60, W - 60), y: -50, vy: 36, r: 16, pull: 150, rot: 0 });
                log('🕳 With no detection the ship drifted toward a BLACK HOLE (game fiction)', 'bad');
                bigAlert('🕳 BLACK HOLE!', 'No Detection data, the ship drifted off course · get away!', '', 2400);
                sfx.alarm();
            }
        }
        G.holes.forEach(h => {
            h.y += h.vy * dt; h.rot += dt * 2;
            const dx = h.x - ship.x, dy = h.y - ship.y, d = Math.hypot(dx, dy);
            if (d < h.pull) ship.x += Math.sign(dx) * (1 - d / h.pull) * 120 * dt;
            G.asteroids.forEach(a => { const ad = Math.hypot(h.x - a.x, h.y - a.y); if (ad < h.pull) a.x += Math.sign(h.x - a.x) * 40 * dt; });
            if (d < h.r + 12 && ship.inv <= 0 && !G.rouletteOn) { h.dead = true; G.stats.holes++; hitShip(2, 'The black hole\'s gravity damaged the ship'); }
        });
        G.holes = G.holes.filter(h => !h.dead && h.y < H + 60);

        // partículas
        G.parts.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; });
        G.parts = G.parts.filter(p => p.life > 0);
        if (G.shake > 0) G.shake -= dt;

        // IA de la tripulación
        G.aiTick -= dt;
        if (G.aiTick <= 0) { G.aiTick = 0.5; aiCrew(); }

        // limpiar avisos viejos
        G.warns = G.warns.filter(w => w.until > G.t);

        // fin de misión
        if (G.dose >= CFG.doseLimit) return endMission('dose');
        const noAir = SECS.find(k => G.sec[k].o2 <= 0);
        if (noAir) return endMission('o2', noAir);
        if (G.t >= R.dur) return endMission('win');
    }

    function startEvent(e) {
        if (e.type === 'shower') {
            const adv = G.advice && G.t - G.advice.t < 14 ? G.advice : null;
            if (adv) {
                if (e.lanes.includes(adv.lane)) { G.stats.badAdvice++; log(`✖ Bad warning! The ${LANE_FULL[adv.lane]} route had meteors`, 'bad'); }
                else { G.stats.goodAdvice++; log(`✔ Good call: ${LANE_FULL[adv.lane]} was a safe route`); }
            }
            bigAlert('☄ METEOR SHOWER!', `${e.lanes.map(l => LANE_FULL[l]).join(' and ')} lane · leader: ${e.neo.name}`, '', 1800);
            sfx.alarm();
        } else {
            G.stats.flares.push(e.flare);
            bigAlert(`☀ SOLAR FLARE ${e.flare.classType}`, `Real flare from ${SpaceData.fmtDate(e.flare.peakTime)} · ${e.info.words} · get out of ${e.lanes.map(l => LANE_FULL[l]).join(' and ')}!`, '', 2400);
            sfx.alarm();
        }
    }

    function flareContact(e) {
        e.contacted = true;
        G.stats.flareContacts++;
        log(`☢ The ship flew into the ${e.flare.classType} flare's radiation!`, 'bad');
        const p = ({ A: 0.1, B: 0.2, C: 0.35, M: 0.6, X: 0.9 }[e.info.letter] || 0.5) * (1 - Math.min(0.9, G.budget.comms * CFG.commsPer));
        if (Math.random() < p) {
            const target = pick(['ceece', 'uki']);
            G.sec[target].link = CFG.linkLoss;
            G.stats.linkLoss++;
            log(`📡 Radio blackout: lost contact with ${SEC[target].role} for 30 s`, 'bad');
            bigAlert(`📡 NO CONTACT WITH ${SEC[target].role}!`,
                target === 'uki' ? 'You can\'t ask for energy or oxygen · 30 s' : 'Gigi won\'t get warnings from Ceece · 30 s', '', 2600);
            sfx.alarm();
        }
    }

    /* ---------- Piloto IA (Gigi o Uki en automático) ---------- */
    function aiPilot(who, dt) {
        const ship = G.ship;
        G.aiDirT -= dt;
        if (G.aiDirT > 0) return G.aiDir;
        G.aiDirT = 0.12;
        const skill = who === 'gigi' ? 0.9 : 0.93;
        let tl = laneOf(ship.x);
        if (G.advice && G.t - G.advice.t < 12) tl = G.advice.lane;
        const bad = new Set(G.warns.map(w => w.lane));
        activeFlares().forEach(e => e.lanes.forEach(l => bad.add(l)));
        if (bad.has(tl)) {
            const opts = [0, 1, 2].filter(l => !bad.has(l));
            if (opts.length) tl = opts.sort((a, b) => Math.abs(a - laneOf(ship.x)) - Math.abs(b - laneOf(ship.x)))[0];
        }
        let dir = 0;
        const tx = laneX(tl);
        const safeAt = xx => !G.asteroids.some(a => a.y < ship.y + 12 && ship.y - a.y < 210 && Math.abs(a.x - xx) < a.r + 20);
        if (Math.abs(tx - ship.x) > 10) dir = Math.sign(tx - ship.x);
        const threat = G.asteroids
            .filter(a => a.y < ship.y + 10 && ship.y - a.y < 200 && Math.abs(a.x - ship.x) < a.r + 26)
            .sort((a, b) => b.y - a.y)[0];
        if (Math.random() > skill) return G.aiDir;          // a veces reacciona tarde
        if (threat) {
            // elige el lado con espacio libre
            const opts = [-1, 1].filter(sg => ship.x + sg * 40 > 18 && ship.x + sg * 40 < W - 18);
            const free = opts.filter(sg => safeAt(ship.x + sg * 40));
            dir = free.length ? (free.length === 2 ? (threat.x > ship.x ? -1 : 1) : free[0]) : (threat.x > ship.x ? -1 : 1);
        } else if (dir !== 0 && !safeAt(ship.x + dir * 34)) {
            dir = 0;                                         // espera a que pase la roca
        }
        const hole = G.holes[0];
        if (hole && Math.abs(hole.x - ship.x) < 120 && Math.random() < skill) dir = hole.x > ship.x ? -1 : 1;
        if (who === 'gigi' && G.sec.gigi.en > 45) {
            const ahead = G.asteroids.find(a => Math.abs(a.x - ship.x) < 16 && a.y < ship.y && ship.y - a.y < 260);
            if (ahead) tryFire();
        }
        G.aiDir = dir;
        return dir;
    }

    /* ---------- IA de la tripulación (peticiones, Uki) ---------- */
    function aiCrew() {
        // peticiones de las secciones manejadas por IA
        ['gigi', 'ceece'].forEach(k => {
            if (k === G.role || !online(k)) return;
            if (G.sec[k].en < 35) requestRes(k, 'en', true);
            if (G.sec[k].o2 < 35) requestRes(k, 'o2', true);
        });
        if (G.role === 'uki' || !online('uki')) return;
        // Uki IA responde peticiones
        G.requests.filter(r => G.t - r.t > 1.2).forEach(r => {
            const pool = r.res === 'en' ? G.battery : G.tank;
            answer(r.id, pool >= 15);
            if (pool < 15 && G.t - G.lowLogT > 8) { G.lowLogT = G.t; log(`Uki: ${r.res === 'en' ? 'battery' : 'O₂'} reserve is very low`, 'warn'); }
        });
        // Uki se cuida a sí misma y rescata secciones vacías
        if (G.sec.uki.en < 30) deliver('uki', 'en', true);
        if (G.sec.uki.o2 < 35) deliver('uki', 'o2', true);
        ['gigi', 'ceece'].forEach(k => {
            if (G.sec[k].en <= 0) deliver(k, 'en', true);
            if (G.sec[k].o2 < 12) deliver(k, 'o2', true);
        });
        aiBudget();
    }

    function aiBudget() {
        const R = G.R;
        let vital = R.id === 'luna' ? 4 : (R.id === 'estacion' ? 2 : 1);
        if (G.tank < 40) vital++;
        if (G.tank < 20) vital++;
        const shield = warnActive() ? 6 : 2;
        let comms = 2, science = 3;
        let free = G.battery < 30 ? 3 : (G.battery < 60 ? 1 : 0);
        let total = vital + shield + comms + science + free;
        while (total > CFG.budget) {
            if (science > 0) science--; else if (free > 0) free--; else if (comms > 1) comms--; else if (vital > 1) vital--;
            total--;
        }
        const nb = { vital, shield, comms, science };
        if (nb.shield !== G.budget.shield) log(shield > 2 ? `Uki raises shields to ${shield} ⚡ (less science)` : 'Uki lowers shields and goes back to science');
        G.budget = nb;
    }

    /* ------------------------------------------------------------------
       DIBUJO
       ------------------------------------------------------------------ */
    function draw() {
        const x = ctx;
        x.save();
        if (G.shake > 0) x.translate(rand(-5, 5), rand(-5, 5));
        // fondo
        const bg = x.createLinearGradient(0, 0, 0, H);
        bg.addColorStop(0, '#04103a'); bg.addColorStop(1, '#020617');
        x.fillStyle = bg; x.fillRect(-10, -10, W + 20, H + 20);
        x.fillStyle = 'rgba(40,90,255,.05)';
        x.beginPath(); x.ellipse(W * 0.3, H * 0.35, 200, 120, 0.4, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#fff';
        stars.forEach(s => { x.globalAlpha = 0.4 + s.s / 3; x.fillRect(s.x, s.y, s.s, s.s); });
        x.globalAlpha = 1;

        // carriles
        x.setLineDash([6, 10]); x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = 1;
        [LW, LW * 2].forEach(lx => { x.beginPath(); x.moveTo(lx, 0); x.lineTo(lx, H); x.stroke(); });
        x.setLineDash([]);
        x.font = '12px "Share Tech Mono", monospace'; x.fillStyle = 'rgba(255,255,255,.35)'; x.textAlign = 'center';
        LANES.forEach((l, i) => x.fillText(l, laneX(i), H - 6));

        // avisos previos de ráfaga (solo si llegaron)
        G.warns.forEach(w => {
            x.save();
            x.strokeStyle = 'rgba(255,90,31,.8)'; x.setLineDash([10, 6]); x.lineWidth = 2;
            x.strokeRect(w.lane * LW + 4, 4, LW - 8, H - 8);
            x.fillStyle = 'rgba(255,90,31,.08)'; x.fillRect(w.lane * LW + 4, 4, LW - 8, H - 8);
            x.restore();
            x.fillStyle = '#ffb347'; x.font = '13px "Share Tech Mono", monospace';
            x.fillText('☀ FLARE ALERT', laneX(w.lane), 22);
        });

        // ráfagas activas
        activeFlares().forEach(e => {
            const ph = G.t - e.t;
            const a = clamp(ph / 0.8, 0, 1) * clamp((e.dur - ph) / 0.6, 0, 1);
            e.lanes.forEach(l => {
                const g = x.createLinearGradient(l * LW, 0, (l + 1) * LW, 0);
                g.addColorStop(0, `rgba(255,90,31,${0.15 * a})`);
                g.addColorStop(0.5, `rgba(255,210,90,${(ph > 0.8 ? 0.55 : 0.2) * a})`);
                g.addColorStop(1, `rgba(255,90,31,${0.15 * a})`);
                x.fillStyle = g; x.fillRect(l * LW, 0, LW, H);
                x.strokeStyle = `rgba(255,240,180,${0.6 * a})`; x.lineWidth = 2;
                for (let k = 0; k < 4; k++) {
                    x.beginPath();
                    for (let yy = 0; yy <= H; yy += 12) {
                        const xx = l * LW + LW * (0.2 + k * 0.2) + Math.sin(yy / 22 + G.t * 9 + k) * 8;
                        yy === 0 ? x.moveTo(xx, yy) : x.lineTo(xx, yy);
                    }
                    x.stroke();
                }
                x.fillStyle = `rgba(255,255,255,${a})`; x.font = 'bold 15px Orbitron, sans-serif';
                x.fillText(`☀ ${e.flare.classType}`, laneX(l), 46);
            });
        });

        // consejo de ruta segura (lo que Gigi recibió)
        if (G.advice && G.t - G.advice.t < 12 && (online('gigi') || controller() === 'uki')) {
            const l = G.advice.lane, cx = laneX(l);
            const pulse = 0.5 + 0.5 * Math.sin(G.t * 8);
            x.fillStyle = `rgba(124,255,107,${0.08 + 0.06 * pulse})`; x.fillRect(l * LW + 2, 0, LW - 4, H);
            x.fillStyle = '#7cff6b';
            for (let k = 0; k < 3; k++) {
                const yy = 70 + k * 16 + pulse * 6;
                x.beginPath(); x.moveTo(cx - 16, yy); x.lineTo(cx, yy + 10); x.lineTo(cx + 16, yy); x.lineTo(cx + 16, yy + 4); x.lineTo(cx, yy + 14); x.lineTo(cx - 16, yy + 4); x.fill();
            }
            x.font = '13px "Share Tech Mono", monospace';
            x.fillText(`${G.advice.by === 'ceece' ? 'Ceece' : 'Uki'}: safe route!`, cx, 64);
        }

        // agujeros negros
        G.holes.forEach(h => {
            const g = x.createRadialGradient(h.x, h.y, h.r * 0.6, h.x, h.y, h.pull * 0.6);
            g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.25, 'rgba(120,60,255,.45)'); g.addColorStop(1, 'rgba(120,60,255,0)');
            x.fillStyle = g; x.beginPath(); x.arc(h.x, h.y, h.pull * 0.6, 0, Math.PI * 2); x.fill();
            x.save(); x.translate(h.x, h.y); x.rotate(h.rot);
            x.strokeStyle = 'rgba(255,180,90,.8)'; x.lineWidth = 3;
            x.beginPath(); x.ellipse(0, 0, h.r * 2.2, h.r * 0.7, 0, 0, Math.PI * 2); x.stroke();
            x.restore();
            x.fillStyle = '#000'; x.beginPath(); x.arc(h.x, h.y, h.r, 0, Math.PI * 2); x.fill();
        });

        // asteroides
        G.asteroids.forEach(a => {
            x.save(); x.translate(a.x, a.y); x.rotate(a.rot);
            x.beginPath();
            a.pts.forEach((p, i) => { const px = Math.cos(p.a) * p.r, py = Math.sin(p.a) * p.r; i ? x.lineTo(px, py) : x.moveTo(px, py); });
            x.closePath();
            const g = x.createRadialGradient(-a.r * 0.3, -a.r * 0.3, 2, 0, 0, a.r);
            g.addColorStop(0, '#b9a58a'); g.addColorStop(1, '#5a4a3a');
            x.fillStyle = g; x.fill();
            x.strokeStyle = '#2a2018'; x.lineWidth = 2; x.stroke();
            x.fillStyle = 'rgba(0,0,0,.25)';
            a.craters.forEach(c => { x.beginPath(); x.arc(Math.cos(c.a) * c.d, Math.sin(c.a) * c.d, c.s, 0, Math.PI * 2); x.fill(); });
            x.restore();
            if (a.name) {
                x.fillStyle = '#ffb347'; x.font = '11px "Share Tech Mono", monospace'; x.textAlign = 'center';
                x.fillText(a.name, a.x, a.y - a.r - 5);
            }
        });

        // balas
        x.fillStyle = '#9fe0ff'; x.shadowColor = '#38d9ff'; x.shadowBlur = 8;
        G.bullets.forEach(bl => x.fillRect(bl.x - 2, bl.y - 8, 4, 12));
        x.shadowBlur = 0;

        // nave
        if (!(G.ship.inv > 0 && Math.floor(G.t * 12) % 2)) drawShip(x, G.ship.x, G.ship.y, controller());

        // partículas
        G.parts.forEach(p => { x.globalAlpha = clamp(p.life * 2, 0, 1); x.fillStyle = p.color; x.fillRect(p.x, p.y, 3, 3); });
        x.globalAlpha = 1;

        // cámara de Uki
        if (controller() === 'uki' && G.role === 'uki') {
            x.fillStyle = 'rgba(56,217,255,.10)'; x.fillRect(0, 0, W, H);
            x.fillStyle = '#38d9ff'; x.textAlign = 'left'; x.font = '13px "Share Tech Mono", monospace';
            x.fillText(`● UKI CAM · MANUAL PILOT · ${Math.ceil(G.sec.gigi.blackout)} s`, 10, 20);
        }
        if (controller() === 'none' && G.role === 'uki') {
            x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, 0, W, H);
        }
        x.textAlign = 'left';
        x.restore();
    }

    function drawShip(x, sx, sy, who) {
        x.save(); x.translate(sx, sy);
        // llama
        const fl = 12 + Math.random() * 10;
        const fg = x.createLinearGradient(0, 14, 0, 14 + fl);
        fg.addColorStop(0, '#fff6a0'); fg.addColorStop(0.5, '#ff9a1f'); fg.addColorStop(1, 'rgba(255,60,20,0)');
        x.fillStyle = fg; x.beginPath(); x.moveTo(-7, 14); x.lineTo(0, 14 + fl); x.lineTo(7, 14); x.fill();
        // aletas
        x.fillStyle = '#d0312d';
        x.beginPath(); x.moveTo(-10, 2); x.lineTo(-22, 18); x.lineTo(-8, 14); x.fill();
        x.beginPath(); x.moveTo(10, 2); x.lineTo(22, 18); x.lineTo(8, 14); x.fill();
        // cuerpo
        const bg = x.createLinearGradient(-12, 0, 12, 0);
        bg.addColorStop(0, '#9fb0c8'); bg.addColorStop(0.5, '#ffffff'); bg.addColorStop(1, '#8fa0b8');
        x.fillStyle = bg;
        x.beginPath(); x.moveTo(0, -26); x.bezierCurveTo(14, -16, 13, 6, 9, 15); x.lineTo(-9, 15); x.bezierCurveTo(-13, 6, -14, -16, 0, -26); x.fill();
        x.strokeStyle = '#3a3a4a'; x.lineWidth = 1.5; x.stroke();
        // punta
        x.fillStyle = '#d0312d'; x.beginPath(); x.moveTo(0, -26); x.bezierCurveTo(7, -21, 9, -17, 9.5, -15); x.lineTo(-9.5, -15); x.bezierCurveTo(-9, -17, -7, -21, 0, -26); x.fill();
        // ventana con el piloto
        x.save();
        x.beginPath(); x.arc(0, -4, 8, 0, Math.PI * 2); x.closePath();
        x.fillStyle = '#0a1e3c'; x.fill(); x.clip();
        const img = who === 'uki' ? IMG.uki : IMG.gigi;
        if (img.complete && who !== 'none') x.drawImage(img, -9, -13, 18, 18);
        x.restore();
        x.strokeStyle = '#ffc72c'; x.lineWidth = 2; x.beginPath(); x.arc(0, -4, 8, 0, Math.PI * 2); x.stroke();
        x.restore();
    }

    /* ---------- Radar de Ceece ---------- */
    function upcoming(win = 9) {
        return G.events.filter(e => !e.ended && e.t - G.t <= win);
    }

    function drawRadar() {
        const x = rctx, w = rv.width, h = rv.height;
        const cx = w / 2, cy = h - 6, R = 150;
        x.clearRect(0, 0, w, h);
        x.fillStyle = '#020a04'; x.fillRect(0, 0, w, h);
        // sectores
        for (let l = 0; l < 3; l++) {
            const a0 = Math.PI + l * Math.PI / 3, a1 = a0 + Math.PI / 3;
            x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, a0, a1); x.closePath();
            x.strokeStyle = 'rgba(124,255,107,.35)'; x.lineWidth = 1; x.stroke();
            x.fillStyle = 'rgba(124,255,107,.7)'; x.font = '12px "Share Tech Mono", monospace'; x.textAlign = 'center';
            const am = (a0 + a1) / 2;
            x.fillText(LANES[l], cx + Math.cos(am) * (R - 14), cy + Math.sin(am) * (R - 14) + 4);
        }
        [50, 100].forEach(r => { x.beginPath(); x.arc(cx, cy, r, Math.PI, 2 * Math.PI); x.strokeStyle = 'rgba(124,255,107,.18)'; x.stroke(); });
        // barrido
        const sa = Math.PI + ((G.t * 1.4) % 1) * Math.PI;
        const sg = x.createLinearGradient(cx, cy, cx + Math.cos(sa) * R, cy + Math.sin(sa) * R);
        sg.addColorStop(0, 'rgba(124,255,107,.0)'); sg.addColorStop(1, 'rgba(124,255,107,.7)');
        x.strokeStyle = sg; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(sa) * R, cy + Math.sin(sa) * R); x.stroke();
        // eventos próximos
        upcoming().forEach(e => {
            const k = clamp((e.t - G.t) / 9, 0, 1);
            if (e.type === 'flare') {
                const pulse = 0.4 + 0.3 * Math.sin(G.t * 6);
                e.lanes.forEach(l => {
                    const a0 = Math.PI + l * Math.PI / 3, a1 = a0 + Math.PI / 3;
                    x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, R, a0, a1); x.closePath();
                    x.fillStyle = `rgba(255,140,40,${e.started ? 0.55 : pulse * 0.6})`; x.fill();
                    const am = (a0 + a1) / 2;
                    x.fillStyle = '#ffe2a0'; x.font = 'bold 12px "Share Tech Mono", monospace';
                    x.fillText('☀' + e.flare.classType, cx + Math.cos(am) * 70, cy + Math.sin(am) * 70);
                });
            } else if (!e.started) {
                e.lanes.forEach(l => {
                    e.blips.forEach(bp => {
                        const a = Math.PI + l * Math.PI / 3 + (0.12 + bp.a * 0.76) * Math.PI / 3;
                        const r = clamp(20 + k * (R - 30) + bp.j, 14, R - 4);
                        x.fillStyle = '#ff8b6b'; x.beginPath(); x.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.6, 0, Math.PI * 2); x.fill();
                    });
                });
            }
        });
        // asteroides ya visibles
        G.asteroids.forEach(a => {
            if (a.y > G.ship.y) return;
            const r = clamp((G.ship.y - a.y) / G.ship.y * (R - 10) + 8, 6, R - 4);
            const ang = Math.PI + clamp(a.x / W, 0.02, 0.98) * Math.PI;
            x.fillStyle = a.name ? '#ffc72c' : '#7cff6b';
            x.beginPath(); x.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, a.r > 17 ? 3 : 2, 0, Math.PI * 2); x.fill();
        });
        // agujero negro
        G.holes.forEach(hh => {
            const r = clamp((G.ship.y - hh.y) / G.ship.y * (R - 10) + 8, 6, R - 4);
            const ang = Math.PI + clamp(hh.x / W, 0.02, 0.98) * Math.PI;
            x.strokeStyle = '#b48cff'; x.lineWidth = 2; x.beginPath(); x.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 6, 0, Math.PI * 2); x.stroke();
        });
        // nave
        x.fillStyle = '#ffc72c'; x.beginPath(); x.moveTo(cx, cy - 10); x.lineTo(cx - 6, cy); x.lineTo(cx + 6, cy); x.fill();
        x.textAlign = 'left';
    }

    /* ------------------------------------------------------------------
       INTERFAZ (≈10 veces por segundo)
       ------------------------------------------------------------------ */
    function setBar(el, v, max = 100) {
        el.style.width = clamp(v / max * 100, 0, 100) + '%';
        el.parentElement.classList.toggle('low', v / max < 0.25);
    }

    function updateUI(force) {
        const R = G.R;
        const left = R.dur - G.t;
        $('#missionClock').textContent = mmss(left);
        const prog = clamp(G.t / R.dur, 0, 1) * 100;
        $('#rpFill').style.width = prog + '%';
        $('#rpShip').style.left = prog + '%';
        const s = SpaceData.state;
        const bd = $('#badgeDonki'), bn = $('#badgeNeo');
        bd.textContent = 'DONKI ' + srcTxt(s.flareSource); bd.className = 'data-badge ' + s.flareSource;
        bn.textContent = 'NeoWs ' + srcTxt(s.neoSource); bn.className = 'data-badge ' + s.neoSource;

        // paneles oscuros
        const darkMsg = (k) => {
            const sc = G.sec[k];
            if (sc.blackout > 0) return { cls: 'on', html: `⚡ NO POWER<br>${Math.ceil(sc.blackout)} s<small>A hit left this section without a screen</small>` };
            if (sc.en <= 0) return { cls: 'on', html: `🔋 BATTERY EMPTY<small>${k === 'uki' ? 'Uki can\'t share resources' : 'Waiting for energy from Uki…'}</small>` };
            if (sc.link > 0) return { cls: 'on link', html: `📡 NO LINK · ${Math.ceil(sc.link)} s<small>The solar flare knocked out the radio: your messages don't get through</small>` };
            return null;
        };
        ['ceece', 'uki'].forEach(k => {
            const el = $(k === 'ceece' ? '#darkCeece' : '#darkUki');
            const m = darkMsg(k);
            el.className = 'panel-dark ' + (m ? m.cls : '');
            if (m) el.querySelector('span').innerHTML = m.html;
        });
        {
            const el = $('#darkGigi');
            let m = darkMsg('gigi');
            const c = controller();
            if (m && m.cls === 'on') {
                if (G.role === 'uki' && c === 'uki') m = null;
                else {
                    let extra = '';
                    if (c === 'uki') extra = '<small>🕹 Uki is flying the ship</small>';
                    else if (G.delegWindow > 0 && G.role === 'gigi') extra = `<small>Quick! ${Math.ceil(G.delegWindow)} s to hand over</small><button class="cbtn deleg pulse" data-act="delegate">Hand over to Uki (U)</button>`;
                    else extra = '<small>⚠ Nobody is flying: the ship is drifting</small>';
                    m.html += extra;
                }
            }
            el.className = 'panel-dark ' + (m ? m.cls : '');
            if (m) {
                const sp = el.querySelector('span');
                if (sp.dataset.h !== m.html) { sp.innerHTML = m.html; sp.dataset.h = m.html; }
            }
            $('#pilotChip').textContent = c === 'uki' ? '🕹 UKI FLYING' : (c === 'none' ? '⚠ DRIFTING' : '');
        }

        // tabla de sensores (Ceece)
        const up = upcoming();
        const rows = [0, 1, 2].map(l => {
            const sh = up.find(e => e.type === 'shower' && e.lanes.includes(l));
            const fl = up.find(e => e.type === 'flare' && e.lanes.includes(l));
            const obj = sh ? `<span class="obj danger">☄ ${sh.count} obj · ${sh.neo.name} ${sh.neo.diameter ? sh.neo.diameter.toLocaleString('en-US') + ' m' : ''}</span>` : '<span class="obj">— clear</span>';
            const rad = fl ? `<span class="rad hot">☀ ${fl.flare.classType}</span>` : '<span class="rad">—</span>';
            return `<div class="row"><span class="lane">${LANES[l]}</span>${obj}${rad}</div>`;
        }).join('');
        const nextE = up.filter(e => !e.started).sort((a, b) => a.t - b.t)[0];
        $('#sensorTable').innerHTML = `<div class="row head"><span>SECTOR</span><span>OBJECTS${nextE ? ' · in ' + Math.ceil(nextE.t - G.t) + ' s' : ''}</span><span style="text-align:right">RADIATION</span></div>` + rows;

        // clima espacial
        const nf = G.events.find(e => e.type === 'flare' && !e.ended && e.t - G.t <= 9);
        let sw = `<b>☀ Space weather</b> · DONKI ${srcTxt(s.flareSource)}<br>`;
        if (nf) sw += `Flare <b>${nf.flare.classType}</b> (${nf.info.words}) ${nf.started ? '<b>ACTIVE!</b>' : 'arrives in ' + Math.ceil(nf.t - G.t) + ' s'}<br><span class="mc">Real data: ${SpaceData.fmtDate(nf.flare.peakTime)}${nf.flare.activeRegionNum ? ' · region ' + nf.flare.activeRegionNum : ''}</span>`;
        else {
            const lastMc = G.mcAlert ? `Last alert from Earth: ${G.mcAlert.e.flare.classType}` : 'No alerts right now';
            sw += `${lastMc}<br><span class="mc">Message delay with Earth: ${R.delayTxt}</span>`;
        }
        $('#swBox').innerHTML = sw;

        // presupuesto (Uki)
        $('#budgetLeft').textContent = freePts();
        $$('#budgetRows .budget-row').forEach(row => {
            const sys = SYS.find(q => q.id === row.dataset.sys);
            const v = G.budget[sys.id];
            row.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < v));
            row.querySelector('.eff').textContent = sys.eff(v);
        });
        setBar($('#barBattery'), G.battery); $('#txtBattery').textContent = Math.round(G.battery);
        setBar($('#barTank'), G.tank, 150); $('#txtTank').textContent = Math.round(G.tank);

        // peticiones
        const sig = G.requests.map(r => r.id).join(',') + '|' + G.role;
        if (sig !== G.ui.reqSig || force) {
            G.ui.reqSig = sig;
            const mine = G.role === 'uki';
            $('#requests').innerHTML = G.requests.length ? G.requests.slice(-3).map(r => `
                <div class="req-item"><span>${SEC[r.sec].name} needs ${r.res === 'en' ? '⚡' : 'O₂'}</span>
                <button class="cbtn" data-act="approve" data-id="${r.id}" ${mine ? '' : 'disabled'}>✔</button>
                <button class="cbtn" data-act="deny" data-id="${r.id}" ${mine ? '' : 'disabled'}>✖</button></div>`).join('')
                : '<p class="muted">No requests</p>';
        }

        // control de emergencia (Uki)
        const tk = $('#takeover');
        let mode = 'idle';
        if (!online('gigi') && G.delegated) mode = 'pilot';
        else if (!online('gigi')) mode = 'drift';
        const relayOn = !ceeceCanSend();
        const tsig = mode + relayOn + G.role;
        if (tsig !== G.ui.tkSig || force) {
            G.ui.tkSig = tsig;
            tk.className = 'takeover' + (mode === 'idle' && !relayOn ? '' : ' active');
            let html = '';
            if (mode === 'pilot') html += `🕹 <b>PILOT MODE</b> · ${G.role === 'uki' ? 'You fly! ← → or drag' : 'Uki is on autopilot'}<br>Uses ${CFG.autopilotCost} 🔋/s · <span class="tk-n"></span>`;
            else if (mode === 'drift') html += '⚠ <b>Gigi is blind and did NOT hand over</b>: the ship is drifting. <span class="tk-n"></span>';
            if (relayOn) html += (html ? '<hr style="border-color:#1d4a5a;margin:4px 0">' : '') +
                `📡 <b>DETECTION RELAY</b> · Ceece can't send warnings.<br><span class="tk-sens"></span>` +
                (G.role === 'uki' ? `<div class="ctrl-row"><span class="ctrl-label">−3🔋</span>
                    <button class="cbtn" data-act="relay" data-lane="0">LEFT</button><button class="cbtn" data-act="relay" data-lane="1">MID</button><button class="cbtn" data-act="relay" data-lane="2">RIGHT</button></div>` : ' Uki relays the data (AI).');
            if (!html) html = 'All systems normal. If Gigi or Ceece go down, Uki takes over from here.';
            tk.innerHTML = html;
        }
        const tn = tk.querySelector('.tk-n');
        if (tn) tn.textContent = Math.ceil(G.sec.gigi.blackout) + ' s';
        const ts = tk.querySelector('.tk-sens');
        if (ts) {
            const shL = [...new Set(up.filter(e => e.type === 'shower').flatMap(e => e.lanes))].map(l => LANES[l]);
            const flL = [...new Set(up.filter(e => e.type === 'flare').flatMap(e => e.lanes))].map(l => LANES[l]);
            ts.textContent = `Uki's sensors: ☄ ${shL.length ? shL.join(', ') : '—'} · ☀ ${flL.length ? flL.join(', ') : '—'}`;
        }

        // tarjetas de tripulación
        $$('#crewCards .crew-card').forEach(card => {
            const k = card.dataset.sec, sc = G.sec[k];
            setBar(card.querySelector('.b-o2'), sc.o2); card.querySelector('.t-o2').textContent = Math.round(sc.o2);
            setBar(card.querySelector('.b-en'), sc.en); card.querySelector('.t-en').textContent = Math.round(sc.en);
            const st = card.querySelector('.status');
            let txt = 'ONLINE', cls = 'status';
            if (sc.blackout > 0) { txt = `NO POWER ${Math.ceil(sc.blackout)} s`; cls += ' bad'; }
            else if (sc.en <= 0) { txt = 'BATTERY 0'; cls += ' bad'; }
            else if (sc.o2 < 20) { txt = 'LOW O₂'; cls += ' bad'; }
            else if (sc.link > 0) { txt = `NO LINK ${Math.ceil(sc.link)} s`; cls += ' warn'; }
            else if (k === 'gigi' && G.delegated) { txt = 'CONTROL: UKI'; cls += ' warn'; }
            st.textContent = txt; st.className = cls;
        });

        // estadísticas
        $('#statHull').textContent = '♥'.repeat(G.hull) + '♡'.repeat(CFG.hull - G.hull);
        setBar($('#barDose'), G.dose, CFG.doseLimit);
        $('#statDose').textContent = fmt1(G.dose) + ' mSv';
        $('#statSci').textContent = Math.round(G.science);

        // registro
        const lg = G.log.slice(-6).map(l => `<p class="${l.cls}">[${mmss(l.t)}] ${l.msg}</p>`).join('');
        const ml = $('#missionLog');
        if (ml.dataset.n !== String(G.log.length) + G.log[G.log.length - 1]?.msg || force) { ml.innerHTML = lg; ml.dataset.n = String(G.log.length) + G.log[G.log.length - 1]?.msg; }

        // botones del jugador
        const mineOnline = online(G.role);
        $$(`.panel[data-sec="${G.role}"] .cbtn[data-act="req"]`).forEach(b => { b.disabled = !mineOnline; });
        if (G.role === 'gigi') {
            const db = $('#panelGigi .ctrl-row .deleg');
            db.disabled = online('gigi') || G.delegated || G.delegWindow <= 0;
            db.classList.toggle('pulse', !db.disabled);
        }
    }

    /* ------------------------------------------------------------------
       FIN DE LA MISIÓN · reporte con lecciones
       ------------------------------------------------------------------ */
    function endMission(reason, who) {
        if (G.over) return;
        G.over = true;
        G.paused = true;
        updateUI(true);
        const R = G.R, st = G.stats, T = Math.max(1, G.t);
        const win = reason === 'win';
        const sciGoal = Math.round(R.dur * R.sciMul);
        let stars = 0;
        if (win) stars++;
        if (G.dose < CFG.doseLimit / 2) stars++;
        if (G.science >= sciGoal) stars++;
        const avg = k => st.acc[k] / T;
        const why = {
            win: `Mission accomplished! The crew reached ${R.toName}.`,
            hull: 'The ship\'s hull broke after too many hits.',
            dose: `The crew got too much radiation (more than ${CFG.doseLimit} mSv) and had to turn back.`,
            o2: `${who ? SEC[who].name : 'Someone'} ran out of oxygen. Mission aborted.`,
            quit: 'You left the mission. Try again with a different strategy!'
        }[reason];
        sfx[win ? 'ok' : 'alarm']();

        const lessons = [];
        lessons.push(`☢ You received <b>${fmt1(G.dose)} mSv</b>: about ${Math.round(G.dose / 0.1).toLocaleString('en-US')} chest X-rays, or about ${Math.max(1, Math.round(G.dose / 0.35)).toLocaleString('en-US')} days on the Space Station. ` +
            (R.id === 'luna' ? 'Outside Earth\'s magnetic field there is no natural shield: that\'s why going to the Moon is the riskiest trip.' : 'Earth\'s magnetic field protected you from most of the radiation.'));
        lessons.push(`⚖ On average you put <b>${fmt1(avg('shield'))} ⚡ into shields</b> and <b>${fmt1(avg('science'))} ⚡ into science</b>. ` +
            (avg('science') > avg('shield') ? 'You did more science, but radiation got in more easily.' : 'You stayed well protected, but did less science. That\'s exactly the choice real mission planners make!') +
            ` ${fmt1(st.doseFlare)} mSv of your dose came from solar flares.`);
        lessons.push(`🫁 Life support recycled <b>${Math.round(st.o2Recycled)}</b> units of oxygen. ` +
            (R.id === 'luna' ? 'On long missions you can\'t carry all the oxygen you need: you have to recycle it (the ISS makes oxygen from water).' : 'On short missions the oxygen you bring is almost enough; on long ones you have to recycle it.'));
        if (st.linkLoss || st.mcLost || st.reqLost) lessons.push(`📡 Solar flares knocked out the radio ${st.linkLoss} ${st.linkLoss === 1 ? 'time' : 'times'}${st.reqLost ? ` and ${st.reqLost} requests never arrived` : ''}${st.mcLost ? `; ${st.mcLost} alerts from Earth were lost because comms had 0 ⚡` : ''}. More ⚡ in comms = fewer dropouts, but less energy for everything else.`);
        if (R.delay > 0) lessons.push(`⏱ Alerts from Earth arrived <b>${R.delay} s</b> late: the signal travels at the speed of light and still takes time. To Mars it would take 3 to 22 minutes!`);
        if (st.badAdvice) lessons.push(`✖ ${st.badAdvice} wrong ${st.badAdvice === 1 ? 'warning sent' : 'warnings sent'} the ship into a meteor shower. On a real mission, navigation double-checks the data.`);
        if (st.drift > 3) lessons.push(`🕹 The ship flew ${Math.round(st.drift)} s with no pilot. Handing over control in time saves missions.`);
        if (st.shots) lessons.push(`🔫 Gigi fired ${st.shots} times (using ${Math.round(st.shots * CFG.shotCost)} ⚡). Dodging is free; shooting is not.`);
        const fl = st.flares.length ? st.flares : G.events.filter(e => e.type === 'flare').map(e => e.flare);
        lessons.push(`🛰 This mission's solar storms were based on real flares (NASA DONKI · ${srcTxt(SpaceData.state.flareSource)}): ` +
            fl.map(f => `${f.classType} (${SpaceData.fmtDate(f.peakTime)})`).join(', ') + '.');

        $('#endBox').innerHTML = `
            <h3 class="${win ? 'win' : 'lose'}">${win ? 'MISSION ACCOMPLISHED' : 'MISSION ABORTED'}</h3>
            <div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
            <p class="end-why">${why}</p>
            <div class="end-grid">
                <div>Time<b>${mmss(G.t)}</b>of ${mmss(R.dur)}</div>
                <div>Science<b>${Math.round(G.science)}</b>goal ${sciGoal}</div>
                <div>Radiation<b>${fmt1(G.dose)}</b>mSv (limit ${CFG.doseLimit})</div>
                <div>Hull<b>${G.hull}/${CFG.hull}</b>${st.hits} hits</div>
                <div>Uki's packages<b>${st.packets}</b>${st.denied} denied</div>
                <div>Radio blackouts<b>${st.linkLoss}</b>from flares</div>
                <div>Route warnings<b>${st.goodAdvice}✔ ${st.badAdvice}✖</b>good / bad</div>
                <div>Asteroids destroyed<b>${st.destroyed}</b>${st.holes ? st.holes + ' black hole(s)' : '&nbsp;'}</div>
            </div>
            <h4 style="color:#ffc72c;font-family:Orbitron">What you learned</h4>
            <ul class="end-lessons">${lessons.map(l => `<li>${l}</li>`).join('')}</ul>
            <p style="font-size:12px;color:#8a7a6a">★ reach the destination · ★ less than ${CFG.doseLimit / 2} mSv · ★ hit the science goal. 1 s of game ≈ 1 h of mission.</p>
            <div class="end-actions">
                <button class="btn-big small" id="btnRetry">Play again</button>
                <button class="btn-big small" id="btnChange">New route or role</button>
                <button class="btn-link" id="btnEndManual">📖 The real science</button>
            </div>`;
        $('#ovEnd').classList.remove('hidden');
        $('#btnRetry').onclick = () => startMission(R.id, G.role);
        $('#btnChange').onclick = () => { G.running = false; $('#ovEnd').classList.add('hidden'); show('scrMap'); buildMap(); };
        $('#btnEndManual').onclick = () => openManual('ciencia');
    }

    /* ------------------------------------------------------------------
       MANUAL
       ------------------------------------------------------------------ */
    const MANUAL = {
        juego: ['How to play', () => `
            <p>Ceece, Gigi and Uki travel together. Each one runs a <b>section</b> of the ship. You pick one; the AI runs the other two.</p>
            <div class="box"><b>To win</b>, reach the destination before any of these happens:
            <ul><li>♥ The hull drops to 0 (asteroid hits).</li>
            <li>☢ The radiation dose goes over ${CFG.doseLimit} mSv (game rule).</li>
            <li>🫁 A section runs out of oxygen.</li></ul></div>
            <h4>What can go wrong</h4>
            <ul>
            <li><b>Asteroid hit:</b> the wheel spins and one random section loses power for <b>30 s</b>. If it's Gigi, she must <b>hand control to Uki</b> fast (6 s) or the ship drifts.</li>
            <li><b>Solar flare:</b> if the ship flies into the orange zone it gets a lot of radiation, and the radio link with <b>Detection</b> or <b>Resources</b> can drop for 30 s.</li>
            <li><b>No Detection:</b> nobody warns about routes, and the ship can fly into a meteor shower… or something worse.</li>
            </ul>
            <h4>Keys</h4>
            <ul><li><b>P</b> or <b>Esc</b>: pause · <b>M</b>: manual (also pauses)</li>
            <li><b>Gigi:</b> ← → move, ↑ ↓ up/down, SPACE shoot, U hand over, E ask for ⚡, O ask for O₂</li>
            <li><b>Ceece:</b> 1, 2, 3 = safe route LEFT, MID, RIGHT · E/O ask for resources</li>
            <li><b>Uki:</b> click + and −, ✔ ✖ on requests; arrows to fly</li></ul>`],
        ceece: ['Ceece · Reading the data', () => `
            <p>Your job is to <b>see things first</b> and warn Gigi.</p>
            <h4>1. The radar</h4>
            <p>It's a half circle split into 3 sectors: <b>LEFT</b>, <b>MID</b> and <b>RIGHT</b> (the same lanes as on Gigi's screen). The ship is at the bottom, in the middle.</p>
            <ul><li><span style="color:#ff8b6b">● red dots</span>: a meteor shower coming in. The closer to the center, the sooner it arrives!</li>
            <li><span style="color:#ffb347">■ orange sector</span>: a solar flare is coming that way.</li>
            <li><span style="color:#7cff6b">● green dots</span>: loose asteroids already on screen.</li></ul>
            <h4>2. The sensor table</h4>
            <p>It shows how many objects are in each sector, the <b>real name</b> of the biggest asteroid (from NASA NeoWs) and its size in meters. The RADIATION column shows the flare class.</p>
            <div class="box"><b>Golden rule:</b> pick the sector that says <i>“— clear”</i> and <i>“—”</i> under radiation. That's the <b>safe route</b>. Send it with the buttons or keys 1, 2, 3.</div>
            <h4>3. Solar flare classes</h4>
            <table><tr><th>Class</th><th>Size</th><th>In the game</th></tr>
            <tr><td>C</td><td>small</td><td>a little radiation</td></tr>
            <tr><td>M</td><td>medium (10× C)</td><td>medium radiation, can knock out the radio</td></tr>
            <tr><td>X</td><td>BIG (10× M)</td><td>covers 2 lanes! almost always knocks out the radio</td></tr></table>
            <p>The number after the letter says how strong it is within its class: X9.0 is 9 times stronger than X1.0.</p>
            <p>If you give a <b>wrong warning</b>, Gigi will fly straight into the meteors. Read carefully!</p>`],
        uki: ['Uki · Energy & oxygen', () => `
            <p>Uki is the ship's artificial intelligence. The solar panels give <b>10 ⚡</b>. You decide how to share them. <b>No choice is free</b>: every ⚡ you put into one thing is taken from something else.</p>
            <table><tr><th></th><th>System</th><th>Each ⚡ gives…</th><th>If you give it 0…</th></tr>
            <tr><td>🫁</td><td>Life support</td><td>+${fmt1(CFG.vitalPer)} O₂/s to the tank (recycles air)</td><td>the tank only goes down</td></tr>
            <tr><td>🛡</td><td>Shields</td><td>−${Math.round(CFG.shieldPer * 100)}% radiation</td><td>you get all the radiation</td></tr>
            <tr><td>📡</td><td>Comms</td><td>−${Math.round(CFG.commsPer * 100)}% radio dropouts</td><td>no alerts arrive from Earth</td></tr>
            <tr><td>🔬</td><td>Science</td><td>science points (the goal of the mission!)</td><td>the mission learns nothing</td></tr>
            <tr><td>🔋</td><td>Free ⚡</td><td>+${fmt1(CFG.battPerFree)} 🔋/s to the battery</td><td>you can't send energy</td></tr></table>
            <h4>Requests</h4>
            <p>Gigi and Ceece use up energy and oxygen. When they ask, approve ✔ or deny ✖. Each package gives +${CFG.packet} and comes out of your <b>battery</b> or your <b>O₂ tank</b>.</p>
            <h4>Emergencies</h4>
            <ul><li><b>Gigi goes blind:</b> if she hands you control, <b>you fly for 30 s</b> with ← → (uses battery).</li>
            <li><b>Ceece has no link or no power:</b> the <b>RELAY</b> shows up: read your sensors and send the safe route to Gigi (−${CFG.relayCost} 🔋).</li></ul>`],
        gigi: ['Gigi · Flying', () => `
            <p>You fly the ship. There are 3 lanes: LEFT, MID and RIGHT.</p>
            <ul><li><b>← →</b> (or A, D) to move. On a touch screen: drag your finger on the game.</li>
            <li><b>SPACE</b> shoots. Each shot uses ${fmt1(CFG.shotCost)} ⚡ from your section. Dodging is free!</li>
            <li>The <b>green arrows</b> are the safe route Ceece sends you.</li>
            <li>The <b>dashed red boxes</b> warn where a solar flare will hit.</li>
            <li>If you run low on energy, ask Uki for ⚡ (key E). Low on oxygen? Ask for O₂ (key O).</li></ul>
            <div class="box"><b>If a hit leaves you blind</b> you have 6 seconds to press <b>U</b> and <b>hand control to Uki</b>. If not, the ship flies on its own… with no direction.</div>`],
        ciencia: ['The real science', () => `
            <h4>☢ Radiation</h4>
            <p>Space is full of particles and light with so much energy that they can pass through your body. The amount a person gets is measured in <span class="term">millisieverts (mSv)</span>.</p>
            <table><tr><th>Situation</th><th>Approximate dose</th></tr>
            <tr><td>One chest X-ray</td><td>0.1 mSv</td></tr>
            <tr><td>One year living on Earth (natural radiation)</td><td>~2 mSv</td></tr>
            <tr><td>One day on the Space Station (ISS)</td><td>0.2 – 0.5 mSv</td></tr>
            <tr><td>Six months on the ISS</td><td>~40 – 90 mSv</td></tr>
            <tr><td>NASA's limit for an astronaut's whole career</td><td>600 mSv</td></tr></table>
            <p>In this game the mission limit is ${CFG.doseLimit} mSv (a game rule: one quarter of the career limit).</p>
            <h4>🧲 The magnetosphere</h4>
            <p>Earth is like a giant magnet. Its magnetic field pushes away many particles from the Sun. The Space Station flies <b>inside</b> that shield; the Moon is <b>outside</b> it. That's why the Moon route has more radiation.</p>
            <h4>☀ Solar flares</h4>
            <p>They are explosions on the Sun. They're ranked A, B, C, M and X; each letter is 10 times stronger than the one before. Big ones can cause <span class="term">radio blackouts</span>: that's why the radio cuts out in the game.</p>
            <h4>⏱ Communication delay</h4>
            <p>Radio travels at the speed of light: 300,000 km per second. The Moon is 384,400 km away, so a message takes <b>1.3 s</b> to arrive. To Mars it takes 3 to 22 minutes! Astronauts far away have to make decisions on their own.</p>
            <h4>🫁 Life support</h4>
            <p>The ISS recycles water and makes oxygen from it (splitting water with electricity). That uses energy: that's why life support costs ⚡ here.</p>
            <h4>🕳 Black holes near Earth?</h4>
            <p><b>No.</b> The black hole in the game is <b>fiction</b>, to show how dangerous it is to fly without data. The closest known black hole, Gaia BH1, is about 1,560 light-years away.</p>
            <h4>⏩ Squeezed time</h4>
            <p>1 second of game ≈ 1 hour of mission. A real trip to the Moon takes about 3 days.</p>`],
        datos: ['NASA data', () => {
            const s = SpaceData.state;
            const fl = s.flares.slice(0, 8).map(f => `<tr><td>${f.classType}</td><td>${SpaceData.fmtDate(f.peakTime)}</td><td>${f.activeRegionNum || '—'}</td></tr>`).join('');
            const ne = s.neos.slice(0, 6).map(n => `<tr><td>${n.name}</td><td>${n.diameter ? n.diameter.toLocaleString('en-US') + ' m' : '—'}</td><td>${n.hazardous ? 'yes' : 'no'}</td></tr>`).join('');
            return `
            <p>This game uses real, open NASA data. Status right now:</p>
            <div class="box">☀ <b>NASA DONKI</b> (solar flares, FLR endpoint): <b>${srcTxt(s.flareSource)}</b>${s.flareSource === 'live' ? ' · last 45 days' : ' · archive of real Solar Cycle 25 flares'}<br>
            ☄ <b>NASA NeoWs</b> (near-Earth asteroids, feed endpoint): <b>${srcTxt(s.neoSource)}</b>${s.neoSource === 'live' ? ' · today and the next 2 days' : ' · archive of famous asteroids'}</div>
            <h4>Flares loaded</h4><table><tr><th>Class</th><th>Peak</th><th>Active region</th></tr>${fl}</table>
            <h4>Asteroids loaded</h4><table><tr><th>Name</th><th>Max diameter</th><th>Potentially hazardous?</th></tr>${ne}</table>
            <p><b>Why this data?</b> DONKI records real solar activity: each flare's class decides how much radiation the storm carries, how many lanes it covers and whether it knocks out the radio. NeoWs gives the asteroids real names, sizes and speeds. <b>Their positions in the game are made up</b>: none of them is going to hit Earth.</p>
            <p>Sources: <a href="https://api.nasa.gov" target="_blank" rel="noopener">api.nasa.gov</a> · <a href="https://kauai.ccmc.gsfc.nasa.gov/DONKI/" target="_blank" rel="noopener">DONKI (NASA CCMC)</a> · ISS dose: NASA NTRS 20250006168.</p>`;
        }]
    };

    function openManual(tab = 'juego') {
        if (G && !G.over) G.paused = true;
        const tabs = $('#manualTabs');
        tabs.innerHTML = Object.entries(MANUAL).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${v[0]}</button>`).join('');
        $('#manualBody').innerHTML = MANUAL[tab][1]();
        tabs.querySelectorAll('button').forEach(b => b.onclick = () => openManual(b.dataset.tab));
        $('#ovManual').classList.remove('hidden');
        $('#ovPause').classList.add('hidden');
    }
    function closeManual() {
        $('#ovManual').classList.add('hidden');
        if (G && !G.over && !G.pausedByUser) G.paused = false;
        if (G && G.pausedByUser) $('#ovPause').classList.remove('hidden');
    }
    $('#btnCloseManual').addEventListener('click', closeManual);

    function togglePause(force) {
        if (!G || G.over || !$('#scrMission').classList.contains('active')) return;
        const p = force !== undefined ? force : !G.pausedByUser;
        G.pausedByUser = p;
        G.paused = p;
        $('#ovPause').classList.toggle('hidden', !p);
        $('#ovManual').classList.add('hidden');
    }
    $('#btnPause').addEventListener('click', () => togglePause());
    $('#btnResume').addEventListener('click', () => togglePause(false));
    $('#btnPauseManual').addEventListener('click', () => openManual('juego'));
    $('#btnQuit').addEventListener('click', () => { G.pausedByUser = false; $('#ovPause').classList.add('hidden'); G.paused = false; endMission('quit'); });
    $('#btnManual').addEventListener('click', () => openManual(G ? (G.role === 'ceece' ? 'ceece' : G.role === 'uki' ? 'uki' : 'gigi') : 'juego'));
    $('#btnSound').addEventListener('click', e => { soundOn = !soundOn; e.currentTarget.textContent = soundOn ? '🔊' : '🔇'; });

    /* ------------------------------------------------------------------
       ENTRADAS: clics, teclado, táctil
       ------------------------------------------------------------------ */
    game.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (!b || !G || b.disabled) return;
        const act = b.dataset.act;
        const panel = b.closest('.panel');
        const sec = panel ? panel.dataset.sec : null;
        if (act === 'manual') return openManual(b.dataset.tab || 'juego');
        if (G.over || G.paused) return;
        if (sec && sec !== G.role) return;
        if (!online(G.role) && act !== 'delegate') { sfx.err(); return; }
        switch (act) {
            case 'safe': sendSafe(+b.dataset.lane, 'ceece'); break;
            case 'flare': sendWarn(+b.dataset.lane, 'ceece'); break;
            case 'req': requestRes(G.role, b.dataset.res); break;
            case 'fire': tryFire(); break;
            case 'delegate': if (G.role === 'gigi') delegate(); break;
            case 'send': deliver(b.dataset.to, b.dataset.res); break;
            case 'approve': answer(+b.dataset.id, true); sfx.ok(); break;
            case 'deny': answer(+b.dataset.id, false); break;
            case 'budget': changeBudget(b.dataset.sys, +b.dataset.d); break;
            case 'relay': relay(+b.dataset.lane); break;
        }
    });

    // mantener presionado: mover / disparar (pantallas táctiles)
    $$('.cmb-ctrl .cbtn[data-act="move"]').forEach(b => {
        const on = e => { e.preventDefault(); if (G) G.touchDir = +b.dataset.dir; };
        const off = () => { if (G) G.touchDir = 0; };
        b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off);
    });
    const fireBtn = $('.cmb-ctrl .cbtn.fire');
    fireBtn.addEventListener('pointerdown', () => { if (G) G.fireHeld = true; });
    ['pointerup', 'pointerleave'].forEach(ev => fireBtn.addEventListener(ev, () => { if (G) G.fireHeld = false; }));

    const canvasX = e => { const r = cv.getBoundingClientRect(); return (e.clientX - r.left) * cv.width / r.width; };
    const canPilot = () => G && ((G.role === 'gigi' && controller() === 'gigi') || (G.role === 'uki' && controller() === 'uki'));
    cv.addEventListener('pointerdown', e => { if (canPilot()) { G.pointerX = canvasX(e); cv.setPointerCapture(e.pointerId); } });
    cv.addEventListener('pointermove', e => { if (G && G.pointerX != null) G.pointerX = canvasX(e); });
    ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { if (G) G.pointerX = null; }));

    const keyMap = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ' ': 'fire' };
    document.addEventListener('keydown', e => {
        if (!G || !$('#scrMission').classList.contains('active')) return;
        const k = e.key;
        if (k === 'p' || k === 'P' || k === 'Escape') {
            e.preventDefault();
            if (!$('#ovManual').classList.contains('hidden')) closeManual(); else togglePause();
            return;
        }
        if (k === 'm' || k === 'M') { e.preventDefault(); openManual(G.role); return; }
        if (G.over || G.paused) return;
        if (keyMap[k]) { e.preventDefault(); G.keys[keyMap[k]] = true; }
        if (!online(G.role)) { if ((k === 'u' || k === 'U') && G.role === 'gigi') delegate(); return; }
        if ((k === 'u' || k === 'U') && G.role === 'gigi') delegate();
        if ((k === 'e' || k === 'E') && G.role !== 'uki') requestRes(G.role, 'en');
        if ((k === 'o' || k === 'O') && G.role !== 'uki') requestRes(G.role, 'o2');
        if (['1', '2', '3'].includes(k)) {
            if (G.role === 'ceece') sendSafe(+k - 1, 'ceece');
            else if (G.role === 'uki' && !ceeceCanSend()) relay(+k - 1);
        }
    });
    document.addEventListener('keyup', e => { if (G && keyMap[e.key]) G.keys[keyMap[e.key]] = false; });
    window.addEventListener('blur', () => { if (G) G.keys = {}; });

    /* ------------------------------------------------------------------
       BUCLE PRINCIPAL
       ------------------------------------------------------------------ */
    let last = performance.now(), uiT = 0;
    function frame(now) {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (G && G.running && $('#scrMission').classList.contains('active')) {
            for (let i = 0; i < (window.__spacockSpeed || 1); i++) if (!G.paused && !G.rouletteOn && !G.over) step(dt);
            draw();
            drawRadar();
            uiT -= dt;
            if (uiT <= 0 && !G.over) { updateUI(); uiT = 0.1; }
        } else if ($('#scrMap').classList.contains('active')) {
            uiT -= dt;
            if (uiT <= 0) { drawMap(mapHL); uiT = 0.1; }
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // Para pruebas en la consola del navegador
    window.Spacock = { get state() { return G; }, get ctl() { return G && controller(); }, startMission, ROUTES };
})();
