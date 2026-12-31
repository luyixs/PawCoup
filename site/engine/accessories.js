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
  // Dimensions are local Blender guide units. Dome profiles specify the
  // offset, arc radius, ear clearance and depth. Bridge = lift / projection.
  // Neck = nominal lateral fit / front-to-back ratio at the sternum.
  const fit = {
    panda:    { dome: [-1.2, 3.6, 12.1, 6.9, 0.86], bridge: [0.55, 0.8], neck: [21, 0.90] },
    redpanda: { dome: [-0.5, 4.9, 10.7, 6.3, 0.85], bridge: [0.86, 1.1], neck: [19, 0.91] },
    beaver:   { dome: [-1.2, 3.4, 11.7, 5.6, 0.85], bridge: [1.65, 2.1], neck: [19, 0.94] },
    rabbit:   { dome: [0, 6.9, 7.8, 3.1, 0.78],    bridge: [0.65, 1.0], neck: [16, 0.91] },
    hamster:  { dome: [-0.9, 3.9, 11.3, 6.2, 0.83], bridge: [0.85, 1.6], neck: [21, 0.84] },
    teddy:    { dome: [-1.8, 5.2, 12.6, 7.1, 0.87], bridge: [1.4, 2.5], neck: [16, 0.98] },
    pig:      { dome: [-0.4, 3.4, 10.8, 6.7, 0.83], bridge: [2.95, 3.5], neck: [20, 0.94] },
    duck:     { dome: [-2.2, 2.6, 13.6, 0, 0.87],   bridge: [1.9, 2.0], neck: [17, 0.96] },
    chick:    { dome: [-1.8, 2.8, 12.4, 0, 0.89],   bridge: [1.5, 1.6], neck: [16, 0.85] },
    capybara: { dome: [-0.7, 4.6, 11.6, 5.1, 0.86], bridge: [1.2, 2.1], neck: [21, 0.96] },
  };
  const { sin, cos, sqrt, abs, min, max, PI, hypot } = Math;
  const tau = 2 * PI, family = 4;
  const ease = (v) => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);
  const reveal = (p) => 1 - ease(max(p.curl / 0.38, (p.fold - 0.38) / 0.53));
  function tuckFeathers(p, outfit) {
    return ['beret', 'crown', 'santa'].includes(outfit.head) ? 0.94 * reveal(p) : 0;
  }
  function emit(r, p, outfit, geo) {
    const visible = reveal(p), spec = fit[r.id];
    if (!spec || !outfit || visible < 0.035) return;
    const { P, X, Y, Z, dirs, add, sub, times, dot, cross, norm, lerp, mix, sat, frame } = PawMath;
    const { a, headSpin, onHead } = r;
    const { oval, orb, tube, ring, spline, surfaceOf, skinZ, profile, skullSection } = geo;
    const [hx, hy, hz] = geo.headLocal;
    const along = (o, axis, k) => add(o, times(axis, k));
    const basis = (x, y, z) => (q) => add(times(x, q.x), add(times(y, q.y), times(z, q.z)));
    // A closed sweep shares its first and last section exactly. The axes
    // stay orthogonal around thin wires as well as wide knitted bands.
    function sweep(n, point, ref, section, ink, closed = false, bone = 'Head') {
      const points = [], rings = [];
      for (let i = 0; i <= n; i++) points.push(point(i / n, i));
      const at = (j) => points[closed ? (j + n) % n : min(n, max(j, 0))];
      for (let i = 0; i < (closed ? n : n + 1); i++) {
        const t = i / n, direction = sub(at(i + 1), at(i - 1));
        // Keep the vertical edges of a crown parallel at the valleys.
        const tangent = norm(closed ? along(direction, ref, -dot(direction, ref)) : direction);
        const axis = abs(dot(tangent, ref)) > 0.98 ? (abs(tangent.x) < 0.85 ? X : Z) : ref;
        const z = norm(cross(axis, tangent)), x = cross(tangent, z);
        const [width, depth] = section(t, i);
        rings.push(ring(points[i], times(x, width), times(z, depth),
          typeof ink === 'function' ? ink(t) : ink, bone));
      }
      if (closed) rings.push(rings[0]);
      surfaceOf(rings, family, 0.23);
    }
    // Evaluate the actual upper envelope of the lathed skull. The
    // ellipsoid gives the initial tangent, the sections correct the brim
    // for a flattened crown, rabbit forehead or the teddy's forelock.
    function scalp(x, z) {
      let y = hy * sqrt(max(0, 1 - (x / hx) ** 2 - (z / hz) ** 2));
      let prev = 0;
      for (let j = profile.length - 1; j >= 0; --j) {
        const [cx, cy, cz, w, d] = profile[j];
        const u = 1 / max(0.001, hypot((x - cx) / max(0.001, w), (z - cz) / max(0.001, d)));
        if (u >= 1) {
          y = j === profile.length - 1 ? cy : mix(profile[j + 1][1], cy, (1 - prev) / (u - prev));
          break;
        }
        prev = u;
      }
      if (r.dog) {
        const forehead = 1 - (x / 18.92) ** 2 - ((z - 7.03) / 13.79) ** 2;
        if (forehead > 0) y = max(y, 16.26 + 8.64 * sqrt(forehead));
      }
      return y;
    }
    function headwear(item) {
      const [cx, cz, arc, margin, depth] = spec.dome;
      const clearance = r.bird ? arc : a.ear[0] - margin * (a.earSize || 1) - abs(cx);
      const space = r.bun ? max(3.4, clearance - p.loveEars * 2.1) : clearance;
      const fruit = r.capy ? 1 - ease(p.prop / 0.065) : 1;
      const radius = min(arc, space) * visible * fruit;
      if (radius < 0.34) return;
      const unit = radius / 11;
      const y = scalp(cx, cz);
      const normal = norm(P(cx / (hx * hx), y / (hy * hy), cz / (hz * hz)));
      const side = norm(cross(normal, Z)), forward = cross(side, normal);
      const orient = basis(side, normal, forward);
      const spin = (v) => headSpin(orient(times(v, unit)));
      const origin = onHead(P(cx, y - 0.96, cz));
      const at = (x, h, z) => add(origin, spin(P(x, h, z)));
      const up = norm(headSpin(normal));
      // Measure all around the contact circle. Sink the inner edge one
      // model unit and carry that slope through the lower hat sections.
      const rim = (t, h) => {
        const q = orient(P(0.78 * radius * sin(t * tau), 0, depth * radius * 0.78 * cos(t * tau)));
        const surface = onHead(P(cx + q.x, scalp(cx + q.x, cz + q.z), cz + q.z));
        return along(surface, up, h * unit - 0.96);
      };
      const drop = (y - scalp(cx + 0.78 * radius, cz)) / unit;
      function dome(rows, ink) {
        const rings = [];
        for (let j = 0; j <= 24; j++) {
          const [x, h, z, w] = spline(rows, j / 24);
          rings.push(ring(at(x, h, z), spin(P(w)), spin(P(0, 0, w * depth)), ink));
        }
        surfaceOf(rings, family, 0.35);
      }
      if (item === 'beret') {
        dome([[0,-drop,0,0],[0,-drop,0,8.5],[0,1-drop,0,9.4],[-0.85,2.8,0,10.9],
          [-1.1,5.6,0,10.2],[-1.5,7.35,0,6.3],[-1.7,7.6,0,0]], '#497a99');
        sweep(28, (t) => rim(t, 1.3), up, () => [1.55 * unit, 1.14 * unit], '#234960', true);
        orb(at(-1.6, 7.6, 0), 1.48 * unit, '#244d69', family, 0.42);
      } else if (item === 'santa') {
        const rows = [[0,-drop,0,0],[0,-drop,0,8.9],[0,2.5,0,9],[-0.7,7.6,0,7.5],
          [0.7,12.7,1.1,5.7],[4.7,15.1,2.8,4.3],[7.4,13.5,5.1,3],[8,9.7,7,1.4],[8,8.8,7,0]];
        const loft = Array.from({ length: 33 }, (_, i) => spline(rows, i / 32));
        sweep(32, (_, i) => at(...loft[i]), norm(headSpin(forward)),
          (_, i) => [loft[i][3] * unit * depth, loft[i][3] * unit], '#d73745');
        sweep(30, (t) => rim(t, 2.1), up, () => [2.6 * unit, 1.96 * unit], '#fff6dd', true);
        orb(at(8, 8.5, 7), 3.3 * unit, '#fff9ec', family, 0.46);
      } else if (item === 'crown') {
        const height = (t) => 4.12 + 5.42 * ((1 + cos(6 * t * tau)) / 2) ** 2;
        sweep(48, (t) => rim(t, height(t) * 0.5), up,
          (t) => [height(t) * unit * 0.55, unit * 1.03], '#ffbf32', true);
        sweep(30, (t) => rim(t, 1.36), up, () => [1.24 * unit, 1.52 * unit], '#ffe37e', true);
        for (let j = 0; j < 6; j++) orb(rim(j / 6, height(0)), 1.29 * unit, '#ffe792', family, 0.22);
        orb(along(rim(0, 4.1), norm(headSpin(forward)), 0.94 * unit), 1.66 * unit, '#e74b61', family, 0.32);
      } else if (item === 'flower') {
        tube(at(0, 0, 0), at(0, 5.7, 2.4), unit, unit * 0.8, '#539350', family, 0.4);
        for (let j = 0; j < 6; j++) {
          const angle = j * tau / 6, turn = frame(0, 0, angle);
          oval(at(-4.6 * sin(angle), 5.7 + 4.6 * cos(angle), 2.55),
            [2.92, 4.41, 1.82], '#fff9e5', family, 0.3, 0, (q) => spin(turn(q)));
        }
        oval(at(0, 5.7, 4), [3.6, 3.6, 2.1], '#ffb63a', family, 0.45, 0, spin);
      } else if (item === 'sprout') {
        tube(at(0, 0, 0), at(0.1, 7.8, 1), unit, unit * 0.83, '#548e41', family, 0.28);
        for (const d of dirs) {
          const turn = frame(0, d * 0.13, d * 0.51);
          oval(at(4.45 * d, 9.4 + 0.45 * d, 1.2), [5.65, 2.46, 3.28],
            d < 0 ? '#98c84c' : '#60b759', family, 0.39, 0, (q) => spin(turn(q)));
        }
      }
    }
    function eyewear(item) {
      const { eyeX, eyeY, eyeZ } = geo;
      const cover = max(p.hideL, p.hideR, p.earL, p.earR, p.wash, p.coy);
      const size = visible * (1 - ease(cover / 0.75));
      if (size < 0.04) return;
      const dark = item === 'shades', ink = dark ? '#222537' : '#bb762b';
      const [lift, projection] = spec.bridge;
      const y = eyeY + lift * 0.69 + (r.pig ? 0.64 * (p.peck + p.flare) : 0);
      const width = min(eyeX * 0.77, dark ? 8.4 : 7.75);
      const height = width * (dark ? 0.79 : 0.94);
      const gauge = size * (dark ? 1.15 : 0.82) * (a.headSize || 1);
      const yaw = Math.atan2(eyeX * hz, hx * hx) * 0.72;
      // The bridge passes above the bill. The mobile snout and the
      // projecting nose tips are not part of the base skull profile.
      function clearance(x, h) {
        let depth = skinZ(x, h);
        function avoid(cx, cy, cz, w, v, d) {
          const u = 1 - ((x - cx) / w) ** 2 - ((h - cy) / v) ** 2;
          if (u > 0) depth = max(depth, cz + d * sqrt(u));
        }
        if (r.pig) avoid(0, -4.99 + 1.24 * p.peck + 1.36 * p.flare, 25.46, 10.5, 7.11, 4.2);
        if (r.duck) avoid(0, -8.52, hz + 1.72 + p.kiss * 2.1, 9.4, 3.84, 8.3);
        if (r.chick) avoid(0, -5.69, hz + 1.1, 5.6, 3.1, 5.4);
        if (r.beaver) avoid(0, -3.14, 24.36, 4.66, 3.1, 2.49);
        if (r.dog) avoid(0, -4.38, 26.76, 5.36, 3.83, 2.92);
        return depth;
      }
      const front = (x, h) => {
        const inward = ease(1 - abs(x) / eyeX);
        const lens = eyeZ + 0.93 + (eyeX - abs(x)) * Math.tan(yaw);
        return mix(skinZ(x, h) - 2, max(lens + projection * inward, clearance(x, h) + 1.24), size);
      };
      const wire = () => [gauge, gauge];
      const bridge = eyeX - width * cos(0.19);
      sweep(14, (t) => {
        const x = (2 * t - 1) * bridge;
        const h = y + height * sin(0.19) + (1.34 + lift * 0.56) * sin(PI * t);
        return onHead(P(x, h, front(x, h) + 0.28 * sin(t * PI)));
      }, norm(headSpin(Y)), wire, ink);
      for (const d of dirs) {
        const at = (u, v) => {
          const x = d * (eyeX + width * u), h = y + height * v;
          return P(x, h, front(x, h));
        };
        if (!dark) {
          const normal = norm(headSpin(P(d * sin(yaw), 0, cos(yaw))));
          sweep(28, (t) => onHead(at(cos(t * tau), sin(t * tau))), normal, wire, ink, true);
        } else {
          // Vertical lens slices bend independently on either side of the bridge.
          const lens = [];
          for (let j = 0; j <= 18; j++) {
            const angle = PI * j / 18, u = -d * cos(angle), v = sin(angle) ** 0.77;
            const center = at(u, 0);
            center.z = max(center.z, front(center.x, y - v * height) - 0.12);
            lens.push(ring(onHead(center), headSpin(P(0, height * v * size)),
              headSpin(P(0, 0, -1.06 * v * size)), ink));
          }
          surfaceOf(lens, family, 0.25);
          const gleam = at(-0.28 * d, 0.31);
          gleam.z += size;
          const turn = frame(0, d * yaw, -0.56);
          oval(onHead(gleam), [0.8, 2.31, 0.43], '#92a9c3', family, 0.12, 0,
            (q) => headSpin(turn(times(q, size))));
        }
        const hinge = at(1, 0);
        const ear = r.ears.find((e) => e.dir === d)?.base;
        const lastY = ear ? min(hy * 0.57, ear.y - 1.3) : hy * 0.17;
        const start = Math.asin(sat(abs(hinge.x) / skullSection(y)[3]));
        // Follow the live temple cross sections to the pinna. A bird's
        // temple turns behind the widest part of its head instead.
        sweep(19, (t) => {
          const h = mix(y, lastY, ease(t)) + 0.54 * sin(PI * t);
          const [cx, , cz, w, depth] = skullSection(h);
          const end = Math.acos(max(-1, min(1, ((ear?.z ?? -hz * 0.43) - cz) / depth)));
          const angle = mix(start, end, t);
          const gap = (0.94 * size - 0.24) * (1 - ease((t - 0.78) / 0.22));
          const side = P(cx + d * (w + gap) * sin(angle), h, cz + (depth + gap) * cos(angle));
          return onHead(lerp(hinge, side, ease(t * 2.8)));
        }, norm(headSpin(Y)), wire, ink);
      }
    }
    function neckwear(item) {
      const { neckBase, neckTop, chestRings, headRings } = geo;
      const scarf = item === 'scarf', [width, flat] = spec.neck;
      const neckUp = norm(sub(neckTop, neckBase));
      const neckX = norm(cross(neckUp, P(0, -neckUp.z, neckUp.y)));
      const neckFwd = norm(cross(neckX, neckUp));
      const thickness = (scarf ? 2.84 : 1.04) * visible;
      const ink = scarf ? '#dc3945' : '#285376';
      // Slice a posed loft with a plane through the neck axis. Solve
      // u cos(theta) + v sin(theta) = h on each ellipse and keep its
      // outward intersection. The two curves meet in the neck crease.
      function outline(rings, radial) {
        const plane = cross(neckUp, radial), points = [];
        for (const section of rings) {
          const c = sub(section.p, neckTop), { x, z } = section;
          const u = dot(x, plane), v = dot(z, plane), h = -dot(c, plane);
          const length2 = u * u + v * v;
          if (length2 < 1e-6 || length2 < h * h) continue;
          const sign = dot(x, radial) * v > dot(z, radial) * u ? 1 : -1;
          const offset = sign * sqrt(length2 - h * h);
          const dx = (u * h + v * offset) / length2, dz = (v * h - u * offset) / length2;
          const point = along(along(c, x, dx), z, dz);
          points.push([dot(point, neckUp), dot(point, radial)]);
        }
        return (h) => {
          let radius = 0;
          for (let i = 1; i < points.length; i++) {
            const left = points[i - 1], right = points[i];
            if ((h - left[0]) * (h - right[0]) > 0 || abs(right[0] - left[0]) < 1e-6) continue;
            radius = max(radius, mix(left[1], right[1], (h - left[0]) / (right[0] - left[0])));
          }
          return radius;
        };
      }
      const count = 32, cuts = [];
      for (let j = 0; j < count; j++) {
        const angle = tau * j / count;
        const radial = add(times(neckX, sin(angle)), times(neckFwd, cos(angle)));
        const body = outline(chestRings, radial), jaw = outline(headRings, radial);
        let low = -9, high = 16;
        for (let i = 0; i < 7; i++) {
          const h = (low + high) / 2;
          if (jaw(h) > body(h)) high = h;
          else low = h;
        }
        const nominal = width / hypot(sin(angle), cos(angle) / flat);
        cuts.push({ body, radial, h: low - thickness * 0.87, nominal });
      }
      // Smooth the seam as well as the two sides. Never average through
      // the head or use a solid volume spanning the throat.
      const wrap = (i) => cuts[(i + count) % count];
      function contact(i, down = 0, outside = 0) {
        const { body, radial, h, nominal } = wrap(i);
        const level = 0.5 * h + 0.25 * (wrap(i - 1).h + wrap(i + 1).h) - down;
        const actual = body(level);
        const extent = actual > 0 ? actual + max(-0.38, min(0.38, (nominal - actual) * 0.09)) : nominal;
        const radius = extent + visible * (scarf ? 0.94 : 0.46) - 1.3 * (1 - visible) + outside;
        return along(along(neckTop, neckUp, level), radial, radius);
      }
      sweep(count, (_, i) => contact(i), neckUp,
        () => [thickness, (scarf ? 1.85 : 0.94) * visible], ink, true, 'Chest');
      if (scarf) {
        const scarfLength = min(16, a.body[1] * 0.78) * visible;
        sweep(18, (t) => {
          const down = t * scarfLength, out = visible * (0.82 + 0.53 * sin(PI * t));
          const cloth = lerp(contact(-1, down, out), contact(-2, down, out), ease(t));
          return along(cloth, neckX, sin(PI * t) * p.gait * cos(p.phase) * 0.69);
        }, neckX, (t) => {
          const edge = sqrt(max(0, 1 - sat((t - 0.78) / 0.22) ** 2));
          return [3.64 * edge * visible, 1.19 * edge * visible];
        }, (t) => t > 0.69 && t < 0.81 ? '#fff1cd' : '#c72b3e', false, 'Chest');
        const orient = basis(neckX, neckUp, neckFwd);
        oval(contact(-1, 0.63, visible), [3.9, 3.04, 2.05], '#ee4a4b', family, 0.52, 0,
          (v) => times(orient(v), visible));
      } else {
        const k = visible * width / 19;
        const center = contact(0, 1.17 * k, 1.42 * k);
        const orient = basis(neckX, neckUp, neckFwd);
        for (const d of dirs) {
          const turn = frame(0, d * 0.18, d * 0.19);
          oval(along(center, neckX, d * 4.53 * k), [5.21, 3.85, 2.24], '#4289b2', family, 0.4, 0,
            (q) => orient(times(turn(q), k)));
        }
        orb(along(center, neckFwd, k), 2.58 * k, '#ffcb55', family, 0.39);
      }
    }
    if (outfit.head && outfit.head !== 'none') headwear(outfit.head);
    if (outfit.face && outfit.face !== 'none') eyewear(outfit.face);
    if (outfit.neck && outfit.neck !== 'none') neckwear(outfit.neck);
  }
  window.PawAccessories = { items, slots, active, parse, set, emit, controls, tuckFeathers };
})();
