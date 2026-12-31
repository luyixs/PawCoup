// Build Windows cursor files from the local rig. This step requires Node and playwright-core only at build time.
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright-core');
process.chdir(__dirname);
const bin = (n, bytes = 4) => {
  let b = Buffer.alloc(bytes);
  b.writeUIntLE(n, 0, bytes);
  return b;
};
const concat = (...xs) => Buffer.concat(xs);
function makeCur(raw, n, x, y, icon = false) {
  const data = Buffer.from(raw, 'base64'),
    stride = Math.ceil(n / 32) * 4,
    mask = Buffer.alloc(stride * n),
    bgra = Buffer.alloc(n * n * 4);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      const p = 4 * (r * n + c),
        q = 4 * ((n - r - 1) * n + c);
      bgra[p] = data[q + 2];
      bgra[p + 1] = data[q + 1];
      bgra[p + 2] = data[q];
      bgra[p + 3] = data[q + 3];
      if (!data[q + 3]) mask[r * stride + (c >> 3)] |= 128 >> (c % 8);
    }
  const dib = concat(
    bin(40),
    bin(n),
    bin(n * 2),
    bin(1, 2),
    bin(32, 2),
    bin(0),
    bin(bgra.length),
    Buffer.alloc(16),
    bgra,
    mask,
  );
  return concat(
    bin(0, 2),
    bin(icon ? 1 : 2, 2),
    bin(1, 2),
    Buffer.from([n, n, 0, 0]),
    bin(icon ? 1 : x, 2),
    bin(icon ? 32 : y, 2),
    bin(dib.length),
    bin(22),
    dib,
  );
}
function chunk(t, b) {
  return concat(Buffer.from(t), bin(b.length), b, Buffer.alloc(b.length % 2));
}
function ani(frames, seconds) {
  const n = frames.length,
    rate = Math.max(1, Math.round((60 * seconds) / n));
  const timings = Array.from({ length: n }, (_, i) =>
    bin(Math.max(1, Math.round(((i + 1) * seconds * 60) / n) - Math.round((i * seconds * 60) / n))),
  );
  const head = concat(...[36, n, n, 0, 0, 0, 0, rate, 1].map((v) => bin(v)));
  return chunk(
    'RIFF',
    concat(
      Buffer.from('ACON'),
      chunk('anih', head),
      chunk('rate', concat(...timings)),
      chunk('LIST', concat(Buffer.from('fram'), ...frames.map((f) => chunk('icon', f)))),
    ),
  );
}

(async () => {
  process.chdir(path.resolve(__dirname, '..'));
  const browser = await chromium.launch({
    executablePath: process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
    args: ['--mute-audio'],
  });
  try {
    fs.mkdirSync('cursors', { recursive: true });
    const page = await browser.newPage();
    for (const mod of ['forms', 'pixels', 'rig', 'structure', 'sculpt', 'paint', 'motion'])
      await page.addScriptTag({ path: 'site/engine/' + mod + '.js' });
    for (const id of await page.evaluate(() => Object.keys(PawRig.ANIMALS))) {
      for (const key of ['idle', 'walk', 'run', 'roll', 'loading', 'signature', 'reaction', 'affection']) {
        const { frames, seconds, icon } = await page.evaluate(
          ({ id, key }) => {
            PawRig.coat = id;
            const cv = document.createElement('canvas');
            cv.width = cv.height = 64;
            const ctx = cv.getContext('2d', { willReadFrequently: true }),
              clip = PawClips.clips[key];
            // ANI timing is measured in 1/60-second ticks. Match the sampling instants
            // to the tick schedule instead of reusing the sparse inspection frames.
            const fps = ['walk', 'run', 'roll'].includes(key) ? 60 : 30;
            const n = Math.max(1, Math.round(clip.duration * fps));
            const ticks = Math.round(clip.duration * 60);
            const poses = Array.from({ length: n }, (_, i) => {
              const p = clip.pose(Math.round((i * ticks) / n) / ticks);
              p.root.yaw += key === 'walk' ? -1.87 : key === 'run' ? -1.21 : key === 'roll' ? -1.31 : -0.24;
              return p;
            });
            const { xmin, xmax, ymin, ymax } = PawPaint.envelope(poses);
            const scale = Math.min(55 / (xmax - xmin), 55 / (ymax - ymin));
            function draw(p, marker) {
              ctx.clearRect(0, 0, 64, 64);
              const center = marker ? 34 : 32;
              PawRig.draw(ctx, p, {
                x: center - (xmin + xmax) * 0.5 * scale,
                y: center - (ymin + ymax) * 0.5 * scale,
                scale,
                shadow: false,
                quality: 2.85,
              });
              if (marker) {
                ctx.beginPath();
                ctx.arc(4, 4, 2.9, 0, Math.PI * 2);
                ctx.fillStyle = '#211f25';
                ctx.fill();
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 1.55;
                ctx.stroke();
              }
              return btoa(String.fromCharCode(...ctx.getImageData(0, 0, 64, 64).data));
            }
            return {
              frames: poses.map((p) => draw(p, true)),
              seconds: clip.duration,
              icon: draw(poses[0], false),
            };
          },
          { id, key },
        );
        const curs = frames.map((f) => makeCur(f, 64, 4, 4));
        if (key === 'idle') {
          fs.writeFileSync('cursors/' + id + '.cur', curs[0]);
          if (id === 'panda') fs.writeFileSync('native/ui/paw.ico', makeCur(icon, 64, 0, 0, true));
        }
        fs.writeFileSync('cursors/' + id + '-' + key + '.ani', ani(curs, seconds));
      }
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
