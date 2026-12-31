// Validate the 3-D contacts before a camera or a white outline can hide a gap.
// The convex combination of the two shape matrices gives the ellipsoid contact function.
'use strict';
const vm = require('node:vm'),
  path = require('node:path'),
  fs = require('node:fs');
const ctx = vm.createContext({});
ctx.window = ctx;
for (const name of ['forms', 'rig', 'structure', 'sculpt', 'motion']) {
  const file = path.resolve(__dirname, '../site/engine/' + name + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}
const {
  PawRig: rig,
  PawClips: { clips },
  PawSculpt,
} = ctx;
const { sqrt, abs, max, min, hypot } = Math;
function collect(c, a, b, d, col, family, k, finish, bone) {
  if (family < 0) return;
  const xx = a.x * a.x + b.x * b.x + d.x * d.x,
    xy = a.x * a.y + b.x * b.y + d.x * d.y,
    xz = a.x * a.z + b.x * b.z + d.x * d.z;
  const yy = a.y * a.y + b.y * b.y + d.y * d.y,
    yz = a.y * a.z + b.y * b.z + d.y * d.z,
    zz = a.z * a.z + b.z * b.z + d.z * d.z;
  if (!Number.isFinite(c.x + c.y + c.z + xx + xy + xz + yy + yz + zz) || min(xx, yy, zz) <= 0)
    throw Error('Invalid surface ' + bone);
  parts.push({
    x: c.x,
    y: c.y,
    z: c.z,
    xx,
    xy,
    xz,
    yy,
    yz,
    zz,
    rx: sqrt(xx),
    ry: sqrt(yy),
    rz: sqrt(zz),
    family,
    bone,
    col,
    finish,
  });
}
function touches(a, b) {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = a.z - b.z;
  if (abs(x) >= a.rx + b.rx || abs(y) >= a.ry + b.ry || abs(z) >= a.rz + b.rz) return false;
  const f = (t) => {
    const u = 1 - t;
    const xx = a.xx * t + b.xx * u,
      xy = a.xy * t + b.xy * u,
      xz = a.xz * t + b.xz * u;
    const yy = a.yy * t + b.yy * u,
      yz = a.yz * t + b.yz * u,
      zz = a.zz * t + b.zz * u;
    const m = yy * zz - yz * yz,
      n = xz * yz - xy * zz,
      q = xy * yz - yy * xz;
    const dot =
      x * (m * x + n * y + q * z) +
      y * (n * x + (xx * zz - xz * xz) * y + (xy * xz - xx * yz) * z) +
      z * (q * x + (xy * xz - xx * yz) * y + (xx * yy - xy * xy) * z);
    return (t * u * dot) / (xx * m + xy * n + xz * q);
  };
  // A bounded 1-D maximization. Smaller than one means the interiors overlap.
  let lo = 0,
    hi = 1;
  if (f(0.5) >= 1) return false;
  for (let j = 0; j < 14; j++) {
    const l = (2 * lo + hi) / 3,
      r = (lo + 2 * hi) / 3;
    const L = f(l),
      R = f(r);
    if (max(L, R) >= 1) return false;
    if (L < R) lo = l;
    else hi = r;
  }
  return f((lo + hi) * 0.5) < 0.99995;
}
function disconnected(list) {
  if (!list.length) throw Error('Missing body');
  const seen = new Set([list[0]]);
  const open = list.slice(1);
  for (const a of seen) {
    for (let i = open.length - 1; i >= 0; i--) {
      if (!touches(a, open[i])) continue;
      seen.add(open[i]);
      open[i] = open[open.length - 1];
      open.pop();
    }
    if (!open.length) break;
  }
  return open;
}
let parts,
  poses = 0,
  links = 0,
  errors = {},
  failures = 0,
  expressions = 0,
  loose = {};
const report = (dict, key, where) => {
  if (!dict[key]) dict[key] = { first: where, n: 0 };
  dict[key].n++;
};
function check(id, p, where) {
  const r = rig.solve(p);
  parts = [];
  PawSculpt.sculpt(r, p, collect);
  const skin = parts.filter((a) => a.family > 0 && a.family !== 4);
  const body = skin.filter((a) => a.family === 1);
  for (const [set, name] of [
    [body, 'torso and limbs'],
    [skin, 'skin'],
  ]) {
    const orphan = disconnected(set);
    if (orphan.length) {
      failures++;
      for (const n of new Set(orphan.map((x) => x.bone))) report(errors, [id, name, n].join('/'), where);
    }
  }
  const sculpt = parts.filter((part) => part.family !== 4 && part.bone !== 'Root');
  const orphan = disconnected(sculpt);
  if (orphan.length) {
    expressions++;
    for (const n of new Set(orphan.map((x) => x.bone + '#' + x.col.toString(16))))
      report(loose, id + '/' + n, where);
  }
  links += skin.length;
}
const full = process.argv.includes('--full');
let transitions = 0;
for (const id of Object.keys(rig.ANIMALS)) {
  rig.coat = id;
  // Exercise a complete left/right chase and wheel sequence, including
  // changing direction, touching the ground and picking up a new gesture.
  if (full)
    for (const dir of [1, -1]) {
      const ctrl = ctx.PawController.create({ x: 200, y: 50, heading: dir * 0.5 });
      for (let j = 0; j < 483; j++) {
        const now = (1000 * j) / 60;
        if (j < 157 || (j > 320 && j < 376))
          ctrl.pointerMove(
            200 + dir * (j < 110 ? 1.65 * j : 183 + 3.35 * (j - 110)),
            160 + Math.sin(j * 0.045) * 127,
            now,
          );
        if (j === 152 || j === 230 || (j > 159 && j < 249 && j % 7 === 2) || j === 361 || j === 452)
          ctrl.scroll(0, dir * (j % 2 ? 1 : -1), now);
        if (j === 180 || j === 282) ctrl.press('both', 560, 200, now);
        if (j === 313) ctrl.trigger('reaction');
        if (j === 418) ctrl.trigger('affection');
        const state = ctrl.update(1 / 60, now);
        check(id, state.pose, 'live@' + j + ' ' + state.state);
        transitions++;
      }
    }
  for (const [key, clip] of Object.entries(clips))
    for (let i = 0; i < clip.frames; i++) {
      check(id, clip.pose(i / (clip.frames - (clip.loop ? 0 : 1))), key + '@' + i);
      poses++;
    }
  // The user can interrupt a performance at any time. Exercise the live
  // controller when a click, wheel, or a new gesture cuts into a held pose.
  for (const key of ['signature', 'reaction', 'affection'])
    for (const cmd of ['pawLeft', 'pawRight', 'pawBoth', 'roll', 'affection', 'reaction']) {
      if (cmd === key) continue;
      const c = ctx.PawController.create();
      c.trigger(key);
      const stop =
        key === 'signature' ? 0.52 : key === 'reaction' ? rig.ANIMALS[id].peak : rig.ANIMALS[id].warmPeak;
      for (let i = 0; i < Math.round(stop * clips[key].duration * 60); i++) c.update(1 / 60);
      c.trigger(cmd);
      for (let i = 0; i < (full ? 85 : 13); i++) {
        const { pose } = c.update(1 / 60);
        check(id, pose, key + ' to ' + cmd + '@' + i);
        transitions++;
      }
    }
}
console.log(JSON.stringify({ poses, transitions, links, failures, errors, expressions, loose }, null, 2));
if (failures || expressions) process.exitCode = 1;
