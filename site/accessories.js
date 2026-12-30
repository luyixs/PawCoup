// Each volume goes through the same depth and outline pass as the character.
(() => {
  'use strict';
  const slots = { head: '头顶', face: '眼部', neck: '颈部' };
  const items = [
    { id: 'beret', name: '画家帽', slot: 'head' },
    { id: 'crown', name: '小皇冠', slot: 'head', unlockKey: 'crown' },
    { id: 'sprout', name: '两片小芽', slot: 'head' },
    { id: 'flower', name: '雏菊', slot: 'head', holiday: 'spring' },
    { id: 'santa', name: '绒球帽', slot: 'head', holiday: 'winter' },
    { id: 'glasses', name: '金丝眼镜', slot: 'face' },
    { id: 'shades', name: '墨镜', slot: 'face', unlockKey: 'cool' },
    { id: 'scarf', name: '红围巾', slot: 'neck' },
    { id: 'bow', name: '小领结', slot: 'neck', holiday: 'heart' },
  ];
  const selected = new Map();
  function parse(value = {}) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('配饰配置无效');
    if (value.holiday != null && typeof value.holiday !== 'boolean') throw Error('节日选项无效');
    const outfit = { holiday: !!value.holiday };
    for (const slot of Object.keys(slots)) {
      const id = value[slot];
      if (id === undefined) continue;
      if (id !== 'none' && !items.some((a) => a.slot === slot && a.id === id)) throw Error('配饰槽位不匹配');
      outfit[slot] = id;
    }
    return outfit;
  }
  function set(id, outfit) { selected.set(id, outfit); }
  const locks = Object.fromEntries(items.filter((it) => it.unlockKey).map((it) => [it.id, it.unlockKey]));
  function active(id) {
    let chosen = selected.get(id);
    if (!chosen) return null;
    for (const slot of ['head', 'face', 'neck']) {
      const key = locks[chosen[slot]];
      if (key && window.PawCustomize && !PawCustomize.available(key)) chosen = { ...chosen, [slot]: 'none' };
    }
    if (!chosen?.holiday) return chosen;
    const now = new Date(), date = (now.getMonth() + 1) * 100 + now.getDate();
    const holiday = date >= 1220 && date <= 1226 ? 'winter' : date === 214 ? 'heart' :
      date >= 401 && date <= 407 ? 'spring' : null;
    if (!holiday) return chosen;
    const item = items.find((entry) => entry.holiday === holiday);
    // 'none' is an explicit removal. Only untouched slots inherit the local calendar.
    return { [item.slot]: item.id, ...chosen };
  }
  function controls(root, chosen, update, available) {
    root.replaceChildren();
    const row = document.createElement('div');
    row.className = 'atelier-row';
    for (const [key, text] of Object.entries(slots)) {
      const label = document.createElement('label'), select = document.createElement('select');
      select.add(new Option('随节日', ''));
      select.add(new Option('不佩戴', 'none'));
      for (const item of items.filter((it) => it.slot === key)) {
        const locked = !available(item.unlockKey);
        const opt = new Option(item.name + (locked ? ' · 待解锁' : ''), item.id);
        opt.disabled = locked;
        select.add(opt);
      }
      select.value = chosen[key] || '';
      select.onchange = () => update({ ...chosen, [key]: select.value || undefined });
      label.append(text, select);
      row.append(label);
    }
    const label = document.createElement('label'), check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = chosen.holiday;
    check.onchange = () => update({ ...chosen, holiday: check.checked });
    label.append(check, ' 节日自动装扮 · 只影响“随节日”槽位');
    root.append(row, label);
  }
  function emit(r, p, outfit, { oval, span, eyeX, eyeY }) {
    if (!outfit) return;
    const { P, frame, add, times, lerp, sat } = PawMath;
    const { a, bird, bun, pig, headSpin, onHead } = r;
    const [hx, hy, hz] = a.localHead || a.head;
    const visible = sat(1 - Math.max(p.curl / 0.35, (p.fold - 0.42) / 0.5, p.bow * 0.63));
    const size = visible * visible * (3 - 2 * visible);
    if (size < 0.05) return;
    const family = 4;
    // Local coordinates and radii shrink together, around the attachment rather than the model origin.
    function mount(origin, scale, spin, tilt = 0) {
      const turn = frame(0, 0, tilt);
      const vector = (v) => spin(times(turn(v), scale));
      const at = (xyz) => add(origin, vector(P(...xyz)));
      return {
        egg(xyz, radii, color, angle = 0, join = 0.42) {
          const rotation = frame(0, 0, angle);
          oval(at(xyz), radii, color, family, join * scale, 0, (v) => vector(rotation(v)));
        },
        line(from, to, width, color) {
          span(at(from), at(to), width * scale, width * scale, color, family, 0.32 * scale, 0.98);
        },
      };
    }
    const headFactor = bun ? 0.63 : bird ? 0.95 : Math.min(1.04, (a.ear[0] || hx) / 17);
    const hat = mount(onHead(P(bun ? 0 : -1.7, hy * (bird ? 0.94 : 0.91), bird ? 6.9 : 4.3)),
      size * headFactor * hx / 25, headSpin, bun ? 0 : 0.13);
    const { egg, line } = hat;
    // The fruit takes the head slot during the capybara's balancing act.
    if (r.capy && p.prop > 0.04) outfit = { ...outfit, head: 'none' };
    switch (outfit.head) {
      case 'beret': // 4
        egg([0, 1.2, 0], [10.3, 2.4, 9.8], '#244960');
        egg([-1.5, 3.9, 0], [13, 4.5, 11.6], '#427899');
        egg([-3, 8.3, 0], [1.4, 1.6, 1.36], '#2a4f68');
        egg([3, 3.6, 11], [1.55, 1.55, 0.75], '#ffca48');
        break;
      case 'crown': // 8
        egg([0, 2, 0], [10.5, 3.2, 7.9], '#ffb12c');
        for (const d of [-1, 0, 1]) {
          const h = d ? 8.8 : 11.2;
          egg([d * 7.2, 5, 0], [3.46, h * 0.55, 4.45], '#ffcf41', -d * 0.34);
          egg([d * 8.8, h, 0], [1.84, 1.84, 1.84], '#ffe696');
        }
        egg([0, 2.4, 7.35], [2, 2.37, 1.07], '#e14764');
        break;
      case 'flower': // 6
        for (let i = 0; i < 5; i++) {
          const u = i * 2 * Math.PI / 5;
          egg([-4.8 * Math.sin(u), 4.6 + 4.8 * Math.cos(u), 5], [3.3, 4.9, 2.25], '#fff6de', u);
        }
        egg([0, 4.6, 7.2], [3.8, 3.8, 2.29], '#ffb52b');
        break;
      case 'sprout': // 3
        line([0, -1, 0], [0.6, 9.2, 1.6], 1.13, '#538c42');
        egg([-4, 10.4, 1.4], [6.55, 2.43, 3.28], '#9acb48', -0.46);
        egg([5, 11.1, 1.8], [6.8, 2.56, 3.94], '#60bb5d', 0.56);
        break;
      case 'santa': // 5
        egg([0, 1.5, 0], [13.6, 3.1, 11.5], '#fff9eb');
        egg([0, 5.1, -0.9], [11.8, 7, 9.8], '#cf3342');
        egg([3, 10, -1.1], [7.5, 4.6, 5.61], '#df3e4c', -0.21);
        egg([10.3, 8.44, 0], [6, 3.7, 3.91], '#df3e4c', -0.53);
        egg([14.6, 5.2, 2.03], [4.12, 4.2, 4.26], '#fff9eb');
        break;
    }
    if (outfit.face === 'shades' || outfit.face === 'glasses') {
      // Eye separation comes from the sculpt, including narrow red panda and wide bird faces.
      const dark = outfit.face === 'shades', ink = dark ? '#232339' : '#ae6a27';
      const cover = Math.max(p.hideL, p.hideR, p.earL, p.earR, p.wash, p.coy);
      const scale = size * (1 - sat(cover * 1.6));
      if (scale > 0.06) {
        const glass = mount(onHead(P(0, eyeY + (pig ? 1.6 : 0), hz + (pig ? 4.6 : 2.9))), scale, headSpin);
        const radius = Math.min(eyeX * 0.75, 8.3);
        glass.line([-eyeX + radius - 1.2, 0, 0], [eyeX - radius + 1.2, 0, 0], 1.15, ink);
        for (const d of [-1, 1]) {
          if (dark) { // 7 with bridge
            glass.egg([eyeX * d, 0, -0.5], [radius + 1, radius * 0.91, 2.1], ink, d * 0.07);
            glass.egg([eyeX * d - 2.2, 2.1, 1.4], [1, 2.49, 0.48], '#819bb6', -0.61);
            glass.line([d * (eyeX + radius), 0, -1], [d * hx * 0.88, 0.5, -hz * 0.84], 0.87, ink);
          } else { // 5 softly joined frame segments per eye + bridge = 11
            const pt = (j) => {
              const angle = j * 2 * Math.PI / 5;
              const x = -d * radius * Math.cos(angle);
              return [eyeX * d + x, radius * Math.sin(angle), -0.19 * d * x - 1.1];
            };
            for (let j = 0; j < 5; j++) glass.line(pt(j), pt(j + 1), 1.1, ink);
          }
        }
      }
    }
    if (outfit.neck === 'bow' || outfit.neck === 'scarf') {
      const anchor = lerp(onHead(P(0, -hy * 0.89, 0)), r.chest, bird ? 0.45 : 0.22);
      const width = Math.min(hx, a.body[0]) * (bird ? 0.93 : 0.97);
      const collar = mount(anchor, size * width / 22, frame(0, p.twist * 0.35, p.tilt * 0.46));
      if (outfit.neck === 'bow') { // 4
        collar.egg([0, 0, 0], [22.8, 1.87, 21], '#315377');
        for (const d of [-1, 1]) collar.egg([d * 5.5, -2, 21.1], [6.7, 4.6, 3.26], '#3f83a8', d * 0.25);
        collar.egg([0, -2, 23.1], [3.48, 3.36, 2.38], '#ffd568');
      } else { // 4
        collar.egg([0, -1, 0], [24.2, 6.5, 22.3], '#cc3041');
        collar.egg([0, 1.4, 0], [24.4, 4.3, 22.85], '#f04f4c');
        collar.egg([-9.3, -8.2, 20.6], [4.2, 9.73, 3], '#ca2d3c', -0.32);
        collar.egg([-6, -1.4, 21], [5.49, 4.91, 3.83], '#ed4140');
      }
    }
  }
  window.PawAccessories = { items, slots, active, parse, set, emit, controls };
})();
