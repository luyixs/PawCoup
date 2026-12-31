// Shared Canvas compositor for the site, desktop layer, contact sheets and cursor export.
(() => {
  'use strict';
  const { P, dirs } = PawMath,
    { min, max, sin, cos, ceil, abs, hypot, PI } = Math;
  const wasm = new WebAssembly.Instance(
    new WebAssembly.Module(Uint8Array.from(atob(PawPixels), (c) => c.charCodeAt(0))),
  ).exports;
  const cv = document.createElement('canvas'),
    scratch = cv.getContext('2d', { willReadFrequently: true });
  const capacity = 640,
    step = 17;
  const data = new Float32Array(step * capacity);
  let count = 0;
  const ringStride = 11;
  const lattices = new Float32Array(ringStride * 1200);
  let ringCount = 0,
    generation = 0;
  // Recover true model height from the two orthogonal camera axes. The
  // shadow is fixed to the floor even when the animal is upside down.
  const ce = cos(PawRig.ELEVATION),
    se = sin(PawRig.ELEVATION);
  const rise = (v) => se * v.z - ce * v.y;
  function assemble(r, p) {
    generation++;
    let low = Infinity;
    count = 0;
    ringCount = 0;
    let xmin = 1000,
      ymin = 1000,
      xmax = -1000,
      ymax = -1000;
    PawSculpt.sculpt(
      r,
      p,
      (center, a, b, c, color, family, join, finish) => {
        if (count + step > data.length) throw Error('Too many surface controls');
        const m = r.view(center),
          u = r.rotate(a),
          v = r.rotate(b),
          w = r.rotate(c);
        if (family >= 0) {
          if (family !== 4) low = min(low, rise(m) - hypot(rise(u), rise(v), rise(w)));
          const x = hypot(u.x, v.x, w.x),
            y = hypot(u.y, v.y, w.y);
          xmin = min(xmin, m.x - x);
          xmax = max(xmax, m.x + x);
          ymin = min(ymin, m.y - y);
          ymax = max(ymax, m.y + y);
        }
        data[count++] = 0;
        data[count++] = m.x;
        data[count++] = m.y;
        data[count++] = m.z;
        data[count++] = u.x;
        data[count++] = u.y;
        data[count++] = u.z;
        data[count++] = v.x;
        data[count++] = v.y;
        data[count++] = v.z;
        data[count++] = w.x;
        data[count++] = w.y;
        data[count++] = w.z;
        data[count++] = color;
        data[count++] = family;
        data[count++] = join;
        data[count++] = finish;
      },
      (start, end, a, b, color, family, join, finish) => {
        if (count + step > data.length) throw Error('Too many swept controls');
        const v = r.view(start),
          w = r.view(end);
        if (family >= 0 && family !== 4) low = min(low, rise(v) - a, rise(w) - b);
        xmin = min(xmin, v.x - a, w.x - b);
        xmax = max(xmax, v.x + a, w.x + b);
        ymin = min(ymin, v.y - a, w.y - b);
        ymax = max(ymax, v.y + a, w.y + b);
        data[count++] = 1;
        data[count++] = v.x;
        data[count++] = v.y;
        data[count++] = v.z;
        data[count++] = w.x;
        data[count++] = w.y;
        data[count++] = w.z;
        data[count++] = a;
        data[count++] = b;
        count += 4;
        data[count++] = color;
        data[count++] = family;
        data[count++] = join;
        data[count++] = finish;
      },
      (rings, family, join) => {
        if (
          rings.length > 100 ||
          ringCount + rings.length * ringStride > lattices.length ||
          count + step > data.length
        )
          throw Error('Too many curved cross sections');
        data[count] = 2;
        data[count + 1] = ringCount;
        data[count + 2] = rings.length;
        data[count + 3] = family;
        data[count + 4] = join;
        data[count + 5] = rings[0].lining ?? -1;
        count += step;
        for (const ring of rings) {
          const v = r.view(ring.p),
            u = r.rotate(ring.x),
            w = r.rotate(ring.z);
          const a = hypot(u.x, w.x),
            b = hypot(u.y, w.y);
          if (family >= 0 && family !== 4) low = min(low, rise(v) - hypot(rise(u), rise(w)));
          xmin = min(xmin, v.x - a);
          xmax = max(xmax, v.x + a);
          ymin = min(ymin, v.y - b);
          ymax = max(ymax, v.y + b);
          for (const q of [v, u, w]) {
            lattices[ringCount++] = q.x;
            lattices[ringCount++] = q.y;
            lattices[ringCount++] = q.z;
          }
          lattices[ringCount++] = ring.color;
          lattices[ringCount++] = ring.edge ?? 2;
        }
      },
    );
    // Let planted feet breathe within their outline. Support the lowest point
    // when the animal sits, folds or falls, including a drooping ear. This
    // lower bound preserves the authored lift of a jump. A roll instead
    // follows the contact point around the entire curved back.
    const gap = p.root.y - low,
      pack = min(1, p.curl * 3);
    const minimum = gap <= -0.32 ? 0 : gap >= 0.32 ? gap : (gap + 0.32) ** 2 / 1.28;
    const lift = minimum + (gap + PawRig.FLOOR_INSET * ce - minimum) * pack * pack * (3 - 2 * pack);
    r.lift = lift;
    if (lift !== 0) {
      // Translate every projected centre, including inks, by the same amount.
      const dy = -lift * ce,
        dz = lift * se;
      r.offset.y += dy;
      r.offset.z += dz;
      for (let i = 0; i < count; i += step) {
        if (data[i] === 2) continue;
        data[i + 2] += dy;
        data[i + 3] += dz;
        if (data[i] === 1) {
          data[i + 5] += dy;
          data[i + 6] += dz;
        }
      }
      for (let i = 0; i < ringCount; i += ringStride) {
        lattices[i + 1] += dy;
        lattices[i + 2] += dz;
      }
      ymin += dy;
      ymax += dy;
    }
    return { xmin, xmax, ymin, ymax };
  }
  // Check the same pose geometry that is sent to the rasterizer. The
  // returned view remains independent of the system pointer's hotspot.
  function loadingCenter(r, head) {
    const [w, h] = r.a.head;
    return r.bun ? P(head.x + w + 16, head.y - h - 8) : P(head.x, head.y - h - (r.bird ? 23 : 18));
  }
  // A single hand-drawn beat for each animal. Store paths in local model
  // units so that the filmstrip, live cursor and transparent PNG all agree.
  const notes = {
    capybara: [1, 8, -0.92, 0.08, [
      ['#619cad', 'M-6 -8 H6 V-5 L-2 5 H6 V8 H-6 V5 L2 -5 H-6Z'],
    ]],
    panda: [
      -1,
      9,
      0.05,
      -0.21,
      [
        ['#73bec7', 'M-6 -4 C-6 -9 2 -9 2 -4 C2 1 -6 1 -6 -4 Z M1 4 C1 1 6 1 6 4 C6 7 1 7 1 4Z'],
        ['#edfdf8', 'M-4.7 -4.3 Q-4 -8 -1.7 -6 Q-4 -5 -4.7 -4.3Z'],
      ],
    ],
    redpanda: [
      1,
      8,
      -0.93,
      0.3,
      [
        [
          '#dc572c',
          'M-3 -6 C-3 -10 3 -10 3 -6 L1.7 1 Q0 3 -1.7 1Z M-2.16 5.8 C-2.16 2.8 2.16 2.8 2.16 5.8 C2.16 8.8 -2.16 8.8 -2.16 5.8Z',
        ],
        ['#ffab27', 'M5 -1 Q7 -5 8 -4 Q11 -2 5 -1Z'],
      ],
    ],
    beaver: [
      1,
      9,
      -0.41,
      0.31,
      [
        ['#f0576b', 'M0 6 C-1 5 -10 0 -6 -5 Q-3 -8 0 -4 Q4 -8 6 -5 C9 0 2 5 0 6Z'],
        ['#ffb6b3', 'M-5 -2 Q-5.1 -5.7 -2.35 -4.44Z'],
      ],
    ],
    rabbit: [
      -1,
      7,
      -0.58,
      -0.234,
      [
        [
          '#f07676',
          'M-7 0 Q0 -2 -2 -8 Q2 -2 7 -3 Q1 0 2 6 Q0 1 -7 0Z M-8 6 Q-5.5 4 -6 2 Q-5 4 -2.6 4.55 Q-5 5 -4.55 8 Q-6 6 -8 6Z',
        ],
      ],
    ],
    hamster: [
      1,
      4,
      -0.89,
      -0.35,
      [
        ['#52b6cf', 'M-1 -8 Q6 -2 4.7 3 Q4 8 -1 7 C-7 6 -5 1 -1 -8Z'],
        ['#d7f6fa', 'M-2 -1 Q-4 4 -1 4 Q-4 6 -3.34 2.2 Q-3.13 .23 -2 -1Z'],
      ],
    ],
    teddy: [
      -1,
      10,
      -0.76,
      -0.32,
      [
        [
          '#633853',
          'M-5 -5 C-5 -10 6 -10 5 -4 C5 0 1 -.4 1 1 Q1 3 -1.5 2 Q-4 -.65 .3 -2.61 Q3 -4 1 -5.4 Q-.6 -6.3 -2 -4.4 Q-4 -2 -5 -5Z M-3 6 C-3 3 1.3 3 1.3 6 C1.3 9 -3 9 -3 6Z',
        ],
      ],
    ],
    pig: [
      -1,
      10,
      0.41,
      0.18,
      [
        ['#a95360', 'M8 -1 Q4 0 3 -3 C2 -8 -5 -8 -5 -4 C-11 -3 -8 5 -5 4 C-3 8 2 7 3 3Z'],
        [
          '#fff0eb',
          'M6 -.29 Q2 0 1.4 -2.97 C1 -6 -4 -6 -4 -2.93 C-8 -2.67 -7 3.86 -4 2.38 C-2 6 .46 5.33 1.88 2Z',
        ],
      ],
    ],
    duck: [
      -1,
      -9,
      -0.61,
      -0.13,
      [
        [
          '#e54828',
          'M-6 -3 Q-3 -2 -3 -6 Q-3 -8 -1 -7 Q.4 -.33 -6 -1 Q-8 -1 -6 -3Z M6 -3 Q3 -2 3 -6 Q3 -8 1 -7 Q-.4 -.33 6 -1 Q8 -1 6 -3Z M-6 3 Q-3 2 -3 6 Q-3 8 -1 7 Q.4 .33 -6 1 Q-8 1 -6 3Z M6 3 Q3 2 3 6 Q3 8 1 7 Q-.4 .33 6 1 Q8 1 6 3Z',
        ],
      ],
    ],
    chick: [
      1,
      9,
      0.18,
      0.21,
      [['#56b5ca', 'M-6 1 Q2 -9 4 -6 Q7 -4 -6 1Z M-5 3 Q8 -1 8 3 Q9 7 -5 3Z M-2 6 Q4 6 4 8 Q3 11 -2 6Z']],
    ],
  };
  for (const [, , , , layers] of Object.values(notes)) {
    for (const layer of layers) layer[1] = new Path2D(layer[1]);
  }
  function note(r, p, head) {
    if (p.heart > 0.028) {
      const side = r.pig ? -1 : 1;
      const [w, h] = r.a.head;
      let x = head.x + side * (w + 7 + 6 * p.send),
        y = head.y - h * (0.41 + 0.56 * p.send),
        s = p.heart;
      if (r.duck) {
        const bill = r.view(r.onHead(P(0, -7, 32)));
        const progress = p.send;
        const dx = sin(r.headYaw + 0.81);
        x = bill.x + (47 * dx - (bill.x - head.x)) * progress;
        y = bill.y - (bill.y - head.y + (20 + 16 * (1 - dx * dx))) * progress;
      }
      if (r.bun) {
        const q = r.view(r.onHead(P(0, 28.8, 4)));
        x = q.x;
        y = q.y;
        s *= 0.72;
      }
      return { x, y, s, angle: r.bun ? 0 : 0.26 * side, layers: notes.beaver[4] };
    }
    if (!(p.burst > 0.029) || !Object.hasOwn(notes, r.id)) return null;
    const [side, offset, level, angle, layers] = notes[r.id];
    const [w, h] = r.a.head;
    const s = p.burst * (1 + 0.076 * sin(PI * p.burst));
    const drift = (r.duck ? 0 : 2.7) * (1 - s);
    return {
      x: head.x + side * (w + offset - drift),
      y: head.y + h * level + drift,
      angle: angle + 0.043 * sin(p.clock * 4.8),
      layers,
      s,
    };
  }
  function bounds(p, opt = {}) {
    const r = PawRig.solve(p, opt.coat || PawRig.animal);
    return includeEffects(r, p, assemble(r, p), opt);
  }
  function includeEffects(r, p, b, opt) {
    const edge = opt.outline === false ? 0 : 2.68;
    b.xmin -= edge;
    b.ymin -= edge;
    b.xmax += edge;
    b.ymax += edge;
    if (opt.fx !== false) {
      const head = r.view(r.head),
        [w, h] = r.a.head;
      const n = note(r, p, head);
      if (n) {
        const pad = 11.8 * n.s;
        b.xmin = min(b.xmin, n.x - pad);
        b.xmax = max(b.xmax, n.x + pad);
        b.ymin = min(b.ymin, n.y - pad);
        b.ymax = max(b.ymax, n.y + pad);
      }
      if (p.loading) {
        const a = loadingCenter(r, head);
        b.ymin = min(b.ymin, a.y - 12);
        b.xmin = min(b.xmin, a.x - 12);
        b.xmax = max(b.xmax, a.x + 12);
      }
      if (p.snore > 0.06) {
        b.ymin = min(b.ymin, head.y - h - (r.bun ? 45 : 30));
        b.xmax = max(b.xmax, head.x + w * 1.18 + (r.bun ? 16 : 7));
      }
      if (p.accent > 0.12) {
        b.xmin = min(b.xmin, head.x - w - 17);
        b.xmax = max(b.xmax, head.x + w + 17);
      }
    }
    return b;
  }
  function envelope(poses, opt = {}) {
    const box = { xmin: Infinity, ymin: Infinity, xmax: -Infinity, ymax: -Infinity };
    for (const pose of poses) {
      const q = bounds(pose, opt);
      box.xmin = min(box.xmin, q.xmin);
      box.xmax = max(box.xmax, q.xmax);
      box.ymin = min(box.ymin, q.ymin);
      box.ymax = max(box.ymax, q.ymax);
    }
    return box;
  }
  function fit(box, { x, y, scale }, width, height, pad = 2) {
    pad = max(0, min(pad, width * 0.25, height * 0.25));
    const k = min(scale, (width - 2 * pad) / (box.xmax - box.xmin), (height - 2 * pad) / (box.ymax - box.ymin));
    return {
      scale: k,
      x: min(width - pad - box.xmax * k, max(pad - box.xmin * k, x)),
      y: min(height - pad - box.ymax * k, max(pad - box.ymin * k, y)),
    };
  }
  // The live cursor needs its box before placement. Keep the projected
  // geometry for this one frame only. Any intervening draw invalidates it.
  function prepare(p, opt = {}) {
    const coat = opt.coat || PawRig.animal;
    const r = PawRig.solve(p, coat);
    const mesh = assemble(r, p),
      version = generation;
    return {
      box: includeEffects(r, p, { ...mesh }, opt),
      // Project the actual striking tip(s) after grounding. Correct only
      // the last few units of placement, then let the viewport clamp it.
      alignStrike(f) {
        if (!f.hitTarget || !p.aimReach) return;
        let x = 0, y = 0, n = 0;
        for (const arm of r.arms) {
          if (!arm.raise) continue;
          const point = r.view(arm.tip || arm.wrist);
          x += point.x;
          y += point.y;
          n++;
        }
        if (!n) return;
        const dx = f.hitTarget.x - f.x - f.scale * x / n;
        const dy = f.hitTarget.y - f.y - f.scale * y / n;
        const weight = p.aimReach ** 2 * min(1, 13 * f.scale / max(1, hypot(dx, dy)));
        f.x += dx * weight;
        f.y += dy * weight;
      },
      draw(g, placement) {
        const settings = { ...opt, ...placement };
        if (version !== generation) return PawRig.draw(g, p, { ...settings, coat });
        return draw(g, p, settings, r, mesh);
      },
    };
  }
  function layer(g, r, opt, mesh) {
    const { xmin, xmax, ymin, ymax } = mesh;
    const w = xmax - xmin + 13,
      h = ymax - ymin + 13;
    const device = g.getTransform(),
      pixels = hypot(device.a, device.b);
    // Keep a consistent subpixel origin while the silhouette expands. A larger
    // sample budget is reserved for exports and when the turntable is paused.
    const realtime = min(3.04, max(1.21, pixels * 1.14 + 0.48), Math.sqrt(77500 / (w * h)));
    const k = min(960 / max(w, h), opt.quality || realtime);
    const x = Math.floor((xmin - 6) * k) / k,
      y = Math.floor((ymin - 6) * k) / k;
    const width = min(960, ceil(w * k)),
      height = min(960, ceil(h * k));
    const offset = wasm.clear(width, height, k, opt.outline === false ? 0 : k * 2.46);
    if (!offset) throw Error('Unable to reserve the cursor surface');
    const lattice = new Float32Array(wasm.memory.buffer, wasm.rings(), 100 * ringStride);
    for (let i = 1; i < count; i += step) {
      if (data[i - 1] === 2) {
        const n = data[i + 1];
        for (let j = 0, o = data[i]; j < n * ringStride; j += ringStride, o += ringStride) {
          lattice[j] = (lattices[o] - x) * k;
          lattice[j + 1] = (lattices[o + 1] - y) * k;
          for (let a = 2; a < 9; a++) lattice[j + a] = lattices[o + a] * k;
          lattice[j + 9] = lattices[o + 9];
          lattice[j + 10] = lattices[o + 10];
        }
        wasm.loft(n, data[i + 2], data[i + 4]);
      } else if (data[i - 1])
        wasm.capsule(
          (data[i] - x) * k,
          (data[i + 1] - y) * k,
          data[i + 2] * k,
          (data[i + 3] - x) * k,
          (data[i + 4] - y) * k,
          data[i + 5] * k,
          data[i + 6] * k,
          data[i + 7] * k,
          data[i + 12],
          data[i + 13],
          data[i + 14],
          data[i + 15],
        );
      else
        wasm.solid(
          (data[i] - x) * k,
          (data[i + 1] - y) * k,
          data[i + 2] * k,
          data[i + 3] * k,
          data[i + 4] * k,
          data[i + 5] * k,
          data[i + 6] * k,
          data[i + 7] * k,
          data[i + 8] * k,
          data[i + 9] * k,
          data[i + 10] * k,
          data[i + 11] * k,
          data[i + 12],
          data[i + 13],
          data[i + 14],
          data[i + 15],
        );
    }
    const round = r.red ? 2.28 : r.bun ? 1.96 : r.bird ? 1.16 : r.pig ? 1.27 : r.ham ? 2.04 : r.dog ? 1.64 : 2.34;
    wasm.shade(opt.radius ?? round, opt.silhouette ? 1 : 0);
    const image = new ImageData(
      new Uint8ClampedArray(wasm.memory.buffer, offset, width * height * 4),
      width,
      height,
    );
    if (cv.width < width) cv.width = ceil(width / 96) * 96;
    if (cv.height < height) cv.height = ceil(height / 96) * 96;
    scratch.clearRect(width, 0, 4, height + 4);
    scratch.clearRect(0, height, width + 4, 4);
    scratch.putImageData(image, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cv, 0, 0, width, height, x, y, width / k, height / k);
  }
  function shadow(g, x, y, w, h, a) {
    g.save();
    g.translate(x, y);
    g.scale(w, h);
    const shade = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, 'rgba(60,37,29,' + a + ')');
    shade.addColorStop(0.54, 'rgba(53,32,32,' + a * 0.61 + ')');
    shade.addColorStop(1, 'rgba(53,32,32,0)');
    g.fillStyle = shade;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  function skeleton(g, r) {
    const { view: v, onHead, feet, arms, tail, ears } = r;
    function chain(pts, color) {
      const dots = pts.map(v);
      g.beginPath();
      g.moveTo(dots[0].x, dots[0].y);
      for (const q of dots.slice(1)) g.lineTo(q.x, q.y);
      g.strokeStyle = '#271e4280';
      g.lineWidth = 2.54;
      g.stroke();
      g.strokeStyle = color;
      g.lineWidth = 1.52;
      g.stroke();
      for (const q of dots) {
        g.beginPath();
        g.arc(q.x, q.y, 1.58, 0, PI * 2);
        g.fillStyle = color;
        g.fill();
        g.lineWidth = 0.72;
        g.strokeStyle = '#ffffff';
        g.stroke();
      }
    }
    chain([r.pelvis, r.t, r.chest, r.head], '#fda112');
    for (const s of feet) chain([s.hip, s.knee, s.foot], '#10c6b6');
    for (const s of arms)
      chain([s.shoulder, s.elbow, s.wrist, ...(s.tip ? [s.tip] : [])], r.bird ? '#17b9e5' : '#ff6186');
    for (const e of ears) chain([e.base, e.mid, e.tip].map(onHead), '#50c76e');
    if (!r.ham)
      chain(
        tail.filter((_, i) => !(i % 3)),
        '#a081ff',
      );
  }
  function fx(g, r, p) {
    const head = r.view(r.head),
      [w, h] = r.a.head;
    const n = note(r, p, head);
    if (n) {
      g.save();
      g.translate(n.x, n.y);
      g.rotate(n.angle);
      g.scale(n.s, n.s);
      g.strokeStyle = '#fff';
      g.lineWidth = 3.54;
      for (const [, path] of n.layers) g.stroke(path);
      for (const [color, path] of n.layers) {
        g.fillStyle = color;
        g.fill(path);
      }
      g.restore();
    }
    if (p.loading) {
      const center = loadingCenter(r, head);
      for (let j = 0; j < 8; j++) {
        const a = PI * j * 0.25 + p.clock;
        g.fillStyle = j > 4 ? '#ffaf20' : '#9b8a75';
        g.beginPath();
        g.arc(center.x + cos(a) * 10, center.y + sin(a) * 10, 1.8, 0, PI * 2);
        g.fill();
      }
    }
    if (p.snore > 0.06) {
      g.save();
      g.globalAlpha *= p.snore;
      g.fillStyle = '#54434f';
      g.textAlign = 'center';
      for (let i = 0; i < 2; i++) {
        g.font = 'bold ' + (10 + 4 * i) + 'px Figtree, sans-serif';
        g.fillText(
          i ? 'Z' : 'z',
          head.x + w * (0.86 + i * 0.32) + (r.bun ? 9 : 0),
          head.y - h - (r.bun ? 19 : 4) - 10 * i + sin(p.clock + i * 2) * 2.8,
        );
      }
      g.restore();
    }
    if (p.accent > 0.12) {
      for (const dir of dirs) {
        g.save();
        g.translate(head.x + dir * (w + 6 + p.accent * 5), head.y - 10 + dir * 5 + sin(p.clock) * 2);
        g.rotate(0.28 * dir);
        g.scale(p.accent, p.accent);
        g.fillStyle = r.pig ? '#df5566' : '#ffb421';
        g.fill(new Path2D('M0 -6 Q1 -1 5 0 Q1 1 0 6 Q-1 1 -5 0 Q-1 -1 0 -6'));
        g.restore();
      }
    }
  }
  function draw(g, p, opt, r, mesh = assemble(r, p)) {
    const scale = opt.scale || 1;
    g.save();
    g.translate(opt.x || 0, opt.y || 0);
    g.scale(scale, scale);
    g.lineCap = g.lineJoin = 'round';
    if (opt.shadow !== false && !opt.silhouette) {
      const span = (r.a.body[0] + 16 + abs(r.sn) * 8) * (1 - 0.28 * p.curl),
        air = max(0, p.root.y);
      shadow(g, 0, -0.2, span, 12 + 5 * abs(r.sn), 0.175 * max(0.12, 1 - air / 25));
      if (p.curl < 0.34)
        for (const s of r.feet) {
          const q = r.view(P(s.foot.x, 0, s.foot.z));
          shadow(
            g,
            q.x,
            q.y + (air + r.lift) * ce + 2,
            r.bird ? 9 : 14,
            4.8,
            0.13 * max(0, 1 - air / 14 - s.lift) * max(0, 1 - p.curl * 3),
          );
        }
    }
    layer(g, r, opt, mesh);
    if (opt.fx !== false && !opt.silhouette) fx(g, r, p);
    if (opt.bones) skeleton(g, r);
    g.restore();
    return r;
  }
  // A sticker uses the current pose in model space, without the turntable,
  // ground shadow, debugging layers or operating-system hotspot.
  function sticker(p, coat = PawRig.animal) {
    const cv = document.createElement('canvas');
    const size = 512,
      pad = 18;
    cv.width = cv.height = size;
    const frame = prepare(p, { coat }),
      b = frame.box;
    const scale = (size - 2 * pad) / max(b.xmax - b.xmin, b.ymax - b.ymin);
    // Keep transparent edges deterministic when the shared scratch canvas
    // has grown after drawing a different animal or a larger turntable.
    frame.draw(cv.getContext('2d', { willReadFrequently: true }), {
      x: (size - scale * (b.xmin + b.xmax)) * 0.5,
      y: (size - scale * (b.ymin + b.ymax)) * 0.5,
      scale,
      quality: scale * 2,
      shadow: false,
      coat,
    });
    return cv;
  }
  const glint = new Path2D('M0 -5 Q0.8 -1 3.5 0 Q0.8 1 0 5 Q-0.8 1 -3.5 0 Q-0.8 -1 0 -5Z');
  function sparks(g, x, y, t, scale = 1) {
    if (t >= 0.69) return;
    g.save();
    const u = t / 0.69, radius = (12 + 20 * (1 - (1 - u) ** 3)) * scale;
    g.globalAlpha *= 1 - u * u;
    g.lineWidth = 1.4;
    g.strokeStyle = '#fffdf3';
    g.fillStyle = '#ffb02c';
    for (let i = 0; i < 4; i++) {
      const angle = i * PI / 2 - 0.65 + u * 0.23;
      const k = scale * (i % 2 ? 0.74 : 1) * (1 - u * 0.75);
      g.save();
      g.translate(x + cos(angle) * radius, y + sin(angle) * radius * 0.79);
      g.rotate(angle + PI / 2);
      g.scale(k, k);
      g.stroke(glint);
      g.fill(glint);
      g.restore();
    }
    g.restore();
  }
  window.PawPaint = { draw, prepare, bounds, envelope, fit, sticker, sparks };
})();
