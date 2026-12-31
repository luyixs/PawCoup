// Read the actual DIBs and animation rates in the exported Windows files.
// The review sheet is decoded at 1:1. No modelling code redraws these pixels.
'use strict';
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const { chromium } = require('playwright-core');
const base = path.resolve(__dirname, '..'),
  ctx = vm.createContext({});
ctx.window = ctx;
for (const n of ['forms', 'rig', 'motion'])
  vm.runInContext(fs.readFileSync(path.join(base, 'site', 'engine', n + '.js'), 'utf8'), ctx);
const ids = Object.keys(ctx.PawRig.ANIMALS).filter((id) => ctx.PawRig.ANIMALS[id].staticCursors);
const keys = ['idle', 'walk', 'run', 'roll', 'loading', 'signature', 'reaction', 'affection'];
const phases = [0.57, 0.512, 0.29, 0.456, 0.51, 0.44, 0.68, 0.46, 0.709];
const cells = [];
let total = 0,
  minPadding = 64;
const u = (a, i) => a.readUInt32LE(i);
function readDib(b) {
  const word = (i) => b.readUInt16LE(i);
  assert.deepEqual([word(0), word(2), word(4), b[6], b[7], word(10), word(12)], [0, 2, 1, 64, 64, 4, 4]);
  assert.equal(22 + u(b, 14), b.length);
  assert.deepEqual(
    [u(b, 18), u(b, 22), u(b, 26), u(b, 30), word(34), word(36), u(b, 38), u(b, 42)],
    [22, 40, 64, 128, 1, 32, 0, 16384],
  );
  const rgba = Buffer.alloc(16384);
  let visible = 0;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const off = (63 - y) * 64 + x,
        i = 62 + off * 4,
        j = 4 * (y * 64 + x);
      const mask = b[16446 + (off >> 3)] & (128 >> (x % 8));
      const alpha = b[i + 3];
      if (!!mask !== !alpha) throw Error('Incorrect transparency mask');
      rgba[j] = b[i + 2];
      rgba[j + 1] = b[i + 1];
      rgba[j + 2] = b[i];
      rgba[j + 3] = alpha;
      if (alpha > 95 && (x >= 9 || y >= 9)) {
        visible++;
        minPadding = Math.min(minPadding, x, y, 63 - x, 63 - y);
      }
    }
  }
  assert(visible >= 290 && visible < 3200, 'Coverage ' + visible);
  assert.equal(rgba[4 * (4 * 64 + 4) + 3], 255);
  assert(rgba[4 * (4 * 64 + 4)] < 55);
  total++;
  return rgba;
}
function chunks(b, pos = 0) {
  const result = [];
  while (pos < b.length) {
    const name = b.toString('ascii', pos, pos + 4),
      size = u(b, pos + 4);
    const end = pos + 8 + size;
    assert(end <= b.length);
    result.push([name, b.subarray(pos + 8, end)]);
    pos = end + (size % 2);
  }
  assert.equal(pos, b.length);
  return result;
}
for (const [i, id] of ids.entries()) {
  ctx.PawRig.coat = id;
  const still = fs.readFileSync(path.join(base, 'cursors', id + '.cur'));
  cells.push(readDib(still).toString('base64'));
  for (const key of keys) {
    const b = fs.readFileSync(path.join(base, 'cursors', id + '-' + key + '.ani'));
    assert.equal(b.toString('ascii', 0, 4), 'RIFF');
    assert.equal(b.toString('ascii', 8, 12), 'ACON');
    assert.equal(u(b, 4), b.length - 8);
    const { anih, rate, LIST } = Object.fromEntries(chunks(b, 12));
    assert.equal(LIST.toString('ascii', 0, 4), 'fram');
    const frames = chunks(LIST, 4),
      n = frames.length;
    const secs = ctx.PawClips.clips[key].duration;
    const fullRate = ['walk', 'run', 'roll'].includes(key);
    assert.equal(n, Math.round(secs * (fullRate ? 60 : 30)));
    assert.equal(u(anih, 4), n);
    assert.equal(u(anih, 8), n);
    assert.equal(u(anih, 32), 1);
    assert.equal(rate.length, n * 4);
    let ticks = 0;
    const sample = Math.round(
      n *
        (key === 'affection'
          ? ctx.PawRig.ANIMALS[id].warmPeak
          : key === 'reaction'
            ? ctx.PawRig.ANIMALS[id].peak
            : key === 'signature'
              ? phases[i]
              : key === 'roll'
                ? 0.662
                : key === 'walk'
                  ? 0.228
                  : 0.347),
    );
    for (const [j, [name, data]] of frames.entries()) {
      const delay = u(rate, j * 4);
      assert(delay >= 1 && delay <= 3);
      if (fullRate) assert.equal(delay, 1);
      ticks += delay;
      assert.equal(name, 'icon');
      if (key === 'idle' && j === 0) assert(still.equals(data));
      const rgba = readDib(data);
      if (j === sample) cells.push(rgba.toString('base64'));
    }
    assert.equal(ticks, Math.round(secs * 60));
  }
}
assert(minPadding >= 1, 'Clipping in exported frames');
assert.equal(cells.length, ids.length * (keys.length + 1));
(async () => {
  const b = await chromium.launch({
    executablePath: process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
  });
  try {
    const img = await (
      await b.newPage()
    ).evaluate(
      ({ cells, labels }) => {
        const c = document.createElement('canvas'),
          g = c.getContext('2d');
        const rows = cells.length / labels.length;
        c.width = 936;
        c.height = 83 + rows * 87;
        g.fillStyle = '#efeeeb';
        g.fillRect(0, 0, c.width, c.height);
        const tile = document.createElement('canvas');
        tile.width = tile.height = 64;
        const t = tile.getContext('2d');
        for (let j = 0; j < rows; j++) {
          const y = 73 + j * 87;
          g.fillStyle = j === 6 ? '#343137' : j % 2 ? '#e8e7e4' : '#efeeeb';
          g.fillRect(0, y - 11, 936, 87);
          g.font = '15px "Microsoft YaHei"';
          g.textAlign = 'left';
          g.fillStyle = j === 6 ? '#f1f0ee' : '#585455';
          g.fillText(
            ['静态', '待机', '行走', '奔跑', '前滚翻', '等待', '招牌动作', '小剧场', '撒娇'][j],
            22,
            y + 37,
          );
          for (let i = 0; i < labels.length; i++) {
            const x = 117 + i * 89;
            if (j === 0) {
              g.fillStyle = '#292329';
              g.textAlign = 'center';
              g.font = 'bold 15px "Microsoft YaHei"';
              g.fillText(labels[i], x + 32, 40);
            }
            const data = Uint8ClampedArray.from(atob(cells[i * rows + j]), (c) => c.charCodeAt(0));
            t.putImageData(new ImageData(data, 64, 64), 0, 0);
            g.drawImage(tile, x, y);
          }
        }
        return c.toDataURL().split(',')[1];
      },
      { cells, labels: ids.map((id) => ctx.PawRig.ANIMALS[id].label) },
    );
    fs.mkdirSync(path.join(base, 'tests', 'out'), { recursive: true });
    fs.writeFileSync(path.join(base, 'tests', 'out', 'actual-size.png'), Buffer.from(img, 'base64'));
    console.log(
      `PASS ${ids.length} CUR, ${keys.length * ids.length} ANI,`,
      total,
      'decoded 64x64 frames, timing, transparency, hotspot (4,4), min edge padding',
      minPadding,
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
