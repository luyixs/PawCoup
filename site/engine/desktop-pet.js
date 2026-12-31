// One compositor, one host clock. Each companion owns its animation history.
(() => {
  'use strict';
  const pets = new Map();
  const { min, max, sin, cos, atan2, exp, ceil, round } = Math;
  const clips = PawClips.clips;
  let nextNote = 0;

  function companion({ id, coat, now }) {
    let pet = pets.get(id);
    if (!pet || pet.coat !== coat || now < pet.now) {
      pet = { id, coat, now, yaw: -0.24, visible: null, from: null, restAt: now,
        beat: 0, noteAt: -Infinity };
      pets.set(id, pet);
    }
    return pet;
  }

  function resting(seconds) {
    if (seconds < 2.5) return 'idle';
    if (seconds < 30) return 'sit';
    return seconds < 30 + clips.lieDown.duration ? 'lieDown' : 'sleep';
  }

  // Vertical travel belongs to the host. Pose only the recoil and limbs
  // here, so the landing plane is unchanged at every monitor's DPI.
  function airborne(p, pet, age) {
    const falling = min(1, max(0, pet.vy / 330));
    const surprise = exp(-(((age - 0.16) / 0.19) ** 2));
    p.startle = surprise;
    p.open = 0.46 * surprise;
    p.blink = 0;
    p.lookY = 0.6 - 1.5 * falling;
    p.lean = 0.1 - 0.23 * falling;
    p.squash = -0.49;
    p.liftL = p.liftR = 0.29 + 0.19 * falling;
    p.flap = 0.3 + 0.23 * sin(age * 29);
    p.ear += 0.38 * cos(age * 10);
    p.gait = 0.31;
    p.phase = age * 10;
  }

  function settle(p, ms) {
    if (!(ms >= 0 && ms < 430)) return;
    const bump = (at, width) => exp(-(((ms - at) / width) ** 2));
    const impact = bump(45, 44), rebound = bump(151, 65);
    p.squash += 0.91 * impact - 0.43 * rebound + 0.19 * bump(264, 75);
    p.bob += -3.7 * impact + 1.94 * rebound;
    p.nod += -2.8 * bump(77, 52) + 1.4 * bump(193, 77);
    p.blink = max(p.blink, impact);
  }

  const signed = (v) => min(1, max(-1, v));
  const ease = (x) => {
    const t = max(0, min(1, x));
    return t * t * (3 - 2 * t);
  };
  const social = {
    greet({ coat, face }, age) {
      const p = clips.idle.pose(age / clips.idle.duration, coat);
      const nod = exp(-(((age - 0.68) / 0.18) ** 2));
      const look = ease(age / 0.37) * ease((1.9 - age) / 0.44);
      p.nod -= 3.4 * nod;
      p.twist += face * 0.21 * look;
      p.lookX = face * look;
      p.smile = nod;
      p.blush = 0.46 * look;
      p.ear += 0.4 * nod;
      return p;
    },
    play({ coat, face, lead }, age) {
      if (lead) return clips.affection.pose(age / clips.affection.duration, coat);
      // A little anticipation, then the answering paw on the first pet's
      // affectionate beat. Keep the follower's own species and paw shape.
      const p = clips.sit.pose(age / clips.sit.duration, coat);
      const answer = (age - 1.02) / 0.88;
      const paw = face < 0 ? clips.pawLeft : clips.pawRight;
      const q = PawClips.mix(p, paw.pose(answer, coat), ease(answer * 4) * ease((1 - answer) * 3));
      q.lookX = face * 0.71;
      q.tilt += face * 0.14 * sin(age * 3);
      q.blush = ease(age - 0.48);
      q.smile = ease((age - 1.55) / 0.42);
      return q;
    },
    napTogether({ coat, lead }, age) {
      const t = age - (lead ? 0 : 0.72);
      if (t < 0) return clips.sit.pose(age / clips.sit.duration, coat);
      const down = clips.lieDown.pose(t / clips.lieDown.duration, coat);
      const slumber = t - clips.lieDown.duration;
      if (slumber <= 0) return down;
      return PawClips.mix(down, clips.sleep.pose(slumber / clips.sleep.duration, coat), ease(slumber / 0.34));
    },
  };

  function snack(p, age) {
    const bite = ease((age - 0.7) / 0.31) * ease((2.58 - age) / 0.33);
    const chew = (0.5 + 0.5 * cos(19 * age)) * bite;
    const dip = ease(age / 0.73) * ease((2.55 - age) / 0.58);
    p.snack = ease(age / 0.25) * ease((2.38 - age) / 1.27);
    p.nod = -3.8 * dip + 1.8 * chew;
    p.lean = -0.32 * dip;
    p.lookY = -dip;
    p.chew = chew;
    p.open = 0.52 * chew;
    p.puff = 0.54 * bite;
    p.smile = ease((age - 1.6) / 0.62) * ease((3 - age) / 0.29);
    p.blush = max(p.smile, 0.46 * bite);
    p.belly = 0.41 * p.smile;
    p.ear += 0.19 * chew;
  }

  function breakCue(p, age) {
    // Rise, lengthen the back, gather the paws and make one very small hop.
    const reach = ease((age - 0.38) / 0.72) * ease((2.09 - age) / 0.54);
    const load = exp(-(((age - 2.08) / 0.12) ** 2));
    const hop = max(0, 1 - ((age - 2.42) / 0.26) ** 2);
    p.reach = 0.88 * reach;
    p.bow = 0.28 * reach;
    p.nod += 2.4 * reach - 2.1 * load + 1.9 * hop;
    p.open = 0.77 * reach;
    p.squash = 0.67 * load - 0.46 * hop;
    p.liftL = p.liftR = 0.36 * hop;
    p.root.y = 12.6 * hop;
    if (age >= 2.68) settle(p, (age - 2.68) * 1000);
    p.smile = ease((age - 2.8) / 0.38) * ease((4 - age) / 0.38);
    p.blush = 0.73 * p.smile;
    p.tilt += 0.14 * p.smile;
  }

  function music(pet, p, request, dt) {
    if (pet.state !== 'sit' && pet.state !== 'idle') {
      pet.beat = 0;
      pet.noteAt = -Infinity;
      return;
    }
    const input = min(1, max(0, request.beat || 0));
    const previous = pet.beat;
    if (!input && !previous) return;
    pet.beat += (input - previous) * (1 - exp(-dt * (input > previous ? 33 : 7)));
    if (pet.beat < 0.01) {
      if (!input) pet.beat = 0;
      return;
    }
    // Continue to sit while music is audible. Quiet time resumes from here.
    pet.restAt = max(pet.restAt, pet.now - 3000);
    PawClips.dance(p, pet.coat, pet.beat, pet.now * 0.005 + pet.id * 0.72);
    if (pet.now > nextNote && previous < 0.42 && input >= 0.42 && !request.notice) {
      pet.noteAt = pet.now;
      nextNote = pet.now + 5800;
    }
  }

  function dangle(p, pet, age) {
    const swing = sin(age * 8);
    p.gait = 0.5;
    p.phase = age * 8;
    p.squash = -0.52;
    p.bow *= 0.37;
    p.ear += 0.23 * swing;
    p.root.roll += 0.067 * swing + 0.15 * signed(pet.vx / 1000);
    p.twist += 0.12 * sin(age * 4);
    p.flap = 0.2 + 0.18 * swing;
    p.startle = max(0, 1 - age * 2.2);
  }

  function strike(p, pet, phase) {
    const { dx, dy } = pet.hit;
    const reach = exp(-(((phase - 0.415) / 0.153) ** 2));
    p.aimX = signed((dx * cos(pet.yaw) - 17 * sin(pet.yaw)) / 18);
    p.aimY = signed((dy + 24) / 30);
    p.aimReach = reach;
    const paw = pet.state === 'pawLeft' ? 'liftL' : 'liftR';
    p[paw] = max(p[paw], 0.1 * reach);
    p.twist += 0.2 * p.aimX;
    p.nod += 2.1 * sin(phase * 6.28);
    p.lookX = p.aimX;
    p.lookY = -p.aimY;
    p.slide += signed(dx / 29) * 3 * reach;
  }

  function animate(pet, request) {
    const { coat, now, action, stamp, vx } = request;
    const dt = min(0.1, (now - pet.now) * 0.001);
    pet.now = now;
    pet.x = request.x;
    pet.y = request.y;
    pet.vx = vx;
    pet.vy = request.vy;
    const air = request.air && action !== 'stretch';
    const paired = !air && Object.hasOwn(social, action);
    const commanded = !air && (paired || action === 'snack' || action === 'breakCue' || Object.hasOwn(clips, action));
    if (commanded || air) pet.restAt = now;
    const state = air ? 'air' : commanded ? action : resting((now - pet.restAt) * 0.001);
    const paw = state === 'pawLeft' || state === 'pawRight';
    if (pet.state !== state || (commanded && pet.stamp !== stamp)) {
      pet.from = pet.visible;
      pet.landing = pet.state === 'air';
      pet.changed = now;
      pet.started = commanded ? stamp : now;
      pet.state = state;
      pet.stamp = stamp;
      if (paw) {
        const scale = request.scale * PawRig.ANIMALS[coat].scale;
        const x = request.hitX ?? pet.x + (state === 'pawLeft' ? -20 : 20) * scale;
        const y = request.hitY ?? pet.y - 21 * scale;
        pet.hit = {
          x, y, at: stamp + 162,
          dx: (x - pet.x) / scale, dy: (y - pet.y) / scale,
        };
      } else if (state === 'roll') {
        // Hold the takeoff heading even after the host brakes at an edge.
        pet.rollYaw = (vx || pet.yaw) < 0 ? -1.36 : 1.36;
      }
    }
    // Clip duration getters for walk/run use the cursor's current species.
    // Resolve those two periods locally without changing the shared picker.
    const moving = state === 'walk' || state === 'run';
    const clip = air || paired || state === 'breakCue' ? clips.idle : state === 'snack' ? clips.sit : clips[state];
    const duration = moving ? PawRig.ANIMALS[coat][state] : clip.duration;
    const age = max(0, now - pet.started) * 0.001;
    const phase = age / duration;
    const p = paired ? social[state](request, age) : clip.pose(clip.loop ? phase % 1 : phase, coat);
    const edge = state === 'idle' || state === 'sit' ? request.edge || 0 : 0;
    if (air) airborne(p, pet, age);
    if (state === 'snack') snack(p, age);
    if (state === 'breakCue') breakCue(p, age);
    music(pet, p, request, dt);
    if (request.drag && state === 'stretch') dangle(p, pet, age);
    if (state === 'affection') {
      const purr = sin(Math.PI * min(1, phase)) ** 2;
      p.smile = max(p.smile, 0.95 * purr);
      p.blush = max(p.blush, purr);
      p.ear += 0.15 * purr * sin(age * 19);
      p.squeeze += 0.16 * purr * sin(age * 23);
    }
    if (edge) {
      const glance = 0.5 + 0.5 * sin(3.1 * age);
      p.lookX = edge * (0.5 + 0.5 * glance);
      p.lookY = -0.83 * glance;
      p.twist += edge * 0.24;
      p.tilt += edge * 0.13 * glance;
      p.nod -= 2.2 * glance;
    }
    let heading = edge ? edge * 0.74 : -0.24;
    if (moving || (air && Math.abs(vx) > 12)) heading = vx < 0 ? -1.33 : 1.33;
    if (state === 'roll') heading = pet.rollYaw;
    if (paw) heading = atan2(pet.hit.dx, 18);
    if (paired) heading = request.face * (state === 'napTogether' ? 0.73 : 1.04);
    if (moving || state === 'idle' || state === 'sit' || state === 'greet') {
      // The host separates the feet. Yield at the shoulders first so the
      // silhouettes part softly instead of snapping at contact.
      const space = signed(request.space || 0);
      p.slide += 3.2 * space;
      p.root.roll -= 0.065 * space;
      p.tilt += 0.08 * space;
    }
    const turn = heading - pet.yaw;
    pet.yaw += atan2(sin(turn), cos(turn)) * (1 - exp(-dt * (paw || state === 'roll' ? 29 : 12)));
    p.root.yaw += pet.yaw;
    if (paw) strike(p, pet, phase);
    const fast = air || pet.landing || paw || request.drag || state === 'roll';
    const fade = min(1, (now - pet.changed) / (fast ? 75 : 185));
    if (fade === 1) pet.from = null;
    pet.visible = pet.from ? PawClips.mix(pet.from, p, fade * fade * (3 - 2 * fade)) : p;
    // The snack's trajectory is timed in seconds, not a cyclic clip angle.
    if (state === 'snack') pet.visible.clock = age;
    else pet.visible.snack = 0;
    if (!air) settle(pet.visible, request.land);
    return pet.visible;
  }

  function renderYarn({ x, y, angle, scale, air }, ctx, clearSurface, limit) {
    const size = min(limit, ceil(48 * scale));
    const left = round(x - size / 2), top = round(y - 19 * scale - size / 2);
    clearSurface(size);
    ctx.save();
    ctx.translate(x - left, y - top - 19 * scale);
    ctx.scale(scale, scale);
    if (!air) {
      ctx.beginPath();
      ctx.ellipse(0, 19, 17, 3.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(65,32,46,.17)';
      ctx.fill();
    }
    const yarn = ctx.createRadialGradient(-7, -10, 1, -4, -6, 27);
    yarn.addColorStop(0, '#ffb899');
    yarn.addColorStop(0.57, '#f76d63');
    yarn.addColorStop(1, '#a72953');
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fillStyle = yarn;
    ctx.fill();
    ctx.lineWidth = 2.1;
    ctx.strokeStyle = '#fff8e9';
    ctx.stroke();
    ctx.clip();
    ctx.rotate(angle);
    // Crossing bundles rotate with the ball while the lighting stays fixed.
    ctx.lineCap = 'round';
    for (const [turn, offset, count] of [[-0.78, -14, 10], [1.82, 1, 5], [2.03, 7, 4]]) {
      ctx.rotate(turn);
      for (let i = 0; i < count; i++) {
        const v = offset + i * 3.45;
        ctx.beginPath();
        ctx.moveTo(-19, v - 5);
        ctx.bezierCurveTo(-9, v + 2, 8, v + 3, 19, v - 6);
        ctx.lineWidth = 3.4;
        ctx.strokeStyle = 'rgba(133,19,69,.48)';
        ctx.stroke();
        ctx.lineWidth = 2.55;
        ctx.strokeStyle = yarn;
        ctx.stroke();
        ctx.lineWidth = 0.85;
        ctx.strokeStyle = 'rgba(255,231,182,.74)';
        ctx.stroke();
      }
    }
    ctx.restore();
    return { left, top, size, state: 'yarn' };
  }

  const font = '600 13px "Microsoft YaHei UI", sans-serif';
  function note(ctx, x, y, scale, progress) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.24);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 0.86 * sin(Math.PI * progress);
    ctx.beginPath();
    ctx.ellipse(-2, 4, 3.9, 2.7, -0.42, 0, Math.PI * 2);
    ctx.rect(0, -7, 2, 11);
    ctx.moveTo(0, -7);
    ctx.quadraticCurveTo(7, -8, 7, -2);
    ctx.lineTo(0, -4);
    ctx.closePath();
    ctx.strokeStyle = '#fffbf3';
    ctx.lineWidth = 2.3;
    ctx.stroke();
    ctx.fillStyle = '#bb4d66';
    ctx.fill();
    ctx.restore();
  }
  function caption(ctx, text, width, x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.roundRect(-width / 2, 0, width, 29, 14);
    ctx.moveTo(-5, 28);
    ctx.lineTo(0, 33);
    ctx.lineTo(5, 28);
    ctx.fillStyle = '#fff9ed';
    ctx.strokeStyle = '#8d614e';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = '#4b302b';
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 15, width - 20);
    ctx.restore();
  }

  function renderPet(request, ctx, clearSurface, limit) {
    if (request.id === 0) return renderYarn(request, ctx, clearSurface, limit);
    const pet = companion(request);
    const pose = animate(pet, request);
    // Prepare and immediately consume this geometry. A second prepare would
    // replace the shared rasterizer's scratch data, even for another species.
    const frame = PawPaint.prepare(pose, { coat: pet.coat, shadow: false });
    const b = frame.box;
    const k = request.scale * PawRig.ANIMALS[pet.coat].scale;
    const progress = (pet.now - pet.noteAt) / 910;
    const humming = progress >= 0 && progress < 1 && !request.notice;
    let noteX, noteY;
    if (humming) {
      noteX = 34 + 5 * sin(Math.PI * progress);
      noteY = b.ymin + 18 - 24 * progress;
      b.xmax = max(b.xmax, noteX + 10);
      b.ymin = min(b.ymin, noteY - 10);
    }
    const hit = pet.hit;
    const seconds = hit ? (pet.now - hit.at) * 0.001 : Infinity;
    const flash = seconds >= 0 && seconds < 0.43 &&
      Math.hypot(hit.x - pet.x, hit.y - pet.y) < 150 * k;
    if (flash) {
      const x = (hit.x - pet.x) / k, y = (hit.y - pet.y) / k;
      b.xmin = min(b.xmin, x - 35);
      b.xmax = max(b.xmax, x + 35);
      b.ymin = min(b.ymin, y - 35);
      b.ymax = max(b.ymax, y + 35);
    }
    const width = b.xmax - b.xmin, height = b.ymax - b.ymin;
    let label = 0;
    if (request.notice) {
      ctx.save();
      ctx.font = font;
      label = min(255, ceil(ctx.measureText(request.notice).width) + 24);
      ctx.restore();
    }
    // The caption is in desktop units, independent of species proportions.
    const zoom = label ? min(request.scale, (limit - 8) / label) : 0;
    const extra = 38 * zoom;
    const scale = min(k, (limit - 8) / width, (limit - 8 - extra) / height);
    const extent = max(width * scale, height * scale + extra, label * zoom);
    const size = min(limit, ceil((extent + 8) / 32) * 32);
    // Crop the layer, never the physics anchor. In particular a jump must
    // retain its authored lift; virtual desktop coordinates may be negative.
    const left = round(pet.x + (b.xmin + b.xmax) * scale / 2 - size / 2);
    const top = round(pet.y + (b.ymin + b.ymax) * scale / 2 - (size + extra) / 2);
    clearSurface(size);
    frame.draw(ctx, { x: pet.x - left, y: pet.y - top, scale });
    if (humming) note(ctx, pet.x - left + noteX * scale, pet.y - top + noteY * scale, scale, progress);
    if (flash) PawPaint.sparks(ctx, hit.x - left, hit.y - top, seconds * 1.6, scale);
    if (label) caption(ctx, request.notice, label, size / 2, pet.y + b.ymin * scale - top - extra, zoom);
    return { left, top, size, state: pet.state };
  }

  window.PawPetWorld = {
    renderPet,
    forget: (id) => pets.delete(id),
    reset() {
      pets.clear();
      nextNote = 0;
    },
  };
})();
