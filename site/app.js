// PawCoup local studio. Motion and geometry live in the same modules as the desktop application.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const rig = PawRig,
    library = PawClips,
    ids = rig.ids;
  const clips = library.clips,
    names = library.names;
  const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
  const TAU = 2 * Math.PI,
    reduce = matchMedia('(prefers-reduced-motion: reduce)');
  function node(tag, parent, text) {
    const n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  }
  function button(parent, text, action, title) {
    const b = node('button', parent, text);
    b.type = 'button';
    b.onclick = action;
    if (title) {
      b.title = title;
      b.setAttribute('aria-label', title);
    }
    return b;
  }
  function read(key, fallback) {
    try {
      return localStorage.getItem('pawcoup.' + key) || fallback;
    } catch {
      return fallback;
    }
  }
  function store(key, val) {
    try {
      localStorage.setItem('pawcoup.' + key, val);
    } catch {}
  }
  for (const id of ids) {
    // The same recipe restores the palette, proportions and all three accessory slots.
    const recipe = read('look.' + id, '');
    if (recipe) try { PawCustomize.restore(id, recipe); } catch { /* keep malformed data for manual recovery */ }
  }
  const zoom = () => Math.min(2, devicePixelRatio || 1);
  function surface(canvas, width = canvas.clientWidth, height = canvas.clientHeight) {
    const ratio = zoom(),
      w = Math.round(width * ratio),
      h = Math.round(height * ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, width, height);
    return g;
  }
  function disc(g, x, y, rx, ry, color) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fillStyle = color;
    g.fill();
  }
  function poseAt(key, time, angle) {
    const pose = clips[key].pose(clamp(time, 0, 1));
    pose.root.yaw += angle;
    return pose;
  }
  function sample(g, key, phase, x, y, k, angle = 0, bones = false, silhouette = false, quality = 0) {
    rig.draw(g, poseAt(key, phase, angle), {
      x,
      y,
      scale: k * animal().scale,
      bones,
      silhouette,
      quality,
      outline: !silhouette,
    });
  }
  const animal = () => rig.ANIMALS[rig.coat];
  const label = (key) =>
    key === 'signature' ? animal().signature : key === 'voice' ? animal().voice : clips[key].label;
  const phase = (key, n) => n / (clips[key].frames - (clips[key].loop ? 0 : 1));
  const press = (el, on) => el.setAttribute('aria-pressed', String(on));
  const current = (parent, attr, val) =>
    parent.querySelectorAll('[data-' + attr + ']').forEach((el) => press(el, el.dataset[attr] === String(val)));
  let route = '',
    compact = false;
  let volume = clamp(Number(read('volume', '45')) || 45, 1, 100),
    muted = read('sound', 'off') !== 'on';
  function sound(kind) {
    if (!muted) PawSound.play(rig.coat, kind, volume / 100);
  }
  function syncVolume() {
    press($('sound'), !muted);
    $('sound').title = muted ? '开启音效' : '关闭音效';
    $('sound').setAttribute('aria-label', $('sound').title);
    $('vol').value = muted ? 0 : volume;
    store('volume', volume);
    store('sound', muted ? 'off' : 'on');
  }
  $('sound').onclick = () => {
    muted = !muted;
    syncVolume();
    sound('voice');
  };
  $('vol').oninput = (e) => {
    const v = Number(e.target.value);
    muted = !v;
    if (v) volume = v;
    syncVolume();
  };
  $('vol').onchange = () => {
    if (route === 'play') demo('voice');
    else sound('voice');
  };
  syncVolume();

  // Only real playground interactions count. Preview buttons and
  // autonomous performances share the clips but never earn a check.
  const discoveries = [...$('discovery').querySelectorAll('[data-find]')];
  const found = new Set(read('discovery', '').split(',').filter((key) =>
    discoveries.some((li) => li.dataset.find === key)));
  function showDiscovery() {
    for (const item of discoveries) {
      const done = found.has(item.dataset.find);
      item.classList.toggle('done', done);
      item.setAttribute('aria-label', (done ? '已完成，' : '待探索，') + item.textContent);
    }
    $('discovered').textContent = found.size + ' / ' + discoveries.length;
  }
  function discover(key) {
    if (route !== 'play' || found.has(key)) return;
    found.add(key);
    store('discovery', [...found].join(','));
    showDiscovery();
  }
  showDiscovery();

  // Live input and demo icons.
  const moves = [
    ['move', '移动', 'walk', 0.29],
    ['left', '左键', 'pawLeft', 0.35],
    ['right', '右键', 'pawRight', 0.35],
    ['both', '中键', 'pawBoth', 0.42],
    ['drag', '拖动线球', 'stretch', 0.34],
    ['load', '加载', 'loading', 0.55],
    ['scroll', '滚轮', 'roll', 0.658],
    ['voice', '', 'voice', 0.45],
    ['gentle', '', 'signature', 0.52],
    ['reaction', '', 'reaction', 0.5],
    ['affection', '', 'affection', 0.5],
    ['hard', '快速摇动', 'spinFall', 0.7],
    ['rest', '休息', 'sleep', 0.47],
  ].map(([id, text, key, still]) => {
    const el = button($('moves'), null, () => demo(key));
    el.id = 'move-' + id;
    const item = {
      el,
      text,
      key,
      still,
      canvas: node('canvas', el),
      caption: node('span', el),
      hover: false,
      drawn: null,
    };
    el.onpointerenter = () => (item.hover = true);
    el.onpointerleave = () => (item.hover = false);
    return item;
  });
  let controller = null,
    W = 1,
    H = 1,
    following = false,
    firstTime = 0,
    liveScale = 1;
  let input = null,
    drag = null,
    loadingUntil = 0,
    highlighted = '',
    hits = [],
    demoKey = '',
    demoRoll = null,
    pendingDemo = '',
    demoStart = 0,
    intro = true;
  const previewPose = library.presenter();
  const field = $('field'),
    ball = { x: 0, y: 0, r: 0, vx: 0, vy: 0, rotation: 0 };
  function demo(key, preview = true) {
    if (route !== 'play') return;
    if (drag) stopDrag();
    if (preview || !following) {
      if (!following && demoRoll) {
        if (key === 'roll') {
          pendingDemo = '';
          demoRoll.push(performance.now());
          return;
        }
        if (demoRoll.tucked) {
          pendingDemo = key;
          return;
        }
      }
      demoRoll = key === 'roll' ? library.rollTrack(1) : null;
      pendingDemo = '';
      following = false;
      input = null;
      hits = [];
      field.classList.remove('follow');
      $('hint').style.opacity = '0';
      demoKey = key;
      demoStart = performance.now();
      if (key === 'voice') sound('voice');
      if (['signature', 'reaction', 'affection'].includes(key)) sound('special');
      if (key.startsWith('paw')) sound('hit');
      if (key === 'roll') sound('roll');
      if (key === 'spinFall') sound('fall');
      if (key === 'stretch') {
        sound('drag');
        ball.vx = -W * 0.53;
        ball.vy = -H * 0.23;
      }
      return;
    }
    if (key === 'loading') {
      loadingUntil = loadingUntil ? 0 : performance.now() + 4100;
      controller.setLoading(loadingUntil > 0);
    } else {
      controller.setLoading(false);
      loadingUntil = 0;
      controller.trigger(key === 'sleep' ? 'lieDown' : key);
    }
    if (key === 'stretch') {
      ball.vx = -W * 0.53;
      ball.vy = -H * 0.23;
    }
  }
  function updateBadges(key, now, force = false) {
    const active = key === 'run' ? 'walk' : ['sit', 'lieDown', 'wake'].includes(key) ? 'sleep' : key;
    for (const m of moves) {
      const big = m.canvas.clientWidth,
        high = m.canvas.clientHeight;
      const lit = m.key === active;
      if (force || highlighted !== active) m.el.classList.toggle('on', lit);
      const t =
        (m.hover || lit) && !reduce.matches
          ? ((Math.floor(now / 65) * 0.065) / clips[m.key].duration) % 1
          : m.still;
      if (!force && m.drawn === t) continue;
      const g = surface(m.canvas);
      sample(
        g,
        m.key,
        t,
        big / 2,
        high * (m.key === 'roll' ? 0.75 : 0.81),
        Math.min(big / 151, high / (m.key === 'roll' ? 161 : animal().tall ? 157 : 141)),
        m.key === 'roll' ? -1.12 : m.key === 'walk' || m.key === 'stretch' ? -0.86 : -0.24,
      );
      m.drawn = t;
    }
    highlighted = active;
  }
  $('discovery').ontoggle = () => {
    if (route !== 'play' || !controller) return;
    // Keep the scene and progress in place as the row changes height.
    W = field.clientWidth;
    H = field.clientHeight;
    controller.setBounds(W, H);
    for (const el of $('files').children) place(el, el.offsetLeft, el.offsetTop);
  };
  function resetField() {
    W = field.clientWidth;
    H = field.clientHeight;
    liveScale = clamp(Math.min(H / 250, W / 335), 0.8, 1.32);
    controller = PawController.create({ x: W * 0.5, y: H * 0.57, scale: liveScale });
    controller.setBounds(W, H);
    controller.on('gesture', discover);
    controller.on('hit', (e) => {
      sound('hit');
      hits.push({ x: e.x, y: e.y, at: performance.now() });
      const dx = ball.x - e.x,
        dy = ball.y - e.y,
        len = Math.hypot(dx, dy);
      if (len < ball.r + 40 && drag?.target !== 'ball') {
        ball.vx = clamp(dx * 24, -650, 650) + (dx < 0 ? -130 : 130);
        ball.vy = clamp(dy * 19, -470, 470);
      }
    });
    controller.on('state', (e) => {
      const kind = {
        spinFall: 'fall',
        signature: 'special',
        reaction: 'special',
        affection: 'special',
        sleep: 'sleep',
        roll: 'roll',
        stretch: 'drag',
      }[e.state];
      if (kind && !e.autonomous) sound(kind);
    });
    controller.on('voice', () => sound('voice'));
    Object.assign(ball, { x: W * 0.76, y: H * 0.68, r: clamp(Math.min(W, H) * 0.052, 14, 27), vx: 0, vy: 0 });
    firstTime = performance.now();
    intro = true;
    input = drag = null;
    following = false;
    demoKey = '';
    demoRoll = null;
    pendingDemo = '';
    loadingUntil = 0;
    hits = [];
    field.classList.remove('follow');
    $('hint').textContent = '轻摇看' + animal().signature + ' · 点线球逗它 · 长按空白处撒娇';
    $('hint').style.opacity = '1';
    for (const el of $('files').children)
      place(el, el.dataset.original ? W - 100 : el.offsetLeft, el.dataset.original ? 10 : el.offsetTop);
    updateBadges('signature', firstTime, true);
  }
  function drawBall(g) {
    const { x, y, r, rotation } = ball;
    g.save();
    g.translate(x, y);
    g.scale(r, r);
    disc(g, 0, 0.97, 1.06, 0.22, '#0000000f');
    g.lineWidth = 0.13;
    g.lineCap = 'round';
    g.strokeStyle = '#d79921';
    g.beginPath();
    g.moveTo(-0.15, 0.85);
    g.bezierCurveTo(0.42, 1.75, 1.34, 0.45, 1.8, 1.15);
    g.bezierCurveTo(2.17, 1.65, 2.21, 0.81, 2.63, 1.06);
    g.stroke();
    g.rotate(rotation);
    disc(g, 0, 0, 1.08, 1.08, '#fff');
    disc(g, 0, 0, 1, 1, '#f0ba3f');
    g.clip();
    g.lineWidth = 0.075;
    g.strokeStyle = '#b77919';
    for (let j = -3; j < 4; j++) {
      const d = j * 0.32;
      g.beginPath();
      g.moveTo(-1.2, -0.28 + d);
      g.quadraticCurveTo(-0.55, -0.74 + d, 0.18, -0.57 + d);
      g.stroke();
      g.beginPath();
      g.moveTo(-1.1 + d, 1.32);
      g.quadraticCurveTo(0.22 + d, 1.24, 0.84 + d, 0.4);
      g.stroke();
    }
    g.fillStyle = '#efb038';
    g.beginPath();
    g.moveTo(-1.1, 0.74);
    g.quadraticCurveTo(0.2, 0.04, 0.56, -1.35);
    g.lineTo(1.1, -0.68);
    g.quadraticCurveTo(0.65, 0.91, -0.48, 1.2);
    g.fill();
    for (let i = 0; i < 4; i++) {
      const k = 0.22 * i;
      g.beginPath();
      g.moveTo(-1.08 + k, 0.73 + 0.18 * i);
      g.quadraticCurveTo(0.17 + k, -0.06 + 0.15 * i, 0.58 + k, -1.3 + 0.25 * i);
      g.stroke();
    }
    g.restore();
  }
  function stepBall(dt) {
    if (drag?.target === 'ball') return;
    const fade = Math.exp(-2.8 * dt);
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.rotation += (ball.vx * dt) / ball.r;
    ball.vx *= fade;
    ball.vy *= fade;
    if (ball.x < ball.r || ball.x > W - ball.r) ball.vx *= -0.76;
    if (ball.y < ball.r || ball.y > H - ball.r) ball.vy *= -0.76;
    ball.x = clamp(ball.x, ball.r, W - ball.r);
    ball.y = clamp(ball.y, ball.r, H - ball.r);
  }
  function drawLive(now, dt) {
    const g = surface($('live'));
    stepBall(dt);
    if (loadingUntil && now >= loadingUntil) {
      controller.setLoading(false);
      loadingUntil = 0;
    }
    if (!following) {
      if (demoRoll) {
        demoRoll.advance(dt, now, !!pendingDemo);
        if (pendingDemo && demoRoll.canExit) demo(pendingDemo);
      }
      let key = demoKey || 'signature',
        clock = demoKey ? now - demoStart : now - firstTime;
      if (demoKey && (demoRoll ? demoRoll.done : clock > Math.max(1500, clips[key].duration * 1000))) {
        demoRoll = null;
        demoKey = '';
        key = 'signature';
        firstTime = now;
        intro = false;
        clock = 0;
        $('hint').style.opacity = '1';
      }
      let f = (clock / (clips[key].duration * 1000)) % 1;
      if (!demoKey) f = reduce.matches ? 0.54 : (f + (intro ? 0.38 : 0)) % 1;
      const k = Math.min(H / (animal().tall ? 188 : 170), W / 215, 3.65);
      drawBall(g);
      const pose = previewPose(
        key,
        f,
        key === 'roll' ? -1.15 : key === 'walk' ? -2.14 : -0.23,
        now,
        demoKey ? demoStart : firstTime,
        demoRoll,
      );
      rig.draw(g, pose, {
        x: W * 0.5,
        y: H * 0.46 + k * (animal().tall ? 40 : 34),
        scale: k * animal().scale,
      });
      updateBadges(key, now);
      return;
    }
    // A quiet hold on empty ground invites a hug. Real drags, notes
    // and clicks on the ball keep their own gestures and never start this.
    if (drag && !drag.target && !drag.moving && now - drag.start.t >= 520) {
      stopDrag();
      lastClick = null;
      controller.trigger('affection');
      discover('hold');
    }
    const c = controller.update(dt, now);
    if (input) {
      const far = c.away > 65;
      disc(g, input.x, input.y, far ? 6 : 3, far ? 6 : 3, far ? '#1115' : '#1118');
    }
    hits = hits.filter((hit) => now - hit.at < 460);
    for (const hit of hits) {
      const t = clamp((now - hit.at) / 460, 0, 1),
        r = 10 + 34 * (1 - (1 - t) ** 3);
      g.globalAlpha = 1 - t;
      disc(g, hit.x, hit.y, r, r * 0.4, '#0001');
      g.lineWidth = 2;
      g.strokeStyle = 'white';
      g.stroke();
      g.globalAlpha = 1;
    }
    const near = ball.y >= c.y && drag?.target !== 'ball';
    if (!near) drawBall(g);
    // Keep long ears and raised paws inside the bounded playground, even at its edges.
    const frame = PawPaint.prepare(c.pose);
    frame.alignStrike(c);
    const anchor = PawPaint.fit(frame.box, c, W, H, 3);
    controller.setPlacement(anchor);
    frame.draw(g, anchor);
    for (const hit of hits) PawPaint.sparks(g, hit.x, hit.y, (now - hit.at) / 460, anchor.scale);
    if (near) drawBall(g);
    updateBadges(c.state, now);
  }
  function position(e) {
    const r = field.getBoundingClientRect();
    return { x: clamp(e.clientX - r.left, 0, W), y: clamp(e.clientY - r.top, 0, H), t: performance.now() };
  }
  function follow(e) {
    const p = position(e);
    if (!following) {
      following = true;
      demoRoll = null;
      pendingDemo = '';
      field.classList.add('follow');
      $('hint').style.opacity = '0';
    }
    input = p;
    controller.pointerMove(p.x, p.y, p.t);
    return p;
  }
  function stopDrag() {
    if (!drag) return;
    if (drag.moving) controller.drop();
    if (field.hasPointerCapture(drag.id)) field.releasePointerCapture(drag.id);
    drag = null;
  }
  function isUi(e) {
    return !!e.target.closest('#menu,#note,input');
  }
  field.addEventListener('pointermove', (e) => {
    if (!controller || isUi(e) || !e.isPrimary) return;
    const p = follow(e);
    if (!drag || drag.id !== e.pointerId) return;
    if (!drag.moving) {
      if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) < 5) return;
      drag.moving = true;
      controller.grab();
      lastClick = null;
    }
    if (drag.target === 'ball') {
      const delta = Math.max(0.01, (p.t - drag.prev.t) / 1000);
      const x = clamp(p.x - drag.dx, ball.r, W - ball.r),
        y = clamp(p.y - drag.dy, ball.r, H - ball.r);
      ball.vx = clamp((x - ball.x) / delta, -1250, 1250);
      ball.vy = clamp((y - ball.y) / delta, -1250, 1250);
      ball.rotation += (x - ball.x) / ball.r;
      ball.x = x;
      ball.y = y;
    } else if (drag.target) place(drag.target, p.x - drag.dx, p.y - drag.dy);
    drag.prev = p;
  });
  let lastClick = null;
  field.addEventListener('pointerdown', (e) => {
    if (isUi(e) || !e.isPrimary) return;
    e.preventDefault();
    field.focus({ preventScroll: true });
    hideMenu();
    const p = follow(e),
      file = e.target.closest('.file');
    for (const f of $('files').children) f.classList.toggle('selected', file === f);
    controller.press(e.button === 2 ? 'right' : e.button === 1 ? 'both' : 'left', p.x, p.y, p.t);
    if (e.button === 2 && file) {
      openMenu(file, p);
      return;
    }
    if (e.button !== 0) return;
    const ballHit = Math.hypot(p.x - ball.x, p.y - ball.y) <= ball.r + 12;
    const target = file || (ballHit ? 'ball' : null);
    if (
      lastClick &&
      lastClick.target === target &&
      p.t - lastClick.t < 400 &&
      Math.hypot(p.x - lastClick.x, p.y - lastClick.y) < 6
    ) {
      if (file) openNote(file);
      else controller.trigger('signature');
      lastClick = null;
      return;
    }
    lastClick = { ...p, target };
    drag = {
      id: e.pointerId,
      target,
      start: p,
      prev: p,
      moving: false,
      dx: p.x - (file ? file.offsetLeft : ball.x),
      dy: p.y - (file ? file.offsetTop : ball.y),
    };
    field.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && file) {
      setTimeout(() => {
        if (drag?.start === p && !drag.moving) {
          stopDrag();
          openMenu(file, p);
        }
      }, 500);
    }
  });
  field.onpointerup = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const tease = drag.target === 'ball' && !drag.moving;
    stopDrag();
    if (tease) {
      lastClick = null;
      ball.vx = -W * 0.21;
      ball.vy = -H * 0.28;
      controller.trigger('reaction');
      discover('ball');
    }
  };
  field.onpointercancel = field.onlostpointercapture = stopDrag;
  field.oncontextmenu = (e) => e.preventDefault();
  field.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || isUi(e)) return;
      e.preventDefault();
      const p = follow(e);
      controller.scroll(e.deltaX, e.deltaY * (e.deltaMode === 1 ? 16 : 1), p.t);
      if (!drag?.moving && (e.deltaX || e.deltaY) && controller.state === 'roll') discover('roll');
    },
    { passive: false },
  );
  field.addEventListener('pointerleave', () => { if (!drag) controller?.pointerLeave(); });
  window.addEventListener('blur', stopDrag);

  // These notes are DOM objects only. No file-system or clipboard access.
  const note = $('note'),
    menu = $('menu'),
    discarded = [];
  function place(file, x, y) {
    if (file.dataset.original && x !== W - 100) delete file.dataset.original;
    file.style.left = clamp(x, 0, Math.max(0, W - file.offsetWidth)) + 'px';
    file.style.top = clamp(y, 0, Math.max(0, H - file.offsetHeight)) + 'px';
  }
  function addFile(title, x, y) {
    const file = node('div', $('files'));
    file.className = 'file';
    file.tabIndex = 0;
    file.setAttribute('role', 'button');
    file.innerHTML =
      '<svg viewBox="0 0 52 62" aria-hidden="true"><path d="M5 1h27l15 15v45H5Z" stroke="#c8c8c4" fill="#fff"/><path d="M32 1v15h15" stroke="#ccc" fill="#efefef"/><path d="M13 24h26M13 30h26M13 36h18" stroke="#ccc" stroke-width="2"/><text x="26" y="55" text-anchor="middle" font-size="11" font-weight="700" fill="#898984">TXT</text></svg>';
    node('span', file, title);
    place(file, x, y);
    file.onkeydown = (e) => {
      if (e.target !== file) return;
      if (e.key === 'Enter') openNote(file);
      if (e.key === 'F2') rename(file);
      if (e.key === 'ContextMenu') openMenu(file, { x: file.offsetLeft, y: file.offsetTop });
    };
    return file;
  }
  function openNote(file) {
    note.querySelector('strong').textContent = file.querySelector('span').textContent;
    note.querySelector('p').textContent =
      animal().label +
      '的互动便笺\n\n轻摇或双击，试试' +
      animal().signature +
      '。\n按住左键可以拖拽，快速摇动会晕眩。\n停下鼠标，看看它怎么睡觉。';
    note.hidden = false;
    note.querySelector('button').focus();
  }
  note.querySelector('button').onclick = () => (note.hidden = true);
  function rename(file) {
    const label = file.querySelector('span'),
      input = node('input', file);
    input.value = label.textContent;
    input.maxLength = 36;
    label.hidden = true;
    input.focus();
    input.select();
    input.onkeydown = (e) => {
      if (e.key === 'Escape') input.value = label.textContent;
      if (e.key === 'Enter' || e.key === 'Escape') input.blur();
    };
    input.onblur = () => {
      label.textContent = input.value.trim() || label.textContent;
      label.hidden = false;
      input.remove();
    };
  }
  function hideMenu() {
    menu.hidden = true;
  }
  function openMenu(file, p) {
    menu.replaceChildren();
    for (const [title, fn] of [
      ['打开', () => openNote(file)],
      ['重命名', () => rename(file)],
      [
        '制作副本',
        () =>
          addFile(
            file.querySelector('span').textContent.replace(/(\.txt)?$/, ' 副本.txt'),
            file.offsetLeft - 75,
            file.offsetTop + 60,
          ),
      ],
      [
        '移到废纸篓',
        () => {
          discarded.push(file);
          file.remove();
        },
      ],
    ])
      button(menu, title, () => {
        hideMenu();
        fn();
      }).setAttribute('role', 'menuitem');
    menu.hidden = false;
    menu.style.left = clamp(p.x, 0, W - menu.offsetWidth) + 'px';
    menu.style.top = clamp(p.y, 0, H - menu.offsetHeight) + 'px';
  }
  addFile('你好.txt', 0, 0).dataset.original = 'true';

  // The sheet and square mechanism use one player, clock and selection.
  const player = {
    key: 'signature',
    dir: 0,
    speed: 1,
    clock: 0,
    returning: false,
    index: 0,
    playing: !reduce.matches,
    bones: false,
    silhouette: false,
    angle: 0,
  };
  const yaw = () => player.angle;
  let shownFrame = '',
    focusClip = '',
    squareClock = 0;
  const strips = [],
    squareRows = [];
  const dirs = [5, 4, 3, 6, -1, 2, 7, 0, 1];
  function setFrame(n) {
    const c = clips[player.key];
    player.index = (n + c.frames) % c.frames;
    player.clock = phase(player.key, player.index) * c.duration;
    player.returning = false;
    player.playing = false;
    syncPlayer();
  }
  function chooseClip(key, n = 0, play = true) {
    player.key = key;
    setFrame(n);
    player.playing = play && !reduce.matches;
    syncPlayer();
  }
  function syncPlayer() {
    shownFrame = '';
    current($('clips'), 'clip', player.key);
    current($('dirs'), 'dir', player.dir);
    current($('speed'), 'speed', player.speed);
    press($('bones'), player.bones);
    press($('silhouette'), player.silhouette);
    $('bones').textContent = player.bones ? '隐藏骨骼' : '显示骨骼';
    $('run').setAttribute('aria-label', player.playing ? '暂停' : '播放');
    $('scrub').max = clips[player.key].frames - 1;
    syncFrame();
  }
  function syncFrame() {
    $('scrub').value = player.index;
    $('frame').value = player.index + 1 + ' / ' + clips[player.key].frames + ' 帧';
  }
  function drawPlayer(dt) {
    const k = player.key,
      d = clips[k];
    if (player.playing) {
      // Fold and wake have different endpoints. Keep the inspection camera
      // moving in both directions, without jumping from fully asleep to upright.
      const reversible = k === 'lieDown' || k === 'wake';
      player.clock += dt * player.speed * (reversible && player.returning ? -1 : 1);
      if (reversible) {
        if (player.clock > d.duration) {
          player.clock = 2 * d.duration - player.clock;
          player.returning = true;
        }
        if (player.clock < 0) {
          player.clock = -player.clock;
          player.returning = false;
        }
      } else player.clock %= d.duration;
      const progress = player.clock / d.duration;
      const n = Math.min(
        d.frames - 1,
        d.loop ? Math.floor(progress * d.frames) : Math.round(progress * (d.frames - 1)),
      );
      if (player.index !== n) {
        player.index = n;
        syncFrame();
      }
    }
    // Keep named frame stops for inspection but evaluate the full curve between them on playback.
    const time = clamp(player.clock / d.duration, 0, 1);
    const id = k + ' ' + time;
    if (shownFrame === id) return;
    shownFrame = id;
    const cv = $('view'),
      w = cv.clientWidth,
      h = cv.clientHeight,
      g = surface(cv),
      angle = yaw();
    // Leave headroom for loading dots, long ears and expressive poses.
    // A constant scale throughout the clip prevents camera pumping.
    const heightUnits = animal().tall ? 163 : k === 'loading' ? 161 : k === 'affection' ? 155 : 148;
    const factor = Math.min(w / 176, h / heightUnits, 4.8),
      u = w * 0.5,
      v = h * 0.51 + factor * (animal().tall ? 40 : 32);
    const r = factor * 68,
      ry = r * 0.27;
    disc(g, u, v, r, ry, '#ddddda');
    for (let j = 0; j < 8; j++) {
      const a = (j * TAU) / 8,
        focus = player.dir === j;
      disc(
        g,
        u + r * 0.9 * Math.sin(a),
        v + ry * 0.9 * Math.cos(a),
        factor * (focus ? 2.75 : 1.4),
        factor * (focus ? 1.12 : 0.64),
        focus ? '#e2a521' : '#bab9b4',
      );
    }
    sample(
      g,
      k,
      time,
      u,
      v,
      factor,
      angle,
      player.bones,
      player.silhouette,
      player.playing || rotation ? 0 : Math.min(6.5, factor * zoom() * 1.67),
    );
    for (const row of strips) positionMarker(row);
  }
  function positionMarker(row) {
    const show = row.key === player.key;
    row.now.hidden = !show;
    if (!show || !row.w) return;
    const idx = clamp(Math.round((player.index * (row.n - 1)) / (clips[row.key].frames - 1)), 0, row.n - 1);
    const radius = Math.min(row.w * 0.41, 39);
    row.now.style.cssText =
      'left:' +
      (((idx % row.cols) + 0.5) * row.w - radius) +
      'px;top:' +
      ((Math.floor(idx / row.cols) + 0.8) * row.h - radius * 0.32) +
      'px;width:' +
      radius * 2 +
      'px;height:' +
      radius * 0.64 +
      'px;';
  }
  function stripLayout() {
    if (route !== 'sheet' || compact) return;
    for (const row of strips) {
      const width = row.cv.clientWidth,
        cols = Math.min(row.n, Math.max(4, Math.floor(width / 64)));
      row.cols = cols;
      row.w = width / cols;
      row.h = clamp(row.w * 0.94, 62, 99);
      row.cv.style.height = Math.ceil(row.n / cols) * row.h + 'px';
      positionMarker(row);
      row.dirty = true;
      row.cursor = 0;
    }
  }
  function drawStrip(row, until) {
    const d = clips[row.key],
      g = row.cursor ? row.cv.getContext('2d') : surface(row.cv);
    while (row.cursor < row.n) {
      const j = row.cursor++;
      const i = Math.round((j * (d.frames - 1)) / (row.n - 1)),
        x = ((j % row.cols) + 0.5) * row.w,
        y = (Math.floor(j / row.cols) + (row.key === 'roll' ? 0.75 : 0.8)) * row.h;
      sample(
        g,
        row.key,
        phase(row.key, i),
        x,
        y,
        Math.min(row.w / 155, row.h / (row.key === 'roll' ? 161 : animal().tall ? 158 : 143)),
        yaw(),
      );
      if (performance.now() > until) return;
    }
    row.dirty = false;
  }
  function refreshStrips() {
    // Share the thumbnail budget between visible strips. The turntable gets
    // a new pose between batches, including immediately after a full rotation.
    const until = performance.now() + (player.playing ? 4 : 13);
    for (const row of strips) {
      if (!row.dirty) continue;
      const box = row.cv.getBoundingClientRect();
      if (box.top < innerHeight + 138 && box.bottom > -130) drawStrip(row, until);
      if (performance.now() > until) break;
    }
  }
  for (const k of names) {
    const d = clips[k],
      n = Math.min(16, d.frames);
    const item = button($('clips'), label(k), () => chooseClip(k));
    item.dataset.clip = k;
    const section = node('section', $('rows')),
      title = node('h3', section);
    const caption = node('span', title, label(k));
    const meta = node('small', title);
    const wrap = node('div', section),
      now = node('i', wrap),
      cv = node('canvas', wrap);
    const row = { key: k, cv, n, caption, now, item, meta };
    strips.push(row);
    cv.onclick = (e) => {
      const j = Math.floor(e.offsetY / row.h) * row.cols + Math.floor(e.offsetX / row.w);
      if (j >= n) return;
      chooseClip(k, Math.round((j * (d.frames - 1)) / (n - 1)), false);
      scrollTo({ top: 0, behavior: reduce.matches ? 'instant' : 'smooth' });
    };
    const opt = button($('sq-clips'), null, () => showFocus(k));
    opt.dataset.clip = k;
    squareRows.push({ key: k, opt, caption: node('span', opt, label(k)), cv: node('canvas', opt) });
  }
  for (const i of dirs) {
    if (i < 0) {
      node('i', $('dirs'));
      continue;
    }
    const b = button(
      $('dirs'),
      null,
      () => {
        player.dir = i;
        player.angle = (i * TAU) / 8;
        syncPlayer();
        stripLayout();
      },
      '朝向' + ['下', '右下', '右', '右上', '上', '左上', '左', '左下'][i],
    );
    b.dataset.dir = i;
    b.className = 'icon';
    b.innerHTML =
      '<svg viewBox="0 0 24 24" style="transform:rotate(' +
      -i * 45 +
      'deg)"><path d="M12 4v16m-7-7 7 7 7-7"/></svg>';
  }
  for (const speed of [0.25, 0.5, 1]) {
    const b = button($('speed'), speed + '×', () => {
      player.speed = speed;
      syncPlayer();
    });
    b.dataset.speed = speed;
  }
  $('run').onclick = () => {
    player.playing = !player.playing;
    syncPlayer();
  };
  $('next').onclick = () => setFrame(player.index + 1);
  $('prev').onclick = () => setFrame(player.index - 1);
  $('scrub').oninput = (e) => setFrame(+e.target.value);
  $('bones').onclick = () => {
    player.bones = !player.bones;
    syncPlayer();
  };
  $('sticker').onclick = () => {
    const { key, clock, index } = player;
    const sticker = PawPaint.sticker(poseAt(key, clock / clips[key].duration, yaw()));
    const link = document.createElement('a');
    link.download = ['PawCoup', animal().label, label(key), index + 1].join('-') + '.png';
    link.href = sticker.toDataURL('image/png');
    document.body.append(link);
    link.click();
    link.remove();
  };
  $('silhouette').onclick = () => {
    player.silhouette = !player.silhouette;
    syncPlayer();
  };
  const turntable = $('view');
  let rotation = null;
  function turnTo(angle) {
    player.angle = ((angle % TAU) + TAU) % TAU;
    player.dir = Math.round((player.angle * 8) / TAU) % 8;
    shownFrame = '';
    current($('dirs'), 'dir', player.dir);
  }
  turntable.onpointerdown = (e) => {
    if (rotation || e.button !== 0) return;
    rotation = { id: e.pointerId, x: e.clientX, y: e.clientY, start: yaw(), turned: false };
    turntable.setPointerCapture(e.pointerId);
  };
  turntable.onpointermove = (e) => {
    if (!rotation || rotation.id !== e.pointerId) return;
    const dx = e.clientX - rotation.x;
    if (!rotation.turned && Math.abs(dx) < 4) return;
    rotation.turned = true;
    turnTo(rotation.start + (dx * TAU) / Math.max(240, turntable.clientWidth * 0.82));
  };
  function endRotation(e) {
    if (!rotation || rotation.id !== e.pointerId) return;
    const tap = !rotation.turned && Math.hypot(e.clientX - rotation.x, e.clientY - rotation.y) < 6;
    if (rotation.turned) stripLayout();
    rotation = null;
    if (tap && e.type === 'pointerup') player.playing = !player.playing;
    syncPlayer();
  }
  turntable.onpointerup = turntable.onpointercancel = turntable.onlostpointercapture = endRotation;
  turntable.onkeydown = (e) => {
    if (['a', 'd', 'A', 'D'].includes(e.key)) {
      e.preventDefault();
      turnTo(yaw() + ((e.key.toLowerCase() === 'a' ? -1 : 1) * TAU) / 72);
      stripLayout();
    }
  };
  window.addEventListener(
    'scroll',
    () => {
      if (route === 'sheet' && !compact) refreshStrips();
    },
    { passive: true },
  );
  let sqStamp = -1;
  const sheets = new WeakMap();
  function showFocus(key) {
    focusClip = key;
    squareClock = 0;
    sqStamp = -1;
    $('sq-clips').hidden = !!key;
    $('sq-one').hidden = !key;
    if (key) $('sq-one').querySelector('h2').textContent = label(key);
  }
  $('sq-one').querySelector('button').onclick = () => showFocus('');
  function squarePlayer(dt) {
    if (!reduce.matches) squareClock += dt;
    const tick = Math.floor(squareClock * 12);
    if (tick === sqStamp) return;
    sqStamp = tick;
    for (const r of focusClip ? [{ key: focusClip, cv: $('sq-one').querySelector('canvas') }] : squareRows) {
      const total = clips[r.key].frames,
        n = focusClip ? total : 7,
        g = surface(r.cv);
      const stamp = [rig.animal, PawCustomize.version(rig.animal), r.key, r.cv.width, r.cv.height, n].join('/');
      const cached = sheets.get(r.cv);
      const atlas = cached?.stamp === stamp ? cached.atlas : document.createElement('canvas');
      const refresh = cached?.atlas !== atlas;
      const ink = refresh ? surface(atlas, r.cv.clientWidth, r.cv.clientHeight) : null;
      const cols = focusClip ? Math.ceil(Math.sqrt(n * 1.26)) : n;
      const w = r.cv.clientWidth / cols,
        h = r.cv.clientHeight / Math.ceil(n / cols);
      const current = Math.floor(((squareClock / clips[r.key].duration) % 1) * n);
      for (let j = 0; j < n; j++) {
        const x = ((j % cols) + 0.5) * w,
          y = (Math.floor(j / cols) + (r.key === 'roll' ? 0.75 : 0.81)) * h;
        if (j === current) disc(g, x, y, w * 0.37, w * 0.11, '#ecba45');
        if (refresh)
          sample(
            ink,
            r.key,
            phase(r.key, Math.round((j * (total - 1)) / (n - 1))),
            x,
            y,
            Math.min(w / 155, h / (r.key === 'roll' ? 161 : animal().tall ? 158 : 143)),
            r.key === 'roll' ? -1.14 : -0.36,
          );
      }
      if (refresh) sheets.set(r.cv, { stamp, atlas });
      g.drawImage(atlas, 0, 0, r.cv.clientWidth, r.cv.clientHeight);
    }
  }

  // Character selection uses one authoritative catalogue. The query overrides the stored choice on launch.
  function drawPetIcon(cv, id) {
    const pose = clips.sit.pose(0.42, id);
    pose.root.yaw -= 0.17;
    const a = rig.ANIMALS[id];
    rig.draw(surface(cv, 84, 84), pose, { coat: id, x: 42, y: 73, scale: a.iconScale * a.scale });
  }
  for (const id of ids) {
    const b = button($('animals'), null, () => setPet(id), rig.ANIMALS[id].label);
    b.dataset.coat = id;
    const cv = node('canvas', b);
    node('span', b, rig.ANIMALS[id].label);
    drawPetIcon(cv, id);
  }
  const currentPet = () => route === 'expressions' ? album.animal : rig.animal;
  $('customize').onclick = PawCustomize.mount($('atelier'), currentPet, (id, raw) => {
    const prior = read('look.' + id, '');
    store('look.' + id, raw);
    if (prior !== raw) {
      const { colors, ratios, preset, outfit } = JSON.parse(raw);
      const worn = ['head', 'face', 'neck'].some((slot) => outfit?.[slot] && outfit[slot] !== 'none');
      if (worn || preset >= 0 || Object.keys(colors).length || Object.keys(ratios).length) discover('outfit');
    }
    const icon = $('animals').querySelector('[data-coat="' + id + '"] canvas');
    drawPetIcon(icon, id);
    if (route === 'expressions') album.layout();
    shownFrame = '';
    sqStamp = -1;
    for (const m of moves) m.drawn = null;
    stripLayout();
  });
  function setPet(id, save = true) {
    const oldTime = player.clock / clips[player.key].duration;
    rig.coat = id;
    library.animal = id;
    player.clock = oldTime * clips[player.key].duration;
    if (save) store('animal', id);
    current($('animals'), 'coat', id);
    for (const m of moves) {
      m.drawn = null;
      if (m.key === 'reaction' || m.key === 'affection') m.still = PawStickers.pick(id, m.key).time;
      m.caption.textContent = m.text || label(m.key);
      m.el.title =
        m.key === 'roll'
          ? '滚动鼠标，团身向前翻'
          : m.key === 'signature'
            ? '轻摇鼠标或双击'
            : m.key === 'voice'
              ? '按音量键'
              : m.key === 'reaction'
                ? '按 R 键播放小剧场'
                : m.key === 'affection'
                  ? '按 H 键撒娇'
                  : m.caption.textContent;
    }
    for (const r of strips) {
      const d = clips[r.key];
      r.caption.textContent = r.item.textContent = label(r.key);
      r.meta.textContent =
        d.frames + ' 帧 · ' + d.duration + ' 秒' + (r.n < d.frames ? '  /  节选 ' + r.n + ' 帧' : '');
    }
    if (['reaction', 'affection'].includes(player.key) && (player.playing || (!save && reduce.matches))) {
      player.index = PawStickers.pick(id, player.key).frame;
      player.clock = phase(player.key, player.index) * clips[player.key].duration;
    }
    if (player.key === 'signature' && (player.playing || (!save && reduce.matches))) {
      player.clock = clips.signature.duration * 0.38;
      player.index = Math.floor(clips.signature.frames * 0.38);
    }
    for (const r of squareRows) r.caption.textContent = label(r.key);
    if (focusClip) showFocus(focusClip);
    syncPlayer();
    layout();
  }
  const routes = {
    '#play': ['play', false],
    '#sheet': ['sheet', false],
    '#expressions': ['expressions', false],
    '#x': ['play', true],
    '#x-sheet': ['sheet', true],
    '#x-mechanism': ['rig', true],
  };
  const album = PawAlbum.create((id, key, n, angle) => {
    setPet(id);
    player.bones = player.silhouette = false;
    turnTo(angle);
    chooseClip(key, n, false);
    location.hash = 'sheet';
  });
  function navigate() {
    const prev = route;
    [route, compact] = routes[location.hash] || routes['#play'];
    hideMenu();
    note.hidden = true;
    stopDrag();
    document.body.classList.toggle('square', compact);
    document.body.classList.toggle('playing-field', route === 'play');
    $('tabs').hidden = !compact;
    current($('tabs'), 'tab', route);
    const showingAlbum = route === 'expressions';
    $('view-expressions').hidden = !showingAlbum;
    $('animals').hidden = $('audio').hidden = $('square').hidden = showingAlbum;
    document.body.classList.toggle('album', showingAlbum);
    if (showingAlbum) album.select(rig.animal);
    $('view-play').hidden = route !== 'play';
    $('view-sheet').hidden = route !== 'sheet' || compact;
    $('sq-sheet').hidden = route !== 'sheet' || !compact;
    $('sq-rig').hidden = route !== 'rig';
    if (route === 'rig') {
      $('sq-rig').append($('player'));
      if (prev !== 'rig') player.bones = true;
    } else $('view-sheet').prepend($('player'));
    for (const el of document.querySelectorAll('nav a')) {
      if (el.hash === '#' + route) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    }
    press($('square'), compact);
    $('square').title = compact ? '退出方形展示' : '方形展示';
    $('square').setAttribute('aria-label', $('square').title);
    showFocus('');
    syncPlayer();
    scrollTo(0, 0);
    layout();
  }
  $('square').onclick = () =>
    (location.hash = compact ? (route === 'play' ? 'play' : 'sheet') : route === 'play' ? 'x' : 'x-sheet');
  for (const b of $('tabs').children)
    b.onclick = () => (location.hash = { play: 'x', sheet: 'x-sheet', rig: 'x-mechanism' }[b.dataset.tab]);
  function layout() {
    shownFrame = '';
    sqStamp = -1;
    if (route === 'play') resetField();
    else if (route === 'expressions') album.layout();
    else stripLayout();
  }
  window.addEventListener('hashchange', navigate);
  window.addEventListener('resize', layout);
  document.addEventListener('keydown', (e) => {
    if ($('atelier').open || e.target.closest('input,textarea,select') || e.isComposing) return;
    if (e.key === 'Escape') {
      if (!menu.hidden || !note.hidden) {
        hideMenu();
        note.hidden = true;
      } else if (focusClip) showFocus('');
      else if (compact) $('square').click();
    }
    if (route === 'play') {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && discarded.length)
        $('files').append(discarded.pop());
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
        const action = { l: 'loading', r: 'reaction', h: 'affection' }[e.key.toLowerCase()];
        if (action) demo(action, false);
      }
      if (e.key.includes('Volume')) demo('voice', false);
    } else if (route === 'expressions') {
      album.keydown(e);
    } else if (!e.target.closest('button,a')) {
      if (e.key === ' ') {
        e.preventDefault();
        $('run').click();
      }
      if (e.key === 'ArrowRight') $('next').click();
      if (e.key === 'ArrowLeft') $('prev').click();
    }
  });
  let prevTime = 0;
  function animate(now) {
    const dt = prevTime ? clamp((now - prevTime) * 0.001, 0, 0.06) : 1 / 60;
    prevTime = now;
    if (route === 'play') drawLive(now, dt);
    else if (route === 'expressions') album.draw(dt);
    else if (route === 'sheet' && compact) squarePlayer(dt);
    else {
      drawPlayer(dt);
      if (route === 'sheet' && !rotation) refreshStrips();
    }
    requestAnimationFrame(animate);
  }
  const query = new URLSearchParams(location.search);
  const pet = query.get('pet') || read('animal', ids[0]);
  if (names.includes(query.get('clip'))) player.key = query.get('clip');
  if (/^[0-7]$/.test(query.get('dir'))) turnTo((Number(query.get('dir')) * TAU) / 8);
  else if (player.key === 'roll') turnTo(TAU / 4);
  const playback = Number(query.get('speed'));
  if ([0.25, 0.5, 1].includes(playback)) player.speed = playback;
  setPet(ids.includes(pet) ? pet : ids[0], false);
  // Public links use the same 1-based frame number as the player label.
  const selected = Number(query.get('frame'));
  if (Number.isInteger(selected) && selected >= 1 && selected <= clips[player.key].frames) setFrame(selected - 1);
  navigate();
  document.fonts.ready.then(layout);
  requestAnimationFrame(animate);
})();
