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
    aimX: 0,
    aimY: 0,
    aimReach: 0,
    snack: 0,
    beat: 0,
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
  // Registration order is the public picker order. Keep hand-authored additions outside PawForms.
  const capybara = {
    head: [25.4, 21, 23.6], body: [23.8, 21.3, 30.4], ear: [15.7, 15.5, -3.8],
    paw: [6.2, 6.4, 6.1], limb: [10.2, 7.3, 7.2], step: [25.7, 10.8, 0.93],
    fur: '#c58a51', shade: '#965b37', cream: '#eab77c', dark: '#67402c', pink: '#ed946d', nose: '#402634',
  };
  const catalog = [
    {
      id: 'panda', label: '大熊猫', signature: '抱竹开饭', voice: '咩咩叫',
      reaction: '吃撑打嗝', peak: 0.382, affection: '给个抱抱', warmPeak: 0.468,
      walkLabel: '慢走', rollRadius: 34.8, stickerMoment: 0.57, stickerYaw: -0.13,
      walk: 0.91, run: 0.53, call: [405, 0.36, 1], captures: [53, 37, 37, 33, 16], staticCursors: true,
    },
    {
      id: 'redpanda', label: '小熊猫', signature: '举爪威慑', voice: '啾啾叫',
      reaction: '吓到自己', peak: 0.392, affection: '击个掌', warmPeak: 0.446,
      walkLabel: '轻跑', rollRadius: 32.4, stickerMoment: 0.51, stickerYaw: -0.11,
      walk: 0.63, run: 0.39, call: [710, 0.21, 2], captures: [47, 38, 36, 30, 16], staticCursors: true,
    },
    {
      id: 'beaver', label: '河狸', signature: '搓脸揉肚', voice: '吱咕叫',
      reaction: '捂脸偷看', peak: 0.575, affection: '把心给你', warmPeak: 0.535,
      walkLabel: '踱步', rollRadius: 32.4, stickerMoment: 0.286, stickerYaw: -0.07,
      walk: 0.74, run: 0.54, call: [530, 0.17, 2], captures: [27, 56, 43, 35, 16], staticCursors: true,
    },
    {
      id: 'rabbit', label: '兔子', signature: '竖耳探听', voice: '轻哼',
      reaction: '耳朵捉迷藏', peak: 0.613, affection: '长耳比心', warmPeak: 0.533,
      walkLabel: '蹦跳', rollRadius: 30.6, stickerMoment: 0.457, stickerYaw: -0.11,
      walk: 0.65, run: 0.44, call: [480, 0.13, 1], captures: [43, 59, 43, 34, 16], staticCursors: true,
      tall: true, sitScale: 1.08, iconScale: 0.694,
    },
    {
      id: 'hamster', label: '仓鼠', signature: '捧籽鼓腮', voice: '吱吱叫',
      reaction: '快憋不住', peak: 0.52, affection: '分你一颗', warmPeak: 0.592,
      walkLabel: '碎步', rollRadius: 30, stickerMoment: 0.48, stickerYaw: -0.094,
      walk: 0.36, run: 0.26, call: [1220, 0.082, 3], captures: [45, 50, 47, 26, 16], staticCursors: true,
    },
    {
      id: 'teddy', label: '泰迪犬', signature: '俯身邀玩', voice: '汪汪叫',
      reaction: '歪头听你', peak: 0.595, affection: '飞扑贴贴', warmPeak: 0.467,
      walkLabel: '小跑', rollRadius: 31, stickerMoment: 0.44, stickerYaw: -0.17,
      walk: 0.59, run: 0.37, call: [334, 0.16, 2, 'triangle'], captures: [40, 58, 37, 28, 16], staticCursors: true,
    },
    {
      id: 'pig', label: '小猪', signature: '拱地抱臂', voice: '哼哼叫',
      reaction: '跺脚哼哼', peak: 0.556, affection: '夸得脸红', warmPeak: 0.534,
      walkLabel: '散步', limbNoun: '蹄', limbLabel: '抬蹄', rollRadius: 34, stickerMoment: 0.593, stickerYaw: -0.11,
      walk: 0.7, run: 0.44, call: [182, 0.22, 2, 'triangle'], captures: [56, 54, 43, 33, 16], staticCursors: true,
    },
    {
      id: 'duck', label: '小鸭子', signature: '拍翅踏步', voice: '嘎嘎叫',
      reaction: '越刷越气', peak: 0.635, affection: '送个飞吻', warmPeak: 0.57,
      walkLabel: '摇摆走', limbNoun: '翅', limbLabel: '展翅', rollRadius: 33.2, stickerMoment: 0.45, stickerYaw: -0.089,
      walk: 0.62, run: 0.43, call: [360, 0.18, 2, 'triangle'], captures: [42, 62, 46, 31, 16], staticCursors: true,
    },
    {
      id: 'chick', label: '小鸡', signature: '探头啄米', voice: '叽叽叫',
      reaction: '一个喷嚏', peak: 0.507, affection: '开心起飞', warmPeak: 0.562,
      walkLabel: '碎步', limbNoun: '翅', limbLabel: '展翅', rollRadius: 28.6, stickerMoment: 0.825, stickerYaw: -0.175,
      walk: 0.42, run: 0.28, call: [1330, 0.115, 3], captures: [77, 49, 45, 32, 16], staticCursors: true,
    },
    {
      id: 'capybara', form: capybara, label: '水豚', signature: '头顶橘子', voice: '吹口哨',
      reaction: '瞌睡点头', peak: 0.59, affection: '蹭蹭脸', warmPeak: 0.53,
      walkLabel: '慢踱', rollRadius: 33.4, stickerMoment: 0.53, stickerYaw: -0.29,
      walk: 0.89, run: 0.56, call: [790, 0.25, 2], captures: [50, 57, 42, 33, 16], staticCursors: false,
    },
  ];
  const ANIMALS = Object.create(null);
  for (const { form, ...meta } of catalog) {
    const { id } = meta;
    const shape = form || PawForms[id];
    if (!shape || !/^[a-z0-9_]+$/.test(id) || Object.hasOwn(ANIMALS, id)) throw Error('无效的伙伴注册 ' + id);
    ANIMALS[id] = {
      limbNoun: '爪', limbLabel: '挥爪', sitScale: 1.26, iconScale: 0.78,
      tall: false, staticCursors: false, ...meta,
      // Geometry owns limb and all other measurement keys, even for future catalog entries.
      ...shape, scale: shape.step[2],
    };
  }
  const ids = Object.freeze(catalog.map((entry) => entry.id));
  let coat = ids[0];
  const ELEVATION = (15 * PI) / 180;
  function solve(p, id = coat) {
    return PawAnatomy.solve(p, id);
  }
  window.PawMath = { P, dirs, X, Y, Z, norm, len, frame, add, sub, times, dot, cross, lerp, mix, sat };
  window.PawRig = {
    ANIMALS, ids,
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
