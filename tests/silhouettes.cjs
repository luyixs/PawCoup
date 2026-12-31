// Regression tests run on the finished projected matte. A connected skeleton alone
// cannot detect a string of bumps, or an ear that has narrowed at its middle joint.
'use strict';
const { chromium } = require('playwright-core'),
  fs = require('node:fs'),
  path = require('node:path');
process.chdir(path.join(__dirname, '..'));
const browserTest = (full) => {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const { abs, sin, cos, min, max, round, hypot, PI } = Math;
  let total = 0,
    stamp = '',
    small = 0,
    largest = 0;
  const loose = [],
    snags = [],
    specks = {};
  let n = 0,
    k = 0,
    q,
    matte,
    stack;
  function resize(size, scale) {
    n = size;
    k = scale;
    canvas.width = canvas.height = n;
    stack = new Int32Array(n * n);
    matte = new Uint8Array(n * n);
  }
  function pos(p) {
    return { x: n * 0.5 + p.x * k, y: n * 0.77 + p.y * k };
  }
  const inside = (x, y) => !!matte[round(x) + n * round(y)];
  function pixels(p, packed = false) {
    // Grains are loose on the ground. They are not part of the chick.
    if (PawRig.coat === 'chick') p.prop = 0;
    g.clearRect(0, 0, n, n);
    q = PawRig.draw(g, p, {
      x: n * 0.5,
      y: n * 0.77,
      scale: k,
      quality: packed ? 2 : k === 1 ? 1.6 : 4.3,
      fx: false,
      outline: false,
      shadow: false,
      silhouette: true,
    });
    const a = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < n * n; i++) matte[i] = +(a[i * 4 + 3] >= (packed ? 128 : 96));
    total++;
  }
  function flood() {
    let count = 0;
    const pieces = [],
      sites = [];
    for (let i = 0; i < n * n; i++)
      if (matte[i]) {
        let end = 1;
        matte[i] = 0;
        stack[0] = i;
        for (let k = 0; k < end; k++) {
          const at = stack[k];
          if (at < n || at >= n * (n - 1) || at % n === 0 || at % n === n - 1) throw Error('Test crop ' + stamp);
          for (let y = at - n; y <= at + n; y += n)
            for (let x = y - 1; x <= y + 1; x++)
              if (matte[x]) {
                matte[x] = 0;
                stack[end++] = x;
              }
        }
        pieces.push(end);
        count += end;
        if (end < 80) sites.push([i % n, Math.floor(i / n)]);
      }
    if (count < 540) throw Error('Missing silhouette ' + stamp);
    if (pieces.length > 1) {
      pieces.sort((a, b) => b - a);
      largest = max(largest, pieces[1]);
      loose.push([stamp, pieces, sites]);
      if (pieces[1] < 3) {
        small++;
        const id = stamp.split('/')[0];
        specks[id] = (specks[id] || 0) + 1;
      }
    }
  }
  resize(204, 1);
  const ids = Object.keys(PawRig.ANIMALS);
  for (const id of ids) {
    PawRig.coat = id;
    for (const [key, c] of Object.entries(PawClips.clips)) {
      // Distribute the full action across front, side, back and oblique cameras.
      for (let h = 0; h < (full ? 8 : 1); h++)
        for (let i = 0; i < c.frames; i++) {
          const t = i / (c.frames - (c.loop ? 0 : 1));
          const p = c.pose(t);
          p.root.yaw += (full ? h : i % 8) * PI * 0.25;
          stamp = id + '/' + key + '/' + i + '/' + h;
          pixels(p);
          flood();
        }
    }
    const c = PawClips.clips.signature;
    for (let h = 0; h < 8; h++)
      for (let i = 0; i < 18; i++) {
        const p = c.pose((i + 0.5) / 18);
        p.root.yaw += h * PI * 0.25 + 0.18;
        stamp = id + '/signature/' + h + '/' + i;
        pixels(p);
        flood();
      }
  }
  // A tight ball can still have a gap between the ear and the crown.
  // Flood the background at twice model resolution, without a white
  // outline or shadows. A trapped clear pixel is an interior hole.
  let folded = 0,
    holes = 0;
  function noHoles() {
    let tail = 1;
    stack[0] = 0;
    matte[0] = 2;
    const visit = (q) => {
      if (!matte[q]) {
        matte[q] = 2;
        stack[tail++] = q;
      }
    };
    for (let i = 0; i < tail; i++) {
      const q = stack[i];
      if (q >= n) visit(q - n);
      if (q + n < n * n) visit(q + n);
      if (q % n !== 0) visit(q - 1);
      if (q % n < n - 1) visit(q + 1);
    }
    let trapped = 0;
    for (let i = 0; i < matte.length; i++) {
      if (!matte[i]) trapped++;
      if (matte[i] === 2) matte[i] = 0;
    }
    if (trapped) {
      holes++;
      snags.push({ stamp, trapped });
    }
    folded++;
  }
  if (full) {
    resize(240, 2);
    for (const id of ids) {
      PawRig.coat = id;
      for (let d = 0; d < 12; d++)
        for (let j = 0; j <= 16; j++) {
          const p = PawClips.clips.roll.pose(0.22 + (0.5 * j) / 16);
          p.root.yaw += (d * PI) / 6;
          stamp = id + '/packed/' + d + '/' + j;
          pixels(p, true);
          noHoles();
          flood();
        }
    }
  }
  const defects = { arms: 0, ears: 0 };
  const testArc = (name, samples, limit) => {
    // A smooth taper has a single wide region. Inspect both sides of it.
    const widths = samples.slice(1, -1).map((d, i) => (d * 2 + samples[i] + samples[i + 2]) / 4);
    const m = widths.indexOf(max(...widths));
    let regression = 0;
    for (const part of [widths.slice(0, m + 1), widths.slice(m).reverse()]) {
      let peak = 0;
      for (const w of part) {
        peak = max(peak, w);
        regression = max(regression, peak - w);
      }
    }
    defects[name] = max(defects[name], regression);
    if (regression > limit) snags.push({ stamp, name, regression, widths });
  };
  resize(568, 3.7);
  let profiles = 0,
    minTip = Infinity;
  for (const id of ['redpanda', 'rabbit']) {
    PawRig.coat = id;
    for (let i = 0; i <= 16; i++) {
      const t = 0.37 + i * 0.022;
      const p = PawClips.clips.signature.pose(t);
      stamp = id + '/outline/' + i;
      pixels(p);
      const view = (point) => pos(q.view(point));
      for (let j = 0; j < 2; j++) {
        const { dir, shoulder, wrist } = q.arms[j];
        const ear = q.ears[j];
        if (id === 'redpanda') {
          const x0 = view(q.head).x,
            lower = view(shoulder).y + 4 * k,
            upper = view(wrist).y - 5 * k;
          const edge = [];
          for (let v = 0; v <= 36; v++) {
            let x = 0,
              y = upper + ((lower - upper) * v) / 36;
            for (let r = 0; r < 54 * k; r++) if (inside(x0 + dir * r, y)) x = r;
            edge.push(x / k);
          }
          testArc('arms', edge, 0.81);
          const earY = view(q.onHead(ear.tip)).y;
          let pawY = lower;
          for (let y = round(earY - 8 * k); y < lower; y++)
            for (let r = round(k * 28.2); r < k * 44; r++) if (inside(x0 + dir * r, y)) pawY = min(pawY, y);
          minTip = min(minTip, (pawY - earY) / k);
          if (pawY < earY + 2.9 * k) snags.push({ stamp, earY, pawY });
        } else {
          const a = view(q.onHead(ear.base)),
            b = view(q.onHead(ear.tip)),
            c = view(q.onHead(ear.mid));
          const ctrl = { x: 2 * c.x - (a.x + b.x) / 2, y: 2 * c.y - (a.y + b.y) / 2 };
          const widths = [];
          for (let l = 0; l < 27; l++) {
            const t = 0.249 + l * 0.027,
              u = 1 - t;
            const x = u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x;
            const y = u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y;
            const dx = u * (ctrl.x - a.x) + t * (b.x - ctrl.x),
              dy = u * (ctrl.y - a.y) + t * (b.y - ctrl.y),
              len = hypot(dx, dy);
            let width = 0;
            for (const sign of [-1, 1])
              for (let h = 0.5; h < k * 10; h += 0.5) {
                if (!inside(x + (sign * h * dy) / len, y - (sign * h * dx) / len)) break;
                width += 0.5 / k;
              }
            widths.push(width);
          }
          testArc('ears', widths, 0.92);
        }
        profiles++;
      }
    }
  }
  return {
    total,
    folded,
    holes,
    profiles,
    minTip,
    defects,
    small,
    specks,
    largest,
    loose: loose.length,
    examples: loose.slice(0, 20),
    snags: snags.length,
    first: snags[0],
  };
};
(async () => {
  const b = await chromium.launch({
    executablePath: process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
    args: ['--mute-audio'],
  });
  try {
    const p = await b.newPage();
    for (const key of ['forms', 'pixels', 'rig', 'structure', 'sculpt', 'paint', 'motion'])
      await p.addScriptTag({ path: 'site/engine/' + key + '.js' });
    const result = await p.evaluate(browserTest, process.argv.includes('--full'));
    console.log(JSON.stringify(result));
    if (result.loose || result.snags) process.exitCode = 1;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
