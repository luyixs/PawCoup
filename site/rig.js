// Continuous animal rig. X is lateral, Y points up, Z toward the animal's nose.
(() => {
  'use strict';
  const { sin, cos, sqrt, PI, hypot, max, min, abs } = Math;
  const mix = (a, b, k) => a + (b - a) * k,
    sat = (k) => min(1, max(0, k)),
    dirs = [-1, 1];
  const P = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const add = (a, b) => P(a.x + b.x, a.y + b.y, a.z + b.z),
    sub = (a, b) => P(a.x - b.x, a.y - b.y, a.z - b.z);
  const times = (a, s) => P(a.x * s, a.y * s, a.z * s);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => P(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const len = (a) => hypot(a.x, a.y, a.z),
    norm = (a) => times(a, 1 / max(1e-8, len(a)));
  const lerp = (a, b, t = 0.5) => P(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t));
  const X = P(1),
    Y = P(0, 1),
    Z = P(0, 0, 1);
  const frame = (pitch = 0, yaw = 0, roll = 0) => {
    const cp = cos(pitch),
      sp = sin(pitch),
      cy = cos(yaw),
      sy = sin(yaw),
      cr = cos(roll),
      sr = sin(roll);
    return (v) => {
      const x = cr * v.x - sr * v.y,
        y = sr * v.x + cr * v.y,
        z = cp * v.z - sp * y;
      return P(cy * x + sy * z, cp * y + sp * v.z, cy * z - sy * x);
    };
  };
  const base = {
    sit: 0,
    fold: 0,
    rise: 0,
    gait: 0,
    curl: 0,
    wagX: 0,
    wagY: 0,
    fast: 0,
    phase: 0,
    bob: 0,
    slide: 0,
    twist: 0,
    nod: 0,
    tilt: 0,
    ear: 0,
    alert: 0,
    blink: 0,
    smile: 0,
    open: 0,
    grump: 0,
    swirl: 0,
    tail: 0,
    puff: 0,
    liftL: 0,
    liftR: 0,
    reach: 0,
    prop: 0,
    chew: 0,
    wash: 0,
    high: 0,
    bow: 0,
    flap: 0,
    peck: 0,
    loading: 0,
    snore: 0,
    clock: 0,
    accent: 0,
    squeeze: 0,
    lookX: 0,
    lookY: 0,
    lean: 0,
    listen: 0,
    // Facial acting changes with the beat. With these at zero each animal
    // retains the proportions of its own neutral portrait.
    startle: 0,
    pinch: 0,
    flat: 0,
    wink: 0,
    blush: 0,
    squash: 0,
    belly: 0,
    clasp: 0,
    hideL: 0,
    hideR: 0,
    earL: 0,
    earR: 0,
    stamp: 0,
    phone: 0,
    swipe: 0,
    burst: 0,
    flick: 0,
    hesitate: 0,
    flare: 0,
    invite: 0,
    highFive: 0,
    gift: 0,
    loveEars: 0,
    offer: 0,
    leap: 0,
    coy: 0,
    kiss: 0,
    tuck: 0,
    joy: 0,
    heart: 0,
    send: 0,
  };
  const labels = {
    panda: ['大熊猫', '抱竹开饭', '咩咩叫'],
    redpanda: ['小熊猫', '举爪威慑', '啾啾叫'],
    beaver: ['河狸', '搓脸揉肚', '吱咕叫'],
    rabbit: ['兔子', '竖耳探听', '轻哼'],
    hamster: ['仓鼠', '捧籽鼓腮', '吱吱叫'],
    teddy: ['泰迪犬', '俯身邀玩', '汪汪叫'],
    pig: ['小猪', '拱地抱臂', '哼哼叫'],
    duck: ['小鸭子', '拍翅踏步', '嘎嘎叫'],
    chick: ['小鸡', '探头啄米', '叽叽叫'],
  };
  const reactions = {
    panda: ['吃撑打嗝', 0.382],
    redpanda: ['吓到自己', 0.392],
    beaver: ['捂脸偷看', 0.575],
    rabbit: ['耳朵捉迷藏', 0.613],
    hamster: ['快憋不住', 0.52],
    teddy: ['歪头听你', 0.595],
    pig: ['跺脚哼哼', 0.556],
    duck: ['越刷越气', 0.635],
    chick: ['一个喷嚏', 0.507],
  };
  const greetings = {
    panda: ['给个抱抱', 0.468],
    redpanda: ['击个掌', 0.446],
    beaver: ['把心给你', 0.535],
    rabbit: ['长耳比心', 0.533],
    hamster: ['分你一颗', 0.592],
    teddy: ['飞扑贴贴', 0.467],
    pig: ['夸得脸红', 0.534],
    duck: ['送个飞吻', 0.57],
    chick: ['开心起飞', 0.562],
  };
  const ANIMALS = Object.fromEntries(
    Object.entries(labels).map(([id, [label, signature, voice]]) => {
      const a = PawForms[id],
        [reaction, peak] = reactions[id];
      const [affection, warmPeak] = greetings[id];
      return [id, { ...a, label, signature, voice, reaction, peak, affection, warmPeak, scale: a.step[2] }];
    }),
  );
  let coat = 'panda';
  const ELEVATION = (15 * PI) / 180;
  function solve(p, id = coat) {
    return PawAnatomy.solve(p, id);
  }
  window.PawMath = { P, dirs, X, Y, Z, norm, len, frame, add, sub, times, dot, cross, lerp, mix, sat };
  window.PawRig = {
    ANIMALS,
    effective(id = coat) {
      return window.PawCustomize ? PawCustomize.effective(id, ANIMALS[id]) : ANIMALS[id];
    },
    ELEVATION,
    FLOOR_INSET: 1.45,
    solve,
    rest: () => ({ ...base, root: { yaw: 0, y: 0, roll: 0, pitch: 0 } }),
    draw(g, p, opt = {}) {
      return PawPaint.draw(g, p, opt, solve(p, opt.coat || coat));
    },
    get coat() {
      return coat;
    },
    set coat(v) {
      if (Object.hasOwn(ANIMALS, v)) coat = v;
    },
    get animal() {
      return coat;
    },
  };
})();
