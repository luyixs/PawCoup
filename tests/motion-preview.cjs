// Reproducible views of the rig, including a real controller-driven wheel take.
// Optional --before DIR uses a previous PawCoup site directory for direct comparison.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright-core');
const args = process.argv.slice(2);
const older = args.indexOf('--before');
const source = path.resolve(__dirname, '../site');
const files = ['forms', 'pixels', 'rig', 'structure', 'sculpt', 'paint', 'motion'];
const load = async (target, folder) => {
  for (const name of files) {
    const nested = path.join(folder, 'engine', name + '.js');
    await target.addScriptTag({ path: fs.existsSync(nested) ? nested : path.join(folder, name + '.js') });
  }
};
const output = (name) => path.resolve(__dirname, '../media', name);

function setup() {
  const { PI, sin, cos, round } = Math;
  const current = window;
  const old = window.frames[0];
  const sheet = document.createElement('canvas');
  const g = sheet.getContext('2d', { willReadFrequently: true });
  const palette = {
    ink: '#35272b',
    muted: '#77665e',
    ivory: '#fcfaf4',
    warm: '#f7eadb',
    green: '#dcece4',
    blue: '#e3edf3',
    pink: '#fae6df',
    yellow: '#f8ebc8',
  };
  const group = [
    ['panda', 'pig', 'hamster'],
    ['redpanda', 'teddy', 'beaver'],
    ['rabbit', 'duck', 'chick'],
  ];
  const ids = Object.keys(PawRig.ANIMALS);
  const label = (id) => PawRig.ANIMALS[id].label;
  function text(s, x, y, size, weight = 600, align = 'left', color = palette.ink) {
    g.font = weight + ' ' + size + 'px "Microsoft YaHei UI",sans-serif';
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  }
  function rect(x, y, w, h, c, r = 0) {
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
  }
  function start(w, h, c = palette.ivory) {
    if (sheet.width !== w) sheet.width = w;
    if (sheet.height !== h) sheet.height = h;
    rect(0, 0, w, h, c);
  }
  function paint(lib, id, p, x, y, s, q = 0) {
    lib.PawRig.coat = id;
    lib.PawRig.draw(g, p, { x, y, scale: s, quality: q });
  }
  function pose(id, key, t, yaw, x, y, s, lib = current, q = 0) {
    lib.PawRig.coat = id;
    const p = lib.PawClips.clips[key].pose(t, id);
    p.root.yaw += yaw;
    paint(lib, id, p, x, y, s, q);
  }
  function banner(title, info) {
    rect(0, 0, 1440, 100, palette.ivory);
    text('PawCoup', 52, 51, 32, 800);
    rect(242, 33, 3, 36, '#ded6c8', 2);
    text(title, 278, 52, 31, 700);
    text(info, 1386, 52, 22, 500, 'right', palette.muted);
  }
  const bands = [palette.green, palette.warm, palette.blue];
  const live = [];
  function wheel(id, i, x, y, s) {
    PawRig.coat = id;
    if (!live[i]) live[i] = PawController.create({ x, y, heading: i % 3 === 1 ? -1.17 : 1.19 });
    const c = live[i];
    if (frame === 6 || (frame >= 14 && frame <= 84 && frame % 6 === 2))
      c.scroll(0, frame % 12 === 2 ? 120 : -120, (frame * 1000) / 60);
    const p = c.update(1 / 60, (frame * 1000) / 60).pose;
    paint(current, id, p, x, y, s);
  }
  let frame = 0;
  function mosaic(take, n, count) {
    // Compact looping proofs. Integer cycles give the GIF a seamless join.
    start(768, 648);
    for (let row = 0; row < 3; row++) {
      rect(0, row * 216, 768, 216, bands[row]);
      for (let j = 0; j < 3; j++) {
        const id = take === 'roll' ? ids[row * 3 + j] : group[row][j];
        const x = 128 + 256 * j,
          y = 164 + 216 * row,
          f = n / count;
        if (take === 'roll') {
          const a = [1.16, -1.17, 1.08][j];
          pose(
            id,
            'roll',
            f + row * 0.035 + j * 0.026,
            a,
            x + (id === 'redpanda' ? -6 : 0),
            y,
            id === 'rabbit' ? 1.24 : id === 'redpanda' ? 1.41 : 1.56,
          );
        } else if (row === 0) {
          pose(id, 'walk', f * [4, 6, 11][j], PI + [0.44, -0.22, 0.37][j], x, y, [1.65, 1.68, 1.87][j]);
        } else if (row === 1) {
          pose(id, 'idle', f, [2.09, -2.39, -2.25][j], x + [13, -4, -11][j], y, [1.49, 1.76, 1.47][j]);
        } else {
          pose(id, 'roll', 5 * f + 0.08 * j, [-1.09, 1.05, -1.19][j], x, y, [1.26, 1.58, 1.79][j]);
        }
        text(label(id), x, 195 + 216 * row, 15, 600, 'center', palette.muted);
      }
    }
  }
  // Slow the camera take at the same pose a user can save in the player.
  // The movement itself uses unmodified runtime samples.
  function frontPhase(f) {
    const ramp = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
    return (2 * ramp((f - 0.04) / 0.409) + ramp((f - 0.706) / 0.251)) / 3;
  }
  function portraits(f = null) {
    start(1080, 982, palette.ivory);
    const ink = [
      '#dbe9e4',
      '#f6e5d7',
      '#e9e0d7',
      '#faece1',
      '#f7e9d0',
      '#e4ece1',
      '#f7dadb',
      '#dcebef',
      '#f9ebc6',
    ];
    const titles = ['笑出声', '哇呀呀', '偷偷眨眼', '吓一跳', '塞满啦', '吐舌头', '气鼓鼓', '一脸无语', '乐开花'];
    const scale = [3.06, 3.08, 3.22, 3.57, 3.32, 3.22, 3.07, 3.19, 3.62];
    ids.forEach((id, i) => {
      const x = 18 + 350 * (i % 3),
        y = 14 + 322 * Math.floor(i / 3);
      rect(x, y, 343, 313, ink[i], 28);
      if (f === null) {
        const k = scale[i];
        const p = PawClips.clips.roll.pose(16 / 24, id);
        const box = PawPaint.bounds(p, { coat: id });
        paint(
          current,
          id,
          p,
          x + 171.5 - ((box.xmin + box.xmax) * k) / 2,
          y + 136 - ((box.ymin + box.ymax) * k) / 2,
          k,
          5.55,
        );
      } else {
        const k = [2.86, 2.72, 2.89, 2.03, 2.97, 2.85, 2.85, 2.9, 3.17][i];
        pose(id, 'roll', frontPhase(f), 0, x + 171.5, y + 240, k, current, 3.76);
      }
      text(label(id) + '  ·  ' + titles[i], x + 171.5, y + 284, 19, 600, 'center');
    });
  }
  function grid(kind, n) {
    start(1440, 1080);
    frame = n;
    const roll = kind === 'wheel' || kind === 'slow' || kind === 'front';
    const rear = kind === 'rump';
    const lineup = roll ? ids : rear ? group[0] : group[1];
    const t = n / 60;
    const [heading, note] = {
      wheel: ['团身前滚翻', '连续拨轮   /   实时速度'],
      slow: ['收爪、含胸、落地', '侧面慢放   /   0.25×'],
      front: ['翻到正脸', '慢放定格   /   第 17 帧'],
      rump: ['扭着走', '正面、侧面、背面   /   实时速度'],
      tails: ['三种摇尾巴', '环尾、短尾、扁尾   /   实时速度'],
    }[kind];
    banner(heading, note);
    for (let r = 0; r < 3; r++) {
      rect(0, 100 + r * 327, 1440, 327, bands[r]);
      for (let j = 0; j < 3; j++) {
        const i = r * 3 + j,
          id = roll ? lineup[i] : lineup[j];
        const x = 240 + j * 480,
          y = 354 + r * 327;
        let s = 2.536;
        if (id === 'rabbit') s = 2.013;
        if (id === 'chick' || id === 'hamster') s = 2.861;
        if (kind === 'wheel') wheel(id, i, x, y, s);
        if (kind === 'slow') pose(id, 'roll', (t / 0.78) * 0.25, j === 1 ? -PI / 2 : PI / 2, x, y, s);
        if (kind === 'front') pose(id, 'roll', frontPhase(n / 207), 0, x, y, s);
        if (!roll) {
          PawRig.coat = id;
          const key = rear ? 'walk' : r === 2 ? 'sit' : 'idle';
          const yaw = rear
            ? [0.17, -1.49, 3.088][r]
            : [j === 0 ? 0.81 : -0.64, j === 0 ? 1.8 : -1.97, j === 0 ? 2.75 : -2.73][r];
          pose(id, key, t / PawClips.clips[key].duration, yaw, x + (rear ? 0 : j === 0 ? 29 : -15), y, s);
        }
        text(label(id), x, y + 39, 21, 600, 'center', palette.muted);
      }
    }
  }
  function closeup(n) {
    start(1440, 1080);
    banner('河狸的小门牙', '静坐、搓脸、捧心   /   实时速度');
    const t = n / 60;
    const p = PawClips.clips.sit.pose(t / 4, 'beaver');
    rect(0, 100, 1440, 980, palette.green);
    paint(current, 'beaver', p, 720, 655, 6.48, 6.8);
    for (let j = 0; j < 3; j++) {
      const key = ['reaction', 'signature', 'affection'][j];
      pose('beaver', key, t / PawClips.clips[key].duration, -0.18, 240 + j * 480, 979, 3.44);
      text(PawRig.ANIMALS.beaver[key], 240 + 480 * j, 1033, 23, 600, 'center');
    }
  }
  function compare(n, print) {
    start(1440, 1080);
    const t = n / 60;
    banner('同角度对照', print ? '相同机位、比例和动作进度' : '同角度、进度对齐   /   0.5×');
    const show = print
      ? ['panda', 'pig', 'hamster', 'beaver']
      : n < 240
        ? ['panda', 'pig', 'hamster', 'rabbit']
        : ['redpanda', 'teddy', 'beaver', 'pig'];
    const keyFor = (i) => (print ? (i === 3 ? 'sit' : 'walk') : i === 3 ? 'roll' : n < 240 ? 'walk' : 'idle');
    for (let i = 0; i < 4; i++) {
      const id = show[i],
        key = keyFor(i);
      const a =
        key === 'roll'
          ? PI / 2
          : key === 'walk'
            ? 1.506
            : id === 'redpanda'
              ? 2.18
              : id === 'beaver'
                ? -2.28
                : -2.355;
      const b =
        key === 'roll' ? -1.24 : key === 'walk' ? 3.125 : id === 'beaver' ? -0.09 : id === 'teddy' ? -1.36 : 1.26;
      const s = key === 'roll' ? 1.26 : id === 'hamster' ? 2.24 : key === 'idle' ? 1.82 : 1.92;
      const dy = 168 + i * 222;
      rect(26, dy, 686, 214, '#f0ece5', 29);
      rect(728, dy, 686, 214, bands[i % 3], 29);
      const tag = key === 'roll' ? '向前翻' : key === 'walk' ? '走路' : key === 'idle' ? '摇尾巴' : '小门牙';
      for (let side = 0; side < 2; side++) {
        const lib = side === 0 ? old : current;
        const x = side * 702 + 46;
        text(label(id), x + 11, dy + 89, 24, 700);
        text(tag, x + 11, dy + 124, 18, 500, 'left', palette.muted);
        lib.PawRig.coat = id;
        const f = print
          ? 0.228
          : key === 'roll'
            ? (t * 0.5) / 0.78
            : (t * 0.5) / lib.PawClips.clips[key].duration;
        if (key === 'sit') {
          // A magnification of the same render, centred on the muzzle.
          for (let j = 0; j < 2; j++) {
            g.save();
            g.beginPath();
            g.roundRect(x + 121 + 262 * j, dy + 4, 247, 205, 24);
            g.clip();
            pose(id, key, f, j === 0 ? 0.02 : 0.34, x + 244 + 262 * j - (j ? 35 : 0), dy + 419, 6.65, lib, 7.23);
            g.restore();
          }
        } else {
          pose(id, key, f, a, x + 240, dy + (key === 'roll' ? 138 : 177), s, lib, print ? 4 : 0);
          pose(id, key, f, b, x + 502, dy + (key === 'roll' ? 138 : 177), s, lib, print ? 4 : 0);
        }
      }
    }
    text('调整前', 369, 129, 25, 700, 'center', palette.muted);
    text('本次调整', 1071, 129, 25, 700, 'center');
  }
  window.renderFrame = ([name, n, count = 1]) => {
    if (name === 'mobility' || name === 'roll') mosaic(name, n, count);
    else if (name === 'faces') portraits();
    else if (name === 'emotes') portraits(n / count);
    else if (name === 'teeth') closeup(n);
    else if (name === 'compare' || name === 'still') compare(n, name === 'still');
    else grid(name, n);
    return sheet.toDataURL().split(',')[1];
  };
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
    args: ['--mute-audio'],
  });
  try {
    const page = await browser.newPage();
    page.on('pageerror', console.error);
    await load(page, source);
    if (older >= 0) {
      await page.setContent('<iframe></iframe>');
      await load(page.frames()[1], path.resolve(args[older + 1]));
    }
    await page.evaluate(setup);
    const frame = async (name, i, n) =>
      Buffer.from(await page.evaluate((params) => window.renderFrame(params), [name, i, n]), 'base64');
    const still = async (name, i, n, file) => fs.writeFileSync(output(file), await frame(name, i, n));
    async function encode(file, fps, plan) {
      const gif = file.endsWith('.gif');
      const options = gif
        ? [
            '-filter_complex',
            '[0:v]split[body][copy];[copy]palettegen=stats_mode=full:reserve_transparent=0[p];[body][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
            '-loop',
            '0',
          ]
        : [
            '-c:v',
            'libx264',
            '-crf',
            '15',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            '-preset',
            'fast',
            '-threads',
            '4',
          ];
      const ff = spawn(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-y',
          '-f',
          'image2pipe',
          '-framerate',
          String(fps),
          '-i',
          'pipe:0',
          '-an',
          ...options,
          output(file),
        ],
        { windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] },
      );
      const closed = once(ff, 'close');
      ff.stdin.on('error', (e) => {
        if (e.code !== 'EPIPE') console.error(e);
      });
      let expected = 0;
      try {
        for (const [kind, n] of plan) {
          for (let i = 0; i < n; i++) {
            const png = await frame(kind, i, n);
            if (!ff.stdin.write(png)) await once(ff.stdin, 'drain');
          }
          expected += n;
        }
      } finally {
        ff.stdin.end();
      }
      const [code] = await closed;
      if (code !== 0) throw new Error('Encoding failed for ' + file + ' with code ' + code);
      const count = execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-count_frames',
          '-show_entries',
          'stream=nb_read_frames',
          '-of',
          'csv=p=0',
          output(file),
        ],
        { windowsHide: true, encoding: 'utf8' },
      ).trim();
      if (Number(count) !== expected) throw Error(file + ' incomplete ' + count + '/' + expected);
      console.log(file, count + ' verified frames');
    }
    if (older >= 0) await still('still', 0, 1, 'gait-comparison.png');
    await still('mobility', 12, 100, 'mobility.png');
    await still('faces', 0, 1, 'roll-faces.png');
    if (args.includes('--proof')) return;
    if (!args.includes('--compare-only')) {
      await encode('forward-roll.gif', 25, [['roll', 39]]);
      await encode('roll-faces.gif', 25, [['emotes', 86]]);
      await encode('mobility.gif', 25, [['mobility', 100]]);
      await encode('locomotion.mp4', 60, [
        ['wheel', 126],
        ['slow', 187],
        ['front', 208],
        ['rump', 245],
        ['tails', 240],
        ['teeth', 191],
      ]);
    }
    if (older >= 0) await encode('motion-comparison.mp4', 60, [['compare', 480]]);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
