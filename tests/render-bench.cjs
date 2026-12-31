// Timing probe for the same pose selection and draw path at two sizes.
// Optionally compare a previous site/ folder. Prints measurements only.
'use strict';
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const before = args.indexOf('--before');
if (before !== -1 && !args[before + 1]) throw Error('Expected a site/ directory after --before');
const source = path.resolve(__dirname, '..', 'site');
const builds = before < 0 ? { current: source } : { before: path.resolve(args[before + 1]), current: source };

async function measure(page, { scale, readback }) {
  return page.evaluate(
    ({ scale, readback }) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const ids = Object.keys(PawRig.ANIMALS);
      const actions = [
        'walk',
        'idle',
        'roll',
        'run',
        'sit',
        'reaction',
        'signature',
        'affection',
        'roll',
        'walk',
      ];
      const frames = [],
        roll = [];
      for (let j = -3; j < 10; j++)
        for (let i = 0; i < ids.length; i++)
          for (let k = 0; k < actions.length; k++) {
            const id = ids[i],
              name = actions[k];
            const start = performance.now();
            PawRig.coat = id;
            const pose = PawClips.clips[name].pose(((j + 4) * 0.397 + k * 0.23 + i * 0.097) % 1);
            pose.root.yaw += 1.32 * k + j;
            const frame = PawPaint.prepare?.(pose);
            const box = frame ? frame.box : PawPaint.bounds(pose);
            const opts = PawPaint.fit(box, { x: 128, y: 175, scale: scale * PawRig.ANIMALS[id].scale }, 256, 256);
            g.clearRect(0, 0, 256, 256);
            if (frame) frame.draw(g, opts);
            else PawRig.draw(g, pose, opts);
            if (readback) g.getImageData(0, 0, 256, 256);
            const time = performance.now() - start;
            if (j >= 0) {
              frames.push(time);
              if (name === 'roll') roll.push(time);
            }
          }
      const at = (xs, p) => xs[Math.ceil(xs.length * p) - 1];
      frames.sort((a, b) => a - b);
      roll.sort((a, b) => a - b);
      return {
        count: frames.length,
        p50: at(frames, 0.5),
        p95: at(frames, 0.95),
        p99: at(frames, 0.99),
        rollP95: at(roll, 0.95),
        over16ms67: frames.filter((t) => t > 1000 / 60).length,
      };
    },
    { scale, readback },
  );
}

(async () => {
  const browser = await chromium.launch({
    executablePath: path.resolve(
      process.env['ProgramFiles(x86)'],
      'Microsoft',
      'Edge',
      'Application',
      'msedge.exe',
    ),
    args: ['--mute-audio'],
  });
  try {
    const results = [];
    const profiles = [
      { scale: 1, readback: true },
      { scale: 2.4, readback: false },
    ];
    for (let i = 0; i < 3; i++)
      for (const profile of profiles) {
        const tasks = Object.entries(builds);
        if ((i + (profile.readback ? 0 : 1)) % 2 === 1) tasks.reverse();
        for (const [build, dir] of tasks) {
          const pg = await browser.newPage();
          for (const file of ['forms', 'pixels', 'rig', 'structure', 'sculpt', 'paint', 'motion']) {
            const nested = path.join(dir, 'engine', file + '.js');
            await pg.addScriptTag({ path: fs.existsSync(nested) ? nested : path.join(dir, file + '.js') });
          }
          const stats = await measure(pg, profile);
          const row = {
            round: i + 1,
            build,
            ...profile,
            ...Object.fromEntries(Object.entries(stats).map(([n, v]) => [n, +v.toFixed(2)])),
          };
          results.push(row);
          await pg.close();
          console.log(JSON.stringify(row));
        }
      }
    const median = [];
    for (const profile of profiles)
      for (const build of Object.keys(builds)) {
        const group = results.filter((r) => r.build === build && r.scale === profile.scale);
        const stat = (n) => group.map((r) => r[n]).sort((a, b) => a - b)[1];
        median.push({
          build,
          ...profile,
          framesPerRound: stat('count'),
          p50: stat('p50'),
          p95: stat('p95'),
          p99: stat('p99'),
          rollP95: stat('rollP95'),
          over16ms67: stat('over16ms67'),
        });
      }
    console.log(browser.version() + ' · Median of 3 runs (ms), 270 warm-up frames per run');
    console.table(median);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
