// Export posed primitives and the matching control skeleton. No pixels are captured here.
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const repo = path.resolve(__dirname, '../..');
const ctx = vm.createContext({});
ctx.window = ctx;
for (const module of ['forms', 'rig', 'structure', 'sculpt', 'motion']) {
  const file = path.join(repo, 'site', 'engine', module + '.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}
const {
  PawMath: { P, add, sub, times, lerp, X, Y, Z },
  PawRig,
  PawSculpt,
  PawClips,
} = ctx;
const phases = {
  panda: 0.57,
  redpanda: 0.5,
  beaver: 0.59,
  rabbit: 0.46,
  hamster: 0.57,
  teddy: 0.43,
  pig: 0.65,
  duck: 0.45,
  chick: 0.73,
};
function capture(id, action, time, beat = null) {
  PawRig.coat = id;
  const pose = PawClips.clips[action].pose(time);
  if (beat !== null) {
    if (action === 'affection') greet(id, pose, beat);
    else if (action === 'reaction') acting(id, pose, beat);
    else perform(id, pose, beat);
  }
  const r = PawRig.solve(pose);
  if (beat !== null && id === 'beaver' && action !== 'affection') {
    // In the art file the paws share a surface with the belly. Preserve
    // the circular rubbing path, with less travel across that contact.
    const rest = PawRig.solve(PawClips.clips[action].pose(time));
    for (let i = 0; i < 2; i++)
      for (const key of ['elbow', 'wrist']) {
        r.arms[i][key] = lerp(rest.arms[i][key], r.arms[i][key], 0.54);
      }
  }
  const parts = [],
    bones = [];
  function v(c) {
    return [c.x, c.y, c.z];
  }
  if (beat === null)
    PawSculpt.sculpt(
      r,
      pose,
      (o, x, y, z, col, family, k, mat, bone) => {
        parts.push({ o: v(o), A: [v(x), v(y), v(z)], col, family, k, mat, bone, order: parts.length });
      },
      (a, b, r0, r1, col, family, k, mat, bone) => {
        parts.push({ a: v(a), b: v(b), r0, r1, col, family, k, mat, bone, order: parts.length });
      },
      (sections, family, k) => {
        const rings = sections.map(({ p, x, z, color, bone, edge, lining }) => ({
          p: v(p),
          x: v(x),
          z: v(z),
          color,
          bone,
          edge,
          lining,
        }));
        const { bone, color: col } = rings[0];
        parts.push({ rings, bone, col, family, k, mat: 0, order: parts.length });
      },
    );
  function bone(name, parent, head, tail, pivot) {
    bones.push({ name, parent, head: v(head), tail: v(tail), pivot: v(pivot || head) });
  }
  bone('Root', null, P(), P(0, 0, -12));
  bone('Spine', 'Root', r.pelvis, r.chest);
  bone('Chest', 'Spine', r.chest, lerp(r.head, r.chest, 0.52));
  bone('Head', 'Chest', r.head, add(r.head, r.headSpin(P(0, 0, 18))));
  for (const { dir, base, mid, tip } of r.ears) {
    const side = dir < 0 ? '.L' : '.R';
    bone('Ear' + side, 'Head', r.onHead(base), r.onHead(mid));
    bone('Tip' + side, 'Ear' + side, r.onHead(mid), r.onHead(tip));
  }
  for (const { dir, hip, knee, foot } of r.feet) {
    const side = dir < 0 ? '.L' : '.R';
    bone('Thigh' + side, 'Spine', hip, knee);
    bone('Shin' + side, 'Thigh' + side, knee, foot);
    bone('Foot' + side, 'Shin' + side, foot, add(foot, P(dir, 0, 6)));
  }
  for (const { dir, shoulder, elbow, wrist, tip } of r.arms) {
    const side = dir < 0 ? '.L' : '.R';
    const limb = r.bird ? 'Wing' : 'Arm',
      mid = r.bird ? 'Carpal' : 'Forearm',
      end = r.bird ? 'Feather' : 'Hand';
    bone(limb + side, 'Chest', shoulder, elbow);
    bone(mid + side, limb + side, elbow, wrist);
    bone(end + side, mid + side, wrist, tip || add(wrist, times(sub(wrist, elbow), 0.38)));
  }
  bone('Tail', 'Spine', r.tail[0], r.tail[6]);
  bone('TailTip', 'Tail', r.tail[6], r.tail[12]);
  if (r.panda && action === 'signature') bone('Bamboo', 'Head', r.meal, add(r.meal, times(r.bambooDir, 24)));
  if (r.duck && action === 'reaction') bone('Phone', 'Chest', r.phone(P(0, -12, 0)), r.phone(P(0, 12, 0)));
  if (r.beaver && action === 'affection') bone('Heart', 'Chest', r.gift, add(r.gift, P(0, 10, 0)));
  if (r.ham && action !== 'reaction') bone('Seed', 'Head', r.seed, add(r.seed, P(0, 4, 0)));
  const face = [X, Y, Z].map((axis) => v(r.headSpin(axis)));
  if (beat !== null) return { bones, face };
  const active = new Set(bones.map((b) => b.name));
  for (const part of parts) {
    for (const link of part.rings || [part])
      if (!active.has(link.bone)) throw Error('No bone for ' + id + ' ' + link.bone);
  }
  const keys = Array.from({ length: 25 }, (_, i) => ({
    frame: 1 + 2 * i,
    ...capture(id, action, time, (Math.PI * i) / 12),
  }));
  return { id, name: r.a.label, action, time, bones, parts, face, keys, measurements: ctx.PawForms[id] };
}
// Two-second secondary performance in the held pose. The full stand-up, landing,
// squashing and prop entrances are evaluated continuously by the interactive rig.
// These beats use the same joint solver, with both feet locked to the contact pose.
function perform(id, p, a) {
  const { sin, cos } = Math;
  const rock = sin(a),
    lean = sin(2 * a),
    dip = 0.5 - 0.5 * cos(a);
  p.bob += 0.43 * rock;
  p.tilt += 0.024 * rock;
  if (id === 'panda') {
    p.nod += 0.73 * sin(3 * a);
    p.twist += 0.086 * rock;
    p.chew += (0.52 - 0.48 * cos(3 * a) - p.chew) * 0.77 * (1 - cos(3 * a)) * 0.5;
    p.clock += a;
  } else if (id === 'redpanda') {
    p.slide += 1.47 * rock;
    p.bob += 0.68 * lean;
    p.twist -= 0.125 * rock;
    p.ear += 0.201 * lean;
    p.tail += 0.64 * rock;
    p.clock += (a * 5) / 2.8;
  } else if (id === 'beaver') {
    p.clock += (a * 3) / 3.4;
    p.nod += 0.89 * lean;
    p.tilt -= 0.076 * lean;
    p.tail += 0.38 * rock;
  } else if (id === 'rabbit') {
    p.clock += a;
    p.listen += 0.36 * lean;
    p.ear += 0.177 * rock;
    p.twist += 0.233 * rock;
    p.tilt -= 0.086 * rock;
    p.nod += 0.58 * lean;
  } else if (id === 'hamster') {
    p.chew += 0.35 * sin(6 * a);
    p.tilt -= 0.079 * rock;
    p.nod += 0.65 * sin(6 * a);
    p.twist += 0.076 * rock;
  } else if (id === 'teddy') {
    p.tail += 0.83 * sin(4 * a);
    p.ear += 0.13 * lean;
    p.twist += 0.17 * rock;
    p.slide += 0.93 * rock;
    p.nod -= 1.36 * lean;
    p.bow -= 0.096 * dip;
  } else if (id === 'pig') {
    p.ear += 0.126 * lean;
    p.nod -= 0.87 * lean;
    p.twist += 0.16 * rock;
    p.tail += 0.53 * sin(3 * a);
  } else if (id === 'duck') {
    p.twist += 0.158 * rock;
    p.flap -= 0.265 * (1 - cos(3 * a)) * 0.5;
    p.tail += 0.49 * lean;
  } else if (id === 'chick') {
    p.twist += 0.243 * rock;
    p.tilt += 0.096 * lean;
    p.peck += 0.09 * dip;
    p.flap += 0.069 * dip;
  }
}
// Keep the comic pose readable. Ears, neck, wrists and tail follow separate
// beats. No animated texture or sequence of flat sprites is used here.
function acting(id, p, a) {
  const { sin, cos } = Math;
  const nod = sin(a),
    slow = 0.5 - 0.5 * cos(a),
    tap = sin(2 * a);
  p.tilt += 0.038 * nod;
  p.bob += 0.39 * nod;
  if (id === 'panda') {
    p.nod += 1.17 * tap;
    p.lean -= 0.048 * slow;
    p.ear += 0.15 * tap;
    p.twist -= 0.043 * nod;
    p.belly += 0.146 * slow;
  } else if (id === 'redpanda') {
    p.slide += 0.95 * nod;
    p.nod -= 0.81 * tap;
    p.ear += 0.26 * nod;
    p.twist += 0.066 * tap;
    p.tail += 0.62 * tap;
    p.flick -= 0.108 * slow;
  } else if (id === 'beaver') {
    p.twist -= 0.13 * nod;
    p.tilt += 0.081 * tap;
    p.flick += 0.224 * slow;
    p.tail -= 0.58 * nod;
    p.hideR += 0.17 * slow;
  } else if (id === 'rabbit') {
    p.nod += 0.69 * tap;
    p.tilt += 0.046 * nod;
    p.ear += 0.13 * tap;
    p.twist += 0.107 * nod;
    p.listen += 0.25 * nod;
    p.earR += 0.085 * slow;
  } else if (id === 'hamster') {
    p.tilt += 0.07 * sin(3 * a);
    p.twist += 0.067 * nod;
    p.nod += 0.89 * tap;
    p.ear -= 0.22 * tap;
    p.bob += 0.25 * tap;
  } else if (id === 'teddy') {
    p.tail += 0.88 * sin(3 * a);
    p.ear += 0.178 * tap;
    p.tilt -= 0.141 * slow;
    p.twist += 0.167 * nod;
    p.liftR -= 0.069 * slow;
  } else if (id === 'pig') {
    p.ear += 0.251 * tap;
    p.twist += 0.11 * nod;
    p.tail += 0.55 * tap;
    p.nod += 0.94 * sin(3 * a);
    p.slide += 0.67 * nod;
  } else if (id === 'duck') {
    // The phone has its own bone. Its supporting wing, posing wing and
    // head all follow the swipe while the two planted feet stay put.
    p.swipe -= 0.245 * slow;
    p.twist += 0.177 * nod;
    p.tail += 0.59 * tap;
    p.tilt += 0.041 * nod;
    p.nod -= 1.31 * slow;
  } else if (id === 'chick') {
    p.twist += 0.172 * nod;
    p.tilt += 0.07 * tap;
    p.nod -= 1.1 * slow;
    p.flap -= 0.14 * (1 - cos(3 * a));
    p.lean += 0.036 * tap;
  }
}
// Hold the friendly gesture, preserving the contact between either paw and
// its prop. The soft joints carry the pulse from the chest to the extremities.
function greet(id, p, a) {
  const { sin, cos } = Math;
  const swing = sin(a),
    pair = sin(2 * a),
    ease = 0.5 - 0.5 * cos(a);
  p.tilt += 0.038 * swing;
  p.bob += 0.53 * pair;
  if (id === 'panda') {
    p.twist += 0.102 * swing;
    p.nod -= 1.27 * ease;
    p.invite -= 0.065 * (1 - cos(2 * a));
    p.ear += 0.21 * pair;
  } else if (id === 'redpanda') {
    p.clock += 0.357 * swing;
    p.joy += 0.44 * pair;
    p.twist += 0.105 * swing;
    p.tail += 0.461 * pair;
    p.ear += 0.13 * pair;
  } else if (id === 'beaver') {
    p.joy -= 0.67 * ease;
    p.slide += 0.69 * swing;
    p.twist += 0.162 * swing;
    p.flick += 0.15 * pair;
    p.tail += 0.44 * swing;
  } else if (id === 'rabbit') {
    p.tilt -= 0.167 * swing;
    p.twist += 0.103 * pair;
    p.nod += 1.25 * pair;
    p.loveEars -= 0.055 * ease;
  } else if (id === 'hamster') {
    p.offer -= 0.23 * ease;
    p.twist += 0.07 * swing;
    p.nod -= 0.97 * pair;
    p.tilt += 0.033 * pair;
  } else if (id === 'teddy') {
    p.ear += 0.36 * pair;
    p.tail += 0.89 * sin(3 * a);
    p.twist += 0.166 * swing;
    p.nod += 1.38 * pair;
    p.leap -= 0.052 * ease;
  } else if (id === 'pig') {
    // Both forearms press against the cheeks. Keep their shoulder area
    // soft while the ears and tail do most of the work.
    p.tilt += 0.031 * pair - 0.014 * swing;
    p.ear += 0.31 * pair;
    p.tail += 0.52 * sin(3 * a);
    p.twist += 0.076 * swing;
  } else if (id === 'duck') {
    p.twist += 0.132 * swing;
    p.lean -= 0.093 * ease;
    p.tail += 0.4 * pair;
    p.flap -= 0.14 * pair;
    p.send -= 0.09 * ease;
  } else if (id === 'chick') {
    p.tilt += 0.067 * swing;
    p.twist += 0.157 * swing;
    p.flap -= 0.18 * (1 - cos(3 * a));
    p.nod += 0.91 * pair;
  }
}
const [file, ...args] = process.argv.slice(2);
const action = args.includes('--affection')
  ? 'affection'
  : args.includes('--reactions')
    ? 'reaction'
    : 'signature';
const names = args.filter((v) => !['--reactions', '--affection'].includes(v));
const data = (names.length ? names : Object.keys(phases)).map((id) => {
  const animal = PawRig.ANIMALS[id];
  const instant = action === 'affection' ? animal.warmPeak : action === 'reaction' ? animal.peak : phases[id];
  return capture(id, action, instant);
});
fs.writeFileSync(file, JSON.stringify(data));
