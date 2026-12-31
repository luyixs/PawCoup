// Pose-space modelling. One set of oriented volumes feeds Blender and the interactive renderer.
(() => {
  'use strict';
  const { P, dirs, X, Y, Z, norm, len, frame, add, sub, times, dot, cross, lerp, mix, sat } = PawMath;
  const { cos, sin, PI, sqrt, abs, hypot, max, min } = Math;
  const I = (v) => v,
    ink = '#2c1b25',
    white = '#fffdf7';
  const cache = new Map();
  function color(hex) {
    if (typeof hex === 'number') return hex;
    if (!cache.has(hex)) cache.set(hex, parseInt(hex.slice(1), 16));
    return cache.get(hex);
  }
  function tint(a, b, m) {
    const f = color(a),
      g = color(b),
      u = sat(m);
    const channel = (k) => Math.round(mix((f >> k) & 255, (g >> k) & 255, u));
    return (channel(16) << 16) | (channel(8) << 8) | channel(0);
  }
  // Vertical section, lateral radius, depth, longitudinal centre. The
  // low belly rises into one broad, uninterrupted arch over the hips.
  const rumpProfile = [
    [0, 0, 0, -0.09],
    [0.012, 0.39, 0.48, -0.09],
    [0.109, 0.76, 0.864, -0.114],
    [0.287, 0.99, 1.028, -0.134],
    [0.497, 1.04, 1.101, -0.112],
    [0.704, 0.988, 1.023, -0.126],
    [0.859, 0.828, 0.842, -0.137],
    [0.97, 0.536, 0.584, -0.16],
    [1, 0.271, 0.309, -0.166],
    [1.008, 0, 0, -0.172],
  ];
  function sculpt(r, p, fn, swept, loft) {
    const {
      a,
      id,
      panda,
      red,
      beaver,
      bun,
      ham,
      dog,
      pig,
      bird,
      duck,
      chick,
      capy,
      head,
      headSpin,
      onHead,
      t,
      chest,
      pelvis,
      feet,
      arms,
      ears,
      tail,
      bodyH,
      bodyL,
    } = r;
    const { fur, shade, cream, dark, pink, nose } = a;
    const outfit = window.PawAccessories?.active(id);
    let chestRings, headRings;
    const [bx, by, bz] = a.body,
      [hx, hy, hz] = a.localHead || a.head;
    const paint = a.pigment || ((key, original) => original);
    const earSize = a.earSize || 1;
    const earRadius = (dimensions) => earSize === 1 ? dimensions : dimensions.map((n) => n * earSize);
    const s = p.sit,
      k = p.gait,
      f = p.fold,
      high = p.high;
    let bone = 'Spine';
    function oval(c, rad, col, family = 0, join = 0, finish = 0, rot = I) {
      const [w, h, d] = rad;
      if (min(w, h, d) < 0.019) return;
      fn(c, rot(P(w)), rot(P(0, h)), rot(P(0, 0, d)), color(col), family, join, finish, bone);
    }
    function orb(c, w, col, family = 0, join = 0, finish = 0) {
      oval(c, [w, w, w], col, family, join, finish);
    }
    function span(u, v, w, thickness, col, family = 0, join = 0, extend = 0.74, ref = Z, finish = 0) {
      const y = norm(sub(v, u));
      if (dot(y, y) < 0.95) return;
      const x = norm(cross(y, abs(dot(y, ref)) > 0.97 ? X : ref));
      const z = cross(x, y);
      const c = lerp(u, v);
      fn(
        c,
        times(x, w),
        times(y, len(sub(u, v)) * 0.5 + extend * w),
        times(z, thickness),
        color(col),
        family,
        join,
        finish,
        bone,
      );
    }
    // Tapered capsules keep natural tangent shoulders, elbows and knees under foreshortening.
    function tube(u, v, r0, r1, col, family = 1, blend = 3.4, finish = 0) {
      if (swept) return swept(u, v, r0, r1, color(col), family, blend, finish, bone);
      // A conservative inscribed chain for the 3D contact checker.
      const n = max(1, Math.ceil(len(sub(v, u)) / min(r0, r1)));
      for (let i = 0; i <= n; i++) orb(lerp(u, v, i / n), mix(r0, r1, i / n), col, family, blend, finish);
    }
    // A continuous skin is lofted through elliptic sections. Bones drive the
    // centreline only. No ball, outline or cap is placed at an interior joint.
    function surfaceOf(rings, family, join = 3) {
      if (loft) {
        loft(rings, family, join);
        return;
      }
      // Conservative axial samples used by the contact tests. The rendered
      // surface and the Blender export use the sections themselves.
      for (let i = 1; i < rings.length - 1; i++) {
        const { p, x, z, color, bone } = rings[i];
        const prev = sub(p, rings[i - 1].p),
          next = sub(rings[i + 1].p, p);
        const d = max(len(prev), len(next));
        if (min(len(x), len(z), d) < 0.015) continue;
        fn(p, x, times(norm(cross(z, x)), d * 0.77), z, color, family, join, 0, bone);
      }
    }
    function ring(p, x, z, col, link = bone) {
      return { p, x, z, color: color(col), bone: link };
    }
    function spline(ctrl, u) {
      const t = u * (ctrl.length + 1);
      const i = Math.floor(t) - 1,
        v = t - (i + 1),
        w = 1 - v;
      const a = ctrl[max(0, i - 1)],
        b = ctrl[max(0, min(ctrl.length - 1, i))],
        c = ctrl[min(i + 1, ctrl.length - 1)],
        d = ctrl[min(i + 2, ctrl.length - 1)];
      const h = w * w * w,
        l = 3 * v * v * v - 6 * v * v + 4,
        f = 3 * w * w * w - 6 * w * w + 4,
        g = v * v * v;
      return a.map((k, j) => (h * k + l * b[j] + f * c[j] + g * d[j]) / 6);
    }
    // The profile controls centre and girth as independent smooth functions.
    function lathe(rows, col, family, bind, tx = I, spin = I, num = 28, join = 4, spine = false) {
      const rings = [];
      for (let j = 0; j <= num; j++) {
        const v = j / num,
          [x, y, z, w, d] = spline(rows, v);
        if (family === 2 && tx === onHead && bind === null) profile.push([x, y, z, w, d]);
        const tint = typeof col === 'function' ? col(v) : col;
        const part = bind ? bind(v) : bone;
        if (spine && r.haunch) {
          // Tilt the pelvis with the step. Shear the back toward the
          // stance leg while keeping the breast above the leading paw.
          const bend = (r.swing * d * 0.8) / bz;
          rings.push(ring(P(x, y, z), P(w, w * r.tilt * 0.79, w * r.swivel * 0.48), P(-bend, 0, d), tint, part));
        } else rings.push(ring(tx(P(x, y, z)), spin(P(w)), spin(P(0, 0, d)), tint, part));
      }
      if (spine) chestRings = rings;
      if (family === 2 && tx === onHead && !bind) headRings = rings;
      surfaceOf(rings, family, join);
    }
    // Parallel transport avoids flips when a wrist or tail rotates toward the viewer.
    function ribbon(centers, sections, col, family, bind, front = Z, join = 3) {
      const rings = [];
      let axis;
      for (let j = 0; j < centers.length; j++) {
        const t = j / (centers.length - 1);
        const p = centers[j];
        const tangent = norm(sub(centers[min(j + 1, centers.length - 1)], centers[max(j - 1, 0)]));
        if (!axis)
          axis = norm(cross(tangent, abs(dot(tangent, front)) > 0.974 ? (abs(tangent.x) > 0.85 ? Y : X) : front));
        axis = norm(sub(axis, times(tangent, dot(tangent, axis))));
        const other = norm(cross(axis, tangent));
        const [w, d] = sections[j];
        rings.push(
          ring(
            p,
            times(axis, w),
            times(other, d),
            typeof col === 'function' ? col(t) : col,
            bind ? bind(t) : bone,
          ),
        );
      }
      surfaceOf(rings, family, join);
    }
    function curve(rows, col, family, bind, front = Z, num = 22, join = 3.8) {
      const ps = [],
        radii = [];
      for (let i = 0; i <= num; i++) {
        const [x, y, z, w, d] = spline(rows, i / num);
        ps.push(P(x, y, z));
        radii.push([w, d]);
      }
      ribbon(ps, radii, col, family, bind, front, join);
    }
    const row = (p, w, d = w) => [p.x, p.y, p.z, w, d];
    const extrap = (a, b, l) => add(a, times(norm(sub(a, b)), l));

    const hh = (x, y, z) => onHead(P(x, y, z));
    const skull = [],
      profile = [];
    function skullSection(y) {
      for (let j = 1; j < profile.length; j++) {
        const a = profile[j - 1], b = profile[j];
        if (y < a[1] || y > b[1] || a[1] === b[1]) continue;
        const u = (y - a[1]) / (b[1] - a[1]);
        return a.map((n, i) => mix(n, b[i], u));
      }
      return null;
    }
    // Follow the exact front surface for small contours, never a plane in front of the eyes.
    function skinZ(x, y) {
      let result = -100;
      for (let j = 1; j < profile.length; j++) {
        const v = profile[j],
          u = profile[j - 1];
        if (y < u[1] || y > v[1] || v[1] === u[1]) continue;
        const r = (y - u[1]) / (v[1] - u[1]),
          w = mix(u[3], v[3], r),
          d = mix(u[4], v[4], r);
        const q = 1 - ((x - mix(u[0], v[0], r)) / w) ** 2;
        if (q > 0) result = mix(u[2], v[2], r) + d * sqrt(q);
      }
      for (const [cx, cy, cz, rx, ry, rz, b] of skull) {
        const q = 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2;
        if (q <= 0) continue;
        const z = cz + rz * sqrt(q),
          d = max(0, b - abs(result - z));
        result = max(z, result) + (0.25 * d * d) / b;
      }
      return result;
    }
    const surface = (x, y, offset = 0.045) => hh(x, y, skinZ(x, y) + offset);
    function inkStroke(fn, steps, w, col) {
      const points = [];
      for (let i = 0; i <= steps; i++) points.push(surface(...fn(i / steps)));
      // Sink the middle of the contour into the blended skin, including at a cheek seam.
      const mid = points[Math.floor(steps * 0.5)];
      span(mid, add(mid, headSpin(P(0, 0, -2.84))), w * 0.93, w * 0.92, col, 0, 0, 0.43, headSpin(Y), 2);
      path(points, w, col, 0, 0, 2);
    }
    function egg(c, rad, col, family = 2, join = 4, finish = 0, pitch = 0, yaw = 0, roll = 0) {
      if (family === 2 && !pitch && !yaw && !roll) skull.push([c.x, c.y, c.z, ...rad, max(0.01, join)]);
      const spin = frame(pitch, yaw, roll);
      oval(onHead(c), rad, col, family, join, finish, (v) => headSpin(spin(v)));
    }
    function face(c, rad, col, finish = 0, roll = 0, yaw = 0, pitch = 0) {
      egg(c, rad, col, 0, 0, finish, pitch, yaw, roll);
    }
    function pigment(c, rad, col, roll = 0, fade = 0.75, yaw = 0) {
      egg(c, rad, col, -2, fade, 0, 0, yaw, roll);
    }
    function path(points, thick, col, family = 0, join = 0, finish = 2) {
      for (let i = 0; i < points.length; i++) {
        const w = Array.isArray(thick) ? thick[i] : thick;
        if (i) {
          const prev = Array.isArray(thick) ? thick[i - 1] : thick;
          span(points[i - 1], points[i], (prev + w) * 0.5, (prev + w) * 0.5, col, family, join, 0.42, Z, finish);
        }
        orb(points[i], w, col, family, join, finish);
      }
    }
    function arc(q0, q1, q2, w, col, segments = 6) {
      const list = [];
      for (let j = 0; j <= segments; j++) {
        const u = j / segments;
        list.push(onHead(lerp(lerp(q0, q1, u), lerp(q1, q2, u), u)));
      }
      path(list, w, col, 0, 0, 2);
    }
    function along(pt, axis, n) {
      return add(pt, times(axis, n));
    }
    const trunk = panda || red ? dark : fur;
    // A short, low, pear-shaped trunk. Its spine is the moving axis from rump to withers.
    const bust = P(chest.x, chest.y - 1, chest.z - 0.65);
    // Bend one continuous torso profile into an arch. The central
    // sections carry the width, the ends ease into the tucked limbs.
    function torso(rows, col, family, bind, tx, spin, count, join) {
      if (r.haunch) {
        const breadth = bx * (ham ? 1.218 : pig ? 1.28 : 1.261) * (1 + 0.034 * p.squeeze);
        const bottom = t.y - (ham ? 15.84 : pig ? 18.29 : 19.62);
        const height = ham ? 42.39 : pig ? 45.28 : 48.34;
        rows = rows.map((row, i) => {
          const [h, w, d, forward] = rumpProfile[i];
          const target = [t.x, bottom + h * height, bz * forward, w * breadth, d * bz * (ham ? 1.07 : 1)];
          return row.map((x, j) => mix(x, target[j], r.haunch));
        });
      }
      if (p.curl) {
        const R = r.radius;
        const round = rows.map((row, i) => {
          const theta = (PI * i) / (rows.length - 1);
          const v = sin(theta);
          const target = [
            0,
            R * (1 - 0.96 * cos(theta)),
            R * (-0.16 - 0.15 * v + 0.091 * v * v - 0.101 * cos(theta)),
            R * v * (0.91 + 0.025 * cos(theta)),
            R * v * 0.828,
          ];
          return row.map((c, j) => mix(c, target[j], p.curl));
        });
        rows = round;
      }
      lathe(rows, col, family, bind, tx, spin, count, join, true);
    }
    // The bib follows the sternum onto the underside when the spine
    // curls into a ball. Keep its boundary on the body, beneath the paws.
    function bib(pt, size, ink, fade, span) {
      if (!p.curl) return oval(pt, size, ink, -1, fade);
      const c = p.curl,
        R = r.radius;
      const origin = lerp(pt, P(0, 0, -0.126 * R), c);
      const dims = size.map((v, i) => mix(v, span[i] * R, c));
      oval(origin, dims, ink, -1, fade);
    }
    if (bun) {
      const r = p.rise;
      const section = (y, w, d, z, y2, w2, d2) => [
        t.x,
        mix(t.y + y * bodyH, y2 + p.bob * 0.76, r),
        mix(t.z + z, -1.95, r),
        mix(bx * w, w2, r),
        mix(bodyL * d, d2, r) + 3.53 * p.clasp * d,
      ];
      torso(
        [
          section(-1.06, 0, 0, -3, 5.42, 0, 0),
          section(-1.04, 0.65, 0.63, -3, 5.68, 13.47, 13.94),
          section(-0.64, 1, 0.95, -3, 11.72, 22.68, 18.43),
          section(0.1, 1.02, 1.13, -1, 24.33, 24.09, 20.36),
          section(0.71, 0.98, 1.01, 0.42, 37.26, 20.76, 18.2),
          section(1.14, 0.7, 0.71, 2.2, 49.94, 16.24, 15.46),
          section(1.27, 0.48, 0.48, 2.1, 56.7, 10.4, 9.38),
          section(1.28, 0, 0, 2.1, 57.11, 0, 0),
        ],
        fur,
        1,
        (u) => (u > 0.52 ? 'Chest' : 'Spine'),
      );
      bib(
        P(t.x, t.y - 1.94 + 1.2 * p.clasp, t.z + bodyL * 0.74),
        [
          bx * (0.74 + 0.113 * r - 0.136 * p.clasp),
          by * (1.18 + 0.24 * r - 0.55 * p.clasp),
          bodyL * (0.78 - 0.14 * p.clasp),
        ],
        cream,
        1.53,
        [0.621, 0.56, 0.84],
      );
    } else if (red) {
      const h = p.rise;
      const base = t.y;
      const waist = 1 + 0.036 * p.squeeze;
      const rr = (cy, wx, depth, tilt, standY, standWidth, standDepth) => [
        t.x * (0.88 + cy * 0.12),
        mix(base + cy * bodyH, standY + (t.y - 38.97) * 0.61, h),
        mix(t.z + tilt, -1.7, h),
        mix(wx * bx, standWidth * waist, h),
        mix(depth * bodyL, standDepth, h),
      ];
      torso(
        [
          rr(-1, 0, 0, -3, 8.49, 0, 0),
          rr(-1, 0.63, 0.72, -4, 8.93, 16.67, 13.6),
          rr(-0.68, 0.91, 0.98, -4, 13.21, 23.09, 18.3),
          rr(-0.18, 1.04, 1.09, -3, 28.4, 25.18, 20.61),
          rr(0.47, 1, 1, -1, 49.58, 22.46, 20.14),
          rr(0.98, 0.68, 0.83, 2, 62.37, 23.52, 18.54),
          rr(1.14, 0.44, 0.53, 2, 69.24, 14.61, 11.73),
          rr(1.14, 0, 0, 2, 71.9, 0, 0),
        ],
        fur,
        1,
        (u) => (u > 0.55 ? 'Chest' : 'Spine'),
      );
      // The bib runs along the underside of the red panda when horizontal.
      // The back stays rust coloured instead of showing a collar behind the ears.
      const low = (1 - s) * (1 - p.curl);
      bib(
        P(t.x, t.y - 2 - 25 * low, t.z + bodyL * (0.76 - 0.04 * h - 0.65 * low)),
        [bx * (1.46 + 0.6 * low), by * (2.07 - 0.18 * low), bodyL * (1.34 + 0.49 * low)],
        dark,
        1.1,
        [1.09, 0.88, 1.09],
      );
    } else {
      // The lower belly, ribs, withers and nape are one changing section,
      // including when a long back folds into the seated pose.
      const base = t.y - bodyH * (ham ? 0.98 : 1.01);
      const highY = t.y + bodyH * 0.99 + s * (bird ? 4.1 : ham ? 3.2 : 11.32) - p.bow * 1.9;
      const full = bx * (1 + 0.044 * p.squeeze + 0.123 * p.belly + (ham ? 0.048 : 0));
      const baseZ = mix(-3.4, ham ? -1.6 : panda ? 3.21 : 0.74, s) - f * 3.2;
      const neckZ = mix(bust.z * 0.74, 1.05, s);
      const line = (v, w, l, front, off = 0) => [
        mix(t.x, chest.x, v),
        mix(base, highY, v) + off,
        mix(baseZ, neckZ, front),
        full * w,
        bodyL * l,
      ];
      torso(
        [
          line(0, 0, 0, 0),
          line(0.011, 0.64, 0.65, 0),
          line(0.121, 0.89, 0.94, 0.01),
          line(0.304, 1.045, 1.06, 0.04),
          line(0.506, 1.02, 1.045 + 0.179 * p.belly, 0.19),
          line(0.697, ham ? 0.96 : 0.93, 1.02 + 0.127 * p.belly, 0.55),
          line(0.863, 0.854, 0.91, 0.81),
          line(0.971, 0.61, 0.59, 0.99),
          line(1, 0.25, 0.32, 1),
          line(1.012, 0, 0, 1),
        ],
        fur,
        1,
        (u) => (u > 0.54 ? 'Chest' : 'Spine'),
        I,
        I,
        32,
        5.51,
      );
      bone = 'Chest';
      if (panda) {
        // Carry the black mantle over both shoulders. A second mask follows each haunch.
        const center = lerp(bust, P(t.x, t.y + 19.63, 11.43), s);
        center.z += 8.43 * (1 - s) + 0.89 * r.haunch;
        center.y += 3.77 * p.belly + 6.74 * r.haunch;
        oval(
          center,
          [
            bx * (1.62 + 0.103 * r.haunch),
            by * (1.48 - 0.598 * s - 0.124 * p.belly + 0.137 * r.haunch),
            bodyL * (0.681 + 0.68 * s + 0.235 * r.haunch),
          ],
          dark,
          -1,
          1.24,
          0,
          frame(0.332 * r.haunch, 0, 0),
        );
        for (const { dir, hip, knee } of feet) {
          const h = r.haunch;
          const haunch = add(lerp(hip, knee, 0.3), P(dir * (5.62 + 1.38 * h), -2.28 - 8.46 * h, 1.04 - 12.6 * h));
          // Fold the black boots into the heels without leaving an extra
          // dark spot on the outer flank as the back rolls under the paws.
          oval(
            lerp(haunch, P(dir * 15.61, 8.75, -10.86), p.curl),
            [
              13.34 + 10.55 * h - 1.41 * p.curl,
              15.08 + 1.7 * h - 2.4 * p.curl,
              15.94 + 10.64 * h - 1.68 * p.curl,
            ],
            dark,
            -1,
            1.72,
            0,
            frame(0.12 - 0.146 * h, dir * (0.23 + 0.11 * h), -dir * (0.1 + 0.06 * h)),
          );
        }
      } else if (!pig && !dog) {
        const rr = ham ? 1.06 : bird ? 0.792 : 0.734;
        bib(
          P(t.x, t.y - (ham ? 1.67 : 4.45), t.z + bodyL * 0.81),
          [bx * rr, by * (bird ? 1.09 : 1.26), bodyL * 0.82],
          cream,
          1.76,
          [ham ? 0.765 : bird ? 0.66 : 0.59, 0.62, 0.806],
        );
      } else if (p.curl) {
        const q = r.radius;
        oval(
          P(0, 0.13 * q, -0.22 * q),
          [0.677 * q, 0.55 * q, 0.653 * q],
          tint(fur, cream, p.curl * (dog ? 0.358 : 0.276)),
          -1,
          2.43,
        );
      }
    }
    // Hind leg. The thigh and calf change width continuously into a flattened weight-bearing foot.
    for (const { dir, hip, knee, foot, lift, half } of feet) {
      const side = dir < 0 ? '.L' : '.R';
      const thigh = a.limb[0],
        w = a.limb[2];
      const sole = s * (1 - high);
      bone = 'Thigh' + side;
      if (bun) {
        const base = add(foot, P(dir * 2.06, -4.66, 4.26));
        const haunch = lerp(hip, knee, 0.52);
        // One long heel and haunch with a low, slightly splayed toe.
        const front = add(foot, P(dir * 2.24, -0.89, 4.23));
        lathe(
          [
            row(base, 0),
            row(add(base, P(dir * 0.65, 0.07, 1.19)), 6.53, 9.7),
            row(front, 7.29, 11.98),
            row(lerp(knee, foot, 0.79), 6.75, 9.03),
            row(lerp(knee, foot, 0.34), 8.81 - 0.6 * p.clasp, 9.21 + 0.64 * p.clasp),
            row(haunch, 11.06 - 0.16 * p.clasp, 11.29),
            row(hip, 11.06, 11.57),
            row(add(hip, P(-dir * 1.8, 10.92, -1.87)), 8.67),
            row(add(hip, P(-dir * 3.62, 13.63, -1.3)), 0),
          ],
          fur,
          1,
          (v) => (v < 0.39 ? 'Foot' : v < 0.58 ? 'Shin' : 'Thigh') + side,
        );
        continue;
      }
      if (red) {
        const h = p.rise;
        const c = lerp(foot, hip, 0.31);
        c.x = mix(c.x, dir * 11.87, h);
        const q = lerp(lerp(hip, foot), knee, 0.58);
        lathe(
          [
            row(add(foot, P(0, -6.3, 2.19)), 0),
            row(add(foot, P(0, -6.28, 2.05)), 6, 7.26),
            row(add(foot, P(dir * 0.35, -4.23, 1.73)), 9.44, 10.22),
            row(add(foot, P(dir * 0.6, 0.33, 1.5)), 10.32, 11.13),
            row(c, 10.41, 10.23),
            row(q, 11.6 - p.curl * 1.76, 11.99 - p.curl * 1.79),
            row(hip, 12.08 - p.curl * 2.16, 12.53 - p.curl * 1.7),
            row(add(hip, P(-dir * 1.76, 9.21, 0)), 8.46),
            row(add(hip, P(-dir * 3.22, 11.61, 0)), 0),
          ],
          dark,
          1,
          (u) => (u < 0.38 ? 'Foot' : u < 0.61 ? 'Shin' : 'Thigh') + side,
        );
        continue;
      }
      if (bird) {
        // Covered thigh, short hock, tarsus and independently pitched toes.
        const ochre = duck ? paint('dark', '#ed7f1d') : paint('dark', '#f38f26');
        const drum = lerp(hip, knee, 0.41);
        span(hip, lerp(hip, knee, 0.75), thigh, thigh * 1.12, fur, 1, 4.32, 0.94);
        orb(drum, thigh * 0.96, fur, 1, 4.6);
        bone = 'Shin' + side;
        const cuff = lerp(knee, hip, 0.34);
        tube(cuff, knee, duck ? 2.91 : 2.31, duck ? 2.37 : 1.89, ochre, 1, 1.54);
        tube(knee, foot, duck ? 2.36 : 1.89, duck ? 2.1 : 1.74, ochre, 1, 1.21);
        const roll = -dir * (0.04 + 0.04 * lift);
        const rot = frame(0.06 + lift * (0.09 + 0.53 * half), dir * (0.26 + 0.14 * lift), roll);
        bone = 'Foot' + side;
        const toe = (x, y, z) => add(foot, rot(P(x, y, z)));
        if (duck) {
          // A shallow orange fan merges the three lobes into one web.
          oval(toe(0, 0.16, 4.6), [6.66, 2.23, 8.3], paint('dark', '#ff8b20'), 1, 1.86, 0, rot);
          for (const j of [-1, 0, 1]) {
            oval(
              toe(j * 4.48, 0.11, 8.18 - abs(j) * 0.85),
              [3.54, 1.81, 5.83],
              paint('dark', '#ff911c'),
              1,
              1.86,
              0,
              frame(0.07 + 0.26 * lift, dir * 0.22 + j * 0.28, roll),
            );
          }
        } else {
          orb(foot, 2.61, ochre, 1, 2.25);
          for (const j of [-1, 0, 1]) {
            const end = toe(j * 4.25, -0.69, 9.3 - abs(j) * 2.38);
            span(foot, end, 1.48, 1.21, ochre, 1, 1.52, 0.84, Y);
            oval(end, [1.21, 1.09, 1.26], ochre, 1, 1.13);
          }
          span(foot, toe(-dir * 0.75, -0.71, -3.46), 1.4, 1.32, ochre, 1, 1.14, 0.85, Y);
        }
      } else {
        const tint = panda ? dark : fur;
        const roll = dir * (-0.12 - 0.28 * sole);
        const rot = frame(lift * 0.24 + 0.27 * sole, dir * sole * 0.18, roll);
        const heel = add(foot, P(0, 0.45, dog ? 2.46 : 1));
        const toeWidth = w * (ham ? 0.86 : dog ? 1.068 : 1) + sole * (panda ? 1.07 : 0);
        const bend = lerp(lerp(hip, heel), knee, 0.69);
        const root = extrap(hip, bend, thigh * 0.76);
        const tip = extrap(heel, bend, w * (0.757 + 0.36 * sole));
        const end = add(tip, P(0, 0, dog ? 1.38 : ham ? 1.24 : 0.4));
        curve(
          [
            row(root, 0),
            row(lerp(root, hip, 0.54), thigh * (0.91 - 0.294 * r.haunch)),
            row(hip, thigh * (1.06 - 0.198 * r.haunch)),
            row(lerp(hip, bend, 0.53), thigh * (1.03 - 0.101 * r.haunch)),
            row(bend, thigh * 0.89),
            row(lerp(bend, heel, 0.57), 0.38 * thigh + 0.58 * toeWidth),
            row(heel, toeWidth, toeWidth * 1.07),
            row(lerp(heel, end, 0.68), toeWidth * 0.86),
            row(end, toeWidth * 0.46),
            row(end, 0),
          ],
          ham ? (v) => (v > 0.54 ? cream : fur) : tint,
          1,
          (u) => (u < 0.45 ? 'Thigh' : u < 0.6 ? 'Shin' : 'Foot') + side,
          Z,
          24,
          4.5,
        );
        bone = 'Foot' + side;
        if (pig) {
          const shoe = add(foot, P(0, -1.12, 4.77 + 1.26 * s));
          for (const j of [-1, 1]) {
            const hoof = add(shoe, rot(P(j * 2.23, 0.39, 1.5)));
            oval(hoof, [2.89, 4.31 + 1.12 * s, 4.39], j === 1 ? paint('dark', '#a85153') : paint('dark', '#ae595a'), 9, 0.51, 0, rot);
          }
        }
        if (beaver) oval(add(heel, P(0, -1.8, 3.46)), [9.4, 10.37, 7.5], paint('shade', '#784d3e'), -1, 1.9);
        if ((panda || beaver) && sole > 0.05) {
          const footInk = panda ? '#736471' : '#d79a7f';
          const patch = (x, y, z, rx, ry) =>
            oval(add(heel, rot(P(x, y, z))), [rx, ry, 4.1 * sole], footInk, -1, 0.6, 0, rot);
          patch(0, -1.5, w * 0.9, w * 0.48 * sole, w * 0.38 * sole);
          for (const j of [-1, 0, 1])
            patch(j * w * 0.47, w * 0.45 - abs(j) * 1.34, w * 0.87, 1.57 * sole, 1.94 * sole);
        }
      }
    }
    if ((red || panda || beaver || bun || dog) && p.curl > 0.53) {
      // The hind feet turn outwards when the spine closes around them.
      // Stamp the sole on the surface, never in front of the far leg.
      const v = sat((p.curl - 0.53) / 0.47);
      for (const { foot, dir } of feet) {
        bone = 'Foot' + (dir < 0 ? '.L' : '.R');
        const turn = frame(-1.18, dir * 0.035, -dir * 0.16);
        const under = add(
          foot,
          P(
            dir * (bun ? 3.04 : dog ? 2.33 : panda ? 0.17 : -0.2),
            red || bun ? -5.84 : -7.97,
            panda ? 3.31 : bun ? 5.21 : red ? 3.11 : dog ? 4.43 : 4.79,
          ),
        );
        const patch = (x, y, w, h, ink) =>
          oval(add(under, turn(P(x, y, 0))), [w * v, h * v, 5.27], ink, -1, 0.56, 0, turn);
        if (red) patch(0, 0, 7.64, 7.61, tint(dark, '#463636', 0.58 * v));
        if (bun) {
          patch(0, 0, 4.58, 7.24, '#ffdcad');
          for (const d of dirs) patch(d * 1.77, 4.95, 0.41, 1.42, '#dd9459');
        } else {
          const ink = panda ? '#827180' : red ? '#c28d82' : dog ? '#934d2b' : '#e0a78a';
          const k = dog ? 0.813 : red ? 0.93 : 1;
          patch(0, -1.43, 4.14 * k, 3.14 * k, ink);
          for (const j of [-1, 0, 1]) patch(j * 3.63 * k, 4.15 - abs(j) * 1.18, 1.53 * k, 1.8 * k, ink);
        }
      }
    }
    // On the seated, tucked pose the cream bib continues across the
    // haunch-to-abdomen blend. Keep this pass below the forearms.
    if (bun && p.clasp > 0.01) {
      const q = p.clasp;
      bone = 'Spine';
      oval(
        P(t.x, t.y - 0.74, t.z + bodyL * 0.86),
        [bx * 0.607 * q, by * 0.63 * q, bodyL * 0.935 * q],
        cream,
        -1,
        1.46,
      );
    }
    if (red && p.rise > 0.55) {
      // Two short fold marks unwind onto the belly as the haunches take the weight.
      // These colour the coat without adding a seam, mesh or shadow at the knees.
      const strength = sat((p.rise - 0.55) / 0.42);
      for (const d of dirs) {
        const crease = (x, y, w, h, angle) =>
          oval(
            P(t.x * 0.86 + d * x, y + p.bob * 0.44, 11.28),
            [w * strength, h * strength, 6.67],
            '#493734',
            -1,
            0.64,
            0,
            frame(0, 0, d * angle),
          );
        crease(3.57, 13.82, 0.48, 3.65, -0.673);
        crease(1.57, 10.32, 0.52, 2.26, -0.133);
      }
    }
    if (ham) {
      for (const { foot, dir } of feet) {
        bone = 'Foot' + (dir < 0 ? '.L' : '.R');
        const toe = add(foot, P(dir * 0.35, -0.63, 4.64));
        oval(toe, [4.74, 3.34, 6.45], paint('pink', '#ffae96'), 1, 2.43);
        for (const j of [-1, 1]) oval(add(toe, P(j * 1.56, 0.89, 5.31)), [0.21, 2.32, 1.91], '#d5746b', -1, 0.16);
      }
    }
    bone = 'Tail';
    if (capy) span(tail[0], tail[12], 3.9, 2.83, fur, 1, 3.9, 0.33, Y);
    if (bird) {
      span(tail[0], tail[8], duck ? 9.8 : 7.59, 8.12, fur, 1, 6.12, 1.17, Y);
      bone = 'TailTip';
      for (const j of [-1, 0, 1]) {
        const base = add(tail[5], P(j * 2.24, 0, 0)),
          tip = add(tail[12], P(j * 4.48, -2.9 * abs(j), 0.73 * abs(j)));
        span(base, tip, duck ? 4.33 : 3.71, 3.91, fur, 1, 3.38, 0.63, Y);
      }
    }
    if (panda || ham || bun)
      orb(tail[7], bun ? 8.6 : ham ? 2.7 + 0.89 * r.haunch : 5.5 + 1.31 * r.haunch, cream, 1, 3.6);
    if (red) {
      const rings = [],
        radii = [];
      for (let j = 0; j <= 32; j++) {
        const u = j / 32,
          s = u * 12;
        const n = min(11, Math.floor(s));
        const center = lerp(tail[n], tail[n + 1], s - n);
        const rr = (8.27 + 1.43 * sin(PI * u)) * (u < 0.14 ? sqrt(max(0, 1 - (1 - u / 0.14) ** 2)) : 1);
        rings.push(center);
        radii.push([rr, rr]);
      }
      const axis = norm(sub(tail[12], tail[11]));
      for (let j = 1; j <= 5; j++) {
        const t = (PI * j) / 10;
        rings.push(along(tail[12], axis, 8.27 * sin(t)));
        radii.push([8.27 * cos(t), 8.27 * cos(t)]);
      }
      ribbon(
        rings,
        radii,
        (u) => (u > 0.8 ? paint('cream', '#fff0ce') : Math.floor(u * 6.97) % 2 ? paint('fur', '#eb8834') : '#ffca71'),
        3,
        (u) => (u < 0.54 ? 'Tail' : 'TailTip'),
        Y,
      );
    }
    if (beaver) {
      const baseTail = tail[4],
        tip = tail[12],
        axis = norm(sub(tip, baseTail)),
        wide = norm(cross(axis, Y));
      const paddle = lerp(baseTail, tip);
      curve(
        [
          row(tail[0], 0),
          row(tail[1], 6.46, 4.48),
          row(tail[3], 5.89, 3.8),
          row(tail[5], 6.96, 3.77),
          row(tail[7], 10.43, 3.62),
          row(tail[10], 10.18, 3.64),
          row(tip, 7.4, 3.41),
          row(along(tip, axis, 4.8), 4.56, 2.32),
          row(along(tip, axis, 5.64), 0),
        ],
        paint('shade', '#724638'),
        3,
        (u) => (u < 0.49 ? 'Tail' : 'TailTip'),
        P(0, cos(p.curl * 1.46), -sin(p.curl * 1.46)),
        27,
      );
      function point(u, v) {
        return add(paddle, add(times(axis, u), times(wide, v)));
      }
      for (const sign of dirs)
        for (let j = -18; j <= 18; j += 6.9) {
          span(point(j - 14, -sign * 14), point(j + 14, sign * 14), 0.63, 7, '#92604b', -3, 0.59, 1, Y);
        }
    }
    if (dog) {
      const tip = tail[12],
        axis = norm(sub(tip, tail[9]));
      curve(
        [
          row(tail[0], 0),
          row(tail[2], 6.21),
          row(tail[5], 5.63),
          row(tail[7], 6.64),
          row(tail[9], 7.1),
          row(tip, 6.75),
          row(along(tip, axis, 3.64), 4.85),
          row(along(tip, axis, 5.5), 2.65),
          row(along(tip, axis, 5.73), 0),
        ],
        (u) => tint('#a4582e', '#f4b56b', sat((u - 0.28) * 1.39)),
        3,
        (u) => (u < 0.42 ? 'Tail' : 'TailTip'),
        Z,
        25,
      );
    }
    if (pig) {
      bone = 'Tail';
      for (let j = 0; j < 12; j++) {
        if (j === 6) bone = 'TailTip';
        const rr = 2.03 - j * 0.062 - r.haunch * (0.13 + j * 0.009);
        const v0 = tail[max(0, j - 1)],
          v1 = tail[j],
          v2 = tail[j + 1],
          v3 = tail[min(j + 2, 12)];
        const mid = add(lerp(v1, v2), times(sub(add(v1, v2), add(v0, v3)), 1 / 16));
        tube(v1, mid, rr, rr - 0.031, paint('shade', '#e87986'), 5, 0.72);
        tube(mid, v2, rr - 0.031, rr - 0.062, paint('shade', '#e87986'), 5, 0.72);
      }
    }
    // The head has its own local space for all face marks, even at oblique camera angles.
    bone = 'Head';
    if (bun) {
      // A single pear-shaped face. Cheek width is part of the jaw profile.
      lathe(
        [
          [0, -20.1, 0.13, 0, 0],
          [0, -19.98, 0.21, 12.88, 10.16],
          [0, -16.29, 0.44, 22.12, 16.83],
          [0, -10.68, 0.76, 25.98, 20.27],
          [0, -6.01, 0.64, 24.72, 20.81],
          [0, -1.37, 0.19, 21.08, 20.48],
          [0, 7.86, -0.37, 19.74, 18.45],
          [0, 17.42, -0.49, 13.03, 12.1],
          [0, 20.22, -0.65, 5.73, 6.18],
          [0, 20.33, -0.68, 0, 0],
        ].map(([x, y, z, w, d]) => [x, (y * hy) / 20, z, (w * hx) / 24, (d * hz) / 20]),
        fur,
        2,
        null,
        onHead,
        headSpin,
        36,
      );
    } else if (red) {
      lathe(
        [
          [0, -16.98, 1, 0, 0],
          [0, -16.67, 1, 14.31, 11.27],
          [0, -13.39, 0.67, 22.24, 18.3],
          [0, -7.15, 0.55, 25.85, 21.17],
          [0, -1.96, 0.26, 25.01, 21.03],
          [0, 5.9, -0.13, 21.41, 18.83],
          [0, 14.92, -0.23, 14.42, 12.84],
          [0, 17.19, 0, 6.28, 6.9],
          [0, 17.47, 0, 0, 0],
        ].map(([x, y, z, w, d]) => [x, (y * hy) / 16.9, z, (w * hx) / 24.8, (d * hz) / 20.4]),
        fur,
        2,
        null,
        onHead,
        headSpin,
        32,
      );
    } else {
      // Each head has a single jawline. Both hamster pouches stretch the same
      // surface in sequence, without adding a cheek object when the food lands.
      const left = ham ? sat(1.68 * p.puff) : 0,
        right = ham ? sat(1.68 * p.puff - 0.64) : 0;
      const rise = ham ? (left + right) * 0.5 : pig ? p.puff : 0;
      const shift = (right - left) * 1.83;
      const extra = ham ? rise * 4.29 + p.hesitate * 1.71 : pig ? rise * 1.31 + p.flare * 1.72 : 0;
      const full = bird ? 0.98 : beaver ? 0.97 : ham ? 0.996 : 1;
      const dome = bird ? 1.04 : panda ? 0.98 : ham ? 0.9 : pig ? 0.93 : beaver ? 0.947 : 0.97;
      const mk = (y, w, d, cheek = 0, z = 0) => [
        cheek * shift,
        hy * y,
        z,
        hx * w * full + extra * cheek,
        hz * d + rise * cheek * 0.66,
      ];
      lathe(
        [
          mk(-1.02, 0, 0),
          mk(-1.01, 0.44, 0.36),
          mk(-0.91, ham ? 0.823 + 0.12 * p.hesitate : 0.763, 0.687, 0.37 + 0.31 * p.hesitate, 0.43),
          mk(-0.63, ham ? 1.02 + 0.051 * p.hesitate : 1, 0.94, 0.93 + 0.13 * p.hesitate, 0.79),
          mk(-0.355, ham ? 1.053 + 0.051 * p.hesitate : 1.03, 1.01, 1, 0.43),
          mk(-0.061, 0.991 + 0.034 * p.hesitate, 0.993, 0.34 + 0.52 * p.hesitate, 0.21),
          mk(0.347, dome + 0.032 * p.hesitate, 0.988, 0.01 + 0.33 * p.hesitate, -0.43),
          mk(0.708, dome * 0.807, 0.808, 0, -0.8),
          mk(0.941, 0.51, 0.48, 0, -0.93),
          mk(1.027, 0.23, 0.29),
          mk(1.038, 0, 0),
        ],
        fur,
        2,
        null,
        onHead,
        headSpin,
        36,
      );
    }
    const pinnae = [];
    for (const { dir, base, mid, tip } of ears) {
      bone = 'Ear' + (dir < 0 ? '.L' : '.R');
      if (capy) {
        egg(mid, earRadius([5.45, 6.23, 3.72]), dark, 2, 2.1, 0, -0.21, dir * 0.34, -dir * 0.49);
        egg(add(mid, P(0, 0.19, 2.56)), earRadius([3.1, 3.91, 2.47]), shade, -2, 0.89);
      } else if (panda) {
        egg(mid, earRadius([8.21, 8.43, 6.75]), dark, 2, 2.9, 0, 0, dir * 0.29, -dir * 0.41);
      } else if (red) {
        // Rounded triangle with a cream perimeter and a smaller inset.
        const end = add(tip, P(dir * 1.08, 1.39, 0));
        lathe(
          [
            row(add(base, P(-dir, -7, 0)), 0),
            row(add(base, P(0, -4.73, 0)), 8.16, 5.51),
            row(add(mid, P(-dir * 0.68, -1.12, 0)), 7.68, 4.81),
            row(add(end, P(-dir * 0.45, -1.87, 0)), 4.94, 3.44),
            row(add(end, P(0, 1.67, 0)), 2.86, 1.98),
            row(add(end, P(0, 1.82, 0)), 0),
          ],
          cream,
          2,
          (u) => (u < 0.55 ? 'Ear' : 'Tip') + (dir < 0 ? '.L' : '.R'),
          onHead,
          headSpin,
          21,
        );
        pigment(add(mid, P(dir * 0.42, 0.25, 3.42)), earRadius([4.33, 5.52, 3.9]), paint('dark', '#78514a'), -0.47 * dir, 1.27, dir * 0.34);
      } else if (beaver) {
        egg(mid, earRadius([5.9, 5.64, 4.32]), fur, 2, 2.8, 0, -0.18, dir * 0.31);
        egg(add(mid, P(dir * 0.64, -0.17, 3.74)), earRadius([3.52, 3.33, 2.94]), dark, -2, 1, 0, -0.1, dir * 0.3);
      } else if (bun) {
        const b = onHead(base),
          m = onHead(mid),
          e = onHead(tip);
        const root = extrap(b, m, 5.56),
          top = extrap(e, m, 1.59);
        const control = add(m, times(sub(m, lerp(root, top)), 0.84));
        const blade = [];
        const side = dir < 0 ? '.L' : '.R';
        for (let j = 0; j <= 30; j++) {
          const v = 0.5 - 0.5 * cos((PI * j) / 30);
          const low = lerp(root, control, v),
            high = lerp(control, top, v);
          let pt = lerp(low, high, v),
            axis = norm(sub(high, low));
          if (p.loveEars) {
            // Roll the tips inward around a round arch. Two joined curves
            // keep the lining and outer surface on the same tangent at mid.
            const rise = v < 0.5,
              u = rise ? 2 * v : 2 * v - 1;
            const tangent = headSpin(P(0, 14.3, 0.26));
            const a = rise ? root : m,
              b = rise ? add(root, headSpin(P(dir * 4.83, 10.54, 2))) : add(m, tangent);
            const c = rise ? sub(m, tangent) : add(top, headSpin(P(dir * 1.17, 17.94, 0))),
              d = rise ? m : top;
            const k = lerp(b, c, u),
              l = lerp(lerp(a, b, u), k, u),
              n = lerp(k, lerp(c, d, u), u);
            pt = lerp(pt, lerp(l, n, u), p.loveEars);
            axis = norm(lerp(sub(high, low), times(sub(n, l), 3), p.loveEars));
          }
          // At the arch of the heart the tangent can be parallel to X.
          // Transport the lining using a forward reference through that bend.
          const x = p.loveEars
            ? norm(cross(axis, headSpin(Z)))
            : norm(cross(axis, norm(cross(headSpin(X), axis))));
          const z = p.loveEars ? norm(cross(x, axis)) : norm(cross(headSpin(X), axis));
          const f = Math.pow(max(0, 4 * v * (1 - v)), 0.476);
          const w = 6.94 * f * (0.78 + 0.39 * v) * (1 - 0.168 * p.loveEars),
            d = 4.48 * f;
          const link = (v < 0.51 ? 'Ear' : 'Tip') + side;
          // The pink is a material on this surface, in the local coordinates
          // of the ear. It cannot slide off or project through a bent tip.
          const fold = dir < 0 ? p.earL : p.earR;
          const velour = fold ? tint(fur, '#c7763f', fold * 0.66 * v) : fur;
          const section = ring(pt, times(x, w * earSize), times(z, d * earSize), velour, link);
          const t = (v - 0.58) / 0.343;
          section.edge = 1 - (0.221 + 0.39 * p.curl) * (1 - t * t);
          section.lining = color(paint('pink', '#ffad94'));
          blade.push(section);
        }
        // Keep cheek paint below a folding ear, including while it crosses an eye.
        pinnae.push(blade);
      } else if (ham) {
        egg(mid, earRadius([6.74, 6.63, 4.1]), fur, 2, 3.15, 0, 0.08, dir * 0.42, -dir * 0.41);
        egg(
          add(mid, P(dir * 0.92, 0, 3.2)),
          earRadius([4.43, 4.57, 2.74]),
          pink,
          -2,
          1.34,
          0,
          0.08,
          dir * 0.42,
          -dir * 0.36,
        );
      } else if (dog) {
        const lo = onHead(base),
          joint = onHead(mid),
          end = onHead(tip);
        const root = extrap(lo, joint, 7.26),
          finish = extrap(end, joint, 8.64);
        const side = dir < 0 ? '.L' : '.R';
        curve(
          [
            row(root, 0),
            row(lerp(root, lo, 0.41), 6.54),
            row(lo, 8.79, 8.36),
            row(lerp(lo, joint, 0.67), 9.05, 8.66),
            row(joint, 9.67, 8.95),
            row(lerp(joint, end, 0.69), 10.64, 9.78),
            row(end, 10.57, 9.27),
            row(lerp(end, finish, 0.76), 8.24, 7.1),
            row(finish, 4.46, 3.83),
            row(finish, 0),
          ],
          shade,
          6,
          (u) => (u < 0.53 ? 'Ear' : 'Tip') + side,
          headSpin(Z),
          24,
        );
      } else if (pig) {
        const side = dir < 0 ? '.L' : '.R';
        const root = onHead(add(base, P(-dir * 1.68, -0.6, 0.98)));
        const ridge = onHead(add(mid, P(-dir * 1.24, 1.89, 1.83)));
        const drop = onHead(add(tip, P(dir * 1.76, -2.3, 4.59)));
        const edge = extrap(drop, ridge, 3.57);
        curve(
          [
            row(add(root, headSpin(P(-dir * 4, -0.81, 0))), 0),
            row(root, 6.62, 4.28),
            row(lerp(root, ridge, 0.56), 7.85, 5.8),
            row(ridge, 8.12, 5.57),
            row(lerp(ridge, drop, 0.54), 7.24, 4.73),
            row(drop, 5.38, 3.73),
            row(edge, 2.7, 2.6),
            row(edge, 0),
          ],
          fur,
          6,
          (u) => (u < 0.51 ? 'Ear' : 'Tip') + side,
          headSpin(Z),
          24,
        );
        bone = 'Tip' + side;
        oval(add(drop, headSpin(P(-dir * 2, -0.64, -1.53))), [6.2, 4.48, 3.13], pink, -6, 0.87);
      }
    }
    bone = 'Head';
    const mouthY = -hy * 0.303;
    if (capy) {
      // Long blunt muzzle, two small nostrils, soft cheek marks.
      egg(P(0, -6.76, hz - 0.42), [13.52, 9.4, 8.34], shade, 2, 3.8);
      for (const d of dirs) {
        face(P(d * 3.35, -3.78, hz + 7.17), [1.42, 1.01, 1.23], nose, 0, -0.21 * d);
        pigment(P(d * 17, -5.74, 15.32), [4.25, 1.93, 6], pink, 0.17 * d, 1.31);
      }
      const depth = hz + 7.98;
      if (p.open > 0.09) face(P(0, -9.3, depth - 0.6), [2.3, 3.31 * p.open, 1.02], ink, 2);
      else arc(P(-4.1, -7.7, depth - 0.25), P(0, -9.2 - p.joy, depth + 0.46), P(4.1, -7.7, depth - 0.25), 0.59, ink);
      if (p.prop > 0.04) {
        const u = p.prop;
        const fruit = P(0.87 * sin(2 * p.clock), hy + 6.42 * u, 0.1);
        egg(fruit, [8.24 * u, 7.27 * u, 8.24 * u], '#ff9225', 4, 1.2);
        egg(add(fruit, P(3.1 * u, 7.95 * u, 0)), [4.2 * u, 1.31 * u, 2.4 * u], '#659344', 4, 0.61, 0, 0, 0, 0.39);
      }
    }
    if (panda) {
      egg(P(0, mouthY, hz * 0.922), [8.2, 5.6, 3.55], cream, 2, 2.85);
      for (const d of dirs) {
        pigment(P(d * 11.6, -2.43, hz * 0.78), [7.78, 9.17, 11], paint('dark', '#25222d'), d * 0.615, 0.7, d * 0.39);
        pigment(P(d * 19.78, -8.7, 14.1), [3.51, 1.57, 5.9], paint('pink', '#ffbba6'), d * 0.13, 1.44, d * 0.66);
      }
    }
    if (red) {
      // The markings are painted directly into the mask, never separate cheek geometry.
      for (const d of dirs) {
        pigment(P(d * 13.18, -9.79, 16.1), [13.65, 7.7, 13.58], cream, d * 0.33, 1.09, d * 0.49);
        pigment(
          P(d * 9.11, 3.97 + 3.89 * p.startle + 1.71 * p.blush + 1.79 * p.flat, 18.45),
          [4.42, 2.36, 6.96],
          cream,
          d * (p.high * 0.31 - 0.182 + 0.46 * p.startle - 0.13 * p.flat),
          0.98,
          d * 0.37,
        );
        pigment(P(d * 9.84, -6.14, 18.6), [2.79, 6.28, 6.16], paint('shade', '#ad4a28'), d * 0.436, 1.03, d * 0.39);
        pigment(P(d * 8.71, -11.87, 16.02), [2.37, 6.27, 5.91], paint('shade', '#ad4a28'), -d * 0.793, 0.96, d * 0.41);
      }
      egg(P(0, -7.04, 18.54), [9.89, 6.47, 4.38], cream, 2, 4.29);
      pigment(P(0, -8.34, 16.51), [9.57, 8.31, 11.74], cream, 0, 1.08);
    }
    if (beaver) {
      pigment(P(0, -14, 12.8), [24.46, 9.34, 14.95], paint('cream', '#f2cfad'), 0, 1.32);
      for (const d of dirs) {
        pigment(P(d * 16.48, -10.73, 11.3), [10.65, 5.84, 10.64], paint('cream', '#f2cfad'), d * 0.33, 1.26, d * 0.39);
        if (d > 0) egg(P(0, -6.81, 20.67), [11.92, 6.73, 4.67], paint('cream', '#ffe0b7'), 2, 2.86);
      }
    }
    if (bun) {
      pigment(P(0, -8.53, hz * 0.83), [7.51, 16.34, 8.89], cream, 0.035, 2.42);
      pigment(P(0, -25.72, 14.36), [34.81, 22.64, 24.3], cream, 0, 2.61);
      for (const d of dirs) {
        pigment(P(d * 16.61, -8.7, 15.33), [4.25, 1.82, 6.24], paint('pink', '#ffa887'), d * 0.07, 1.71, d * 0.42);
      }
    }
    if (ham) {
      pigment(P(0, -8.67, hz * 0.76), [12.6, 18.3, 9.8], cream, 0.05, 1.84);
      pigment(P(0, -21.43, hz * 0.52), [38.8, 19.29, 24.61], cream, 0, 2.05);
      egg(P(0, -6.26, 20.45), [9.96, 5.72, 3.96], cream, 2, 2.4);
      for (const d of dirs) {
        const puff = sat(1.68 * p.puff - (d === 1 ? 0.64 : 0));

        pigment(
          P(d * (17.32 + puff * 2.24), -7.92, 18.43),
          [4.48, 2.03, 4.64],
          '#ffb89a',
          d * 0.12,
          1.73,
          d * 0.39,
        );

        // Fine whiskers printed into the cheek remain connected at cursor size.
        for (let j = 0; j < 2; j++) {
          const x = 14.36 - 1.13 * j + puff * 0.93;
          pigment(
            P(d * x, -7.82 - j * 2.59, 17.92),
            [5.84 - j * 0.84, 0.41, 11.69],
            '#ac684d',
            d * (0.116 - 0.29 * j),
            0.148,
            0.43 * d,
          );
        }
      }
    }
    if (dog) {
      // One swept brow and a cream muzzle keep the teddy cut at cursor size.
      egg(P(0, 16.26, 7.03), [18.92, 8.64, 13.79], fur, 2, 5.01);
      // Soft curls painted on the forelock.
      for (const [x, y, w, turn] of [
        [-6.4, 15.6, 4.29, 0.21],
        [1.17, 14.23, 3.63, 0.14],
        [7.51, 16.21, 3.59, -0.34],
      ]) {
        pigment(P(x, y, 18), [w, w * 0.88, 10], paint('shade', '#ad592e'), turn, 1.09);
        pigment(P(x - 1.11, y + 1.64, 18), [w * 1.03, w * 0.97, 10], fur, turn, 1.05);
      }
      egg(P(0, -6.4, 20.53), [12.06, 7.13, 6.83], cream, 2, 2.44);
      for (const d of dirs) {
        pigment(P(d * 15.1, -5.34, 15.57), [3.49, 1.58, 4.87], paint('pink', '#ef9664'), d * 0.086, 1.42, d * 0.43);
      }
    }
    if (pig) {
      for (const d of dirs) {
        pigment(P(d * 17.92, -8.48, 15.01), [5.64, 2.88, 7.13], paint('pink', '#ff868a'), d * 0.09, 3.13, d * 0.51);
      }
    }
    if (bird) {
      // Duck has a soft swept crown. A chick's three pin feathers fan out to the sides.
      const tuft = (u, v, wide, join) =>
        span(onHead(u), onHead(v), wide, wide * 0.86, fur, 2, join, 0.57, headSpin(Z));
      const bob = cos(p.clock * 2) * 0.31 + (chick ? 1.41 * p.peck + 5.25 * p.flare : 0.79 * p.flap);
      const tuck = outfit ? PawAccessories.tuckFeathers(p, outfit) : 0;
      for (const d of [-1, 0, 1]) {
        const root = P(d * 2.1, hy - 3, 0.65);
        const mid = P(d * (duck ? 2.5 : 3.81), hy + 2.35, 1.82);
        const tip = P(
          duck ? d * 3.78 + 4.15 : d * (6.72 + 1.65 * p.flare),
          hy + 6.42 - abs(d) * 2.11 + bob,
          -3.6 - bob * 0.85,
        );
        const feather = (pt) => earSize === 1 && !tuck ? pt : lerp(root, pt, earSize * (1 - tuck));
        tuft(root, feather(mid), duck ? 2.74 : 2.97, 3.21);
        tuft(feather(mid), feather(tip), duck ? 1.54 : 2.35, 2.56);
      }
      for (const d of dirs) {
        const cheek = P(d * (duck ? 17.8 : 15.2), duck ? -8.47 : -6.61, duck ? 14.19 : 13.55);
        pigment(
          cheek,
          duck ? [4.0, 1.93, 6.4] : [4.44, 2.45, 6.8],
          duck ? paint('pink', '#ffa03f') : paint('pink', '#ff9672'),
          d * 0.14,
          2.22,
          d * 0.44,
        );
      }
    }
    // Expression accents share the face's skin. The neutral eyes below keep
    // the original per-animal shape, spacing, ink and specular highlights.
    function dab(x, y, w, h, c, angle = 0, fade = 0.62) {
      const z = skinZ(x, y);
      if (z < 0) return;
      pigment(P(x, y, z), [w, h, 6.21], c, angle, fade, 0.022 * x);
    }
    function pen(fn, width, color, steps = 9) {
      const point = (j) => fn(max(0, min(1, j / steps)));
      for (let j = 0; j <= steps; j++) {
        const [x, y] = point(j),
          [x0, y0] = point(j - 1),
          [x1, y1] = point(j + 1);
        const dx = x1 - x0,
          dy = y1 - y0;
        const size = j === 0 || j === steps ? width : hypot(width, 0.55 * hypot(dx, dy));
        dab(x, y, size, width, color, Math.atan2(dy, dx), 0.49);
      }
    }
    if (p.blush > 0.03) {
      const warm = p.blush;
      for (const d of dirs) {
        const x =
          d *
          (panda
            ? 19.78
            : dog
              ? 15.1
              : pig
                ? 17.92
                : ham
                  ? 17.32 + p.puff * 2.24
                  : duck
                    ? 17.8
                    : chick
                      ? 15.2
                      : bun
                        ? 16.61
                        : hx * (red ? 0.692 : 0.643));
        const y = red
          ? -7.22
          : dog
            ? -5.34
            : pig
              ? -8.48
              : ham
                ? -7.92
                : panda || bun
                  ? -8.7
                  : duck
                    ? -8.47
                    : chick
                      ? -6.61
                      : -7.79;
        dab(x, y, 5.59 * warm, 2.64 * warm, ham ? paint('pink', '#ff9773') : pig ? paint('pink', '#fa6f77') : paint('pink', '#ff9482'), d * 0.066, 2.72);
        if ((red || bun || beaver) && warm > 0.4) {
          const ink = red ? '#da6551' : '#d36761';
          for (const j of [-1, 0, 1])
            dab(x + 1.81 * j * warm, y - 0.12, 0.41 * warm, 1.28 * warm, ink, -0.43, 0.24);
        }
      }
    }
    // Eyes and expressions.
    const dEye =
      hx *
      (bun
        ? 0.421
        : panda
          ? 0.378
          : red
            ? 0.347
            : ham
              ? 0.441
              : beaver
                ? 0.417
                : dog
                  ? 0.403
                  : pig
                    ? 0.437
                    : duck
                      ? 0.435
                      : chick
                        ? 0.442
                        : 0.465);
    const eyeY = capy ? 2.13 : ham ? -0.23 : bun ? -0.88 : dog ? 0.65 : pig ? -0.79 : duck ? -3.34 : chick ? -1.87 : -1.55;
    const eyeCenterZ =
      hz *
        (panda
          ? 0.923
          : red
            ? 0.958
            : beaver
              ? 0.92
              : ham
                ? 0.924
                : dog
                  ? 0.942
                  : pig
                    ? 0.917
                    : bird
                      ? 0.91
                      : 0.879);
    const rad = capy ? 3.16 : panda
      ? 3.27
      : red
        ? 3.26
        : beaver
          ? 3.85
          : bun
            ? 4.78
            : ham
              ? 4.53
              : dog
                ? 4.16
                : chick
                  ? 4.33
                  : duck
                    ? 4.32
                    : 4.24;
    for (const d of dirs) {
      const x = d * (dEye - (ham ? 0.9 * p.joy : 0)), y = eyeY, z = eyeCenterZ;
      if (bun && (d < 0 ? p.earL : p.earR) > 0.98) continue;
      const wink = max(0, d * p.wink),
        sleeping = p.blink;
      const lid = max(sleeping, p.smile, wink);
      const vx = x + p.lookX,
        vy = y + p.lookY;
      const shine = 1 - lid;
      if (p.swirl > 0.38) {
        const trail = [];
        for (let j = 0; j < 23; j++) {
          const theta = j * 0.56 + p.clock * 2,
            u = (rad * j) / 21;
          trail.push(surface(x + u * cos(theta), y + u * sin(theta), 0.08));
        }
        span(
          trail[0],
          add(trail[0], headSpin(P(0, 0, -2.84))),
          0.61,
          0.61,
          panda ? white : ink,
          0,
          0,
          0.5,
          headSpin(Y),
          2,
        );
        path(trail, 0.69, panda ? white : ink);
      } else if (ham && p.joy > 0.14) {
        const h = p.joy;
        const rr = rad * (1 - 0.43 * h);
        const y0 = y + 1.43 * h;
        if (wink > 0.7) pen((t) => [x + (t - 0.5) * 7.41, y0 + sin(t * PI) * 1.83], 0.84, ink);
        else {
          dab(x, y0, rr, rr * (1.14 - 0.17 * h), ink);
          dab(x - 0.83, y0 + 0.83, 0.71, 0.76, white);
        }
      } else if (chick && p.joy > 0.18 && p.smile > 0.42) {
        pen((u) => [x + (u - 0.5) * 7.21, y - 1.07 + 3.49 * sin(PI * u)], 1.22, ink);
        for (const j of [-1, 1]) dab(d * 15.2 + j * 0.94, -6.66, 0.45, 1.28, '#ea664a', -0.28);
      } else if (p.pinch > 0.24) {
        const press = p.pinch;
        const corner = x - d * 3.41,
          across = (pig ? 7.6 : 6.84) * (0.85 + 0.15 * press);
        for (const fork of [-1, 1]) {
          pen(
            (v) => [corner + d * across * v, y + fork * (0.29 + v * (1.86 + 1.7 * press))],
            0.83 + 0.45 * press,
            ink,
            7,
          );
        }
      } else if (chick && p.startle > 0.012) {
        const wow = p.startle;
        const w = rad * (1 - 0.52 * wow);
        dab(x + d * 1.81 * wow, y + d * 0.68 * wow, w, w * (1.12 - 0.15 * wow), ink);
        if (wow > 0.19) dab(x + 1.66 * d, y + 5.6 + d * 1.02, 1.85 * wow, 0.67 * wow, '#8b5328', -d * 0.297);
      } else if (p.startle > 0.045 && lid < 0.46) {
        // The white appears only for a startled beat. A small dark pupil
        // recoils inward. The chick and red panda react at different scales.
        const shock = p.startle,
          h = rad * (1 - 0.63 * lid);
        const step = sat((shock - 0.13) / 0.74),
          cx = x + d * shock * (red ? -0.64 : 0.39);
        const rim = (panda ? 1.14 : red ? 1.63 : 1.26) * rad;
        dab(cx, y, rim * shock, (rim + 0.69) * shock, ink);
        dab(cx, y, (rim - 0.7) * shock, (rim - 0.07) * shock, '#fffaf1');
        const small = rad * (1 - step * (red ? 0.54 : 0.47));
        dab(
          cx - 0.69 * d * step + p.lookX,
          y - 0.41 * step + p.lookY,
          small,
          h * (small / rad) * (1.11 - 0.092 * step),
          '#261926',
        );
      } else if (ham && p.hesitate > 0.08) {
        const hold = p.hesitate;
        const cx = x - d * 2.96 * hold,
          cy = y + 2.38 * hold;
        const rw = rad + hold * 2.23,
          rh = rad * (1.15 - 0.18 * hold);
        dab(cx, cy, rw, rh, ink, -d * 0.23 * hold);
        dab(cx, cy, (rw - 0.61) * hold, (rh - 0.51) * hold, '#fffdf7', -d * 0.23 * hold);
        dab(cx - 3.56 * hold * d, cy - 0.71 * hold, rad * (1 - 0.67 * hold), rad * (1 - 0.63 * hold), ink);
        if (hold > 0.26) {
          pen(
            (u) => [cx + d * (u - 0.5) * 9.01, cy + 4.72 + hold * 2.44 * (u - 0.47) + 0.97 * sin(PI * u)],
            hold * 0.75,
            '#9c522b',
            8,
          );
        }
      } else if (p.flat > 0.34) {
        const amount = p.flat;
        const dy = (d > 0 ? 0.33 : -0.24) * amount + (red ? 1.21 : 0.76);
        const rx = rad * 1.07;
        dab(x, y - 0.23, rx, rad * (1 - 0.17 * amount), ink);
        dab(x, y - 0.23, rx - 0.71, rad * (1 - 0.17 * amount) - 0.66, '#fffdf3');
        dab(x + (red ? -0.94 : 1.11 * d) * amount, y - 0.73, rad * 0.53, rad * 0.54, ink);
        dab(x, y + 2.24 + dy, rx + 1.81, 2.23, fur, 0.031 * d);
        pen((u) => [x + (u - 0.5) * (2.34 * rx), y + dy - 0.16 + (u - 0.5) * d * 0.49], red ? 0.71 : 0.88, ink);
      } else if (wink > 0.71 || p.smile > 0.81) {
        const length = dog ? 5.23 : panda ? 3.95 : beaver ? 4.02 : ham ? 3.93 : 4.29;
        const tint = panda ? '#fff8e8' : ink;
        const curve = dog ? 3.31 : beaver ? 2.14 : 2.73;
        pen(
          (u) => [x + (panda ? d * 0.75 : 0) + (2 * u - 1) * length, y - 0.68 + sin(PI * u) * curve],
          panda ? 1.12 : dog ? 1.09 : 1.01,
          tint,
          10,
        );
      } else if (lid > 0.81) {
        const slope = p.smile > 0.75 ? 2.7 : -1.7;
        inkStroke((u) => [x + 7.2 * (u - 0.5), y + 2 * slope * u * (1 - u)], 7, 0.83, panda ? white : ink);
      } else if ((pig || duck) && p.grump > 0.05) {
        const mood = p.grump,
          slope = d * mood * 0.37;
        const widen = 4.51 + 2.14 * mood;
        const open = max(0.1, shine);
        const dx = (pig ? 1.76 : -0.81 * d) * mood + (pig ? min(0, p.lookX) * 2.08 : 0);
        const dab = (cx, cy, w, h, c, angle = 0) =>
          pigment(P(cx, cy, skinZ(cx, cy)), [w, h, 6.34], c, angle, 0.19, d * 0.39);
        dab(x, y - 0.23, widen, 4.97 * open, white, slope);
        dab(x + dx, y - 0.24, 4.34 - 0.29 * mood, 4.89 * open, ink, slope);
        dab(x + dx - 0.32 * d, y - 0.96, 1.05, 0.92, '#fff8da');
        dab(x + dx + 1.54, y - 2.43, 0.61, 0.59, '#bc7954');
        const lidHeight = y + 6.12 - 5.13 * mood;
        dab(x - 0.51 * d, lidHeight + 5.09, 13.27, 5.6, fur, slope);
        inkStroke(
          (v) => [
            x + d * (v * 11.39 - 5.84),
            lidHeight - 0.76 + mood * (4.63 * v - 2.22) + 0.86 * (v - 0.48) ** 2,
          ],
          10,
          0.74,
          pig ? '#853942' : '#763714',
        );
      } else {
        if (dog && p.hesitate > 0.06) {
          const u = p.hesitate;
          pen(
            (t) => [
              x + 6.19 * (t - 0.5),
              y + 7.36 + (d < 0 ? 1.65 : -0.56) * u + 1.51 * sin(PI * t) - d * (t - 0.5),
            ],
            0.95 * u,
            '#754027',
          );
        }
        const eyeH = rad * (capy ? 0.8 : 1.14) * max(0.1, shine);
        if (panda) face(P(vx, vy, z + 0.06), [rad + 0.46, eyeH + 0.46, 1.63], '#352b34', 0, 0, d * 0.35);
        face(P(vx, vy, z + 0.4), [rad, eyeH, 2.51], panda ? '#14111b' : ink, 1, -d * 0.05, d * 0.34);
      }
    }
    if (panda) {
      const z = hz + 2.7;
      face(P(0, mouthY + 1.4, z - 0.1), [3.26, 1.99, 1.6], paint('nose', '#281f28'), 3);
      face(P(0, mouthY + 0.57, z + 0.2), [1.9, 1.47, 1.1], paint('nose', '#281f28'), 0);
      arc(
        P(0, mouthY + 0.8, z + 0.75),
        P(0, mouthY - 0.5, z + 0.51),
        P(0, mouthY - 1.47, z + 0.08),
        0.56,
        ink,
        3,
      );
      const bite = max(p.open, p.chew * 0.68);
      if (bite > 0.14) {
        face(
          P(0, mouthY - 2.9, z - 0.5),
          [2.6 + 1.31 * p.startle, 1 + 2.17 * bite + 1.66 * p.startle, 1.18],
          '#642338',
          2,
        );
        face(P(0, mouthY - 3.1 - 1.6 * bite, z + 0.32), [1.79, 1.01 * bite, 0.71], '#f48d99', 2);
      }
      for (const d of dirs)
        arc(
          P(0, mouthY - 1.2, z + 0.33),
          P(1.7 * d, mouthY - 3.35, z + 0.39),
          P(3.58 * d, mouthY - 1.63, z - 0.31),
          0.51,
          ink,
          5,
        );
    }
    function smileFace(baseY, depth, size, width, opening, tag) {
      const h = opening;
      const chin = baseY - 2.95 * size;
      if (h > 0.09) {
        const height = 1.38 + 3.16 * h;
        face(P(0, chin + 1.15 - height, depth - 0.92), [width * (0.72 + 0.26 * h), height, 1.42], '#612037', 2);
        face(
          P(0.18, chin + 1.28 - height * 1.61, depth + 0.2),
          [width * (0.42 + 0.19 * h), height * 0.36, 0.61],
          '#fc8794',
          2,
        );
      }
      const root = baseY + 0.1;
      arc(
        P(0, root, depth + 0.29),
        P(0, root - 1.65, depth + 0.17),
        P(0, chin + 0.47, depth + 0.25),
        0.54 * size,
        ink,
        3,
      );
      for (const d of dirs) {
        arc(
          P(0, chin + 0.7, depth + 0.39),
          P(d * 2.15 * size, chin - 1.25 * size, depth + 0.35),
          P(d * 4.12 * size, chin + 0.27, depth - 0.16),
          0.58 * size,
          ink,
        );
      }
      face(P(0, baseY + 0.71, depth + 0.08), [size * 2.85, size * 1.9, 1.66 * size], tag, 3);
      face(P(0, baseY - 0.24, depth + 0.13), [size * 1.58, size * 1.24, 1.23 * size], tag, 0);
    }
    if (red) smileFace(-4.91, 22.96, 1.038, 3.58 - 0.98 * p.startle, p.open * (0.69 + 0.41 * p.startle), nose);
    if (pig) {
      const snuffle = 0.23 * sin(p.clock * 4) * p.peck + 0.11 * p.stamp;
      const angle = 0.04 + snuffle;
      const sy = -5.67 + 1.24 * p.peck + 1.36 * p.flare;
      egg(P(0, sy, 23.08), [10.4, 7.09, 5.27], paint('shade', '#ee7984'), 2, 1.56, 0, 0.08, 0, angle);
      egg(P(0, sy + 0.68, 25.46), [9.58, 6.27, 4.02], paint('pink', '#ff8f92'), 2, 1.6, 0, 0.08, 0, angle);
      for (const d of dirs) {
        const hole = add(P(0, sy + 0.47, 28.51), frame(0, 0, angle)(P(d * 4.18, 0, 0)));
        face(
          hole,
          [1.69 + 0.14 * p.peck + 0.74 * p.flare, 2.87 + 0.61 * p.flare, 1.22],
          paint('nose', '#a94550'),
          0,
          angle - 0.14 * d,
          0.22 * d,
        );
      }
      const y = -14.6 + 1.7 * p.coy;
      inkStroke(
        (u) => [
          (u - 0.5) * 10.1,
          y - 0.96 * p.grump + (-5.8 + 15.2 * p.grump - 5.86 * p.coy) * u * (1 - u),
          0.17,
        ],
        13,
        0.72,
        '#993c48',
      );
      if (p.open > 0.15) {
        const center = y + 0.41 * p.grump - 0.64;
        dab(0, center, 2.98, 3.11 * p.open, '#803240');
        dab(0, center - 1.34 * p.open, 1.45, 0.92 * p.open, '#ff8687');
      }
    }
    if (ham) {
      if (p.hesitate > 0.46) {
        face(P(0, -3.82, 24.46), [2.14, 1.45, 1.52], paint('nose', '#db7467'), 3);
        // A pursed double bend below the nose, like blowing up a balloon.
        for (const y of [-6.32, -8.64])
          arc(P(-0.92, y + 0.99, 24.72), P(2.41, y, 24.87), P(-0.92, y - 1.22, 24.22), 0.53, '#944738', 6);
      } else smileFace(-4.79, 24.38, 0.77, 3.8, max(p.open, p.chew * 0.5), paint('nose', '#da7c6e'));
    }
    if (dog) {
      const grin = max(p.open, 0.11 * p.gait);
      face(P(0, -4.38, 26.76), [5.36, 3.83, 2.92], paint('nose', '#311e22'), 3);
      face(P(0, -5.57, 27.29), [3.86, 3.63, 2.36], paint('nose', '#311e22'), 0);
      if (grin > 0.12) {
        face(P(0, -10.5, 25.56), [6.14, 1.1 + 5.55 * grin, 2.43], '#572134', 2);
        // Keep the base of the tongue inside the mouth as the jaw closes.
        face(P(0, -11.45 - 3.41 * grin, 26.43), [3.17 + 0.89 * grin, 6.52 * grin, 2.53], '#ff7986', 0);
        if (grin > 0.49)
          arc(
            P(0.25, -11.76, 29.13),
            P(0.3, -12.42 - grin, 29.18),
            P(0.27, -12.95 - 2.76 * grin, 29.12),
            0.42,
            '#e65773',
            4,
          );
      } else {
        for (const d of dirs)
          arc(P(0, -8.32, 26.71), P(2.55 * d, -11.56, 26.65), P(5.2 * d, -9.3, 26.15), 0.62, ink);
      }
    }
    if (bun) {
      const ah = p.open;
      if (p.loveEars > 0.03) smileFace(-4.85, 21.49, 0.84, 4.93, ah * 1.49, paint('nose', '#d97461'));
      else if (ah > 0.12) {
        face(P(0, -4.27, 21.56), [2.36, 1.46, 1.34], paint('nose', '#dd7463'), 3);
        face(P(0, -4.94, 21.71), [1.4, 1.01, 0.97], paint('nose', '#d46b5a'), 2);
        const my = -9.46 - 1.17 * ah;
        face(P(0, my, 20.66), [2.74 + 1.14 * ah, 1.4 + 4.2 * ah, 1.64], '#733338', 2);
        face(P(0, my - 0.03, 21.21), [2.57 + 1.11 * ah, 1.3 + 3.77 * ah, 0.82], '#4e2430', 2);
        face(P(0, my - 3.05 * ah, 22.14), [2.66, 1.45 * ah, 0.5], '#ff9092', 2);
        for (const d of dirs) face(P(d * 0.8, my + 3.37 * ah, 22.07), [0.76, 1.07 * ah, 0.38], white, 2);
      } else smileFace(-4.85 + 0.77 * p.chew, 21.49, 0.79, 3.35, 0, paint('nose', '#d97461'));
    }
    if (beaver) {
      // Two little milk incisors with rounded corners sit under the smile.
      const lineY = -8.22 + 0.22 * p.chew;
      for (const d of dirs) {
        const x = d * 1.224;
        for (const w of [-0.39, 0, 0.39]) {
          span(
            hh(x + w, lineY - 2.02 - d * 0.105, 24.9),
            hh(x + w, lineY - 0.19, 25.26),
            0.648,
            0.788,
            '#fffcf5',
            0,
            0,
            1,
            headSpin(Z),
            2,
          );
        }
        for (let j = 0; j < 2; j++) {
          pigment(
            P(d * (11.42 - 0.37 * j), -7.63 - 2.38 * j, 18.11),
            [5.31, 0.468, 10.43],
            '#653d32',
            d * (0.071 - 0.213 * j),
            0.175,
            d * 0.43,
          );
        }
      }
      face(P(0, -3.14, 24.36), [4.66, 3.1, 2.49], nose, 3);
      arc(P(0, -4, 26.38), P(0, -5.4, 25.79), P(0, -7.14, 25.5), 0.62, '#3b2425');
      for (const d of dirs)
        arc(P(0, -7.14, 25.47), P(d * 2.19, -9.5, 25.44), P(d * 5.19, -7.64, 24.82), 0.62, '#3b2425');
    }
    if (bird) {
      const billY = duck ? -9.56 : -6.37,
        billZ = hz - 0.73;
      const gape = duck ? p.open : max(p.open, 0.27 * p.peck);
      const base = P(0, billY, billZ);
      const half = (dy, dz) => add(base, P(0, dy, dz + p.kiss * 2.1));
      if (duck) {
        // Flat bill with a raised bridge and a fine dark smile.
        face(
          half(-1.24 - gape * 3.83, 3.46),
          [8.01 - 2.95 * p.kiss, 1.94 + 0.79 * p.kiss, 7.29],
          '#ed7516',
          0,
          0,
          0,
          -0.4 * gape,
        );
        face(half(-0.46 - gape * 1.65, 3.87), [8.72 - 2.73 * p.kiss, 0.72 + 1.97 * gape, 7.41], '#9b472b', 2);
        face(half(1.04, 2.45), [8.46 - 2.86 * p.kiss, 2.31 + p.kiss * 0.74, 8.06], paint('nose', '#ff9524'), 0, 0, 0, 0.063);
        face(half(0.86, 6.08), [9.42 - 3.91 * p.kiss, 1.35 + 0.86 * p.kiss, 5.56], paint('nose', '#ff9b25'), 0, 0, 0, 0.044);
        face(half(1.81, 0.27), [6.4, 2.94, 4.69], paint('nose', '#ffa82b'));
        for (const d of dirs)
          face(P(d * 3.12, billY + 3.26, billZ + 4.19), [0.73, 0.39, 1.04], '#c3641b', 0, 0, d * 0.22, -0.53);
      } else {
        face(
          half(-1.34 - 2.2 * gape - 2 * p.flare, 1.66),
          [4.51 + 0.47 * p.flare, 2.15, 4.67],
          '#ef7922',
          0,
          0,
          0,
          -0.24 * gape,
        );
        face(
          half(-0.62 - 0.99 * gape - p.flare, 3.23),
          [4.82, 0.61 + 1.26 * gape + 1.67 * p.flare, 3.64],
          '#933820',
          2,
        );
        face(half(0.68, 1.83), [5.36, 2.87, 5.24], paint('nose', '#ff9a28'), 0, 0, 0, -0.11);
        face(half(0.31, 4.51), [3.29, 1.36, 3.91], paint('nose', '#ff9e27'), 0, 0, 0, -0.21);
      }
    }
    for (const blade of pinnae) surfaceOf(blade, 2, 3.6);
    if (duck && p.phone > 0.025) {
      // The back of the phone faces the viewer. The bird reads the far face.
      const { phone, phoneSpin } = r;
      const scale = (v) => phoneSpin(times(v, p.phone));
      bone = 'Phone';
      const shell = (depth, w, h, thickness, tint) => {
        const edge = 2.86;
        lathe(
          [
            [0, -h, depth, 0, 0],
            [0, -h, depth, w - edge, thickness * 0.93],
            [0, -h + 1, depth, w - 0.3, thickness],
            [0, -h + edge, depth, w, thickness],
            [0, h - edge, depth, w, thickness],
            [0, h - 1, depth, w - 0.3, thickness],
            [0, h, depth, w - edge, thickness * 0.93],
            [0, h, depth, 0, 0],
          ],
          tint,
          4,
          () => bone,
          phone,
          scale,
          31,
          0,
        );
      };
      shell(0, 9.4, 14.07, 1.79, '#373949');
      shell(1.14, 8.74, 13.46, 1.47, '#54576b');
      for (const y of [6.28, 10.15]) {
        oval(phone(P(-4.83, y, 2.32)), [1.86, 1.86, 0.73], '#242337', 4, 0.17, 0, scale);
        oval(phone(P(-5.28, y + 0.33, 2.95)), [0.66, 0.66, 0.3], '#92bad7', 4, 0.06, 0, scale);
      }
      oval(phone(P(-1.41, 9.44, 2.47)), [0.85, 0.85, 0.44], '#f9f1dc', 4, 0.26, 0, scale);
    }
    if (chick && p.prop > 0.02) {
      bone = 'Root';
      const grain = (x, z, k) => {
        const size = k * min(1, p.prop * 2);
        if (size < 0.05) return;
        oval(
          P(x, 0.98 * size, z),
          [1.73 * size, 1.03 * size, 2.66 * size],
          '#d38b34',
          0,
          0,
          0,
          frame(0, x * 0.64),
        );
      };
      grain(5.29, 44.32, 1 - sat((p.clock / 6.28318 - 0.243) * 28));
      grain(-4.84, 44.43, 1 - sat((p.clock / 6.28318 - 0.473) * 28));
      grain(-0.51, 44.95, 1 - sat((p.clock / 6.28318 - 0.66) * 28));
    }
    for (const { dir, shoulder, elbow, wrist, raise, wing, tip } of arms) {
      if (bird) {
        const side = dir < 0 ? '.L' : '.R',
          base = duck ? 7.71 : 6.43;
        const tint = duck ? paint('shade', '#ffd043') : paint('shade', '#ffdc64');
        bone = 'Wing' + side;
        const front = norm(P(dir * (1 - wing), 0.06, wing));
        const root = extrap(shoulder, elbow, 5.63),
          end = extrap(tip, wrist, 1.69);
        const mid = lerp(lerp(shoulder, wrist), elbow, 0.61);
        curve(
          [
            row(root, 0),
            row(shoulder, base * 1.06, base * 0.94),
            row(lerp(shoulder, mid, 0.72), base * 1.21, base * 0.96),
            row(mid, base * 1.24, base * 0.94),
            row(lerp(mid, wrist, 0.57), base * 1.12, base * 0.81),
            row(wrist, base * 0.96, base * 0.68),
            row(lerp(wrist, tip, 0.66), base * 0.72, base * 0.49),
            row(end, base * 0.31, base * 0.28),
            row(end, 0),
          ],
          tint,
          1,
          (u) => (u < 0.42 ? 'Wing' : u < 0.61 ? 'Carpal' : 'Feather') + side,
          front,
          24,
        );
        continue;
      }
      const side = dir < 0 ? '.L' : '.R',
        upper = a.limb[1] * (panda ? 1 - 0.17 * p.prop : ham ? 1 + 0.17 * s : 1);
      bone = 'Arm' + side;
      if (bun) {
        const end = extrap(wrist, elbow, 5.01),
          start = extrap(shoulder, elbow, 5.84);
        const bend = lerp(lerp(shoulder, wrist), elbow, 0.79);
        curve(
          [
            row(start, 0),
            row(shoulder, 7.7),
            row(lerp(shoulder, bend, 0.57), 7.31),
            row(bend, 6.71),
            row(lerp(bend, wrist, 0.51), 6.03),
            row(wrist, 5.43),
            row(lerp(wrist, end, 0.7), 4.51),
            row(end, 2.62),
            row(end, 0),
          ],
          fur,
          1,
          (u) => (u < 0.4 ? 'Arm' : u < 0.64 ? 'Forearm' : 'Hand') + side,
          Z,
          24,
        );
        continue;
      }
      if (red) {
        const h = max(sat((high - 0.33) / 0.67), raise, dir > 0 ? p.highFive : 0);
        const end = extrap(wrist, elbow, 7.24);
        const bend = lerp(lerp(shoulder, wrist), elbow, 0.77);
        const start = extrap(shoulder, elbow, 6.12);
        curve(
          [
            row(start, 0),
            row(shoulder, 10.43, 10.2),
            row(lerp(shoulder, bend, 0.45), 9.9, 9.35),
            row(bend, 8.72, 8.36),
            row(lerp(bend, wrist, 0.58), 8.09, 7.86),
            row(wrist, 7.79, 7.21),
            row(lerp(wrist, end, 0.61), 6.36, 5.84),
            row(end, 3.64, 3.22),
            row(end, 0),
          ],
          max(p.clasp, p.highFive) > 0.01
            ? (u) => tint(dark, '#845d4c', max(p.clasp, p.highFive) * sat((u - 0.21) * 1.92))
            : dark,
          1,
          (u) => (u < 0.39 ? 'Arm' : u < 0.61 ? 'Forearm' : 'Hand') + side,
          Z,
          26,
        );
        if (p.clasp > 0.18) {
          for (const j of [-1, 1]) {
            const at = add(wrist, P(j * 1.94, 2.37, 5.93));
            oval(
              at,
              [0.39 * p.clasp, 2.31 * p.clasp, 3.68],
              '#493632',
              -1,
              0.39,
              0,
              frame(0, dir * 0.18, -0.21 * dir),
            );
          }
        }
        if (h > 0.48) {
          const spot = (x, y, w, v) =>
            oval(add(wrist, P(x, y, 6.64)), [w * h, v * h, 4.21 * h], '#ba8a80', -1, 0.6);
          spot(0, -1.23, 2.78, 2.17);
          for (let j = -1; j <= 1; j++) spot(j * 2.93, 2.68 - 0.71 * abs(j), 1.02, 1.35);
        }
        continue;
      }
      const reach = lerp(lerp(shoulder, wrist), elbow, pig ? 0.89 : panda ? 0.83 : 0.72);
      const start = extrap(shoulder, reach, upper * 0.74);
      const hand = a.paw[0] * (panda ? 1 - 0.14 * p.prop : dog ? 1.12 : beaver ? 1.06 : 1);
      const fingerEnd = extrap(wrist, reach, hand * (pig ? 0.89 : dog ? 1.08 : 1.02));
      const sleeve = ham
        ? paint('cream', '#ffe6b0')
        : pig && p.prop > 0.52
          ? dir === 1
            ? paint('fur', '#ffb0b0')
            : paint('fur', '#f49b9d')
          : dog
            ? (u) => tint(fur, '#f4ae64', sat((u - 0.27) * 1.93) * (0.182 + 0.65 * p.hesitate * raise))
            : panda && p.clasp
              ? (u) => tint(trunk, '#474052', p.clasp * sat((u - 0.26) * 2.4) * 0.59)
              : trunk;
      const fore = (upper + hand) * 0.465;
      curve(
        [
          row(start, 0),
          row(lerp(start, shoulder, 0.58), upper * 0.84),
          row(shoulder, upper * 1.08),
          row(lerp(shoulder, reach, 0.67), upper),
          row(reach, upper * 0.93),
          row(lerp(reach, wrist, 0.46), fore, fore * 1.02),
          row(wrist, hand, hand * 1.034),
          row(lerp(wrist, fingerEnd, 0.66), hand * 0.84, hand * 0.89),
          row(fingerEnd, hand * 0.44),
          row(fingerEnd, 0),
        ],
        sleeve,
        1,
        (u) => (u < 0.44 ? 'Arm' : u < 0.64 ? 'Forearm' : 'Hand') + side,
        Z,
        25,
        4.41,
      );
      bone = 'Hand' + side;
      const pad = panda ? p.invite : dog ? p.leap : 0;
      if (pad > 0.4) {
        const at = add(wrist, P(0, 0.56, hand * 0.88)),
          shade = panda ? '#886b79' : '#95512e';
        const spot = (dx, dy, w, h) =>
          oval(
            add(at, P(dx, dy, 0)),
            [w * pad, h * pad, 4.94 * pad],
            shade,
            -1,
            0.79,
            0,
            frame(0.12, 0.24 * dir, -0.19 * dir),
          );
        spot(0, -1, 3.58, 2.79);
        for (const j of [-1, 0, 1]) spot(j * 3.46, 3.93 - 0.84 * abs(j), 1.23, 1.51);
      }
      if (pig) {
        const direction = norm(sub(wrist, elbow)),
          axis = norm(cross(direction, Z));
        const center = along(wrist, direction, 4.68);
        for (const j of dirs) {
          const toe = add(along(center, axis, j * 1.91), P(0, 0, 2.03));
          const tint = j === 1 ? paint('dark', '#ac565a') : paint('dark', '#99464f');
          span(toe, along(toe, direction, 1.54), 2.39, 3.47, tint, 9, 0.95, 0.84, Z);
        }
      }
      if (ham) {
        oval(add(wrist, P(0, 0.19, 0.69)), [4.86, 4.47, 5.71], paint('pink', '#ffb198'), -1, 1.12);
        for (const j of [-1, 1])
          oval(add(wrist, P(j * 1.28, 2.37 * s - 1.63 * (1 - s), 3.24)), [0.18, 1.72, 1.81], '#eb907e', -1, 0.18);
      }
      if (beaver) {
        const groom = s * (0.3 + 0.7 * p.prop);
        const hand = add(wrist, P(0, 0.9 * groom, 2.3));
        oval(hand, [7.2, 8.9, 8.69], paint('shade', '#805442'), -1, 2.35);
        for (const j of [-1, 1]) {
          const digit = add(wrist, P(j * 1.76, -2.6 + 5.17 * groom, 4.12));
          oval(digit, [0.33, 2.74, 3.45], '#603729', -1, 0.22, 0, frame(0, 0.15 * dir, -0.08 * j));
        }
      }
    }
    if (beaver && p.gift > 0.023) {
      // A pliable two-lobed gift, held between the forepaws in world space.
      // Both lobes taper into a single point on the midline.
      bone = 'Heart';
      const size = p.gift * (1 + 0.08 * p.joy * sin(p.clock * 3));
      const shape = frame(0.19, 0.07 * p.twist, 0.21 * sin(p.clock * 2.2) * p.joy);
      const move = (q) => add(r.gift, shape(times(q, size)));
      for (const d of dirs) {
        lathe(
          [
            [0, -11.65, 0, 0, 0],
            [0, -11.34, 0, 1.71, 1.2],
            [d * 1.2, -7.72, 0, 5.37, 2.41],
            [d * 2.73, -3.32, 0, 7.3, 3.86],
            [d * 4.52, 1.74, 0, 8.32, 4.31],
            [d * 6.32, 7.29, 0, 6.31, 3.83],
            [d * 6.32, 10.83, 0, 3.68, 2.93],
            [d * 5.41, 11.05, 0, 0, 0],
          ],
          '#eb5062',
          4,
          () => bone,
          move,
          (v) => shape(times(v, size)),
          24,
          1.28,
        );
      }
      if (size > 0.3)
        oval(move(P(-7.46, 6.33, 3.14)), [1.74, 1.05, 1.24], '#ffabb0', -4, 0.79, 0, frame(0, 0, -0.41));
    }
    if (ham && p.prop > 0.34) {
      bone = 'Seed';
      const shift = lerp(arms[0].wrist, arms[1].wrist);
      const site = lerp(shift, r.seed, p.prop);
      const rot = frame(0.16, p.twist, 0.25 + 0.16 * p.chew);
      const u = sat((p.prop - 0.34) * 2.84) * (1 - p.puff * 0.34);
      const seed = add(site, P(0, -1.8 + 0.81 * p.chew, 0.23));
      oval(seed, [4.35 * u, 7.21 * u, 3.2 * u], '#734b33', 4, 1.48, 0, rot);
      oval(add(seed, rot(P(-0.6 * u, 0, 2.8 * u))), [1.94 * u, 6.8 * u, 1.9 * u], '#ffdfa0', -4, 0.59, 0, rot);
      oval(add(seed, rot(P(2 * u, 0, 2.01 * u))), [0.73 * u, 5.9 * u, 1.42 * u], '#d9af75', -4, 0.56, 0, rot);
    }
    if (panda && p.prop > 0.025) {
      bone = 'Bamboo';
      const handMid = lerp(arms[0].wrist, arms[1].wrist);
      const c = lerp(handMid, r.meal, p.prop);
      const axis = r.bambooDir,
        up = norm(cross(headSpin(Z), axis));
      const length = 30.5 - 1.25 * p.chew;
      const scale = sat(p.prop * 2.38);
      const cane = (x, y = 0, z = 0) =>
        add(c, times(add(add(times(axis, x), times(up, y)), times(headSpin(Z), z)), scale));
      const end = length - 0.4;
      const stick = 1.74 * scale;
      for (let i = -2; i < 2; i++) {
        const lo = max(-30, i * 15.8),
          hi = min(end, (i + 1) * 15.8);
        span(cane(lo), cane(hi), stick, stick, '#71a540', 4, 2.1, 0.55, headSpin(Z));
        orb(cane(lo), stick * 0.96, '#609335', 4, 0.7);
        span(cane(lo - 0.6), cane(lo + 1), stick * 1.14, stick * 1.14, '#b7d36a', 4, 0.68, 0.18, headSpin(Z));
      }
      orb(cane(end), stick * 0.95, '#80b645', 4, 1);
      span(
        cane(end - 5),
        cane(end + 3.2, 8.35, -1),
        2.15 * scale,
        0.74 * scale,
        '#579832',
        4,
        0.64,
        0.12,
        headSpin(Z),
      );
      span(
        cane(end - 1),
        cane(end + 11, 1.55, -1),
        2.24 * scale,
        0.8 * scale,
        '#85b745',
        4,
        0.64,
        0.19,
        headSpin(Z),
      );
      span(
        cane(end - 2),
        cane(end + 5.4, -4.4, 0.38),
        1.57 * scale,
        0.63 * scale,
        '#609d3b',
        4,
        0.45,
        0.12,
        headSpin(Z),
      );
    }
    if (p.snack > 0.025) {
      // A treat lands just in front of the paws, then travels to the actual
      // muzzle as the head dips. Family 4 leaves the feet on their platform.
      bone = 'Snack';
      const unit = p.snack;
      const approach = sat((p.clock - 0.37) / 0.62);
      const u = approach * approach * (3 - 2 * approach);
      const rim = duck ? 12 : capy || chick ? 8 : dog || pig ? 7 : 4;
      const lips = hh(0, pig ? -15 : bird ? -10 : -9, hz + rim + 3.1 * unit);
      const at = lerp(P(19, 6 + 13 * (1 - sat(p.clock * 4)), 38), lips, u);
      at.y += 6.2 * sin(Math.PI * u);
      const pt = (x, y, z = 0) => add(at, P(x * unit, y * unit, z * unit));
      const morsel = (x, y, z, w, h, d, col, angle = 0) =>
        oval(pt(x, y, z), [w * unit, h * unit, d * unit], col, 4, 0.35, 0, frame(0, 0, angle));
      if (panda || bun) {
        const skin = panda ? '#9ac63f' : '#ff8d2c';
        tube(pt(-4, -4), pt(2, 2), 1.2 * unit, 4.5 * unit, skin, 4, 0.25);
        morsel(5, 6, 0, 2, 4.1, 1.5, '#558f3b', -0.75);
        morsel(1, 6, 0, 1.6, 3.8, 1.5, '#a4cf46', 0.32);
        if (panda) morsel(0, -0.4, 2.5, 3.9, 0.79, 1, '#e5ef88', -0.69);
      } else if (ham) {
        morsel(0, 0, 0, 4.3, 6.5, 3.5, '#693d2e', -0.41);
        morsel(0, 0, 2.8, 1.13, 5.9, 1.5, '#fff1c0', -0.41);
      } else if (chick || duck) {
        for (const d of [-1, 0, 1])
          morsel(d * 4.1, d === 0 ? 1.2 : -1, 0, 2.1, 3.2, 2.6,
            chick ? '#ffdf89' : '#7dc846', -d * 0.58);
      } else if (dog || beaver) {
        morsel(0, 0, 0, 7, 3.9, 3.1, dog ? '#eeb25d' : '#aa623f', 0.16);
        for (const d of dirs) {
          if (dog) {
            for (const j of dirs) morsel(d * 6, d + j * 2.2, 0, 2.5, 2.7, 2.6, '#eeb25d');
          } else morsel(d * 5, d, 1.3, 1.6, 3.4, 2.3, '#ffd594', 0.16);
        }
      } else {
        morsel(0, 0, 0, 6.4, 5.7, 5.8, capy ? '#ff9526' : '#e4464c');
        morsel(2.1, 5.9, 0.3, 4, 1.7, 2.2, '#67ae49', 0.48);
        morsel(-2.9, 2.2, 4.5, 0.94, 1.8, 0.79, '#ffdfac', -0.63);
      }
    }
    if (outfit && [outfit.head, outfit.face, outfit.neck].some((item) => item && item !== 'none')) {
      bone = 'Head';
      // Front support of the neutral eyeball, including its yaw and roll.
      // Keep frames steady during blinks, squints and eye-only glances.
      const eyeZ = eyeCenterZ + 0.4 + hypot(rad * cos(0.05) * sin(0.34),
        rad * (capy ? 0.8 : 1.14) * sin(0.05) * sin(0.34), 2.51 * cos(0.34));
      // Trace the lower jaw surface from the centre of the skull toward
      // the sternum. Head size and squash are already in the basis vectors.
      const sternum = add(lerp(chest, t, 0.52), P(0, -bodyH * 0.46, 0));
      const up = norm(sub(head, sternum));
      const component = (v) => dot(up, v) / dot(v, v);
      const axis = P(component(headSpin(X)), component(headSpin(Y)), component(headSpin(Z)));
      let lo = 0, hi = max(hx, hy, hz) * 1.65;
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2, q = times(axis, -mid);
        const row = skullSection(q.y);
        if (row && ((q.x - row[0]) / row[3]) ** 2 + ((q.z - row[2]) / row[4]) ** 2 < 1) lo = mid;
        else hi = mid;
      }
      const neckTop = add(head, times(up, -lo));
      const neckBase = add(neckTop, times(up, -max(3, dot(sub(neckTop, sternum), up))));
      PawAccessories.emit(r, p, outfit, {
        oval, orb, span, tube, surfaceOf, ring, spline, skinZ, profile, skullSection,
        eyeX: dEye, eyeY, eyeZ, headLocal: [hx, hy, hz], neckBase, neckTop, chestRings, headRings,
      });
    }
  }
  window.PawSculpt = { sculpt };
})();
