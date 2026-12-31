// Numerical checks for directional motion and action handoffs. Geometry is
// tested separately from the rendered footprint in check-site.cjs.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({});
ctx.window = ctx;
for (const file of ['forms', 'rig', 'structure', 'sculpt', 'motion']) {
  const filename = path.resolve(__dirname, '../site/engine', file + '.js');
  vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
}
const {
  PawRig: rig,
  PawClips: { clips },
  PawController: controller,
  PawSculpt: sculpt,
  PawMath: { P, sub, dot, len },
} = ctx;
const { sin, cos, abs, min, max, PI, hypot } = Math,
  tau = 2 * PI;
const ids = Object.keys(rig.ANIMALS);
const close = (a, b, why, eps = 1e-6) => assert(abs(a - b) < eps, why + ' ' + a + ' != ' + b);
const delta = (a, b) => Math.atan2(sin(b - a), cos(b - a));
const extent = (xs) => max(...xs) - min(...xs);
const results = { turns: 0, gestures: 0, hips: {}, tail: {}, eyeClearance: Infinity, transitions: 0 };
const limbPoints = (r) => [
  r.pelvis,
  r.chest,
  r.head,
  ...r.feet.flatMap((l) => [l.foot, l.knee]),
  ...r.arms.flatMap((a) => [a.wrist, a.elbow, a.tip || a.shoulder]),
  ...r.ears.map((e) => r.onHead(e.tip)),
  ...r.tail,
];
const track = (r) => limbPoints(r).map((q) => r.view(q));
function checkRoll(id) {
  for (let dir = 0; dir < 8; dir++) {
    const yaw = (tau * dir) / 8;
    const a = rig.solve({ ...rig.rest(), root: { ...rig.rest().root, yaw } });
    // Directly measure the motion of a mark on the crown against
    // the nose direction of this heading, including front and rear.
    const up = a.rotate(P(0, 1, 0)),
      nose = a.rotate(P(0, 0, 1));
    let prior = 0,
      sum = 0;
    for (let j = 0; j <= 200; j++) {
      const p = clips.roll.pose(j / 200);
      p.root.yaw += yaw;
      const r = rig.solve(p),
        v = r.rotate(P(0, 1, 0));
      const angle = Math.atan2(dot(v, nose), dot(v, up));
      const step = delta(prior, angle);
      assert(step >= -1e-7 && step < 0.054, id + ' wrong turn or angular jump');
      sum += step;
      prior = angle;
      if (j >= 44 && j <= 144) {
        close(p.curl, 1, id + ' uncurled during turn');
        const center = P(0, r.radius, 0);
        for (const pt of [...r.arms.map((a) => a.tip || a.wrist), ...r.feet.map((l) => l.foot)])
          assert(len(sub(pt, center)) < 1.01 * r.radius, id + ' extended limb');
        if (r.bun) for (const ear of r.ears) assert(r.onHead(ear.tip).z < r.head.z - 16, id + ' ear not folded');
        if (dir === 0) {
          for (const eyeX of [-1, 1]) {
            const q = r.onHead(P(eyeX * r.a.head[0] * 0.39, -1.1, r.a.head[2] * 0.92));
            const sep = min(
              ...[...r.arms.map((a) => a.wrist), ...r.tail, ...r.feet.map((l) => l.foot)].map((v) =>
                len(sub(q, v)),
              ),
            );
            results.eyeClearance = min(results.eyeClearance, sep);
            assert(sep > 9, id + ' limb crosses eye ' + sep);
          }
        }
      }
    }
    close(sum, tau, id + ' not one revolution');
    results.turns++;
  }
  for (const fps of [30, 60, 120]) {
    const turns = [];
    for (const [x, y] of [
      [0, -120],
      [0, 120],
      [-1, 0],
      [1, 0],
    ]) {
      const c = controller.create({ heading: 1.36 });
      c.scroll(x, y, 0);
      let sum = 0,
        prior = 0,
        peak = 0;
      const samples = [];
      for (let i = 0; i < fps * 1.28; i++) {
        const { pose: p } = c.update(1 / fps);
        const a = delta(prior, p.root.pitch);
        assert(a >= -1e-6, id + ' reverse wheel');
        peak = max(peak, a);
        prior = p.root.pitch;
        sum += a;
        samples.push(p.root.pitch);
      }
      assert(peak < 0.413, id + ' rotation step');
      close(sum, tau, id + ' skipped turn at ' + fps);
      assert.notEqual(c.state, 'roll');
      if (turns.length) assert.deepEqual(samples, turns[0]);
      turns.push(samples);
      results.gestures++;
    }
  }
  // Alternate signs while a single folded roll is in progress. No
  // intermediate stand-up, reversal or lost final recovery is allowed.
  const c = controller.create({ heading: -1.45 });
  let prior = 0,
    sum = 0;
  for (let i = 0; i < 205; i++) {
    if (i < 119 && i % 5 === 0) c.scroll(0, i % 2 ? 120 : -120);
    const { pose: p } = c.update(1 / 60);
    const step = delta(prior, p.root.pitch);
    if (i > 15 && i < 115) close(p.curl, 1, id + ' did not stay packed');
    assert(step >= -1e-6 && step < 0.227, id + ' discontinuous wheel stream');
    prior = p.root.pitch;
    sum += step;
  }
  close(sum / tau, Math.round(sum / tau), id + ' partial rotation');
  assert(sum > tau * 2.9 && c.state !== 'roll', id + ' no sustained roll');
  results.gestures++;
  // A tick during the landing is late for a seamless join. Finish this
  // landing, then take off again. Do not lose the event or turn backwards.
  for (const fps of [30, 60, 120]) {
    const track = controller.create({ heading: 0.87 });
    const take = ctx.PawClips.rollTrack(1);
    let sum = 0,
      prior = 0,
      preview = 0,
      priorPreview = 0;
    track.scroll(0, -1, 0);
    for (let j = 1; j <= fps * 2; j++) {
      const now = (j * 1000) / fps;
      if (j === Math.ceil(0.68 * fps)) track.scroll(0, 1, now);
      const v = track.update(1 / fps, now).pose.root.pitch;
      const d = delta(prior, v);
      assert(d >= -1e-6 && d < 0.42, id + ' reversed at late wheel tick');
      sum += d;
      prior = v;
      if (!take.done) {
        take.advance(1 / fps, now);
        const a = take.pose().root.pitch;
        const step = delta(priorPreview, a);
        assert(step >= -1e-6 && step < 0.42, id + ' preview angular jump');
        preview += step;
        priorPreview = a;
        if (j > fps * 0.19 && j < fps * 1.09) close(take.pose().curl, 1, id + ' opened mid-preview');
      }
    }
    close(sum, 2 * tau, id + ' missed late tick');
    close(preview, 2 * tau, id + ' incomplete linked preview');
    assert(take.done && track.state !== 'roll');
    results.gestures++;
  }
}
function checkStride(id) {
  const hip = [],
    shoulder = [],
    widths = [],
    basis = [],
    weights = [];
  for (let i = 0; i < 180; i++) {
    const p = clips.walk.pose(i / 180),
      r = rig.solve(p);
    hip.push(r.pelvis.x);
    shoulder.push(r.chest.x);
    weights.push((r.feet[0].lift - r.feet[1].lift) * r.pelvis.x);
    sculpt.sculpt(
      r,
      p,
      () => {},
      () => {},
      (rings, family) => {
        if (family !== 1 || !rings.some((x) => x.bone === 'Spine')) return;
        const belt = rings.reduce((a, b) => (a.x.x > b.x.x ? a : b));
        widths.push(2 * belt.x.x);
        basis.push(belt.p.x - belt.z.x);
      },
    );
  }
  assert(min(...widths) > 1.03 * rig.ANIMALS[id].head[0] * 2, id + ' haunch silhouette');
  assert(extent(hip) > 8 && extent(basis) > 10, id + ' no hip sway');
  assert(
    shoulder.every((x, i) => x * hip[i] <= 0),
    id + ' chest should counterbalance hips',
  );
  assert(weights.reduce((a, b) => a + b, 0) > 180, id + ' balance shifted away from stance');
  results.hips[id] = +extent(hip.map((x, i) => x - shoulder[i])).toFixed(2);
}
function checkTail(id) {
  let range = [],
    changes = 0,
    sign = 0,
    peak = 0;
  for (const key of ['idle', 'walk', 'run', 'sit', 'affection', 'signature', 'reaction']) {
    const length = [];
    let prev;
    for (let i = 0; i <= 480; i++) {
      const p = clips[key].pose(i / 480),
        r = rig.solve(p),
        chain = r.tail,
        tip = chain[12];
      if (prev && key === 'idle') {
        const step = tip.x - prev.x;
        if (sign * step < 0) changes++;
        if (abs(step) > 0.0001) sign = Math.sign(step);
        peak = max(peak, len(sub(tip, prev)));
      }
      if (key === 'idle') range.push(tip.x);
      length.push(chain.slice(1).reduce((s, v, i) => s + len(sub(v, chain[i])), 0));
      const floor = r.red ? 9.7 : r.dog ? 6.3 : 4.12;
      assert(
        chain.slice(1).every((pt) => pt.y >= floor - 1e-4),
        id + ' touches floor ' + key,
      );
      prev = tip;
    }
    assert(extent(length) < 1e-5, id + ' tail length changes in ' + key);
  }
  assert(extent(range) > 20 && changes >= (id === 'teddy' ? 16 : id === 'beaver' ? 6 : 8), id + ' idle rhythm');
  assert(peak < 4.9, id + ' tail teleport');
  results.tail[id] = { sweep: +extent(range).toFixed(2), changes };
}
function checkHandoffs(id) {
  for (const start of ['signature', 'reaction', 'affection']) {
    for (const cut of [0.067, 0.23, 0.47, 0.68]) {
      const c = controller.create({ x: 40, y: 40, heading: -0.41 });
      c.trigger(start);
      for (let i = 0; i < 62; i++) c.update(1 / 60);
      c.scroll(0, 1);
      let prev,
        peak = 0,
        landed = false;
      for (let j = 0; j < 90; j++) {
        if (j === Math.round(60 * cut)) c.press('left', 40, 40);
        const state = c.update(1 / 60);
        const v = track(rig.solve(state.pose));
        if (state.state === 'pawLeft') landed = true;
        if (prev) peak = max(peak, ...v.map((q, h) => len(sub(q, prev[h]))));
        prev = v;
      }
      assert(landed && c.state !== 'roll', id + ' queued click lost');
      assert(peak < 25, id + ' ' + start + ' cut ' + cut + ' travel ' + peak);
      results.transitions++;
    }
  }
}
const rollFaces = new Set();
for (const id of ids) {
  rig.coat = id;
  const beat = clips.roll.pose(16 / 24);
  rollFaces.add(
    ['wink', 'smile', 'joy', 'open', 'pinch', 'flat', 'puff', 'grump', 'blush']
      .map((k) => (beat[k] > 0.27 ? 1 : 0))
      .join(''),
  );
  checkRoll(id);
  if (['panda', 'pig', 'hamster'].includes(id)) checkStride(id);
  if (['teddy', 'redpanda', 'beaver'].includes(id)) checkTail(id);
  checkHandoffs(id);
}
assert.equal(rollFaces.size, ids.length, 'matching folded expressions');
results.faces = rollFaces.size;
// Tooth envelope in head-local coordinates, independent of camera angle.
rig.coat = 'beaver';
const p = clips.sit.pose(0.25),
  r = rig.solve(p),
  teeth = [[], []];
sculpt.sculpt(r, p, (q, x, y, z, col, fam, join, finish, owner) => {
  if (col !== 0xfffcf5 || fam !== 0 || owner !== 'Head') return;
  const relative = sub(q, r.head);
  const bbox = [P(1), P(0, 1, 0)].map((axis) => {
    const a = r.headSpin(axis),
      b = dot(a, relative),
      d = hypot(...[x, y, z].map((v) => dot(a, v)));
    return [b - d, b + d];
  });
  teeth[+(dot(relative, r.headSpin(P(1))) > 0)].push(bbox);
});
for (const one of teeth) {
  assert(one.length > 0);
  const [width, height] = [0, 1].map((i) => extent(one.flatMap((span) => span[i])));
  assert(width > 1.8 && width < 2.2 && height > 2.85 && height < 3.5, 'tooth out of range');
}
console.log('PASS locomotion', JSON.stringify(results));
