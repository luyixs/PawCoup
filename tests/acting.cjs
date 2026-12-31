// Check the authored beats, proportions and prop contact in local model space.
// Pixel coverage and separate connected-component tests live in silhouettes.cjs.
'use strict';
const vm = require('node:vm'),
  fs = require('node:fs'),
  path = require('node:path');
const assert = require('node:assert/strict');
const ctx = vm.createContext({});
ctx.window = ctx;
for (const name of ['forms', 'rig', 'structure', 'sculpt', 'motion', 'stickers']) {
  const folder = name === 'stickers' ? '../site' : '../site/engine';
  const file = path.resolve(__dirname, folder, name + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}
const {
  PawRig: rig,
  PawClips: { clips },
  PawMath: { P, len, sub },
  PawSculpt,
  PawStickers,
} = ctx;
const inkEyes = {
  // Half spacing as a fraction of the head radius, followed by pupil radius.
  panda: [0.378, 3.27],
  redpanda: [0.347, 3.26],
  beaver: [0.417, 3.85],
  rabbit: [0.421, 4.78],
  hamster: [0.441, 4.53],
  teddy: [0.403, 4.16],
  pig: [0.437, 4.24],
  duck: [0.435, 4.32],
  chick: [0.442, 4.33],
  capybara: [0.465, 3.16],
};
const cast = Object.keys(inkEyes);
assert.deepEqual(Object.keys(rig.ANIMALS), cast);
const close = (x, y, msg) => assert(Math.abs(x - y) < 0.000001, msg + ' ' + x + ' / ' + y);
const joints = (pose) => [
  pose.head,
  pose.pelvis,
  pose.chest,
  ...pose.arms.flatMap((a) => [a.elbow, a.wrist]),
  ...pose.feet.flatMap((a) => [a.knee, a.foot]),
  ...pose.ears.flatMap((a) => [a.mid, a.tip]),
  ...pose.tail,
];
const react = (id, t) => clips.reaction.pose(t, id);
const onBeat = (id) => react(id, PawStickers.pick(id).time);
const fingerprints = new Set(),
  calls = new Set(),
  peaks = new Set();
let portraits = 0;
const contacts = { phone: 0, heart: 0, seed: 0, ear: 0 };
for (const id of cast) {
  const [spacing, rad] = inkEyes[id];
  const a = rig.ANIMALS[id];
  rig.coat = id;
  // A library preview of another animal must not change the active one.
  const neighbor = cast[(cast.indexOf(id) + 1) % cast.length];
  const neighborSpec = PawStickers.pick(neighbor),
    preview = PawStickers.sample(neighborSpec, 0.48);
  preview.root.yaw -= neighborSpec.angle;
  rig.coat = neighbor;
  assert.deepEqual(preview, clips.reaction.pose(0.48));
  rig.coat = id;
  PawStickers.sample(neighborSpec, 0.21);
  assert.equal(rig.coat, id);
  for (const name of ['idle', 'sit', 'walk', 'run']) {
    const pose = clips[name].pose(0.107);
    const r = rig.solve(pose);
    const eyes = [];
    PawSculpt.sculpt(r, pose, (o, x, y, z, color, family, k, finish, bone) => {
      if (family === 0 && finish === 1 && bone === 'Head') eyes.push({ o, x, y, z, color });
    });
    assert.equal(eyes.length, 2, id + ' ' + name + ' catchlights');
    const separation = len(sub(eyes[0].o, eyes[1].o)) * 0.5;
    close(separation, spacing * a.head[0], id + ' spacing');
    for (const eye of eyes) {
      close(len(eye.x), rad, id + ' width');
      close(len(eye.y), rad * (id === 'capybara' ? 0.8 : 1.14), id + ' height');
      close(len(eye.z), 2.51, id + ' depth');
      assert.equal(eye.color, id === 'panda' ? 0x14111b : 0x2c1b25, id + ' iris');
    }
    portraits++;
  }
  const present = ctx.PawClips.presenter();
  const posed = present('reaction', a.peak, -0.15, 100, 1);
  const switched = present('affection', 0, -0.15, 117, 2);
  const instant = joints(rig.solve(posed));
  joints(rig.solve(switched)).forEach((v, i) => close(len(sub(v, instant[i])), 0, id + ' preview transition'));
  present('affection', 0.05, -0.15, 255, 2);
  const end = present('affection', 0.1, -0.15, 354, 2);
  const raw = clips.affection.pose(0.1, id);
  raw.root.yaw -= 0.15;
  assert.deepEqual(end, raw, id + ' preview recovers');
  const p = onBeat(id);
  assert(p.burst > 0.62, id + ' reaction beat');
  peaks.add(a.reaction);
  fingerprints.add(
    [
      'startle',
      'pinch',
      'hesitate',
      'phone',
      'earL',
      'hideL',
      'clasp',
      'stamp',
      'wink',
      'blush',
      'belly',
      'flick',
      'flap',
    ]
      .map((k) => +p[k].toFixed(2))
      .join('/'),
  );
  calls.add(JSON.stringify([0.22, 0.45, 0.625].map((t) => clips.voice.pose(t))));
  for (const action of ['reaction', 'affection']) {
    const clip = clips[action],
      sample = (t) => clip.pose(t, id);
    const first = joints(rig.solve(sample(0))),
      last = joints(rig.solve(sample(1)));
    first.forEach((v, i) => close(len(sub(v, last[i])), 0, id + ' ' + action + ' loop joint ' + i));
    let prev = first;
    for (let n = 1; n <= 384; n++) {
      const pose = sample(n / 384);
      for (const [k, v] of Object.entries({ ...pose, ...pose.root }))
        if (k !== 'root') assert(Number.isFinite(v), id + ' ' + k);
      const r = rig.solve(pose);
      const here = joints(r);
      const travel = Math.max(...here.map((v, i) => len(sub(v, prev[i]))));
      assert(travel < 8, id + ' ' + action + ' joint discontinuity ' + n + ' ' + travel);
      prev = here;
      if (id === 'duck' && pose.phone >= 0.55) {
        const left = r.arms.find((o) => o.dir < 0);
        const anchor = r.phone(P(-7.31, -4.36, 1.14));
        close(len(sub(left.tip, anchor)), 0, 'phone and supporting feather drift');
        contacts.phone++;
      }
      if (id === 'redpanda')
        for (const arm of r.arms)
          assert(len(sub(arm.wrist, arm.shoulder)) < 28.801, 'extended forelimb ' + action + ' ' + n);
      if (id === 'beaver' && pose.gift === 1)
        for (const { dir, wrist } of r.arms) {
          close(
            len(sub(sub(wrist, r.gift), P(dir * 10.74, -4.68 + dir * 0.69, 3.5))),
            0,
            'heart slips from palm',
          );
          contacts.heart++;
        }
      if (id === 'hamster' && pose.offer > 0.72)
        for (const { dir, wrist } of r.arms) {
          close(len(sub(sub(wrist, r.seed), P(dir * 4.46, -3.2, 2.3))), 0, 'seed slips from paw');
          contacts.seed++;
        }
      if (id === 'rabbit' && pose.loveEars === 1) {
        const [l, rhs] = r.ears;
        assert(len(sub(l.tip, rhs.tip)) < 3.6);
        assert(l.mid.y > l.tip.y && rhs.mid.y > rhs.tip.y);
        contacts.ear++;
      }
    }
    const controller = ctx.PawController.create({ x: 80, y: 80 });
    controller.trigger(action);
    for (let frame = 0; frame < 200; frame++) {
      const res = controller.update(1 / 60);
      if (frame === 85) assert.equal(res.state, action);
    }
    assert.notEqual(controller.state, action);
  }
}
assert.equal(peaks.size, cast.length);
assert.equal(fingerprints.size, cast.length);
assert.equal(calls.size, cast.length);
assert(contacts.phone > 240 && contacts.heart > 200 && contacts.seed > 170 && contacts.ear > 72);
const warm = (id) => clips.affection.pose(PawStickers.pick(id, 'affection').time, id);
const signals = ['invite', 'highFive', 'gift', 'loveEars', 'offer', 'leap', 'coy', 'kiss', 'tuck', 'coy'];
for (const [i, id] of cast.entries()) {
  const p = warm(id);
  assert(p[signals[i]] > 0.95, id + ' warm gesture');
  assert(
    signals.every((field) => field === signals[i] || !p[field]),
    id + ' unexpected gesture',
  );
}
assert.equal(new Set(cast.map((id) => rig.ANIMALS[id].affection)).size, cast.length);
assert(onBeat('panda').startle > 0.92 && onBeat('panda').belly > 0.62);
assert(onBeat('redpanda').clasp > 0.97 && onBeat('redpanda').flick > 0.87 && onBeat('redpanda').rise < 0.5);
assert(onBeat('beaver').hideL > 0.94 && onBeat('beaver').hideR < 0.12);
assert(react('rabbit', 0.42).earL > 0.98 && react('rabbit', 0.42).earR > 0.98);
assert(onBeat('rabbit').earL > 0.98 && onBeat('rabbit').earR < 0.23);
assert(onBeat('hamster').hesitate > 0.97 && onBeat('hamster').puff > 0.97);
assert(react('teddy', 0.25).tilt < -0.32 && onBeat('teddy').tilt > 0.4);
assert(react('pig', 0.32).stamp > 0.89 && react('pig', 0.49).stamp < -0.89 && onBeat('pig').pinch > 0.94);
assert(react('duck', 0.22).flat > 0.85 && onBeat('duck').grump > 0.96 && onBeat('duck').phone > 0.98);
assert(onBeat('chick').pinch > 0.32 && onBeat('chick').flap > 0.96 && react('chick', 0.594).startle > 0.96);
console.log(
  'PASS',
  portraits,
  `neutral portraits, ${cast.length} reactions, ${cast.length} greetings, ${cast.length} voices, ${cast.length * 2} recoveries. Contact samples`,
  contacts,
);
