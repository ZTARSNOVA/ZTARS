/* =====================================================================
   SPACOCK INVADERS · Datos reales de la NASA
   ---------------------------------------------------------------------
   1) NASA DONKI  (Space Weather Database Of Notifications, Knowledge,
      Information) → fulguraciones solares reales (endpoint FLR).
   2) NASA NeoWs  (Near Earth Object Web Service) → asteroides reales
      que pasan cerca de la Tierra en estos días.

   Si la llamada en vivo falla (sin internet, límite de DEMO_KEY, etc.)
   el juego usa un ARCHIVO de eventos reales ya ocurridos y lo indica
   en pantalla como "ARCHIVO" (nunca lo presenta como "EN VIVO").

   ► Consigue tu propia clave gratis en https://api.nasa.gov y pégala
     abajo. DEMO_KEY permite ~30 consultas por hora por dirección IP.
   ===================================================================== */

const NASA_API_KEY = 'DEMO_KEY';

const SpaceData = (() => {

    /* ---------- ARCHIVO: fulguraciones reales del Ciclo Solar 25 ----------
       Fecha, clase (rayos X medidos por los satélites GOES) y región activa.
       Estos mismos eventos aparecen catalogados en NASA DONKI. */
    const FLARE_ARCHIVE = [
        { classType: 'X9.0', peakTime: '2024-10-03T12:18Z', activeRegionNum: 13842, note: 'Strongest of Solar Cycle 25' },
        { classType: 'X8.7', peakTime: '2024-05-14T16:51Z', activeRegionNum: 13664, note: 'Strongest since 2017 at the time' },
        { classType: 'X7.1', peakTime: '2024-10-01T22:20Z', activeRegionNum: 13842, note: '' },
        { classType: 'X3.9', peakTime: '2024-05-10T06:54Z', activeRegionNum: 13664, note: 'Region behind the May 2024 auroras' },
        { classType: 'X3.3', peakTime: '2024-10-24T03:57Z', activeRegionNum: 13869, note: '' },
        { classType: 'X2.9', peakTime: '2026-02-02T00:36Z', activeRegionNum: 14366, note: '' },
        { classType: 'X2.7', peakTime: '2025-05-14T08:19Z', activeRegionNum: 14087, note: '' },
        { classType: 'X2.5', peakTime: '2026-04-24T01:07Z', activeRegionNum: 14419, note: '' },
        { classType: 'X2.3', peakTime: '2024-11-06T13:40Z', activeRegionNum: 13883, note: '' },
        { classType: 'X1.8', peakTime: '2025-11-04T17:34Z', activeRegionNum: 14274, note: '' },
        { classType: 'X1.7', peakTime: '2025-11-09T07:35Z', activeRegionNum: 14274, note: '' }
    ];

    /* ---------- ARCHIVO: asteroides cercanos reales ---------- */
    const NEO_ARCHIVE = [
        { name: '99942 Apophis', diameter: 340, speed: 7.4, missLD: 0.1, hazardous: true, fact: 'Will pass ~32,000 km above Earth\'s surface on Apr 13, 2029, without hitting it.' },
        { name: '101955 Bennu', diameter: 490, speed: null, missLD: null, hazardous: true, fact: 'The OSIRIS-REx mission brought samples of it to Earth in 2023.' },
        { name: '162173 Ryugu', diameter: 900, speed: null, missLD: null, hazardous: false, fact: 'Japan\'s Hayabusa2 brought samples of it back in 2020.' },
        { name: '65803 Didymos', diameter: 780, speed: null, missLD: null, hazardous: true, fact: 'Its moon Dimorphos was nudged by the DART mission in 2022.' },
        { name: 'Dimorphos', diameter: 160, speed: null, missLD: null, hazardous: false, fact: 'The DART spacecraft crashed into it on purpose to change its orbit.' },
        { name: '433 Eros', diameter: 16800, speed: null, missLD: null, hazardous: false, fact: 'The NEAR Shoemaker spacecraft landed on it in 2001.' },
        { name: '2024 YR4', diameter: 60, speed: null, missLD: null, hazardous: false, fact: 'In 2025 an Earth impact in 2032 was ruled out.' },
        { name: '2024 MK', diameter: 150, speed: null, missLD: 0.77, hazardous: true, fact: 'Passed ~295,000 km from Earth on Jun 29, 2024.' },
        { name: '2023 BU', diameter: 6, speed: null, missLD: 0.03, hazardous: false, fact: 'Passed just ~3,600 km above South America in January 2023.' },
        { name: '2024 PT5', diameter: 10, speed: null, missLD: null, hazardous: false, fact: 'Was a temporary "mini-moon" of Earth in 2024.' }
    ];

    const state = {
        flares: [],          // [{classType, peakTime, activeRegionNum, note}]
        neos: [],            // [{name, diameter, speed, missLD, hazardous, fact}]
        flareSource: 'archive',  // 'live' | 'archive'
        neoSource: 'archive',
        fetchedAt: null,
        ready: false
    };

    const iso = d => d.toISOString().slice(0, 10);

    function cacheGet(key) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return null;
            const obj = JSON.parse(raw);
            if (Date.now() - obj.t > 60 * 60 * 1000) return null; // 1 hora
            return obj.v;
        } catch (e) { return null; }
    }
    function cacheSet(key, v) {
        try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch (e) { /* sin almacenamiento */ }
    }

    async function fetchJSON(url, ms = 7000) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), ms);
        try {
            const r = await fetch(url, { signal: ctrl.signal });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return await r.json();
        } finally { clearTimeout(timer); }
    }

    async function loadFlares() {
        const cached = cacheGet('spacock_flr');
        if (cached) return cached;
        const end = new Date();
        const start = new Date(end.getTime() - 45 * 864e5);
        const url = `https://api.nasa.gov/DONKI/FLR?startDate=${iso(start)}&endDate=${iso(end)}&api_key=${NASA_API_KEY}`;
        const data = await fetchJSON(url);
        const list = (Array.isArray(data) ? data : [])
            .filter(f => f && f.classType)
            .map(f => ({
                classType: f.classType,
                peakTime: f.peakTime || f.beginTime,
                activeRegionNum: f.activeRegionNum || null,
                note: f.sourceLocation ? 'Location ' + f.sourceLocation : ''
            }));
        if (!list.length) throw new Error('DONKI returned no flares for the period');
        cacheSet('spacock_flr', list);
        return list;
    }

    async function loadNeos() {
        const cached = cacheGet('spacock_neo');
        if (cached) return cached;
        const start = new Date();
        const end = new Date(start.getTime() + 2 * 864e5);
        const url = `https://api.nasa.gov/neo/rest/v1/feed?start_date=${iso(start)}&end_date=${iso(end)}&api_key=${NASA_API_KEY}`;
        const data = await fetchJSON(url);
        const out = [];
        Object.values(data.near_earth_objects || {}).forEach(day => day.forEach(n => {
            const ca = (n.close_approach_data || [])[0] || {};
            out.push({
                name: (n.name || '').replace(/[()]/g, '').trim(),
                diameter: Math.round(n.estimated_diameter?.meters?.estimated_diameter_max || 0),
                speed: +(+ca.relative_velocity?.kilometers_per_second || 0).toFixed(1),
                missLD: +(+ca.miss_distance?.lunar || 0).toFixed(1),
                hazardous: !!n.is_potentially_hazardous_asteroid,
                fact: `Closest approach: ${ca.close_approach_date || '—'} at ${(+ca.miss_distance?.lunar || 0).toFixed(1)} lunar distances.`
            });
        }));
        if (!out.length) throw new Error('NeoWs empty');
        cacheSet('spacock_neo', out);
        return out;
    }

    async function init(onLog) {
        const log = onLog || (() => {});
        const [fr, nr] = await Promise.allSettled([loadFlares(), loadNeos()]);
        if (fr.status === 'fulfilled') {
            state.flares = fr.value;
            state.flareSource = 'live';
            log(`DONKI OK › ${state.flares.length} real solar flares (last 45 days)`);
        } else {
            state.flares = FLARE_ARCHIVE.slice();
            state.flareSource = 'archive';
            log('DONKI no response › using real Solar Cycle 25 ARCHIVE');
        }
        if (nr.status === 'fulfilled') {
            state.neos = nr.value;
            state.neoSource = 'live';
            log(`NeoWs OK › ${state.neos.length} real near-Earth asteroids (today +2 days)`);
        } else {
            state.neos = NEO_ARCHIVE.slice();
            state.neoSource = 'archive';
            log('NeoWs no response › using ARCHIVE of famous asteroids');
        }
        state.fetchedAt = new Date();
        state.ready = true;
        return state;
    }

    /* Convierte "X9.0" en datos útiles para el juego */
    function flareInfo(classType) {
        const letter = (classType || 'C1.0')[0].toUpperCase();
        const num = parseFloat((classType || 'C1.0').slice(1)) || 1;
        const base = { A: 0.2, B: 0.4, C: 1, M: 4, X: 12 }[letter] || 1;
        const power = base * (1 + Math.log10(Math.max(1, num)));
        const words = {
            A: 'very weak', B: 'weak', C: 'small', M: 'medium', X: 'BIG'
        }[letter] || 'small';
        return { letter, num, power, words, lanes: letter === 'X' ? 2 : 1 };
    }

    function pickFlare() {
        const pool = state.flares.length ? state.flares : FLARE_ARCHIVE;
        // mayor probabilidad de las más intensas para que el juego sea emocionante,
        // pero siempre con un evento real
        const weighted = pool.map(f => ({ f, w: 1 + flareInfo(f.classType).power / 6 }));
        let r = Math.random() * weighted.reduce((a, b) => a + b.w, 0);
        for (const it of weighted) { r -= it.w; if (r <= 0) return it.f; }
        return pool[0];
    }

    function pickNeo() {
        const pool = state.neos.length ? state.neos : NEO_ARCHIVE;
        return pool[Math.floor(Math.random() * pool.length)];
    }

    function fmtDate(t) {
        if (!t) return '—';
        const d = new Date(t);
        if (isNaN(d)) return t;
        return d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
    }

    return { init, state, flareInfo, pickFlare, pickNeo, fmtDate, FLARE_ARCHIVE, NEO_ARCHIVE };
})();
