// Recipes refer to authored channels only. Never write into a measurement guide.
(() => {
  'use strict';
  const channels = { fur: '主色', shade: '阴影', cream: '浅毛', dark: '深毛', pink: '腮红', nose: '鼻尖' };
  const ratios = { head: ['头部', 0.9, 1.15], body: ['腰身', 0.88, 1.12], ear: ['耳朵', 0.85, 1.18] };
  const recipes = new Map(), resolved = new Map(), versions = new Map();
  const palettes = {
    capybara: [
      ['红茶', 'b1744a 864533 e7ab77 663622 ff9c78 402524'],
      ['麦芽', 'dfb773 af7643 fce1b8 825337 f49b72 533332'],
      ['桂花蜜', 'eda34f c37037 ffe1a3 8c4930 ff9863 493136'],
    ],
    panda: [
      ['奶咖', 'fff4de 643c36 fff8ea 53342f f89e88 41232a'],
      ['青瓷', 'effbf5 225960 e6faff 254653 fba793 273148'],
      ['月光竹林', 'fff9e8 4c4971 fff9ef 38375d f397a6 562e47'],
    ],
    redpanda: [
      ['初雪', 'e3edef 809fb4 fffef9 45566a f8a493 3d3947'],
      ['焦糖栗子', 'c2743d 873b21 ffe6c6 513427 ff9b77 402222'],
      ['枫糖暮色', 'd05440 8e343b ffe3bd 543345 e98472 432237'],
    ],
    beaver: [
      ['拿铁', 'c08c68 995e43 ffe0b4 754931 ff9f86 482c28'],
      ['黑巧', '624448 513336 eac39b 382734 fe947b 271824'],
      ['蓝莓乳酪', '99849e 775975 ffe7cb 59455e f3a994 453048'],
    ],
    rabbit: [
      ['奶糖', 'fff3e2 e3bca3 fffaf5 794f4b f9ada3 bc696b'],
      ['雾灰', 'a0a8ba 797f99 faf5ed 6e667c ffabad ae6b78'],
      ['樱雪', 'ffb6c4 e9819a fff4e9 9b606a ff899d b45366'],
    ],
    hamster: [
      ['银狐', 'c0c2c2 989dab fff9f3 706069 ffb9ae e77b7b'],
      ['布丁', 'f4b656 da8c38 fff0c8 9c5b3a f9ae91 c65c50'],
      ['紫薯糯米', 'c6a8df 9678af fff4f0 715071 fcadb5 bb697b'],
    ],
    teddy: [
      ['杏仁', 'e2ad78 b57844 ffe2b2 805136 fa9774 3d2834'],
      ['可可', '8f5746 67392f db9d73 533331 eb8e6d 311d2a'],
      ['莓果松饼', 'ce8381 915359 ffdcb8 763d4b fd967d 422435'],
    ],
    pig: [
      ['蜜桃', 'ffc7b5 ee907d ffe4cb 995147 ff957e a55353'],
      ['小花糖', 'ffe2e1 eeb3bd fff2db 855067 fa9cab a3536d'],
      ['樱花季', 'ff9ab9 d75985 ffdbe1 953b61 ff6a95 a9385a'],
    ],
    duck: [
      ['白团子', 'fff7e4 fcc052 fffdf7 f38929 fea26d b35427'],
      ['柠檬汽水', 'f8ef88 fdb742 fffbca e77624 ff985b 9f4e32'],
      ['海盐冰沙', 'a8e5e6 51b5c2 effff1 eb7a2d ff9e78 995436'],
    ],
    chick: [
      ['燕麦', 'f2cf99 d69e57 fff0cc e98731 ff9773 a14d32'],
      ['雪球', 'fffbef eec785 fff8dd f1842f ffab86 934825'],
      ['蜜橘', 'ffb448 f18833 ffe9b7 ce5822 f78668 9f4327'],
    ],
  };
  const presets = Object.fromEntries(Object.entries(palettes).map(([id, rows]) => [
    id, rows.map(([name, hex], i) => {
      const values = hex.split(' ');
      const colors = Object.fromEntries(Object.keys(channels).map((k, n) => [k, '#' + values[n]]));
      return { name, colors, unlockKey: i === 2 ? 'palette' : null };
    }),
  ]));
  let free = true, unlocked = new Set(), refresh = null;
  const available = (key) => !key || free || unlocked.has(key);
  function setAccess({ freeCreate, keys }) {
    free = freeCreate;
    unlocked = new Set(keys);
    for (const id of recipes.keys()) invalidate(id);
    refresh?.();
  }
  const base = (id) => ({ schemaVersion: 1, id, preset: -1, colors: {}, ratios: {} });
  function parse(raw, id, pack = false) {
    if (typeof raw !== 'string' || raw.length > 8192) throw Error('配方过长');
    const data = JSON.parse(raw);
    if (data?.schemaVersion !== 1 || data.id !== id || !Object.hasOwn(PawRig.ANIMALS, id))
      throw Error('配方版本或伙伴不匹配');
    if (pack) {
      const keys = ['schemaVersion', 'id', 'preset', 'colors', 'ratios', 'outfit'];
      if (Object.keys(data).some((key) => !keys.includes(key)) || !Number.isInteger(data.preset))
        throw Error('外观包字段无效');
      const outfit = data.outfit;
      if (!outfit || typeof outfit.holiday !== 'boolean' || Object.keys(outfit).some((key) =>
        key !== 'holiday' && !Object.hasOwn(PawAccessories.slots, key)))
        throw Error('外观包配饰字段无效');
    }
    const result = base(id);
    for (const [name, table] of [['colors', channels], ['ratios', ratios]]) {
      const part = data[name];
      if (!part || typeof part !== 'object' || Array.isArray(part)) throw Error('缺少配方字段');
      for (const [key, value] of Object.entries(part)) {
        if (!Object.hasOwn(table, key)) throw Error('未知的外观参数');
        if (name === 'colors') {
          if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw Error('需要六位十六进制颜色');
          result.colors[key] = value.toLowerCase();
        } else {
          const [, low, high] = ratios[key];
          if (!Number.isFinite(value) || value < low || value > high) throw Error('比例超出安全范围');
          result.ratios[key] = value;
        }
      }
    }
    if (data.preset != null && data.preset !== -1) {
      if (!Number.isInteger(data.preset) || !presets[id]?.[data.preset]) throw Error('未知预设');
      result.preset = data.preset;
    }
    if (window.PawAccessories) result.outfit = PawAccessories.parse(data.outfit);
    return result;
  }
  const read = (id) => recipes.get(id) || base(id);
  const version = (id) => versions.get(id) || 0;
  function invalidate(id) {
    versions.set(id, version(id) + 1);
    resolved.delete(id);
    window.PawStickers?.invalidate?.(id);
  }
  function restore(id, raw) {
    const recipe = parse(raw, id);
    recipes.set(id, recipe);
    window.PawAccessories?.set(id, recipe.outfit);
    invalidate(id);
  }
  function resolveAnimal(id, animal, override = read(id)) {
    const cached = resolved.get(id);
    if (cached?.source === animal && cached?.recipe === override) return cached.value;
    const ratio = (k) => Math.min(ratios[k][2], Math.max(ratios[k][1], override.ratios[k] ?? 1));
    const [width, height, depth] = animal.body;
    const palette = presets[id]?.[override.preset];
    const colors = { ...(available(palette?.unlockKey) ? palette?.colors : {}), ...override.colors };
    const value = {
      ...animal, ...colors,
      head: animal.head.map((n) => n * ratio('head')),
      body: [width * ratio('body'), height, depth],
      ear: animal.ear.slice(), earSize: ratio('ear'), headSize: ratio('head'), localHead: animal.head.slice(),
      pigment: (key, normal) => colors[key] && colors[key] !== animal[key] ? colors[key] : normal,
    };
    resolved.set(id, { source: animal, recipe: override, value });
    return value;
  }
  function effective(id, animal) {
    return recipes.has(id) ? resolveAnimal(id, animal) : animal;
  }
  const serialize = (id) => JSON.stringify(read(id));
  function downloadPack(id, raw) {
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    link.href = url;
    link.download = id + '.pawcoup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  // Use the same schema and byte limit for the web workshop and the native console.
  // The native host supplies its own save dialog so no blob navigation is needed.
  function bindPacks(target, controls, current, applied, notice, save = downloadPack) {
    const max = 8192;
    const picker = controls.querySelector('input[type=file]');
    const allowed = () => target === document ? !document.querySelector('dialog[open]') : target.open;
    let generation = 0;
    async function readFiles(files) {
      const ticket = ++generation, id = current();
      try {
        if (files.length !== 1 || !files[0].name.toLowerCase().endsWith('.pawcoup.json'))
          throw Error('请选择一个 .pawcoup.json 外观包');
        const file = files[0];
        if (!file.size || file.size > max) throw Error('外观包应为非空文件且不超过 8 KB');
        const bytes = await file.arrayBuffer();
        if (ticket !== generation || !allowed() || id !== current()) return;
        if (bytes.byteLength > max) throw Error('外观包超过 8 KB');
        const recipe = parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes), id, true);
        const raw = JSON.stringify(recipe);
        restore(id, raw);
        applied(id, raw, true);
        notice('已应用' + PawRig.ANIMALS[id].label + '的外观包');
      } catch (error) {
        if (ticket === generation && allowed() && id === current()) notice('未应用 · ' + error.message);
      }
    }
    controls.querySelector('.save-pack').onclick = () => {
      try {
        const id = current();
        const raw = JSON.stringify(parse(serialize(id), id));
        if (new TextEncoder().encode(raw).length > max) throw Error('外观包超过 8 KB');
        save(id, raw);
      } catch (error) { notice('未导出 · ' + error.message); }
    };
    controls.querySelector('.load-pack').onclick = () => { picker.value = ''; picker.click(); };
    picker.onchange = () => { if (picker.files.length) readFiles(picker.files); };
    for (const event of ['dragover', 'drop']) {
      target.addEventListener(event, (e) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        if (!allowed()) return;
        if (event === 'dragover') e.dataTransfer.dropEffect = 'copy';
        else readFiles(e.dataTransfer.files);
      });
    }
    if (target !== document) target.addEventListener('close', () => { generation++; });
  }
  function mount(dialog, current, changed, savePack) {
    // All variable strings enter as values or text nodes, including imported recipes.
    dialog.innerHTML = `
      <div class="atelier-title"><strong></strong><form method="dialog"><button aria-label="关闭">×</button></form></div>
      <div class="atelier-grid">
        <div class="fitting">
          <canvas width="420" height="420" tabindex="0" aria-label="试穿转台，左右拖动或按方向键旋转，双击回正"></canvas>
          <small>左右拖动旋转 360° · 双击回正</small>
          <div class="try-poses" role="group" aria-label="试穿动作">
            <button data-pose="sit">坐姿</button><button data-pose="walk">走路</button><button data-pose="signature">招牌</button>
          </div>
          <button class="play-fitting"></button>
        </div>
        <div><div class="atelier-row themes"></div><div class="atelier-row palette"></div>
        <div class="ratios"></div><div class="extras"></div></div>
      </div>
      <div class="pack-controls">
        <button class="save-pack">导出外观包</button><button class="load-pack">导入外观包</button>
        <input type="file" accept=".pawcoup.json" hidden>
        <small>可拖入同一伙伴的 .pawcoup.json 文件，最大 8 KB</small>
      </div>
      <div class="atelier-row"><button class="reset">还原默认</button><button class="export">导出配方</button>
      <button class="import">应用配方</button></div>
      <textarea aria-label="外观配方 JSON" maxlength="8192" placeholder="粘贴同一伙伴的 JSON 配方，或导出后按 Ctrl+C 复制"></textarea>
      <output role="status"></output>`;
    const find = (selector) => dialog.querySelector(selector);
    const output = find('output'), area = find('textarea'), cv = find('canvas');
    const poses = dialog.querySelectorAll('[data-pose]'), play = find('.play-fitting');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let id, action, yaw, phase, playing, drag, request = 0, last = 0;
    function preview() {
      const pose = PawClips.clips[action].pose(phase, id);
      pose.root.yaw += yaw;
      const frame = PawPaint.prepare(pose, { coat: id });
      // Keep the turntable axis and feet still across frames. Fit only
      // when a long tail, an ear or a prop would leave the viewport.
      const pet = PawRig.ANIMALS[id];
      const k = (pet.tall ? 2.95 : action === 'signature' ? 3.22 : 3.75) * pet.scale;
      const anchor = PawPaint.fit(frame.box, { x: 210, y: 210 + 33 * k, scale: k }, 420, 420, 17);
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, 420, 420);
      frame.draw(ctx, anchor);
    }
    function tick(now) {
      if (!playing || !dialog.open) return;
      if (now - last >= 40) {
        const duration = action === 'walk' ? PawRig.ANIMALS[id].walk : PawClips.clips[action].duration;
        phase = (phase + Math.min(0.085, (now - last) / 1000) / duration) % 1;
        last = now;
        preview();
      }
      request = requestAnimationFrame(tick);
    }
    function playback(on) {
      cancelAnimationFrame(request);
      playing = on;
      play.textContent = on ? '暂停动作' : '播放动作';
      last = performance.now();
      if (on) request = requestAnimationFrame(tick);
    }
    function choose(key, draw = true) {
      action = key;
      phase = key === 'signature' ? PawRig.ANIMALS[id].stickerMoment : key === 'walk' ? 0.22 : 0.42;
      for (const b of poses) b.setAttribute('aria-pressed', String(b.dataset.pose === key));
      if (draw) preview();
    }
    for (const b of poses) b.onclick = () => choose(b.dataset.pose);
    play.onclick = () => playback(!playing);
    cv.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, yaw };
      cv.setPointerCapture(e.pointerId);
    };
    cv.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      yaw = drag.yaw + 2 * Math.PI * (e.clientX - drag.x) / Math.max(1, cv.clientWidth);
      preview();
    };
    cv.onlostpointercapture = cv.onpointerup = cv.onpointercancel = (e) => {
      if (drag?.id === e.pointerId) drag = null;
    };
    cv.ondblclick = () => { yaw = 0; preview(); };
    cv.onkeydown = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      yaw += (e.key === 'ArrowRight' ? 1 : -1) * Math.PI / 24;
      preview();
    };
    dialog.addEventListener('close', () => {
      drag = null;
      playback(false);
    });
    function apply(recipe, rebuild = false) {
      try {
        restore(id, JSON.stringify(recipe));
        if (rebuild) populate();
        else preview();
        output.textContent = '';
        changed(id, serialize(id), rebuild);
      } catch (err) { output.textContent = err.message; }
    }
    function populate() {
      find('strong').textContent = PawRig.ANIMALS[id].label + ' · 外观工坊';
      const themes = find('.themes'), colors = find('.palette'), sliders = find('.ratios');
      themes.replaceChildren(); colors.replaceChildren(); sliders.replaceChildren();
      const animal = PawRig.effective(id);
      (presets[id] || []).forEach((preset, index) => {
        const b = document.createElement('button');
        b.disabled = !available(preset.unlockKey);
        b.textContent = preset.name + (b.disabled ? ' · 待解锁' : '');
        if (b.disabled) b.title = '先尝试一次换色，或在互动足迹开启自由创作';
        b.setAttribute('aria-pressed', String(read(id).preset === index));
        b.onclick = () => apply({ ...read(id), colors: {}, preset: index }, true);
        themes.append(b);
      });
      for (const [key, name] of Object.entries(channels)) {
        const label = document.createElement('label'), input = document.createElement('input');
        input.type = 'color';
        input.value = animal[key];
        input.oninput = () => {
          const recipe = read(id);
          apply({ ...recipe, colors: { ...recipe.colors, [key]: input.value } });
        };
        label.append(input, name);
        colors.append(label);
      }
      for (const [key, [name, low, high]] of Object.entries(ratios)) {
        const label = document.createElement('label'), input = document.createElement('input');
        const percent = document.createElement('span');
        input.type = 'range'; input.min = low; input.max = high; input.step = 0.01;
        input.value = read(id).ratios[key] ?? 1;
        const update = () => { percent.textContent = Math.round(input.value * 100) + '%'; };
        update();
        input.oninput = () => {
          const recipe = read(id);
          update();
          apply({ ...recipe, ratios: { ...recipe.ratios, [key]: Number(input.value) } });
        };
        label.append(key === 'ear' && !animal.ear[1] ? '冠羽' : name, input, percent);
        sliders.append(label);
      }
      window.PawAccessories?.controls(find('.extras'), read(id).outfit || {}, (outfit) =>
        apply({ ...read(id), outfit }, true), available);
      preview();
    }
    find('.reset').onclick = () => { area.value = ''; apply(base(id), true); };
    find('.export').onclick = () => {
      area.value = serialize(id);
      area.select();
      output.textContent = '配方已选中，可以复制。';
    };
    find('.import').onclick = () => {
      try { apply(parse(area.value, id), true); }
      catch (err) { output.textContent = '未应用 · ' + err.message; }
    };
    bindPacks(dialog, find('.pack-controls'), () => id, (coat, raw) => {
      area.value = '';
      populate();
      changed(coat, raw, true);
    }, (text) => { output.textContent = text; }, savePack);
    refresh = () => { if (dialog.open) populate(); };
    return () => {
      id = current();
      yaw = -0.24;
      choose('sit', false);
      area.value = output.textContent = '';
      populate();
      dialog.showModal();
      playback(!reduced.matches);
    };
  }
  window.PawCustomize = { setAccess, available, presets, resolveAnimal, effective, version, invalidate, parse, restore, serialize, bindPacks, mount };
})();
