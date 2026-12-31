// All stills and motion previews are rendered by the same modules as the local pointer.
'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
process.chdir(path.resolve(__dirname, '..'));
for (const dir of ['media', 'docs']) fs.mkdirSync(dir, { recursive: true });
const requested = process.argv.slice(2);
const runs = [
  ['reactions', 160, 50, 'media/expressions'],
  ['affection', 132, 50, 'media/affection'],
  ['focus', 154, 50, 'media/flow'],
  ['gif', 100, 100 / 3.08, 'docs/animals'],
  ['reel', 576, 48, 'media/reel'],
];
// Three readable beats per animal, rendered directly from the live geometry.
function portraits() {
  const ids = Object.keys(PawRig.ANIMALS);
  const c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = 1536;
  c.height = 858;
  g.fillStyle = '#ebe8e1';
  g.fillRect(0, 0, c.width, c.height);
  for (const [i, id] of ids.entries()) {
    const ox = 12 + 508 * (i % 3),
      oy = 12 + 282 * Math.floor(i / 3);
    const name = PawRig.ANIMALS[id].label;
    g.fillStyle = '#fffdfa';
    g.beginPath();
    g.roundRect(ox, oy, 496, 270, 19);
    g.fill();
    g.fillStyle = '#312732';
    g.font = 'bold 19px "Microsoft YaHei"';
    g.textAlign = 'left';
    g.fillText(name, ox + 18, oy + 32);
    const labelWidth = g.measureText(name).width;
    g.fillStyle = '#ebe6dd';
    g.fillRect(ox + 30 + labelWidth, oy + 25, 448 - labelWidth, 1);
    for (const [col, key] of ['sit', 'reaction', 'affection'].entries()) {
      const spec = PawStickers.pick(id, key),
        p = PawStickers.sample(spec);
      const x = ox + 86 + 162 * col;
      const box = PawPaint.bounds(p, { coat: id });
      const camera = PawStickers.framing(box, 166, 183, 5);
      PawRig.draw(g, p, {
        coat: id,
        x: x - 83 + camera.x,
        y: oy + 42 + camera.y,
        scale: camera.scale,
        quality: 4.8,
        shadow: false,
      });
      g.textAlign = 'center';
      g.fillStyle = col === 0 ? '#807369' : '#523c32';
      g.font = '16px "Microsoft YaHei"';
      g.fillText(col === 0 ? '日常' : spec.name, x, oy + 248);
    }
  }
  return c.toDataURL().split(',')[1];
}
function render({ mode, frame, n }) {
  const ids = Object.keys(PawRig.ANIMALS),
    sheet = ['angles', 'motion', 'outline'].includes(mode);
  const focus = mode === 'focus',
    movie = frame >= 0,
    reaction = ['reactions', 'expressions', 'affection'].includes(mode);
  const c = document.createElement('canvas');
  const cellW = focus ? 462 : sheet ? 194 : 394,
    cellH = focus ? 432 : sheet ? 178 : 386;
  c.width = cellW * (focus ? 2 : sheet ? 8 : 3);
  c.height = cellH * (focus ? 1 : sheet ? 9 : 3);
  const g = c.getContext('2d', { willReadFrequently: true, alpha: false });
  g.fillStyle = reaction ? '#f5f2eb' : '#eeedeb';
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  const { sin, cos, PI, min, max } = Math;
  const phase = movie ? frame / n : 0,
    tau = 2 * PI;
  const stills = [0.57, 0.515, 0.643, 0.457, 0.534, 0.429, 0.663, 0.458, 0.723];
  const scales = [2.48, 2.395, 2.573, 1.961, 2.705, 2.59, 2.59, 2.421, 2.649];
  const facade = [-0.254, -0.116, -0.315, -0.145, -0.164, -0.445, -0.19, -0.31, -0.274];
  const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  function sequence(time, first) {
    const { clips, mix } = PawClips;
    const stage = (key, t) => clips[key].pose(t / clips[key].duration);
    let p = stage('idle', time),
      yaw = first;
    if (time >= 1.04) {
      const t = time - 1.04,
        walk = stage('walk', t);
      const progress = smooth(t / 0.385);
      p = mix(p, walk, progress);
      yaw = first + (1.19 - first) * smooth(t / 0.86) - 2.28 * smooth((t - 1.36) / 0.92);
    }
    if (time >= 3.71) {
      const k = smooth((time - 3.71) / 0.455);
      p = mix(p, stage('idle', time - 3.71), k);
      yaw += k * (first - yaw);
    }
    if (time >= 4.03) {
      const t = time - 4.03;
      p = mix(p, stage('signature', t), smooth(t / 0.266));
      yaw += 0.39 * sin((tau * t) / 3.08) * smooth(t / 0.51) * smooth((3.08 - t) / 0.5);
    }
    if (time >= 7.07) p = mix(p, stage('sit', time - 7.07), smooth((time - 7.07) / 0.55));
    if (time >= 7.73) p = stage('lieDown', time - 7.73);
    if (time >= 9.21) p = mix(p, stage('sleep', time - 9.21), smooth((time - 9.21) / 0.17));
    if (time >= 10.42) p = mix(p, stage('wake', time - 10.42), smooth((time - 10.42) / 0.19));
    if (time >= 11.57) p = mix(p, stage('idle', time - 12), smooth((time - 11.57) / 0.43));
    return [p, yaw];
  }
  for (const [i, id] of ids.entries()) {
    if (focus && i !== 1 && i !== 3) continue;
    PawRig.coat = id;
    const info = PawRig.ANIMALS[id];
    for (let j = 0; j < (sheet ? 8 : 1); j++) {
      const col = focus ? (i === 1 ? 0 : 1) : sheet ? j : i % 3;
      const row = focus ? 0 : sheet ? i : Math.floor(i / 3);
      let x = (col + 0.5) * cellW,
        y = row * cellH + (focus ? 377 : sheet ? 146 : [261, 265, 258, 270, 258, 247, 255, 265, 259][i]);
      let action = 'signature',
        t = stills[i],
        angle = facade[i],
        pose;
      let frameScale;
      if (reaction) {
        const spec = PawStickers.pick(id, mode === 'affection' ? 'affection' : 'reaction');
        action = spec.key;
        const box = PawStickers.plan(spec);
        const anchor = PawStickers.framing(box, cellW, cellH - 87, 15);
        x = col * cellW + anchor.x;
        y = row * cellH + anchor.y;
        frameScale = anchor.scale;
        t = movie ? phase : spec.time;
        angle = spec.angle;
      } else if (mode === 'focus' || mode === 'gif') {
        t = (phase + 0.451) % 1;
        angle += sin(phase * tau) * (focus ? 0.75 : 0.29);
      } else if (mode === 'angles') {
        t = 0.19;
        action = 'walk';
        angle = (j * PI) / 4;
      } else if (mode === 'motion') {
        t = j / 8;
        angle = -0.275;
      } else if (mode === 'outline') {
        [action, t, angle] = [
          ['idle', 0.18, 0.14],
          ['walk', 0.18, -0.96],
          ['run', 0.46, 1.36],
          ['signature', 0.28, -0.57],
          ['signature', stills[i], 0],
          ['signature', stills[i], 0.78],
          ['signature', stills[i], 2.14],
          ['sleep', 0.67, -0.72],
        ][j];
      } else if (mode === 'reel') {
        [pose, angle] = sequence(phase * 12, angle);
      }
      pose ??= PawClips.clips[action].pose(t);
      pose.root.yaw += angle;
      const silhouette = mode === 'outline';
      const k = frameScale
        ? frameScale
        : focus
          ? i === 1
            ? 3.32
            : 2.741
          : sheet
            ? id === 'rabbit'
              ? 1.091
              : id === 'redpanda'
                ? 1.18
                : 1.28
            : scales[i];
      const opt = {
        x,
        y,
        scale: k,
        bones: mode === 'bones',
        quality: movie ? (focus ? 4.61 : mode === 'gif' ? 2.64 : 3.35) : sheet ? 3.14 : 5.28,
        silhouette,
        outline: !silhouette,
      };
      const b = PawPaint.bounds(pose, { fx: !silhouette, outline: !silhouette });
      if (
        x + k * b.xmin < col * cellW ||
        x + k * b.xmax > (col + 1) * cellW ||
        y + k * b.ymin < row * cellH ||
        y + k * b.ymax > (row + 1) * cellH - (focus || sheet ? 0 : 87)
      )
        throw Error('Frame exceeds cell ' + [mode, frame, id, j, k, angle, JSON.stringify(b)].join(' '));
      PawRig.draw(g, pose, opt);
      if (!focus && !sheet) {
        g.fillStyle = '#29262a';
        g.font = 'bold 23px "Microsoft YaHei"';
        g.fillText(info.label, (col + 0.5) * cellW, row * cellH + 326);
        g.font = '17px "Microsoft YaHei"';
        g.fillStyle = '#676368';
        const caption = reaction
          ? info[action]
          : mode === 'reel'
            ? phase < 0.087
              ? '待机'
              : phase < 0.327
                ? '行走'
                : phase < 0.589
                  ? info.signature
                  : phase < 0.644
                    ? '坐下'
                    : phase < 0.767
                      ? '趴下'
                      : phase < 0.868
                        ? '睡觉'
                        : '睡醒'
            : info.signature;
        g.fillText(caption, (col + 0.5) * cellW, row * cellH + 355);
      }
    }
  }
  return c.toDataURL().split(',')[1];
}
async function movie(page, [mode, n, fps, file]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pawcoup-render-'));
  const sequence = path.join(dir, '%04d.png');
  const frames = [];
  try {
    for (let frame = 0; frame < n; frame++) {
      const bytes = await page.evaluate(render, { mode, frame, n });
      const pathOut = path.join(dir, String(frame).padStart(4, '0') + '.png');
      fs.writeFileSync(pathOut, Buffer.from(bytes, 'base64'));
      frames.push(pathOut);
      if (frame % 50 === 0) console.log(mode, frame, '/', n);
    }
    function encode(args) {
      execFileSync(
        'ffmpeg',
        ['-nostdin', '-y', '-v', 'error', '-framerate', String(fps), '-i', sequence, ...args],
        { stdio: 'inherit' },
      );
    }
    if (mode !== 'gif')
      encode([
        '-an',
        '-pix_fmt',
        'yuv420p',
        '-vcodec',
        'libx264',
        '-threads',
        '4',
        '-crf',
        '15',
        '-movflags',
        '+faststart',
        file + '.mp4',
      ]);
    if (mode !== 'reel') {
      const scale = ['reactions', 'affection'].includes(mode)
        ? 'fps=25,scale=870:852:flags=lanczos'
        : mode === 'focus'
          ? 'scale=770:360:flags=lanczos'
          : 'scale=850:832:flags=lanczos';
      encode([
        '-filter_complex',
        scale +
          ',split[a][b];[a]palettegen=stats_mode=diff:max_colors=248[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
        '-loop',
        '0',
        file + '.gif',
      ]);
    }
  } finally {
    for (const f of frames) fs.unlinkSync(f);
    fs.rmdirSync(dir);
  }
}
(async () => {
  const b = await chromium.launch({
    executablePath: process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
    args: ['--mute-audio'],
  });
  try {
    const page = await b.newPage();
    for (const name of ['forms', 'pixels', 'rig', 'structure', 'sculpt', 'paint', 'motion'])
      await page.addScriptTag({ path: 'site/engine/' + name + '.js' });
    await page.addScriptTag({ path: 'site/stickers.js' });
    if (!requested.includes('--only'))
      fs.writeFileSync('media/portraits.png', Buffer.from(await page.evaluate(portraits), 'base64'));
    if (!requested.includes('--only'))
      for (const mode of ['expressions', 'affection', 'cast', 'bones', 'angles', 'motion', 'outline']) {
        const bytes = await page.evaluate(render, { mode, frame: -1, n: 1 });
        fs.writeFileSync('media/' + mode + '.png', Buffer.from(bytes, 'base64'));
      }
    for (const run of runs) if (requested.includes('--' + run[0])) await movie(page, run);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
