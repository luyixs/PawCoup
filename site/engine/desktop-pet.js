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
    return seconds < 31.48 ? 'lieDown' : 'sleep';
  }

  function animate(pet, request) {
    const { coat, now, action, stamp, vx } = request;
    const dt = min(0.1, (now - pet.now) * 0.001);
    pet.now = now;
    pet.x = request.x;
    pet.y = request.y;
    pet.vx = vx;
    pet.vy = request.vy;
    const commanded = Object.hasOwn(clips, action);
    if (commanded) pet.restAt = now;
    const state = commanded ? action : resting((now - pet.restAt) * 0.001);
    if (pet.state !== state || (commanded && pet.stamp !== stamp)) {
      pet.from = pet.visible;
      pet.changed = now;
      pet.started = commanded ? stamp : now;
      pet.state = state;
      pet.stamp = stamp;
    }
    // Clip duration getters for walk/run use the cursor's current species.
    // Resolve those two periods locally without changing the shared picker.
    const moving = state === 'walk' || state === 'run';
    const duration = moving ? PawRig.ANIMALS[coat][state] : clips[state].duration;
    const phase = max(0, now - pet.started) / (duration * 1000);
    const p = clips[state].pose(commanded ? phase % 1 : phase, coat);
    const heading = moving || state === 'roll' ? (vx < 0 ? -1.33 : 1.33) : -0.24;
    const turn = heading - pet.yaw;
    pet.yaw += atan2(sin(turn), cos(turn)) * (1 - exp(-dt * 12));
    p.root.yaw += pet.yaw;
    const fade = min(1, (now - pet.changed) / (state.startsWith('paw') ? 75 : 185));
    if (fade === 1) pet.from = null;
    pet.visible = pet.from ? PawClips.mix(pet.from, p, fade * fade * (3 - 2 * fade)) : p;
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
