(() => {
  'use strict';
  // The native host sends virtual desktop coordinates. No DOM events are synthesized in other apps.
  const $ = (id) => document.getElementById(id),
    host = chrome.webview,
    send = (s) => host.postMessage(s);
  window.onerror = (m, s, l) => send('error ' + l + ' ' + m);
  const stage = $('stage'),
    paint = stage.getContext('2d'),
    surface = document.createElement('canvas');
  const ctx = surface.getContext('2d', { willReadFrequently: true }),
    TAU = 2 * Math.PI;
  const animals = PawRig.ANIMALS,
    ids = PawRig.ids;
  let pixels = null,
    limit = 0,
    active = false,
    config = { coat: ids[0], scale: 100, point: true, volume: 0, mode: 'cursor' };
  let controller = null,
    last = null,
    dragOrigin = null,
    dragging = false,
    pulses = [],
    fade = 0;
  let clip = 'signature',
    demoRoll = null,
    pending = '',
    start = 0,
    shown = true,
    bubble = null,
    noteTimer;
  const modes = [...document.querySelectorAll('[data-action]')];
  const modeButtons = [...document.querySelectorAll('[data-mode]')];
  for (const button of modeButtons) button.onclick = () => send('mode ' + button.dataset.mode);
  const select = (id) => {
    PawRig.coat = id;
    PawClips.animal = id;
  };
  const characterScale = () => animals[PawRig.animal].scale || 1;
  function drawSample(g, name, phase, x, y, k, heading) {
    const pose = PawClips.clips[name].pose(phase);
    pose.root.yaw += heading;
    PawRig.draw(g, pose, { x, y, scale: k * characterScale() });
  }
  function drawIcon(cv, id) {
    select(id);
    cv.width = cv.height = 144;
    drawSample(cv.getContext('2d'), 'sit', 0.36, 72, 120, animals[id].sitScale, -0.16);
  }
  const icons = ids.map((id) => {
    const button = document.createElement('button'),
      icon = document.createElement('canvas');
    button.dataset.coat = id;
    button.title = animals[id].signature;
    icon.setAttribute('aria-hidden', 'true');
    drawIcon(icon, id);
    button.append(icon, animals[id].label);
    button.onclick = () => send('coat ' + id);
    $('coats').append(button);
    return button;
  });
  drawIcon($('mark'), ids[0]);
  function invalidateIcon(id) {
    drawIcon(icons[ids.indexOf(id)].querySelector('canvas'), id);
    select(config.coat);
  }
  let lookTimer;
  const unsavedLooks = new Map();
  function flushLooks() {
    for (const [id, value] of unsavedLooks) {
      const { colors, preset, outfit } = JSON.parse(value);
      const color = preset >= 0 || Object.keys(colors).length > 0;
      const dressed = Object.keys(PawAccessories.slots).some((key) => outfit?.[key] && outfit[key] !== 'none');
      const flags = '-' + (color ? 'c' : '') + (dressed ? 'a' : '');
      send('saveLook ' + id + ' ' + encodeURIComponent(value) + ' ' + flags);
    }
    unsavedLooks.clear();
  }
  let atelierCoat;
  function saveAppearance(id, raw, discrete) {
    invalidateIcon(id);
    unsavedLooks.set(id, raw);
    clearTimeout(lookTimer);
    if (discrete) flushLooks();
    else lookTimer = setTimeout(flushLooks, 160);
  }
  function exportPack(id, raw) {
    send('exportLook ' + id + ' ' + encodeURIComponent(raw));
  }
  function showNotice(text) {
    clearTimeout(noteTimer);
    $('hint').textContent = text;
    $('hint').hidden = false;
    noteTimer = setTimeout(() => { $('hint').hidden = true; }, 4500);
  }
  const openFitting = PawCustomize.mount($('atelier'), () => atelierCoat, saveAppearance, exportPack);
  PawCustomize.bindPacks(document, $('consolePacks'), () => config.coat, saveAppearance, showNotice, exportPack);
  function openAtelier(id) {
    if (!ids.includes(id)) return;
    if ($('atelier').open) {
      if (atelierCoat === id) return;
      flushLooks();
    }
    stopCapture();
    atelierCoat = id;
    openFitting();
  }
  $('customize').onclick = () => openAtelier(config.coat);
  $('atelier').onclose = flushLooks;
  function renderStatus() {
    const hidden = !$('petVisible').checked;
    $('yarn').disabled = $('snack').disabled = !active || config.mode === 'cursor' || hidden;
    $('status').textContent = !active ? '预览中 · 系统光标未更改'
      : config.mode === 'pet' ? (hidden ? '桌宠已隐藏' : '桌宠陪伴中')
      : config.mode === 'hybrid' ? (hidden ? '光标已启用 · 桌宠已隐藏' : '光标与桌宠已启用')
      : '系统光标已启用';
    $('status').classList.toggle('on', active && !(config.mode === 'pet' && hidden));
  }
  function configUI(msg) {
    const switched = config.coat !== msg.coat;
    if (config.mode !== msg.mode) reset();
    if (switched && $('atelier').open) $('atelier').close();
    if (switched && $('info').open) $('info').close();
    if (switched || !start) {
      reset();
      chooseClip('signature');
    }
    config = msg;
    active = msg.active;
    select(msg.coat);
    const id = msg.coat,
      animal = animals[id];
    icons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.coat === id)));
    if (switched) {
      icons[ids.indexOf(id)].scrollIntoView({ block: 'nearest' });
      if ($('settings').open) gestures(gestureKeys.map((key) => $(key).value));
    }
    $('animal').textContent = animal.label;
    const files = document.querySelector('[data-open="files"]');
    files.textContent = animal.staticCursors ? '指针文件' : '实时光标';
    files.title = animal.staticCursors ? '打开已导出的静态指针目录' : '当前伙伴暂未导出静态指针文件';
    $('voice').textContent = animal.voice;
    $('signature').textContent = animal.signature;
    $('reaction').textContent = animal.reaction;
    $('affection').textContent = animal.affection;
    $('walk').textContent = animal.walkLabel;
    $('paws').textContent = animal.limbLabel;
    $('guide').textContent = '轻摇鼠标，看看' + animal.label + '怎么' + animal.signature;
    $('percent').textContent = msg.scale + '%';
    $('vol').textContent = msg.volume ? msg.volume + '%' : '关闭';
    $('scale').value = msg.scale;
    $('volume').value = msg.volume;
    $('point').checked = msg.point;
    $('pointStyle').value = msg.pointStyle;
    $('idleStyle').value = msg.idleStyle;
    controller?.setIdleStyle(msg.idleStyle);
    $('startup').checked = msg.startup;
    const petOnly = msg.mode === 'pet', hybrid = msg.mode === 'hybrid';
    for (const button of modeButtons) {
      button.disabled = false;
      button.setAttribute('aria-pressed', String(button.dataset.mode === msg.mode));
    }
    $('cursorHint').hidden = petOnly;
    $('petHint').hidden = !petOnly;
    $('scaleLabel').textContent = petOnly ? '预览大小' : '光标大小';
    $('recallPets').disabled = $('recallPrimary').disabled = !active || msg.mode === 'cursor';
    $('point').disabled = petOnly;
    $('pointStyle').disabled = petOnly || !msg.point;
    document.querySelector('[data-open="record"]').disabled = petOnly;
    renderStatus();
    $('power').textContent = petOnly ? (active ? '停用桌宠' : '启用桌宠')
      : hybrid ? (active ? '停用桌宠并恢复光标' : '启用光标与桌宠')
      : active ? '恢复系统光标' : '启用系统光标';
    $('power').classList.toggle('on', active);
    $('power').disabled = false;
    if (!active) reset();
  }
  function chooseClip(id) {
    clip = id;
    pending = '';
    demoRoll = id === 'roll' ? PawClips.rollTrack() : null;
    start = performance.now();
    for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.action === clip));
  }
  function sound(kind, level = 1) {
    if (kind && config.volume) PawSound.play(config.coat, kind, config.volume * 0.01 * level);
  }
  const effects = {
    spinFall: 'fall',
    signature: 'special',
    reaction: 'special',
    affection: 'special',
    stretch: 'drag',
    roll: 'roll',
    sleep: 'sleep',
  };
  function playDemo(id) {
    if (demoRoll && id === 'roll') {
      pending = '';
      demoRoll.push(performance.now());
    } else if (demoRoll?.tucked) pending = id;
    else chooseClip(id);
    if (active) send('action ' + id);
    else sound(id === 'voice' ? 'voice' : id.startsWith('paw') ? 'hit' : effects[id]);
  }
  for (const b of modes) b.onclick = () => playDemo(b.dataset.action);
  stage.onpointerdown = (e) => playDemo(e.button === 2 ? 'pawRight' : e.button === 1 ? 'pawBoth' : 'pawLeft');
  stage.oncontextmenu = (e) => e.preventDefault();
  stage.onwheel = (e) => {
    if (e.ctrlKey) return;
    e.preventDefault();
    if (e.deltaX || e.deltaY) playDemo('roll');
  };
  for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => send('open ' + b.dataset.open);
  $('statsBtn').onclick = () => send('stats');
  $('gestBtn').onclick = () => openSettings('mapping');
  $('petSettingsBtn').onclick = () => openSettings('desktopPets');
  for (const field of ['perchEnabled', 'petVisible', 'musicDance'])
    $(field).onchange = () => send(field + ' ' + Number($(field).checked));
  $('petScale').oninput = () => { $('petPercent').textContent = $('petScale').value + '%'; };
  $('petScale').onchange = () => send('petScale ' + $('petScale').value);
  $('recallPets').onclick = () => send('recallPets');
  $('recallPrimary').onclick = () => send('recallPrimary');
  $('yarn').onclick = () => send('yarn');
  $('snack').onclick = () => send('snack');
  $('fileFeed').onchange = () => {
    if (!$('fileFeed').checked) return send('fileFeed 0');
    // Wait for explicit consent and the host's saved value before showing "on".
    $('fileFeed').checked = false;
    const dialog = $('feedConsent');
    dialog.returnValue = 'cancel';
    dialog.showModal();
  };
  $('feedConsent').onclose = () => {
    if ($('feedConsent').returnValue === 'enable') send('fileFeed 1 confirmed');
  };
  const memberRows = new Map();
  function animalOptions() {
    return ids.map((id) => new Option(animals[id].label, id));
  }
  $('newPetCoat').replaceChildren(...animalOptions());
  $('petAdd').onclick = () => {
    if (memberRows.size < 4) send('petAdd ' + $('newPetCoat').value);
  };
  function createMemberRow(id) {
    const row = document.createElement('div'), choice = document.createElement('select');
    const location = document.createElement('small'), label = document.createElement('label');
    const perch = document.createElement('input'), edit = document.createElement('button');
    const remove = document.createElement('button');
    row.className = 'member';
    choice.setAttribute('aria-label', '切换伙伴 ' + id);
    choice.replaceChildren(...animalOptions());
    choice.onchange = () => send('petCoat ' + id + ' ' + choice.value);
    perch.type = 'checkbox';
    perch.onchange = () => send('petPerch ' + id + ' ' + Number(perch.checked));
    label.append(perch, '爬窗');
    edit.textContent = '换装';
    edit.onclick = () => send('petEdit ' + id);
    remove.textContent = '送走';
    remove.onclick = () => send('petRemove ' + id);
    row.append(choice, location, label, edit, remove);
    $('petRoster').append(row);
    return { row, choice, location, perch, remove };
  }
  const petLabels = {
    off: '未启用', hidden: '已隐藏', greet: '打招呼', play: '嬉戏', napTogether: '一起打盹',
    air: '腾空', breakCue: '提醒休息', drag: '拎起', stroke: '被轻抚', snack: '吃零食', dance: '律动',
  };
  function updateRoster(payload) {
    // Update only the live text on a position tick. Keep keyboard focus and
    // any open species menu on its original instance, even after a removal.
    const observed = new Set();
    for (const item of payload.split('|')) {
      const [id, coat, perch, x, y, state] = item.split(',');
      if (!ids.includes(coat) || observed.size >= 4) continue;
      observed.add(id);
      const member = memberRows.get(id) || createMemberRow(id);
      memberRows.set(id, member);
      if (member.choice.value !== coat) member.choice.value = coat;
      if (member.perch.checked !== (perch === '1')) member.perch.checked = perch === '1';
      const caption = (petLabels[state] || describe(state, coat)) +
        (state === 'off' || state === 'hidden' ? '' : ' · ' + x + ', ' + y);
      if (member.location.textContent !== caption) member.location.textContent = caption;
    }
    for (const [id, member] of memberRows) {
      if (!observed.has(id)) {
        member.row.remove();
        memberRows.delete(id);
      } else member.remove.disabled = observed.size <= 1;
    }
    $('rosterCount').textContent = observed.size + ' / 4';
    $('newPetCoat').disabled = $('petAdd').disabled = observed.size >= 4;
  }
  for (const field of ['point', 'startup'])
    $(field).onchange = () => send(field + ' ' + Number($(field).checked));
  for (const field of ['scale', 'volume']) $(field).oninput = () => send(field + ' ' + $(field).value);
  for (const field of ['idleStyle', 'pointStyle']) $(field).onchange = () => send(field + ' ' + $(field).value);
  $('power').onclick = () => {
    $('power').disabled = true;
    send(active ? 'off' : 'on');
  };
  const previewPose = PawClips.presenter();
  let previous = -100,
    lastCursor = -100;
  // Once live, let the cursor finish first. A second preview draw just
  // before the next desktop tick can delay the pointer by a whole frame.
  function preview(now) {
    if (!active || now - lastCursor > 45) paintPreview(now);
    requestAnimationFrame(preview);
  }
  function paintPreview(now) {
    if (shown && !$('atelier').open && now - previous >= (active ? 29 : 14)) {
      if (demoRoll) {
        const dt = Math.max(0, now - Math.max(start, previous)) * 0.001;
        demoRoll.advance(Math.min(0.065, dt), now, !!pending);
        if (pending && demoRoll.canExit) chooseClip(pending);
      }
      previous = now;
      const w = stage.clientWidth,
        h = stage.clientHeight,
        dpr = devicePixelRatio;
      if (stage.width !== Math.round(w * dpr) || stage.height !== Math.round(h * dpr)) {
        stage.width = Math.round(w * dpr);
        stage.height = Math.round(h * dpr);
      }
      paint.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint.clearRect(0, 0, w, h);
      const k =
        Math.min(w / 181, h / (animals[config.coat].tall ? 164 : 151), 2.95) *
        Math.min(1.06, Math.sqrt(config.scale / 100));
      const x = w / 2,
        y = h * 0.765;
      paint.fillStyle = '#dededb';
      paint.beginPath();
      paint.ellipse(x, y, w * 0.34, Math.min(h * 0.126, w * 0.13), 0, 0, TAU);
      paint.fill();
      let f = Math.max(0, now - start) / (PawClips.clips[clip].duration * 1000);
      if (clip !== 'idle' && (demoRoll ? demoRoll.done : f >= (clip === 'walk' ? 3 : 1))) {
        chooseClip('idle');
        f = 0;
      }
      const facing =
        clip === 'roll'
          ? -1.13
          : clip === 'walk'
            ? -1.76
            : ['signature', 'reaction', 'affection'].includes(clip)
              ? -0.15
              : -0.39;
      const pose = previewPose(clip, f % 1, facing, now, start, demoRoll);
      PawRig.draw(paint, pose, { x, y, scale: k * characterScale() });
    }
  }
  requestAnimationFrame(preview);
  function reset() {
    controller = null;
    last = null;
    dragOrigin = null;
    dragging = false;
    pulses = [];
    fade = 0;
    bubble = null;
  }
  function makeController(x, y, w, h, scale) {
    const c = PawController.create({
      x, y, scale, idleStyle: config.idleStyle, deterministic: config.deterministic,
    });
    c.setBounds(w, h);
    c.on('hit', (hit) => {
      pulses.push({ ...hit, t: 0, k: hit.scale * (hit.side === 'both' ? 1.4 : 1) });
      sound('hit');
    });
    c.on('voice', () => sound('voice'));
    c.on('combo', () => send('combo'));
    c.on('state', (e) => { if (!e.autonomous) sound(effects[e.state]); });
    return c;
  }
  function render(data) {
    const [seq, now, x, y, w, h, zoom, role, down, edge, wheel, volumePress] = data.slice(1, 13).map(Number);
    if (bubble && performance.now() >= bubble.until) bubble = null;
    if (role === 3) {
      const size = Math.min(limit, Math.ceil(((bubble?.width || 32) + 6) * zoom));
      const l = Math.round(Math.max(0, Math.min(w - size, x - size / 2)));
      const top = Math.round(Math.max(0, Math.min(h - size, y > 54 * zoom ? y - 52 * zoom : y + 18 * zoom)));
      clearSurface(size);
      if (bubble) drawBadge(size / 2, 2 * zoom, zoom);
      publish(seq, l, top, size, 'badge');
      return;
    }
    const command = data[13],
      k = 1.16 * characterScale() * config.scale * 0.01 * zoom * (role === 1 ? 0.72 : 1);
    if (!controller || last.w !== w || last.h !== h || now - last.t > 500) {
      // A badge can arrive before the first draw of a newly selected partner.
      const queuedBadge = bubble;
      reset();
      bubble = queuedBadge;
      controller = makeController(x, y, w, h, k);
    }
    const dt = last ? Math.max(0.001, Math.min(0.05, (now - last.t) * 0.001)) : 1 / 60;
    const c = controller;
    c.setScale(k);
    c.setLoading(role === 2);
    if (!last || last.x !== x || last.y !== y) c.pointerMove(x, y, now);
    if (edge & 1) {
      c.press('left', x, y, now);
      dragOrigin = { x, y, t: now };
    }
    if (edge & 2) c.press('right', x, y, now);
    if (edge & 4) c.press('both', x, y, now);
    // The host resolves configurable side-button and double-click gestures once.
    if (!(down & 1)) {
      if (dragging) c.drop();
      dragging = false;
      dragOrigin = null;
    } else if (dragOrigin && !dragging && Math.hypot(x - dragOrigin.x, y - dragOrigin.y) > 5 * zoom) {
      dragging = c.grab({ height: 2, dy: 0 });
    }
    if (wheel) c.scroll(0, -wheel, now);
    if (volumePress) c.voice(volumePress === 1 ? 1 : 0.32);
    if (command && Object.hasOwn(PawClips.clips, command)) c.trigger(command);
    last = { x, y, t: now, w, h };
    const f = c.update(dt, now);
    // Crop around the current pose, independently from the exact OS click coordinate.
    // Keep ears, wings and any colour sample visible without moving the Windows hotspot.
    const frame = PawPaint.prepare(f.pose);
    const box = frame.box;
    const badgeRoom = bubble ? Math.max((bubble.width + 6) * zoom, (-box.ymin * k + 43 * zoom) / 0.69) : 0;
    const size = Math.min(limit, Math.ceil(Math.max(250 * k, badgeRoom) / 8) * 8);
    // Prevent large DPI settings and the fixed-size host buffer from truncating a pose.
    f.scale = Math.min(
      f.scale,
      (size * 0.5 - 3) / Math.max(box.xmax, -box.xmin),
      (size * 0.69 - 3) / -box.ymin,
      (size * 0.31 - 3) / Math.max(1, box.ymax),
    );
    frame.alignStrike(f);
    Object.assign(f, PawPaint.fit(box, f, w, h, 2));
    c.setPlacement(f);
    const l = Math.round(f.x - size * 0.5),
      top = Math.round(f.y - size * 0.69);
    clearSurface(size);
    ctx.translate(-l, -top);
    for (const p of pulses) {
      p.t += dt;
      const t = Math.min(1, p.t * 2);
      const r = p.k * (42 - 34 * Math.pow(1 - t, 3));
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * Math.sin(PawRig.ELEVATION), 0, 0, TAU);
      ctx.fillStyle = 'rgba(0,0,0,' + 0.07 * (1 - t) + ')';
      ctx.fill();
      ctx.lineWidth = 0.5 + 2.5 * (1 - t);
      ctx.strokeStyle = 'rgba(246,246,243,' + (1 - t) + ')';
      ctx.stroke();
    }
    pulses = pulses.filter((p) => p.t < 0.5);
    const away =
      Math.hypot(f.x - x, f.y - y) >
      (['spinFall', 'signature', 'reaction', 'affection'].includes(f.state) ? 16 : 70);
    fade += (Number(away) - fade) * (1 - Math.exp(-dt / (away ? 0.1 : 0.06)));
    if (fade > 0.02)
      for (const [r, a] of [
        [7.5, 0.1],
        [6, 0.18],
        [4.5, 0.32],
      ]) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fillStyle = 'rgba(60,60,58,' + a * fade + ')';
        ctx.fill();
      }
    frame.draw(ctx, { x: f.x, y: f.y, scale: f.scale });
    for (const p of pulses) PawPaint.sparks(ctx, p.x, p.y, p.t * 2, p.k);
    if (bubble) {
      const half = (bubble.width / 2 + 2) * zoom;
      const cx = Math.max(half, Math.min(w - half, f.x));
      const above = f.y + box.ymin * f.scale - 40 * zoom;
      const cy = above < 2 ? Math.min(h - 34 * zoom, f.y + box.ymax * f.scale + 4 * zoom) : above;
      drawBadge(Math.max(half, Math.min(size - half, cx - l)),
        Math.max(2, Math.min(size - 34 * zoom, cy - top)), zoom);
    }
    publish(seq, l, top, size, f.state);
  }
  function clearSurface(size) {
    if (surface.width !== size) surface.width = surface.height = size;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
  }
  function drawBadge(x, y, zoom) {
    ctx.save();
    ctx.setTransform(zoom, 0, 0, zoom, x, y);
    ctx.translate(-bubble.width / 2, 0);
    ctx.beginPath();
    ctx.roundRect(0, 0, bubble.width, 32, 15);
    ctx.fillStyle = 'rgba(252,252,249,.96)';
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(9,9,8,.46)';
    ctx.stroke();
    if (bubble.fill) {
      ctx.beginPath();
      ctx.arc(16, 16, 8, 0, TAU);
      ctx.fillStyle = bubble.fill;
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#191815';
    ctx.font = badgeFont;
    ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, bubble.fill ? 31 : 13, 16.5);
    ctx.restore();
  }
  function publish(seq, l, top, size, state, petId = null) {
    // Canvas stores unassociated RGBA. UpdateLayeredWindow needs premultiplied BGRA.
    const bytes = ctx.getImageData(0, 0, size, size).data;
    for (let i = 0, n = 0; n < bytes.length; n += 4, i++) {
      const a = bytes[n + 3];
      // Windows passes fully transparent pixels to other processes before hit testing.
      pixels[i] = !a || (petId !== null && a <= 32)
        ? 0
        : a === 255
          ? 0xff000000 | (bytes[n] << 16) | (bytes[n + 1] << 8) | bytes[n + 2]
          : (a << 24) |
            (Math.round((bytes[n] * a) / 255) << 16) |
            (Math.round((bytes[n + 1] * a) / 255) << 8) |
            Math.round((bytes[n + 2] * a) / 255);
    }
    if (petId !== null) {
      send(['framePet', seq, petId, l, top, size, state].join(' '));
      return;
    }
    send(['frame', seq, l, top, size, state].join(' '));
    lastCursor = performance.now();
    if (active) paintPreview(lastCursor);
  }
  host.addEventListener('sharedbufferreceived', (e) => {
    pixels = new Uint32Array(e.getBuffer());
    limit = Math.floor(Math.sqrt(pixels.length));
    send('ready');
  });
  host.addEventListener('message', ({ data }) => {
    try {
      if (typeof data === 'object') configUI(data);
      else if (data.startsWith('draw ')) render(data.split(' '));
      else if (data.startsWith('drawPet ')) {
        const request = JSON.parse(data.slice(8));
        const frame = PawPetWorld.renderPet(request, ctx, clearSurface, limit);
        publish(request.seq, frame.left, frame.top, frame.size, frame.state, request.id);
      } else if (data === 'resetPets') PawPetWorld.reset();
      else if (data.startsWith('forgetPet ')) PawPetWorld.forget(Number(data.slice(10)));
      else if (data.startsWith('petRoster ')) updateRoster(data.slice(10));
      else if (data.startsWith('musicDance ')) $('musicDance').checked = data.split(' ')[1] === '1';
      else if (data.startsWith('petTools ')) {
        const [, feed, ball] = data.split(' ');
        $('fileFeed').checked = feed === '1';
        $('yarn').textContent = ball === '1' ? '收回毛线球' : '放出毛线球';
      }
      else if (data.startsWith('petAtelier ')) openAtelier(data.split(' ')[1]);
      else if (data.startsWith('petSettings ')) {
        const [, key, perch, percent, visible] = data.split(' ');
        displayPetHotkey(key);
        $('perchEnabled').checked = perch === '1';
        $('petVisible').checked = visible === '1';
        renderStatus();
        $('petScale').value = percent;
        $('petScale').oninput();
      } else if (data.startsWith('unlocks ')) {
        const unlocks = JSON.parse(data.slice(8));
        $('freeCreate').checked = unlocks.freeCreate;
        PawCustomize.setAccess(unlocks);
        for (const id of ids) if (PawCustomize.version(id)) invalidateIcon(id);
      } else if (data.startsWith('look ')) {
        const [, id, raw] = data.split(' ');
        try { PawCustomize.restore(id, decodeURIComponent(raw)); invalidateIcon(id); }
        catch { send('invalidLook ' + id); }
      } else if (data === 'pause') {
        const pending = bubble;
        reset();
        bubble = pending;
      } else if (data === 'hide') reset();
      else if (data === 'tray') shown = false;
      else if (data === 'show') shown = true;
      else if (data.startsWith('note ')) showNotice(data.slice(5));
      else if (data === 'hotkeyConflict') {
        openSettings('shortcut');
        $('settingNote').textContent = '恢复热键不可用，系统光标未更改。请换键保存后重新启用。';
      } else if (data.startsWith('profileSaved ')) {
        const [, name, value] = data.split(' ');
        scenes[name] = value.split(',');
        $('scene').onchange();
      } else if (data.startsWith('profiles ')) profiles(data.split(' '));
      else if (data.startsWith('currentProfile ')) currentScene(data.split(' ')[1]);
      else if (data.startsWith('perform ')) playDemo(data.split(' ')[1]);
      else if (data.startsWith('breakInterval ')) $('breakInterval').value = data.split(' ')[1];
      else if (data.startsWith('breakStatus ')) {
        $('breakStatus').textContent = data.slice(12);
        $('resetBreak').disabled = $('skipBreak').disabled = data.slice(12) === '已关闭';
      } else if (data.startsWith('hotkey ')) displayHotkey(data.slice(7));
      else if (data.startsWith('settingNote ')) $('settingNote').textContent = data.slice(12);
      else if (data.startsWith('deny ')) {
        denied = new Set(decodeList(data.slice(5)));
        showDenied();
      } else if (data.startsWith('processes ')) showProcesses(decodeList(data.slice(10)));
      else if (data.startsWith('gestures ')) gestures(data.split(' ').slice(1));
      else if (data.startsWith('color ')) badge(2400, '#' + data.slice(6), '#' + data.slice(6));
      else if (data.startsWith('badge ') || data.startsWith('badgeColor ')) {
        const fields = data.split(' ');
        const fill = fields.shift() === 'badgeColor' ? '#' + fields.shift() : null;
        badge(Number(fields.shift()), fields.join(' '), fill);
      } else if (data.startsWith('colors ')) showColors(decodeList(data.slice(7)));
      else if (data.startsWith('tools ')) {
        const values = data.split(' ');
        toolIds.forEach((id, i) => { $(id).checked = values[i + 1] === '1'; });
        $('colorFormat').value = values[4];
        $('badgeMs').value = values[5];
      } else if (data.startsWith('diagnosis ')) {
        $('inputStatus').textContent = data.slice(10);
      } else if (data.startsWith('previewBadge ')) {
        const [, duration, ...words] = data.split(' ');
        const sample = $('sampleBadge');
        sample.textContent = words.join(' ');
        sample.hidden = false;
        clearTimeout(sampleTimer);
        sampleTimer = setTimeout(() => { sample.hidden = true; }, Number(duration));
      } else if (data.startsWith('stats ')) showStats(data.slice(6));
    } catch (e) {
      send('error ' + e.message);
    }
  });
  const badgeFont = '600 13.5px Figtree,"Microsoft YaHei UI",sans-serif';
  function badge(duration, text, fill = null) {
    ctx.save();
    ctx.font = badgeFont;
    const width = Math.ceil(ctx.measureText(text).width) + (fill ? 44 : 26);
    ctx.restore();
    bubble = { text, fill, width, until: performance.now() + duration };
  }
  $('breakInterval').onchange = () => send('breakInterval ' + $('breakInterval').value);
  $('resetBreak').onclick = () => send('resetBreak');
  $('skipBreak').onclick = () => send('skipBreak');
  const toolIds = ['capsBadge', 'imeBadge', 'volumeBadge'];
  let sampleTimer;
  for (const field of [...toolIds, 'colorFormat', 'badgeMs']) {
    $(field).onchange = () => send([
      'saveTools', ...toolIds.map((id) => Number($(id).checked)), $('colorFormat').value, $('badgeMs').value,
    ].join(' '));
  }
  function refreshInput() {
    $('inputStatus').textContent = '正在读取…';
    send('diagnosis');
  }
  $('refreshInput').onclick = refreshInput;
  $('previewBadge').onclick = () => send('previewBadge');
  function showColors(samples) {
    $('colors').replaceChildren();
    for (const [i, sample] of samples.entries()) {
      const [hex, time] = sample.split(',');
      const b = document.createElement('button');
      b.style.backgroundColor = '#' + hex;
      b.title = '#' + hex + ' · ' + time;
      b.setAttribute('aria-label', '复制 ' + b.title);
      b.onclick = () => send('copyColor ' + i);
      $('colors').append(b);
    }
    if (!samples.length) $('colors').textContent = '启用光标后，按住中键半秒取色。';
  }
  function describe(id, coat = config.coat) {
    const a = animals[coat];
    const limb = a.limbNoun;
    return (
      {
        idle: '待机',
        walk: a.walkLabel,
        run: '快跑',
        sit: '坐下',
        lieDown: '趴下',
        sleep: '睡觉',
        wake: '醒来',
        voice: a.voice,
        roll: '团身前滚翻',
        stretch: '伸展',
        signature: a.signature,
        reaction: a.reaction,
        affection: a.affection,
        spinFall: '转圈',
        loading: '等待',
        pawLeft: '左' + limb,
        pawRight: '右' + limb,
        pawBoth: '双' + limb,
      }[id] || id
    );
  }
  function details(title, rows, lines) {
    const el = $('details');
    el.replaceChildren();
    $('infoTitle').textContent = title;
    for (const [label, value] of rows) {
      const div = document.createElement('div'),
        strong = document.createElement('strong');
      strong.textContent = value;
      div.append(label, strong);
      el.append(div);
    }
    for (const line of lines) {
      const p = document.createElement('p');
      p.textContent = line;
      el.appendChild(p);
    }
    $('info').showModal();
  }
  const sceneNames = { work: '工作', daily: '日常', play: '摸鱼' };
  const autoRules = new Map();
  let scenes = {};
  for (const select of [$('scene'), $('autoScene')])
    for (const [id, title] of Object.entries(sceneNames)) select.add(new Option(title, id));
  function currentScene(name) {
    $('currentScene').textContent = '当前场景 · ' + sceneNames[name];
  }
  function profiles([, current, values, enabled, rules]) {
    currentScene(current);
    $('scene').value = current;
    values.split('|').forEach((v, i) => { scenes[Object.keys(sceneNames)[i]] = v.split(','); });
    $('scene').onchange();
    $('autoProfile').checked = enabled === '1';
    autoRules.clear();
    if (rules) for (const item of rules.split('|')) {
      const [name, scene] = item.split(',');
      autoRules.set(decodeURIComponent(name), scene);
    }
    showRules();
  }
  function showRules() {
    $('autoRules').replaceChildren();
    for (const [name, target] of autoRules) {
      const button = document.createElement('button');
      button.textContent = name + ' → ' + sceneNames[target] + ' ×';
      button.onclick = () => { autoRules.delete(name); showRules(); };
      $('autoRules').append(button);
    }
  }
  $('scene').onchange = () => {
    const [size, level, dot] = scenes[$('scene').value];
    $('sceneValues').textContent = '已存大小 ' + size + '% · 音效 ' + level + '% · 点击点' + (dot === '1' ? '开启' : '关闭');
  };
  $('applyProfile').onclick = () => send('applyProfile ' + $('scene').value);
  $('saveProfile').onclick = () => send('saveProfile ' + $('scene').value);
  $('addRule').onsubmit = (e) => {
    e.preventDefault();
    const name = processName($('autoName').value);
    if (!name) return;
    autoRules.set(name, $('autoScene').value);
    $('autoName').value = '';
    showRules();
  };
  $('saveAuto').onclick = () => send('saveAuto ' + Number($('autoProfile').checked) + ' ' +
    [...autoRules].map(([n, s]) => encodeURIComponent(n) + ',' + s).join('|'));
  const gestureKeys = ['double', 'xb1', 'xb2'];
  function gestures(values) {
    gestureKeys.forEach((id, i) => {
      $(id).replaceChildren(new Option('禁用', 'none'), ...PawClips.names.map((k) => new Option(describe(k), k)));
      $(id).value = values[i];
    });
  }
  $('saveGestures').onclick = () => send('saveGestures ' + gestureKeys.map((k) => $(k).value).join(' '));
  $('resetGestures').onclick = () => {
    gestures(['signature', 'spinFall', 'voice']);
    $('saveGestures').click();
  };
  let watchingPets = false;
  function watchPets(on) {
    if (watchingPets === on) return;
    watchingPets = on;
    send('watchPets ' + Number(on));
  }
  function page(id) {
    stopCapture();
    watchPets(id === 'desktopPets');
    if (id === 'toolbox') refreshInput();
    $('settingNote').textContent = '';
    for (const b of $('settings').querySelectorAll('[data-page]'))
      b.setAttribute('aria-pressed', String(id === b.dataset.page));
    for (const section of $('settings').querySelectorAll('[data-section]')) section.hidden = section.id !== id;
  }
  for (const b of $('settings').querySelectorAll('[data-page]')) b.onclick = () => page(b.dataset.page);
  function openSettings(id) {
    page(id);
    $('processes').replaceChildren();
    if (!$('settings').open) $('settings').showModal();
    send('getSettings');
  }
  const decodeList = (value) => value ? value.split('|').map(decodeURIComponent) : [];
  const processName = (raw) => raw.trim().toLowerCase().replace(/\.exe$/, '');
  let denied = new Set();
  function showDenied() {
    $('denied').replaceChildren();
    for (const name of denied) {
      const button = document.createElement('button');
      button.textContent = name + ' ×';
      button.onclick = () => { denied.delete(name); showDenied(); };
      $('denied').append(button);
    }
    for (const box of $('processes').querySelectorAll('input')) box.checked = denied.has(box.value);
    if (!denied.size) $('denied').textContent = '暂无退避应用';
  }
  function showProcesses(names) {
    $('processes').replaceChildren();
    for (const name of names) {
      const label = document.createElement('label'), box = document.createElement('input');
      box.type = 'checkbox';
      box.value = name;
      box.checked = denied.has(name);
      box.onchange = () => {
        if (box.checked) denied.add(name);
        else denied.delete(name);
        showDenied();
      };
      label.append(box, name);
      $('processes').append(label);
    }
    if (!names.length) $('processes').textContent = '未找到可见窗口';
  }
  $('addProcess').onsubmit = (e) => {
    e.preventDefault();
    const name = processName($('processName').value);
    if (!name) return;
    denied.add(name);
    $('processName').value = '';
    showDenied();
  };
  $('listProcesses').onclick = () => send('listProcesses');
  $('saveDeny').onclick = () => send('saveDeny ' + [...denied].map(encodeURIComponent).join('|'));
  function keyText(value) {
    const [m, vk] = value.split(',').map(Number);
    return [m & 2 && 'Ctrl', m & 1 && 'Alt', m & 4 && 'Shift',
      vk === 19 ? 'Pause' : vk >= 112 ? 'F' + (vk - 111) : String.fromCharCode(vk)].filter(Boolean).join(' + ');
  }
  function displayHotkey(value, saved = true) {
    const choices = new Set(['3,121', '3,120', '6,119', '3,19', value]);
    $('keyChoice').replaceChildren(...[...choices].map((v) => new Option(keyText(v), v)));
    $('keyChoice').value = value;
    if (saved) $('hotkeyLabel').textContent = keyText(value);
  }
  function displayPetHotkey(value) {
    const choices = new Set(['3,80', '3,79', '6,80', '3,119', value]);
    $('petKeyChoice').replaceChildren(...[...choices].map((v) => new Option(keyText(v), v)));
    $('petKeyChoice').value = value;
  }
  let captureTarget = null;
  function capture(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') return stopCapture();
    const mods = Number(e.altKey) + 2 * Number(e.ctrlKey) + 4 * Number(e.shiftKey);
    const vk = e.keyCode;
    if (e.metaKey || !mods || !(vk === 19 || (vk >= 48 && vk <= 57) ||
        (vk >= 65 && vk <= 90) || (vk >= 112 && vk <= 123))) return;
    const key = mods + ',' + vk;
    if (captureTarget === 'capturePetKey') displayPetHotkey(key);
    else displayHotkey(key, false);
    stopCapture();
  }
  function stopCapture() {
    window.removeEventListener('keydown', capture, true);
    if (captureTarget) $(captureTarget).textContent = '录制';
    captureTarget = null;
  }
  for (const id of ['captureKey', 'capturePetKey']) {
    $(id).onclick = () => {
      stopCapture();
      captureTarget = id;
      $(id).textContent = '请按组合键…';
      window.addEventListener('keydown', capture, true);
    };
    $(id).onblur = stopCapture;
  }
  $('settings').onclose = () => {
    watchPets(false);
    stopCapture();
  };
  $('saveHotkey').onclick = () => send('saveHotkey ' + $('keyChoice').value);
  $('savePetHotkey').onclick = () => {
    if ($('petKeyChoice').value) send('petHotkey ' + $('petKeyChoice').value);
  };
  $('freeCreate').onchange = () => send('freeCreate ' + Number($('freeCreate').checked));
  function wall(title, items, wide = false) {
    const heading = document.createElement('h3'), grid = document.createElement('div');
    heading.textContent = title + ' · ' + items.filter(([, , earned]) => earned).length + ' / ' + items.length;
    grid.className = 'badges' + (wide ? ' achievements' : '');
    for (const [name, hint, earned] of items) {
      const item = document.createElement('span');
      item.textContent = (earned ? '✓ ' : '○ ') + name;
      item.classList.toggle('earned', !!earned);
      if (hint) {
        const note = document.createElement('small');
        note.textContent = hint;
        item.append(note);
      }
      grid.append(item);
    }
    $('collection').append(heading, grid);
  }
  function showStats(json) {
    const d = JSON.parse(json);
    const poses = d.poses.split(',').filter(Boolean);
    const { level, percent, minutes, hits, seen, achievements } = d.growth;
    const progress = document.createElement('progress');
    progress.max = 100;
    progress.value = percent;
    progress.setAttribute('aria-label', '亲密度进度');
    $('affinity').replaceChildren(animals[config.coat].label + ' · Lv.' + level + '  亲密度 ' + percent + '%',
      progress, '陪伴 ' + minutes + ' 分钟 · 互动 ' + hits + ' 次 · 已认识 ' + seen + ' / ' + ids.length + ' 位伙伴');
    $('collection').replaceChildren();
    wall('动作图鉴', PawClips.names.map((name) => [describe(name), '', poses.includes(name)]));
    wall('成就', achievements, true);
    details(
      '互动足迹',
      [
        ['互动天数', d.days + ' 天'],
        ['启用次数', d.sessions + ' 次'],
        ['陪伴时长', d.activeMin + ' 分钟'],
        ['点击与滚轮', d.clicks + ' 次点击 · ' + d.wheel + ' 次滚动'],
        ['中键取色', d.picks + ' 次'],
        ['录制 GIF', d.gifs + ' 段'],
      ],
      ['每陪伴 1 分钟或互动 20 次积累 1 点。等级始终保留，足迹只保存在本机。'],
    );
  }
  send('loaded ' + ids.join(','));
  send('partners ' + ids.map((id) => {
    const a = animals[id];
    return [id, a.label, a.signature, a.reaction, a.affection, Number(a.staticCursors), a.captures.join(',')].map(encodeURIComponent).join('|');
  }).join(' '));
})();
