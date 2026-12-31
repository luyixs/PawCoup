// Export the exact four collections shown in the offline album. Decode every
// animation before accepting it and prepare a smaller GIF for chat apps.
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const base = path.resolve(__dirname, '..');
const sets = { reaction: '小剧场', affection: '撒娇', signature: '招牌动作', sit: '日常' };
const manifest = process.argv.includes('--manifest');
const verify = manifest || process.argv.includes('--verify');
const only = process.argv.find((v) => v.startsWith('--animal='))?.slice(9);
async function capture(spec) {
  const { png, loop } = PawStickers;
  const toBase64 = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  return [await toBase64(await png(spec)), await toBase64(await loop(spec))];
}
async function decode({ src, type, n, width, ms, returnFrames, spec }) {
  const decoder = new ImageDecoder({ data: Uint8Array.from(atob(src), (a) => a.charCodeAt(0)), type });
  try {
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    if (track.frameCount !== n || (n > 1 && (!track.animated || track.repetitionCount !== Infinity)))
      throw Error('Bad animation structure ' + type + ' ' + track.frameCount + '/' + n);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = width;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const gifFrame = document.createElement('canvas');
    gifFrame.width = gifFrame.height = 240;
    const small = gifFrame.getContext('2d', { willReadFrequently: true });
    small.imageSmoothingEnabled = true;
    small.imageSmoothingQuality = 'high';
    const frames = [];
    let time = 0,
      minPad = width,
      maxPixels = 0,
      minPixels = width * width,
      before = null,
      changes = 0;
    for (let i = 0; i < n; i++) {
      const { image, complete } = await decoder.decode({ frameIndex: i });
      if (!complete || image.displayWidth !== width || image.displayHeight !== width)
        throw Error('Bad dimensions ' + type);
      time += (image.duration || 0) / 1000;
      g.clearRect(0, 0, width, width);
      g.drawImage(image, 0, 0);
      image.close();
      const data = g.getImageData(0, 0, width, width).data;
      if (spec) {
        const expected = PawStickers.still(spec).getContext('2d').getImageData(0, 0, width, width).data;
        if (!expected.every((value, index) => Math.abs(value - data[index]) <= 1))
          throw Error('PNG does not match the selected pose of ' + spec.id + '/' + spec.key);
      }
      let pixels = 0,
        delta = 0;
      for (let y = 0, k = 3; y < width; y++)
        for (let x = 0; x < width; x++, k += 4) {
          if (data[k] > 24) {
            pixels++;
            minPad = Math.min(minPad, x, width - x - 1, y, width - y - 1);
          }
          if (before) delta += Math.abs(before[k] - data[k]);
        }
      before = data;
      if (delta >= 255 * 4) changes++;
      maxPixels = Math.max(maxPixels, pixels);
      minPixels = Math.min(minPixels, pixels);
      if (returnFrames) {
        small.clearRect(0, 0, 240, 240);
        small.drawImage(canvas, 0, 0, 240, 240);
        frames.push(gifFrame.toDataURL().split(',')[1]);
      }
    }
    if (minPad < 3 || minPixels < width * width * 0.044 || maxPixels > width * width * 0.89)
      throw Error('Coverage or clipping ' + JSON.stringify({ type, minPad, minPixels, maxPixels }));
    if (n > 1 && (changes < n / 4 || Math.abs(time - ms) > 1))
      throw Error('Unexpected timing ' + JSON.stringify({ type, n, time, ms, changes }));
    return { minPad, frames, time };
  } finally {
    decoder.close();
  }
}
(async () => {
  const b = await chromium.launch({
    executablePath: process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
    args: ['--mute-audio'],
  });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'PawCoup-stickers-'));
  try {
    // WebCodecs ImageDecoder is available on the local file origin.
    const page = await b.newPage({ reducedMotion: 'reduce' });
    const url = require('node:url').pathToFileURL(path.join(base, 'site', 'index.html'));
    url.hash = 'expressions';
    await page.goto(url.href);
    const ids = await page.evaluate(() => Object.keys(PawRig.ANIMALS));
    if (only) assert(ids.includes(only));
    const paths = [];
    let files = 0,
      frames = 0,
      edge = Infinity;
    for (const [key, series] of Object.entries(sets)) {
      const dir = path.join(base, 'stickers', series);
      if (!verify) fs.mkdirSync(dir, { recursive: true });
      for (const [i, id] of ids.entries()) {
        if (only && only !== id) continue;
        const [spec, ms] = await page.evaluate(
          ({ id, key }) => {
            PawRig.coat = id;
            return [PawStickers.pick(id, key), Math.round(PawClips.clips[key].duration * 1000)];
          },
          { id, key },
        );
        const name = '0' + (i + 1) + '-' + spec.label + (key === 'sit' ? '' : '-' + spec.name);
        const dest = path.join(dir, name);
        const n = Math.round(ms / 40);
        const [still, anim] = verify
          ? ['png', 'webp'].map((ext) => fs.readFileSync(dest + '.' + ext, 'base64'))
          : await page.evaluate(capture, spec);
        const stat = await page.evaluate(decode, { src: still, type: 'image/png', n: 1, width: 512, spec });
        const motion = await page.evaluate(decode, {
          src: anim,
          type: 'image/webp',
          n,
          width: 384,
          ms,
          returnFrames: !verify,
        });
        if (!verify) {
          fs.writeFileSync(dest + '.png', Buffer.from(still, 'base64'));
          fs.writeFileSync(dest + '.webp', Buffer.from(anim, 'base64'));
          const names = motion.frames.map((src, j) => {
            const filename = path.join(work, String(j).padStart(4, '0') + '.png');
            fs.writeFileSync(filename, Buffer.from(src, 'base64'));
            return filename;
          });
          try {
            execFileSync(
              'ffmpeg',
              [
                '-v',
                'error',
                '-y',
                '-nostdin',
                '-framerate',
                '25',
                '-i',
                path.join(work, '%04d.png'),
                '-filter_complex',
                'split[a][b];[a]palettegen=stats_mode=full:reserve_transparent=1:max_colors=255[p];[b][p]paletteuse=alpha_threshold=120:dither=bayer:bayer_scale=5',
                '-loop',
                '0',
                dest + '.gif',
              ],
              { stdio: 'inherit' },
            );
          } finally {
            for (const file of names) fs.unlinkSync(file);
          }
        }
        const gif = await page.evaluate(decode, {
          src: fs.readFileSync(dest + '.gif', 'base64'),
          type: 'image/gif',
          n,
          width: 240,
          ms,
        });
        edge = Math.min(edge, stat.minPad, motion.minPad, gif.minPad);
        for (const ext of ['png', 'webp', 'gif']) paths.push(['stickers', series, name + '.' + ext].join('/'));
        files += 3;
        frames += 1 + 2 * n;
        if (!manifest)
          console.log(series, name, n + ' frames each, min padding', stat.minPad, motion.minPad, gif.minPad);
      }
    }
    // Escape non-ASCII filenames for Windows PowerShell 5 pipelines.
    if (manifest) {
      assert.equal(new Set(paths).size, 108);
      console.log(
        JSON.stringify(paths).replace(
          /[^\x20-\x7e]/g,
          (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
        ),
      );
    } else console.log('PASS', files, 'stickers,', frames, 'decoded frames, minimum padding', edge);
  } finally {
    await b.close();
    fs.rmdirSync(work);
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
