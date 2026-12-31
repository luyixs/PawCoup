// One compositor, one host clock. Each companion owns its animation history.
(() => {
  'use strict';
  const pets = new Map();
  const { min, max, sin, cos, atan2, exp, ceil, round } = Math;
  const clips = PawClips.clips;

  function companion({ id, coat, now }) {
    let pet = pets.get(id);
    if (!pet || pet.coat !== coat || now < pet.now) {
      pet = { id, coat, now, yaw: -0.24, visible: null, from: null, restAt: now };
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

  function animate(pet, request) {
    const { coat, now, action, stamp, vx } = request;
    const dt = min(0.1, (now - pet.now) * 0.001);
    pet.now = now;
    pet.x = request.x;
    pet.y = request.y;
    pet.vx = vx;
    pet.vy = request.vy;
    const air = request.air && action !== 'stretch';
    const commanded = !air && Object.hasOwn(clips, action);
    if (commanded || air) pet.restAt = now;
    const state = air ? 'air' : commanded ? action : resting((now - pet.restAt) * 0.001);
    if (pet.state !== state || (commanded && pet.stamp !== stamp)) {
      pet.from = pet.visible;
      pet.landing = pet.state === 'air';
      pet.changed = now;
      pet.started = commanded ? stamp : now;
      pet.state = state;
      pet.stamp = stamp;
    }
    // Clip duration getters for walk/run use the cursor's current species.
    // Resolve those two periods locally without changing the shared picker.
    const moving = state === 'walk' || state === 'run';
    const clip = air ? clips.idle : clips[state];
    const duration = moving ? PawRig.ANIMALS[coat][state] : clip.duration;
    const age = max(0, now - pet.started) * 0.001;
    const phase = age / duration;
    const p = clip.pose(clip.loop || commanded ? phase % 1 : phase, coat);
    const edge = state === 'idle' || state === 'sit' ? request.edge || 0 : 0;
    if (air) airborne(p, pet, age);
    if (edge) {
      const glance = 0.5 + 0.5 * sin(3.1 * age);
      p.lookX = edge * (0.5 + 0.5 * glance);
      p.lookY = -0.83 * glance;
      p.twist += edge * 0.24;
      p.tilt += edge * 0.13 * glance;
      p.nod -= 2.2 * glance;
    }
    const heading = moving || state === 'roll' || (air && Math.abs(vx) > 12)
      ? (vx < 0 ? -1.33 : 1.33) : edge ? edge * 0.74 : -0.24;
    const turn = heading - pet.yaw;
    pet.yaw += atan2(sin(turn), cos(turn)) * (1 - exp(-dt * 12));
    p.root.yaw += pet.yaw;
    const fade = min(1, (now - pet.changed) / (air || pet.landing || state.startsWith('paw') ? 75 : 185));
    if (fade === 1) pet.from = null;
    pet.visible = pet.from ? PawClips.mix(pet.from, p, fade * fade * (3 - 2 * fade)) : p;
    if (!air) settle(pet.visible, request.land);
    return pet.visible;
  }

  function renderPet(request, ctx, clearSurface, limit) {
    const pet = companion(request);
    const pose = animate(pet, request);
    // Prepare and immediately consume this geometry. A second prepare would
    // replace the shared rasterizer's scratch data, even for another species.
    const frame = PawPaint.prepare(pose, { coat: pet.coat, shadow: false });
    const b = frame.box;
    const width = b.xmax - b.xmin, height = b.ymax - b.ymin;
    const scale = min(request.scale * PawRig.ANIMALS[pet.coat].scale,
      (limit - 8) / max(width, height));
    const size = min(limit, ceil((max(width, height) * scale + 8) / 32) * 32);
    // Crop the layer, never the physics anchor. In particular a jump must
    // retain its authored lift; virtual desktop coordinates may be negative.
    const left = round(pet.x + (b.xmin + b.xmax) * scale / 2 - size / 2);
    const top = round(pet.y + (b.ymin + b.ymax) * scale / 2 - size / 2);
    clearSurface(size);
    frame.draw(ctx, { x: pet.x - left, y: pet.y - top, scale });
    return { left, top, size, state: pet.state };
  }

  window.PawPetWorld = { renderPet, reset: () => pets.clear() };
})();
