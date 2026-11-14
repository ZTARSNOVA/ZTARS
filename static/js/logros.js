/* ============ FRASCO DE LOGROS — Matter.js ============ */
(function () {
  const canvas = document.getElementById('jar-canvas');
  if (!window.Matter || !canvas) return;

  const { Engine, Bodies, Body, Composite, Mouse, MouseConstraint } = Matter;

  const ctx  = canvas.getContext('2d');
  const wrap = canvas.closest('.jar-body');
  const H    = 460;                                   // alto del frasco
  const T    = 60;                                    // grosor de paredes
  const DPR  = Math.min(window.devicePixelRatio || 1, 2);
  const STEP = 1000 / 60;                             // paso fijo de la física
  const MAXV = 16;                                    // velocidad máxima de una pieza
  let W = wrap.clientWidth || 600;

  const small  = W < 520;
  const D      = small ? 76 : 100;                    // diámetro de cada pieza
  const COPIES = small ? 2 : 3;                       // cuántas veces cae cada imagen

  /* ---------- Piezas: tus imágenes recortadas en círculo ---------- */
  const BADGES = [
    { src: './static/images/Educacion.png', ring: '#00a8e8' },
    { src: './static/images/MKT.png',       ring: '#f9c80e' },
    { src: './static/images/IA.png',        ring: '#e63946' },
    { src: './static/images/Space.png',     ring: '#f4a261' },
    { src: './static/images/Inventor.png',  ring: '#3cc027' },
    { src: './static/images/zee.png',       ring: '#ffffff' },
    { src: './static/images/logo.png',      ring: '#ffffff', bg: '#1a4fd4' }
  ];

  /* ---------- Motor y paredes ---------- */
  const engine = Engine.create();
  engine.gravity.y = 1.2;

  const wallOpts = { isStatic: true, restitution: 0.3, friction: 0.1 };
  let walls  = [];
  let sealed = false;                                 // tapa superior (se activa cuando todo cayó)

  function buildWalls() {
    Composite.remove(engine.world, walls);
    walls = [
      Bodies.rectangle(W / 2, H + T / 2 - 12, W * 2, T, wallOpts),   // suelo
      Bodies.rectangle(-T / 2 + 10, -H, T, H * 6, wallOpts),         // pared izquierda
      Bodies.rectangle(W + T / 2 - 10, -H, T, H * 6, wallOpts)       // pared derecha
    ];
    if (sealed) walls.push(Bodies.rectangle(W / 2, -T / 2, W * 2, T, wallOpts)); // tapa
    Composite.add(engine.world, walls);
  }

  function sizeCanvas() {
    canvas.width  = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.height = H + 'px';
    canvas.setAttribute('data-pixel-ratio', DPR);
  }

  sizeCanvas();
  buildWalls();

  /* ---------- Crear las piezas cuando cada imagen carga ---------- */
  const pieces = [];
  let expected = BADGES.length * COPIES;

  BADGES.forEach((cfg, i) => {
    const img = new Image();
    img.onerror = () => {
      console.warn('No se pudo cargar:', cfg.src);
      expected -= COPIES;
    };
    img.onload = () => {
      for (let c = 0; c < COPIES; c++) {
        const n = c * BADGES.length + i;              // orden de caída (cascada)
        const body = Bodies.circle(
          D / 2 + 12 + Math.random() * (W - D - 24),
          -D - n * 60,
          D / 2 - 1,
          { restitution: 0.55, friction: 0.05, density: 0.0015 }
        );
        Body.setAngle(body, Math.random() * Math.PI * 2);
        pieces.push({ body, img, cfg });
        Composite.add(engine.world, body);
      }
    };
    img.src = cfg.src;
  });

  /* ---------- Dibujo (propio, sin Render de Matter) ---------- */
  function drawPiece({ body, img, cfg }) {
    const r = D / 2;
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = cfg.bg || '#ffffff';
    ctx.fill();

    ctx.save();
    ctx.clip();
    const w = img.naturalWidth, h = img.naturalHeight;
    const s = Math.min(w, h);                         // recorte cuadrado centrado
    const side = D * 1.2;                             // mismo zoom que tus botones (120%)
    ctx.drawImage(img, (w - s) / 2, (h - s) / 2, s, s, -side / 2, -side / 2, side, side);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = cfg.ring;
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    pieces.forEach(drawPiece);
  }

  /* ---------- Arrastrar piezas (solo mouse/escritorio) ---------- */
  if (window.matchMedia('(pointer: fine)').matches) {
    const mouse = Mouse.create(canvas);
    mouse.pixelRatio = DPR;
    Composite.add(engine.world, MouseConstraint.create(engine, {
      mouse,
      constraint: { stiffness: 0.2, damping: 0.1, render: { visible: false } }
    }));
    // Que la rueda siga haciendo scroll de la página sobre el canvas
    ['wheel', 'mousewheel', 'DOMMouseScroll'].forEach(evt =>
      canvas.removeEventListener(evt, mouse.mousewheel));
  }

  /* ---------- El SCROLL sacude el frasco ---------- */
  const clamp = v => Math.max(-MAXV, Math.min(MAXV, v));

  // k: fuerza 0..1  |  dir: 1 = scroll hacia abajo (las piezas saltan), -1 = hacia arriba
  function kick(k, dir) {
    pieces.forEach(({ body }) => {
      Body.setVelocity(body, {
        x: clamp(body.velocity.x + (Math.random() - 0.5) * k * 12),
        y: clamp(body.velocity.y - dir * k * (4 + Math.random() * 5))
      });
      Body.setAngularVelocity(body, body.angularVelocity + (Math.random() - 0.5) * k * 0.5);
    });
  }

  let visible = false, lastY = window.scrollY, ticking = false;

  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const d = window.scrollY - lastY;
      lastY = window.scrollY;
      ticking = false;
      if (visible && Math.abs(d) > 2) kick(Math.min(Math.abs(d) / 40, 1), Math.sign(d));
    });
  }, { passive: true });

  // Tap en móvil = sacudida
  canvas.addEventListener('pointerdown', () => kick(0.7, 1));

  /* ---------- Bucle: física + dibujo ---------- */
  let rafId = null, last = 0, acc = 0;

  function frame(t) {
    rafId = requestAnimationFrame(frame);
    acc += Math.min(t - last, 100);
    last = t;
    while (acc >= STEP) { Engine.update(engine, STEP); acc -= STEP; }

    // Cuando todas las piezas ya están dentro, cierra la tapa para que no salgan
    if (!sealed && expected > 0 && pieces.length === expected &&
        pieces.every(p => p.body.position.y > D / 2)) {
      sealed = true;
      buildWalls();
    }
    draw();
  }

  function start() {
    if (rafId) return;
    last = performance.now();
    acc = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stop() {
    cancelAnimationFrame(rafId);
    rafId = null;
  }

  // Pausa todo si el frasco no está en pantalla (y las piezas caen al entrar)
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    visible ? start() : stop();
  }, { rootMargin: '100px' }).observe(canvas);

  /* ---------- Responsive ---------- */
  window.addEventListener('resize', () => {
    const w = wrap.clientWidth;
    if (!w || w === W) return;
    W = w;
    sizeCanvas();
    buildWalls();
    pieces.forEach(({ body }) => {
      const x = Math.min(Math.max(body.position.x, D / 2 + 12), W - D / 2 - 12);
      Body.setPosition(body, { x, y: body.position.y });
    });
    draw();
  });
})();