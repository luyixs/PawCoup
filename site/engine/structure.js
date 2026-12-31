// Pose-space joint targets and camera basis. Lengths are in Blender guide units.
(() => {
  'use strict';
  const { P, dirs, X, Y, Z, norm, len, frame, add, sub, times, dot, cross, lerp, mix, sat } = PawMath;
  const { sin, cos, PI, max, min, abs } = Math;
  const { ELEVATION } = PawRig,
    ce = cos(ELEVATION),
    se = sin(ELEVATION);
  // Correct the length of the animated centreline without stretching the
  // tip. If a link meets the floor its remaining travel goes into the sweep.
  function settleTail(chain, rest, floor, amount) {
    let total = 0;
    for (let i = 1; i < chain.length; ++i) total += len(sub(chain[i], chain[i - 1]));
    const ratio = mix(1, rest / max(total, 1e-6), amount);
    let original = chain[0];
    for (let i = 1; i < chain.length; ++i) {
      const base = chain[i - 1],
        d = times(sub(chain[i], original), ratio);
      original = chain[i];
      let delta = base.y + d.y - floor;
      // Soft contact fades out above the floor and while curled.
      const drop = delta < 0.9 ? (delta <= -0.9 ? -delta : (0.9 - delta) ** 2 / 3.6) * amount : 0;
      const dy = min(len(d), d.y + drop);
      const xz = d.x * d.x + d.z * d.z;
      const width = xz > 1e-7 ? Math.sqrt(max(0, 1 + (d.y * d.y - dy * dy) / xz)) : 1;
      chain[i] = P(base.x + d.x * width, base.y + dy, base.z + d.z * width);
    }
  }
  // Aim in the animal's frame. The outside elbow clears the rib cage
  // before the forearm turns in. Wings have a separate final phalanx.
  function strike(p, a, dir, shoulder, elbow, wrist, tip) {
    const weight = sat(p.aimReach);
    if (!weight || !(dir < 0 ? p.liftL : p.liftR)) return;
    const up = sat((dir < 0 ? p.liftL : p.liftR) * 1.18);
    const hand = tip ? 5.6 : a.paw[0];
    const reach = tip ? a.body[0] * 1.04 : a.step[0] * 0.72 + hand;
    shoulder.z += 3.7 * weight;
    shoulder.y += (1.5 * up - 2.3) * weight;
    const side = max(hand * 1.03, dir * shoulder.x - reach * 0.39 + dir * 9 * p.aimX);
    const goal = P(
      dir * side,
      max(hand, shoulder.y - reach * (0.68 - 0.44 * up) - 3 * p.aimY),
      shoulder.z + reach * (0.77 + 0.21 * p.aimY - 0.15 * up),
    );
    const vector = sub(goal, shoulder);
    const end = add(shoulder, times(vector, min(1, reach / max(1, len(vector)))));
    const bend = lerp(shoulder, end, 0.52);
    bend.x += dir * (3.6 + 2 * up);
    bend.y += up * 2.3;
    Object.assign(elbow, lerp(elbow, bend, weight));
    Object.assign(wrist, lerp(wrist, end, weight));
    if (tip) {
      const feather = norm(P(dir * 0.12 + 0.35 * p.aimX, -0.46 + up * 0.62, 1));
      Object.assign(tip, lerp(tip, add(end, times(feather, 7.8)), weight));
    }
  }
  function solve(p, id) {
    const a = PawRig.effective(id),
      [bx, by, bz] = a.body,
      [hx, hy, hz] = a.head,
      [hips, stride] = a.step;
    const panda = id === 'panda',
      red = id === 'redpanda',
      beaver = id === 'beaver',
      bun = id === 'rabbit',
      ham = id === 'hamster',
      dog = id === 'teddy',
      pig = id === 'pig',
      duck = id === 'duck',
      chick = id === 'chick',
      capy = id === 'capybara',
      bird = duck || chick;
    const curl = p.curl,
      R = a.rollRadius;
    const yaw = p.root.yaw,
      cp = cos(p.root.pitch),
      sp = sin(p.root.pitch),
      cs = cos(yaw),
      sn = sin(yaw),
      cr = cos(p.root.roll),
      sr = sin(p.root.roll);
    const s = p.sit,
      sleep = p.fold,
      g = p.phase,
      k = p.gait,
      fast = p.fast,
      stand = p.rise;
    // During stance the weight goes over the planted hind foot. The
    // shoulders counter-rotate, so it is the rump that swings, not the face.
    const haunch = panda || pig || ham ? (1 - s) * (1 - sleep) * (1 - curl) : 0;
    const transfer = -cos(g - (panda ? 0.29 : pig ? 0.19 : 0.39));
    const strideWeight = k * haunch * (1 - 0.56 * fast);
    const swing = (panda ? 5.65 : pig ? 6.24 : 4.35) * strideWeight * transfer;
    const tilt = (pig ? 0.147 : panda ? 0.127 : 0.092) * strideWeight * sin(g - 0.49);
    const swivel = strideWeight * sin(g - 0.25) * (ham ? 0.125 : 0.179);
    const shift = (duck ? 4.05 : chick ? 2.18 : bun ? 0.27 : 1.32) * k * sin(g) * (1 - haunch) + p.slide;
    const up = hips + (by * 0.97 - hips) * s + stand * 12;
    const y = mix(up, by * 0.69, sleep) + p.bob - (chick ? 2.4 * p.peck : 0);
    const t = P(shift, y, -3.5 * s - sleep * 3);
    const pelvis = P(
      shift * 0.68,
      y + mix(-0.6, -4.8, s) + 1.35 * k * sin(g),
      mix(-0.39 * bz, -5.2, s) - 5 * sleep,
    );
    const chest = P(
      shift * 1.06,
      y + mix(2, 13.4, s) - 15.5 * p.bow - 1.2 * k * sin(g),
      mix(0.45 * bz, 0.8, s) + p.bow * 5 + sleep * 3,
    );
    if (haunch) {
      t.x += swing * 0.48;
      pelvis.x += swing;
      pelvis.z -= (ham ? 2.66 : 4.34) * haunch;
      pelvis.y += haunch * (1.08 - 1.35 * k * sin(g)) - 0.88 * strideWeight * cos(2 * g - 0.61);
      chest.y += haunch * (1.2 * k * sin(g) - 1.68);
      chest.x -= swing * 0.303;
    }
    if (red) {
      t.y += 6.6 * stand;
      pelvis.y = mix(pelvis.y, 28.21 + p.bob * 0.38, stand);
      chest.y = mix(chest.y, 57.96 + p.bob, stand);
      pelvis.z = mix(pelvis.z, -2.3, stand);
      chest.z = mix(chest.z, 0, stand);
    }
    if (bird) {
      pelvis.z = -4;
      chest.z = 5;
      chest.y = y + 6 - 9 * p.peck;
      pelvis.y = y - 0.4;
    }
    const upright = bird ? 0.77 + (1 - p.gait) * 0.12 : s;
    const bodyH = by * (1 - 0.16 * sleep + 0.05 * s),
      bodyL = bz * (1 - 0.29 * upright);
    const headRest = bird ? hips + by + hy * 0.62 : hips + by * 0.49 + hy * 0.44;
    const towards = bird ? (duck ? 10 : 5) : bz * 0.83;
    let head = P(
      shift * 1.08 + sin(p.twist) * 3,
      mix(headRest, by + hy + (ham ? 6.5 : bun ? 14 : 12.4), s) + stand * 17.3 + p.nod + p.bob,
      mix(towards, panda ? 4.1 : 7.1, s) + p.bow * 9 + 8 * sleep,
    );
    head.y = mix(head.y, hy * 0.87 + p.bob, sleep) - p.bow * 20;
    if (red) {
      head.y = mix(head.y, 77.13 + p.bob + p.nod, stand);
      head.z = mix(head.z, 5.6, stand);
    }
    if (chick) {
      head.y = mix(head.y, 25.54, p.peck);
      head.z += 21 * p.peck + 3 * p.alert;
    }
    if (pig) {
      head.y += 2.12 * p.grump - 18 * p.peck;
      head.z += 6 * p.peck;
    }
    if (bun) {
      head.y += 1.37 * stand;
      head.z -= 0.88 * stand;
      t.y += 3.36 * p.clasp;
    }
    if (ham) {
      head.y -= 1.9 * s;
      head.z -= 1.7 * s;
    }
    if (dog) {
      head.y += p.bow * 3.4;
      head.z += p.bow * 3.2;
    }
    if (bird && sleep > 0) {
      head.z += 5 * sleep;
      head.y += 3 * sleep;
    }
    if (beaver || dog || red) {
      const level = (1 - s) * (1 - sleep) * (1 - p.bow) * (1 - stand) * (1 - p.leap);
      head.y -= (dog ? 2.31 : beaver ? 3.54 : 1.13) * level;
      head.z += (dog ? 1.25 : 0.66) * level;
    }
    if (haunch) {
      head.y -= haunch * (ham ? 4.67 : pig ? 4.02 : 3.77);
      head.x -= swing * 0.222;
      head.z += haunch * (ham ? 0.39 : pig ? 1.06 : 0.66);
    }
    // Tuck the chin against the chest before the back comes into contact.
    if (curl) {
      head = lerp(head, P(0, R * (bird ? 1.06 : 0.972), R * (bird ? 0.323 : 0.36)), curl);
      pelvis.y = mix(pelvis.y, R * 0.85, curl);
      pelvis.z = mix(pelvis.z, R * -0.46, curl);
      chest.y = mix(chest.y, R * 1.32, curl);
      chest.z = mix(chest.z, R * 0.125, curl);
    }
    const headPitch = mix(
      0.195 -
        (dog || beaver || red ? 0.097 * (1 - s) * (1 - sleep) * (1 - p.bow) : 0) +
        0.04 * s -
        0.09 * sleep -
        0.1 * p.bow -
        (pig ? 0.59 : 0.95) * p.peck +
        p.lean -
        haunch * (ham ? 0.104 : pig ? 0.144 : 0.089),
      bird ? -0.81 : -0.719,
      curl,
    );
    const headYaw = yaw + p.twist;
    const orientation = frame(headPitch, p.twist, p.tilt);
    const wide = 1 + 0.103 * p.squash,
      tall = 1 - 0.129 * p.squash;
    const headDepth = 1 + 0.029 * p.squash - curl * (bird ? 0.171 : dog || pig ? 0.103 : 0.055);
    // Keep head landmarks in the sculpt's local units. Apply size once to points and basis vectors.
    const headSize = a.headSize || 1;
    const headSpin = (q) => orientation(P(q.x * wide * headSize, q.y * tall * headSize, q.z * headDepth * headSize));
    const onHead = (q) => add(head, headSpin(q));
    function rotate(pt) {
      // Pitch around the animal's own left-right axis, *before* yaw.
      const y = cp * pt.y - sp * pt.z,
        forward = sp * pt.y + cp * pt.z;
      const x = cs * pt.x + sn * forward,
        z = cs * forward - sn * pt.x;
      const rx = x * cr - y * sr,
        ry = x * sr + y * cr;
      return P(rx, -ce * ry + se * z, ce * z + se * ry);
    }
    const pivot = mix(31, R, curl);
    const offset = rotate(P(0, -pivot, 0));
    offset.y -= ce * (pivot + p.root.y) + PawRig.FLOOR_INSET;
    offset.z += se * (pivot + p.root.y);
    function view(pt) {
      const r = add(offset, rotate(pt));
      r.depth = r.z;
      return r;
    }
    const feet = [],
      arms = [],
      ears = [],
      tail = [];
    const seed = onHead(P(0, -12.18 + p.chew * 1.72 - 6.57 * p.offer, hz + 2.71 + 6.88 * p.offer));
    const gift = P(
      shift + 0.73 * sin(p.clock * 2.1),
      y + 3.91 + 8.65 * p.gift + 1.81 * p.joy,
      17.27 + 13.31 * p.gift,
    );
    const phoneSpin = frame(-0.267 + 0.113 * p.swipe, 0.074, -0.125 + 0.091 * p.swipe);
    // Let the wings close before the phone clears the belly. The inverse
    // timing on put-away keeps the prop in contact through both transitions.
    const phone = (q) =>
      add(
        P(shift + 1.14 - 0.67 * p.swipe, 16.9 + 11.22 * p.phone + 1.55 * p.swipe, 11.5 + 24.4 * p.phone ** 3),
        phoneSpin(times(q, p.phone)),
      );
    const bambooDir = norm(headSpin(P(1, 0.295 + 0.042 * cos(p.clock * 2), 0.018)));
    const meal = onHead(P(1.2 * sin(p.clock * 2), -13.31 + p.chew * 3.21, hz + 4.08));
    for (const dir of dirs) {
      const phase = g + (dir > 0 ? 0 : PI);
      let half = sin(phase),
        raise = max(0, cos(phase)),
        front = -half,
        raiseF = max(0, -cos(phase));
      if (bun) {
        const landing = g - 0.58 + dir * 0.063;
        half = sin(g + 0.54);
        raise = max(0, cos(g + 0.54));
        front = sin(landing);
        raiseF = max(0, cos(landing));
      } else if (fast && !bird) {
        const lead = g + dir * 0.46;
        half = mix(half, sin(lead), fast);
        raise = mix(raise, max(0, cos(lead)), fast);
        front = mix(front, sin(lead - 2.25), fast);
        raiseF = mix(raiseF, max(0, cos(lead - 2.25)), fast);
      }
      const lift = raise * k;
      const motion = stride * (1 + fast * 0.41) * k * (1 - haunch * (ham ? 0.116 : panda ? 0.21 : 0.157));
      const hip = P(pelvis.x + dir * bx * (0.49 + 0.09 * (1 - s)), pelvis.y - 1.35, bird ? -1 : pelvis.z);
      const floor = bird ? 1.9 : ham ? 3.3 : bun ? 5.1 : red ? 5.4 : dog ? 5.45 : pig ? 5.4 : beaver ? 5.45 : 6.9;
      const restSpread = bx * (bird ? 0.47 : 0.628);
      const seatWidth = panda ? 24.3 : ham ? 14 : beaver ? 16 : pig ? 15.9 : bx * 0.8;
      const width = bird ? restSpread : mix(mix(restSpread, seatWidth, s), bx * (bun ? 0.651 : 0.48), stand);
      const foot = P(
        dir * (width + (bun ? 1.34 * p.clasp : 0) + sleep * 1.8) + (bird ? shift * 0.35 : 0),
        floor +
          (bird ? 0 : (ham ? 0.4 : bun ? 1.25 : 3.9) * s * (1 - stand)) +
          lift * (bird ? 8.5 : bun ? 8 : 6.2) -
          (bird ? 0.06 : 2) * sleep,
        (bird ? 1 : mix(mix(-0.49 * bz, panda ? 18 : 16, s), 2, stand)) + half * motion - 9 * sleep,
      );
      if (red || dog || beaver) {
        // A low, slightly wider stance keeps the toes visible against the belly.
        foot.z -= (1 - s) * (1 - sleep) * (red ? 1.7 : 2.61);
        if (beaver) foot.x += dir * 1.79 * (1 - s) * (1 - sleep);
      }
      if (haunch) {
        hip.x += dir * haunch * (ham ? 3.11 : 1.76);
        hip.y += dir * bx * 0.65 * tilt;
        hip.z += dir * bx * 0.63 * swivel;
        foot.z -= haunch * (ham ? 3.91 : 3.06);
        foot.x += dir * haunch * (ham ? 4.32 : 1.47);
        foot.y += haunch * ((panda ? 1.51 : pig ? 0.53 : 0.29) - 1.08 * lift);
      }
      if (duck && p.send && dir < 0) {
        foot.x -= 6.38 * p.send;
        foot.y += 11.32 * p.send;
        foot.z -= 7.92 * p.send;
      }
      if (chick && p.tuck) {
        foot.x += dir * 5.33 * p.tuck;
        foot.y += p.tuck * (3.6 + dir * 1.65);
        foot.z += p.tuck * (6.81 + dir * 4.71);
      }
      if (dog && p.leap) {
        foot.x += dir * 4.35 * p.leap;
        foot.z -= 6.56 * p.leap;
        foot.y += p.leap * (2.36 + dir * 2.17);
      }
      if (pig && p.stamp) {
        const step = max(0, dir * p.stamp);
        foot.y += step * 11.54;
        foot.z += step * 7.32;
        foot.x += dir * step * 2.47;
      }
      if (ham) {
        foot.z -= 10.8 * s;
        foot.y -= 0.5 * s;
        foot.x *= 0.85;
        hip.x *= 0.88;
      }
      const knee = lerp(hip, foot, 0.56);
      knee.x += dir * ((bird ? 0 : 2.8) + s * (1 - stand) * 2.4);
      knee.y += (bird ? 1 : 3.1) + s * 1.6;
      knee.z += (bird ? -2.2 : 5.4) + lift * (bird ? -3 : 4) - stand * 3.5;
      if (red) {
        const anchor = 12.74 + dir * 0.36;
        foot.x = mix(foot.x, dir * anchor, stand);
        foot.y = mix(foot.y, 6.36, stand);
        foot.z = mix(foot.z, 2.8 + dir * 0.82, stand);
        knee.x = mix(knee.x, shift * 0.33 + dir * 11.72, stand);
        knee.y = mix(knee.y, 16.7, stand);
        knee.z = mix(knee.z, 0.1, stand);
        hip.x = mix(hip.x, shift * 0.82 + dir * 11.8, stand);
        hip.z = mix(hip.z, -2.26, stand);
      }
      if (bun) {
        // A seated rabbit rests on its broad haunches. Keep the pelvis
        // above the hock, so the hip-to-heel loft never doubles back.
        hip.y += 9.17 * p.clasp;
        hip.z += 2.1 * p.clasp;
        hip.x += dir * 1.12 * p.clasp;
        knee.y += 1.63 * p.clasp;
        knee.z -= 2.46 * p.clasp;
        knee.x += dir * 0.71 * p.clasp;
        const h = p.high;
        hip.x = mix(hip.x, shift * 0.6 + dir * 9.4, h);
        foot.x = mix(foot.x, dir * 13.08, h);
        foot.y = mix(foot.y, 4.66, h);
        knee.x = mix(knee.x, shift * 0.45 + dir * 11.71, h);
        knee.z = mix(knee.z, 3.23, h);
        knee.y = mix(knee.y, 15.78 + p.bob, h);
      }
      if (ham) knee.z -= 3.9 * s;
      feet.push({ dir, hip, knee, foot, lift, half });
      const shoulder = P(chest.x + dir * bx * 0.655, chest.y + 1.5, chest.z + 1);
      shoulder.z -= dir * swivel * 9.7;
      shoulder.y -= dir * tilt * 8.54;
      const lifted = dir === -1 ? p.liftL : p.liftR;
      if (bird) {
        const spread = sat(0.023 * k + 0.99 * lifted + p.flap + 0.56 * p.reach);
        const length = duck ? 1 : 0.83;
        const angle = spread * 1.68 - 0.71,
          outer = angle - 0.5 + 0.14 * sin(g - 0.64) * k;
        shoulder.y = y + 6.4;
        shoulder.z = 3;
        shoulder.x = shift + dir * (bx * 0.72);
        const elbow = P(
          shift + dir * (bx * 0.92 + length * (5.83 * spread + 3.4 * sin(PI * spread))),
          y + 1.81 + 8.6 * spread,
          -0.9 + lifted * 10 + spread * 3,
        );
        const wrist = add(
          elbow,
          P(
            dir * length * (13.64 * cos(outer) - 5.68 * (1 - spread)),
            length * (11.57 * sin(outer) + 4.3 * (1 - spread)),
            length * (-11.2 + 14 * spread + lifted * 7),
          ),
        );
        const tip = add(
          wrist,
          P(
            dir * length * (6.91 * cos(angle) - 6.19 * (1 - spread)),
            length * 7.92 * sin(angle),
            length * (-6.2 + spread * 8.55 + lifted * 2.8),
          ),
        );
        if (duck && p.kiss && dir > 0) {
          const k = p.kiss,
            away = p.send;
          const mouth = onHead(P(3.21, -13.63, 33.81));
          const out = P(shift + 38.32, y + 18.36, 18.63);
          const aim = lerp(mouth, out, away);
          const grip = lerp(P(shift + 16.31, head.y - 14.39, 33.74), P(shift + 29.6, y + 11.8, 15.02), away);
          arms.push({
            dir,
            shoulder,
            elbow: lerp(elbow, P(shift + 22.14, y + 3.84, 14.21), k),
            wrist: lerp(wrist, grip, k),
            tip: lerp(tip, aim, k),
            wing: mix(spread, 0.82, k),
            raise: lifted,
          });
          continue;
        }
        if (duck && p.phone) {
          const reach = sat(1.89 * p.phone),
            turn = dir > 0 ? p.swipe : 0;
          const aim = phone(P(dir * (7.31 - 2.63 * turn), -2.4 + dir * 1.96 + 7.87 * turn, 1.14 - 5 * turn));
          const grip = phone(P(12.21 * dir, -1.52 + dir * 2.37 + 4.88 * turn, -4));
          const bend = P(shift + dir * 21.72, y + 2.2 + turn * 3.64, 17.22);
          const toward = sin(reach * PI);
          bend.x += dir * 3.4 * toward;
          grip.x += dir * 4 * toward;
          aim.x += dir * 2 * toward;
          arms.push({
            dir,
            shoulder,
            elbow: lerp(elbow, bend, reach),
            wrist: lerp(wrist, grip, reach),
            tip: lerp(tip, aim, reach),
            wing: mix(spread, 0.95, reach),
            raise: lifted,
          });
          continue;
        }
        strike(p, a, dir, shoulder, elbow, wrist, tip);
        arms.push({ dir, shoulder, elbow, wrist, tip, wing: spread, raise: lifted });
        continue;
      }
      const waving = lifted * (1.08 - 0.07 * s);
      let wrist = P(
        dir * (bx * 0.62 + (hx * 0.69 + 3.6) * waving - 2.4 * p.reach),
        a.paw[1] * 0.85 + raiseF * k * 6 + waving * (hips + 11) + p.reach * 9,
        bz * 0.72 + front * motion + waving * (hz * 0.86) + p.reach * 24 + sleep * 14 + p.bow * (dog ? 29.2 : 10),
      );
      if (haunch) {
        wrist.y += haunch * ((panda ? 0.81 : pig ? 1.59 : 0.44) - 0.97 * raiseF * k);
        wrist.z += haunch * (ham ? 0.74 : -1.02);
      }
      // Stretch along the floor first. Lift and extend when the chin clears both paws.
      const tucked = sleep * p.reach;
      wrist.x += dir * 8.91 * tucked;
      wrist.y -= 8.37 * tucked;
      wrist.z -= 19.82 * tucked;
      if (dog) {
        wrist.x += dir * p.bow * 2.5;
        wrist.y += 2.05 * (1 - sleep) * (1 - waving * 0.83);
      }
      shoulder.y += lifted * 5.6;
      shoulder.x += dir * lifted * 2.4;
      shoulder.z += lifted * 5;
      const relax = P(
        dir * (ham ? 6.72 : beaver ? 6.9 : bun ? 8.8 : bx * 0.72),
        ham ? 24.3 : beaver ? 26.6 : bun ? 22 : 16,
        (ham ? 21.8 : beaver ? 20 : 18.5) + 4 * lifted,
      );
      relax.y += lifted * 26;
      relax.z += lifted * 9 + p.reach * 15;
      wrist = lerp(wrist, relax, s);
      if (panda) {
        const grip = add(meal, times(bambooDir, dir * (13.48 + (dir === 1 ? 1.32 * sin(p.clock * 2) : 0))));
        grip.z += 4.36;
        grip.y -= 4.98 - dir * 0.62;
        shoulder.x += dir * 3.46 * p.prop;
        shoulder.z += 5.34 * p.prop;
        shoulder.y += 2.68 * p.prop;
        wrist = lerp(wrist, grip, p.prop);
      }
      if (panda && p.invite) {
        const h = p.invite;
        shoulder.x += dir * 4.39 * h;
        shoulder.y += 5.12 * h;
        shoulder.z += 4.81 * h;
        wrist = lerp(wrist, P(shift + dir * 34.18, head.y - 2.32 + dir * 3.61, 20.36), h);
        wrist.x += dir * 6.31 * sin(h * PI);
      }
      if (panda && p.clasp) {
        const cover = dir === 1 ? p.startle : 0;
        const rub = P(
          shift + dir * (9.8 - 1.14 * p.belly),
          y + 3.8 + 4.21 * p.belly + dir * 1.92,
          23.52 + p.belly * 5.17,
        );
        wrist = lerp(wrist, lerp(rub, onHead(P(6.1, -15.9, 27.7)), cover * 0.84), p.clasp);
      }
      if (red) {
        const quiver = sin(p.clock * 2.8 + dir * 0.51);
        // The wrist describes a short outward arc past the cheeks as the chest rises.
        const excursion = sin(PI * p.high);
        shoulder.x = mix(shoulder.x, shift + dir * 16.52, p.high);
        shoulder.y = mix(shoulder.y, 57.72 + p.bob, p.high);
        shoulder.z = mix(shoulder.z, 1.94, p.high);
        const wave = P(
          shift + dir * (33.74 + 0.54 * quiver),
          77.86 + p.bob + quiver * 0.91,
          10.33 + 1.31 * quiver,
        );
        wrist = lerp(wrist, wave, p.high);
        wrist.x += dir * 6.83 * excursion;
        wrist.y += excursion * (3.4 + 1.56 * dir);
        wrist.z += excursion * 4.61;
        if (p.clasp) {
          const close = onHead(P(dir * 6.79, -22.19 + dir * 1.42, 19.67));
          shoulder.y += 3.1 * p.clasp;
          shoulder.z += 4.7 * p.clasp;
          wrist = lerp(wrist, close, p.clasp);
        }
        if (p.highFive) {
          const h = p.highFive;
          if (dir === 1) {
            shoulder.x -= h * 2.2;
            shoulder.y += h * 6.71;
            shoulder.z += h * 3.39;
            const wave = P(shift + 31.93 + 3.39 * sin(3.62 * p.clock), head.y + 3.93 + 3.63 * p.joy, 17.76);
            wrist = lerp(wrist, wave, h);
            wrist.x += 6.93 * sin(PI * h);
          } else {
            wrist = lerp(wrist, onHead(P(-8.7, -21.31, 21.76)), h);
          }
        }
        const reach = sub(wrist, shoulder);
        const limit = 28.8;
        if (len(reach) > limit) wrist = add(shoulder, times(norm(reach), limit));
      }
      if (beaver) {
        const u = p.clock * 3.4 + dir * 1.1;
        const low = P(shift + dir * (8.4 + 2.5 * sin(u)), y + 1.65 + cos(u) * 4.1, 21.1);
        const high = onHead(P(dir * (12.7 + sin(u) * 2.3), -5.5 + cos(u) * 3.8, hz + 2.84));
        wrist = lerp(wrist, lerp(low, high, p.wash), p.prop);
        if (p.gift) {
          wrist = lerp(wrist, add(gift, P(dir * 10.74, -4.68 + dir * 0.69, 3.5)), p.gift);
          shoulder.z += 3.5 * p.gift;
        }
        const conceal = dir < 0 ? p.hideL : p.hideR;
        if (conceal) {
          const palm = onHead(P(dir * 11.27, -3.78 + dir * 0.83, hz + 4.34));
          wrist = lerp(wrist, palm, conceal);
          wrist.z += 6.48 * sin(PI * conceal);
          shoulder.z += conceal * 4.2;
          shoulder.y += 3.2 * conceal;
        }
      }
      if (bun) {
        shoulder.y = mix(shoulder.y, 40.9 + p.bob, p.high);
        shoulder.x = mix(shoulder.x, shift + dir * 11.44, p.high);
        wrist = lerp(wrist, P(shift + dir * 29.12, head.y - 16.98 + dir * 2.15, head.z + 8.41), p.high);
        if (p.clasp) wrist = lerp(wrist, onHead(P(dir * 5.46, -22.68 + dir * 0.93, 17.78)), p.clasp);
      }
      if (ham) {
        wrist = lerp(wrist, add(seed, P(dir * 4.46, -3.2, 2.3)), p.prop);
        shoulder.x *= 0.86;
        if (p.clasp)
          wrist = lerp(wrist, onHead(P(dir * (4.11 + 0.38 * p.hesitate), -17.72 + dir * 0.94, 15.37)), p.clasp);
      }
      if (pig)
        wrist = lerp(wrist, P(shift - dir * 8.86, y + 6.75 + dir * 3.68, bodyL + 4.72 + dir * 1.9), p.prop);
      if (dog && p.leap) {
        const leap = p.leap;
        shoulder.y += 6.3 * leap;
        shoulder.z += 7.9 * leap;
        wrist = lerp(wrist, P(shift + dir * 23.82, head.y - 12.02 + dir * 3.66, head.z + 15.81), leap);
      }
      if (pig && p.coy) {
        const h = p.coy;
        wrist = lerp(wrist, onHead(P(dir * 17.86, -13.66, 19.77)), h);
        wrist.z += 4.55 * sin(PI * h);
        shoulder.z += 8 * h;
        shoulder.y += 1.68 * h;
      }
      if (capy && p.coy) {
        wrist = lerp(wrist, onHead(P(dir * 16.68, -13.52, 18.7)), p.coy);
        wrist.z += 3.9 * sin(PI * p.coy);
        shoulder.y += 2.6 * p.coy;
      }
      const elbow = lerp(shoulder, wrist, 0.51);
      const bending = s * (1 - p.high);
      elbow.x +=
        dir * (1.2 + lifted * 5 + bending * (ham ? 3.9 : pig ? 13.2 : 6.1) + 2.9 * p.high + 1.2 * p.prop);
      elbow.y -= 0.8 + (panda ? 3.9 : ham ? 8.95 : 1.65) * p.prop + 3.1 * p.high;
      if (panda) {
        elbow.x += dir * 1.3 * p.prop;
        elbow.y -= 1.82 * p.prop;
        elbow.y -= p.invite * 2.1;
        elbow.x += dir * 3.5 * p.invite;
      }
      if (ham) {
        shoulder.y -= s * 3.1;
        shoulder.z += 3.3 * s;
        elbow.x = dir * mix(abs(elbow.x), 13.42, s);
        elbow.y += s * 1.97;
        elbow.z -= s * 2.1;
      }
      if (bun) {
        elbow.x = mix(elbow.x, shift + dir * 23.67, p.high);
        elbow.y = mix(elbow.y, 42.91 + dir * 1.68 + p.bob, p.high);
        elbow.z = mix(elbow.z, 13.19, p.high);
      }
      if (red) {
        elbow.x = mix(elbow.x, shift + dir * 26.08, p.high) + dir * 3.26 * sin(PI * p.high);
        elbow.y = mix(elbow.y, 68.42 + p.bob, p.high);
        elbow.z = mix(elbow.z, 6.64, p.high);
      }
      if (beaver) {
        const sh = dir < 0 ? p.hideL : p.hideR;
        elbow.z += 9.16 * sh;
        elbow.y -= 5.61 * sh;
        elbow.x += dir * 1.31 * sh;
      }
      if (red && p.highFive) {
        elbow.z += 6.31 * p.highFive;
        elbow.y -= dir > 0 ? 2.64 * p.highFive : 4.61 * p.highFive;
      }
      if (beaver && p.gift) {
        elbow.z += p.gift * 6.84;
        elbow.y -= p.gift * 4.31;
      }
      if (pig && p.coy) {
        elbow.x -= dir * 6.4 * p.coy;
        elbow.y -= 4.85 * p.coy;
        elbow.z += 8.47 * p.coy;
      }
      if (p.clasp) {
        elbow.z += 4.16 * p.clasp;
        elbow.y -= 3.21 * p.clasp;
      }
      if (dog) {
        elbow.y -= 3.2 * p.bow;
        elbow.z += 4 * p.bow;
      }
      elbow.z += -3.2 + 5.1 * bending + (panda ? 7.8 : 4) * p.prop;
      strike(p, a, dir, shoulder, elbow, wrist);
      arms.push({ dir, shoulder, elbow, wrist, raise: lifted });
    }
    for (const dir of dirs) {
      if (bird) break;
      let out = 0.5,
        length = 6.1;
      if (capy) {
        length = 5.47;
        out = 0.28 + 0.23 * sin(p.clock * 2 + dir);
      }
      if (bun) {
        length = 37.91;
        out = 0.147 + dir * 0.072 + 0.129 * (1 - p.alert);
      }
      if (red) {
        length = 9.96;
        out = 0.238;
      }
      if (dog) {
        length = 21.4;
        out = 2.83;
      }
      if (pig) {
        length = 18.5;
        out = 1.47 + dir * 0.064;
      }
      const turn = dir * p.listen;
      const a1 =
        out +
        p.ear * (dir === 1 ? 1 : -0.54) * (dog ? 0.53 : 1) +
        sin(g + dir * 0.7) * k * 0.13 +
        turn * (turn > 0 ? 0.29 : 0.074);
      const a2 =
        a1 + (bun ? 0.16 * sin(p.clock * 2 + dir) + k * 0.24 * sin(g - 1) + turn * 0.18 : pig ? 1.1 : 0.29);
      const back = bun
        ? min(1.14, k * (0.5 + 0.43 * fast + 0.154 * sin(g - 0.91) + dir * 0.054) + sleep * (0.97 + dir * 0.066))
        : dog
          ? -0.04 + 0.24 * k + sin(g) * k * 0.16 - 0.19 * p.bow
          : pig
            ? -0.56
            : 0;
      const base = P(dir * a.ear[0], a.ear[1], a.ear[2]);
      const link = (q, u, l, b) =>
        P(q.x + dir * l * sin(u) * cos(b), q.y + l * cos(u) * cos(b), q.z - l * sin(b));
      let mid = link(base, a1, length * 0.51, back),
        tip = link(mid, a2, length * 0.49, back * 1.18);
      if (bun) {
        if (p.loveEars) {
          const h = p.loveEars;
          base.x -= dir * 4.88 * h;
          mid = lerp(mid, P(dir * 19.88, 37.19, 1.42), h);
          tip = lerp(tip, P(dir * 1.74, 34.05, 2.22), h);
        }
        const cover = dir < 0 ? p.earL : p.earR;
        if (cover > 0) {
          // The middle of the blade leads. The tip travels around the forehead,
          // keeping the whole ear outside the ceramic cheek during the sweep.
          const arc = sin(PI * cover);
          mid = lerp(mid, P(dir * 12.36, 21.93, 16.27), cover);
          mid.y += 3.86 * arc;
          mid.z += 2.53 * arc;
          tip = lerp(tip, P(dir * 10.24, -12.38 + dir * 0.85, 23.94), cover);
          tip.y += 7.21 * arc;
          tip.z += 17.22 * arc;
          tip.x += dir * 3.16 * arc;
        }
      }
      if (dog) {
        const perk = max(0, turn);
        mid.y += 6.51 * perk;
        mid.x += dir * 4.85 * perk;
        tip.y += 13.74 * perk;
        tip.x += dir * 10 * perk;
      }
      if (curl) {
        // Rabbit blades sweep back from the roots. Tips curl over the
        // shoulder before the crown reaches the floor.
        if (bun) {
          const delay = curl * (1 - curl);
          mid = lerp(mid, P(dir * 16.03, 21.78, -13.38), curl + 0.28 * delay);
          tip = lerp(tip, P(dir * 17.95, 2.32 + 0.58 * dir, -33.64), curl - 0.17 * delay);
        } else if (dog) {
          mid = lerp(mid, P(dir * 22.15, 1.85, -1.77), curl);
          tip = lerp(tip, P(dir * 21.89, -6.6, -7.96), curl);
        } else if (pig) {
          mid = lerp(mid, P(dir * 19.77, 11.32, 1.21), curl);
          tip = lerp(tip, P(dir * 21.41, 4.24, 6.36), curl);
        } else {
          mid.y -= 2.97 * curl;
          mid.z -= 2.47 * curl;
          tip.y -= 3.66 * curl;
          tip.z -= 3.11 * curl;
        }
      }
      if (a.earSize && a.earSize !== 1) {
        // Ease out length edits when the tips must touch each other, the cheek or the back.
        const contact = Math.max(curl, p.loveEars, p.earL, p.earR);
        const size = mix(a.earSize, 1, contact);
        mid = lerp(base, mid, size);
        tip = lerp(base, tip, size);
      }
      ears.push({ dir, base, mid, tip });
    }
    if (curl) {
      // Bring feet and paws to opposite sides of the belly, staying
      // inside the arc of the back. Bird wings hug the flank separately.
      for (const leg of feet) {
        const x = leg.dir * R;
        leg.hip = lerp(leg.hip, P(x * (red ? 0.333 : 0.41), R * 0.94, -R * 0.42), curl);
        leg.knee = lerp(
          leg.knee,
          P(x * (red ? 0.38 : panda ? 0.417 : 0.48), R * 0.58, -R * (red ? 0.406 : panda ? 0.412 : 0.48)),
          curl,
        );
        leg.foot = lerp(
          leg.foot,
          P(
            x * (bird ? 0.33 : pig ? 0.422 : 0.39),
            R * (bird ? 0.132 : ham ? 0.18 : pig ? 0.231 : 0.29),
            -R * (bird ? 0.26 : ham ? 0.33 : 0.28),
          ),
          curl,
        );
      }
      for (const arm of arms) {
        const x = arm.dir * R;
        if (bird) {
          arm.shoulder = lerp(arm.shoulder, P(x * 0.608, R * 1.23, R * 0.02), curl);
          arm.elbow = lerp(arm.elbow, P(x * 0.754, R * 1, R * -0.075), curl);
          arm.wrist = lerp(arm.wrist, P(x * 0.727, R * 0.72, R * -0.234), curl);
          arm.tip = lerp(arm.tip, P(x * 0.57, R * 0.54, R * -0.405), curl);
        } else {
          arm.shoulder = lerp(arm.shoulder, P(x * 0.59, R * 1.013, R * 0.09), curl);
          arm.elbow = lerp(arm.elbow, P(x * 0.666, R * 0.64, R * 0.26), curl);
          arm.wrist = lerp(
            arm.wrist,
            P(x * (ham ? 0.438 : 0.515), R * (ham ? 0.331 : 0.363), R * (ham ? 0.574 : 0.432)),
            curl,
          );
        }
      }
    }
    const wag = p.tail;
    const wave = (phase) => p.wagX * cos(phase) - p.wagY * sin(phase);
    for (let j = 0; j <= 12; j++) {
      const u = j / 12;
      let x = shift + u * 5,
        z = t.z - bodyL * 0.68 - u * 8,
        yy = y + 4 + u * 4;
      if (red) {
        const root = t.z - bodyL * 0.56;
        const curl = s * 0.96;
        x = shift - u * (27 + 6 * wag + curl * 11) - sin(u * 3.6) * 5;
        z = root - (44 - 14 * curl) * u + curl * 19 * u * u * u;
        yy = mix(
          y + 1 - 13 * sin(u * 2.45) + u * u * (9 + 10 * wag),
          max(7.6, y * (1 - u * 1.17) + u * u * u * (10 + 3 * wag)),
          s,
        );
        x = mix(x, shift * 0.5 - 48.1 * Math.pow(u, 0.85) - 2.17 * wag * u, stand);
        z = mix(z, -12.4 - 6.74 * sin(u * 3.4) - 5.8 * u, stand);
        yy = mix(yy, 27.4 - 17.66 * sin(u * 2.22) + 2.43 * u + 2.18 * wag * u * u, stand);
        if (p.flick) {
          x = mix(x, shift - 33 * u - 12.4 * sin(2.57 * u), p.flick);
          z = mix(z, root - 12 * sin(2.75 * u) - 2 * u, p.flick);
          yy = mix(yy, y + 31.5 * u * u - 5 * sin(5.2 * u), p.flick);
        }
        // The brush swings through a varying angle. The tip lags by about a
        // fifth of a cycle, then rises after the horizontal change of direction.
        const angle = wave(1.44 * u) * (0.328 - 0.136 * s + 0.097 * stand);
        const dx = x - shift,
          dz = z - root;
        x = shift + dx * cos(angle) + dz * sin(angle);
        z = root + dz * cos(angle) - dx * sin(angle);
        const lift = u * u * ((8.36 + 4.12 * stand) * wave(2.11 * u - 1.43) + 3.84 * (1 - s));
        yy += lift;
      } else if (beaver) {
        // A beaver's paddle sweeps low and broad, with a small tip lift.
        const arc = wave(0.58 * u) * 0.422 + 0.06 * wag;
        const dx = (20 + 10 * s) * u,
          back = (36 - 5 * s) * u;
        x = shift + dx * cos(arc) + back * sin(arc);
        z = t.z - bodyL * 0.58 - back * cos(arc) + dx * sin(arc);
        const flat = sat(u * 2.25);
        yy =
          mix(y * 0.58, 4.19, flat * flat * (3 - 2 * flat)) + (18.4 * p.flick + 2.44 * (1 + wave(-0.72))) * u * u;
      } else if (pig) {
        const loop = sat((u - 0.28) / 0.72),
          twirl = PI + 7.76 * loop,
          rad = 6.5 - 3.32 * loop;
        const reach = mix(20, 29, s);
        x = shift + mix(5, reach + rad * cos(twirl), sat(u / 0.28)) + wag * 2 * u;
        z = t.z - bodyL * 0.76 - 14 * u;
        yy = y - 7.5 + rad * sin(twirl) + wag * 2.76 * u;
      } else if (dog) {
        const arc = 0.235 + 0.146 * u + 0.243 * wag + 1.135 * wave(0.992 * u);
        const reach = u * (24.81 - 1.75 * sleep);
        x = shift + reach * sin(arc);
        z = t.z - bodyL * 0.66 - 13.85 * sin(1.93 * u) - 3.18 * u * wave(-0.74);
        yy = y + 4.5 + reach * cos(arc);
      } else if (capy) {
        // A folded rump, with only the vestigial tail root visible in profile.
        x = pelvis.x + 0.52 * u * wag;
        z = t.z - bodyL * (0.79 + 0.27 * u);
        yy = y + 0.54 - u * 1.97;
      } else if (bird) {
        x = shift + u * 2 * p.tail;
        z = t.z - bodyL * 0.59 - u * (duck ? 13.58 : 10.34);
        yy = y + 1.35 + u * (duck ? 10.1 : 9.9) + 2.33 * u * p.tail;
      }
      if (haunch) {
        const rootX = shift + swing * 1.18;
        if (pig) {
          // Plant the coil high on the haunch. Its plane is oblique, so
          // both side and rear views show the little hook at the end.
          const ring = sat((u - 0.21) / 0.79),
            angle = PI + 8.92 * ring;
          const radius = 7.48 - 4.41 * ring,
            arc = radius * cos(angle);
          const stem = sat(u / 0.21);
          x = mix(x, rootX + stem * (4.66 + arc * 0.77) + 2.53 * u * wag, haunch);
          z = mix(z, -bodyL * 0.8 - stem * (15.67 + arc * 0.811) - u * 2.39, haunch);
          yy = mix(yy, y + 5.68 + radius * sin(angle) + 2.19 * u * wag + 2.58 * tilt, haunch);
        } else {
          x = mix(x, rootX + 1.73 * u * wag, haunch);
          z = mix(z, -bodyL * (ham ? 0.901 : 0.86) - u * (ham ? 13.87 : 14.75), haunch);
          yy = mix(yy, y + (panda ? 4.51 : 1.73) + u * 3.85 + 2 * tilt, haunch);
        }
      }
      if (curl) {
        // Follow the pelvic arc. A long tail wraps around a flank instead
        // of crossing the ground, the face, or the opposite pair of paws.
        let tx = 0,
          ty = 1 + 0.127 * u,
          tz = -0.618 - (bun ? 0.349 : 0.457) * u;
        if (red || beaver) {
          const angle = u * (red ? 1.82 : 1.39);
          const reach = 0.626 + (red ? 0.326 : 0.403) * sin((min(1, u * 3.34) * PI) / 2);
          tx = (red ? -1 : 1) * reach * sin(angle);
          tz = -reach * cos(angle) - 0.048 * sin(PI * u);
          ty = 0.954 - 0.273 * sin(angle * 1.23);
        } else if (dog) {
          tx = 0.32 * u;
          ty = 1.11 + 0.496 * u;
          tz = -0.675 - 0.248 * sin(2.91 * u);
        } else if (pig) {
          tx = ((x - shift) * 0.57) / R;
          ty = 1.16 + ((yy - y) * 0.69) / R;
          tz = -0.876 - 0.146 * u;
        } else if (bird) {
          tx = 0;
          ty = 1.14 + 0.384 * u;
          tz = -0.547 - 0.208 * u;
        }
        x = mix(x, tx * R, curl);
        yy = mix(yy, ty * R, curl);
        z = mix(z, tz * R, curl);
      }
      tail.push(P(x, yy, z));
    }
    if (red || dog || beaver) {
      settleTail(tail, red ? 55.2 : dog ? 31.25 : 44.5, red ? 9.76 : dog ? 6.5 : 4.2, 1 - curl);
    }
    return {
      a,
      id,
      yaw,
      cs,
      sn,
      view,
      rotate,
      head,
      headYaw,
      headSpin,
      onHead,
      t,
      bodyH,
      bodyL,
      radius: R,
      offset,
      haunch,
      swing,
      tilt,
      swivel,
      pelvis,
      chest,
      feet,
      arms,
      ears,
      tail,
      seed,
      gift,
      meal,
      bambooDir,
      phone,
      phoneSpin,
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
    };
  }
  window.PawAnatomy = { solve };
})();
