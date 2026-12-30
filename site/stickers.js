// PawCoup transparent stills and motion stickers. All frames are rendered
// locally with the same pose, projection and white contour as the cursor.
(() => {
  'use strict';
  const { ANIMALS } = PawRig,
    { clips } = PawClips;
  const moments = {
    panda: 0.57,
    redpanda: 0.51,
    beaver: 0.286,
    rabbit: 0.457,
    hamster: 0.48,
    teddy: 0.44,
    pig: 0.593,
    duck: 0.45,
    chick: 0.825,
  };
  const yaw = {
    panda: -0.13,
    redpanda: -0.11,
    beaver: -0.07,
    rabbit: -0.11,
    hamster: -0.094,
    teddy: -0.17,
    pig: -0.11,
    duck: -0.089,
    chick: -0.175,
  };
  function pick(id, key = 'reaction') {
    const a = ANIMALS[id],
      clip = clips[key];
    const last = clip.frames - (clip.loop ? 0 : 1);
    const instant =
      key === 'affection' ? a.warmPeak : key === 'reaction' ? a.peak : key === 'signature' ? moments[id] : 0.107;
    const angle = yaw[id],
      name = key === 'sit' ? a.label : a[key];
    const frame = Math.round(instant * last);
    // Snap the hero to the same discrete drawing the inspector opens.
    return { id, key, angle, name, frame, time: frame / last, label: a.label };
  }
  function sample(spec, time = spec.time) {
    const p = clips[spec.key].pose(time, spec.id);
    p.root.yaw += spec.angle;
    return p;
  }
  function still(spec) {
    return PawPaint.sticker(sample(spec), spec.id);
  }
  async function png(spec) {
    const blob = await new Promise((resolve) => still(spec).toBlob(resolve, 'image/png'));
    if (!blob) throw Error('PNG 导出失败');
    return blob;
  }
  const envelopes = new Map();
  function plan(spec) {
    const key = spec.key + '/' + spec.id;
    if (!envelopes.has(key)) {
      const n = clips[spec.key].frames;
      const poses = Array.from({ length: n }, (_, i) => sample(spec, i / (n - 1)));
      envelopes.set(key, PawPaint.envelope(poses, { coat: spec.id }));
    }
    return envelopes.get(key);
  }
  function framing(b, w, h, pad) {
    const scale = Math.min((w - 2 * pad) / (b.xmax - b.xmin), (h - 2 * pad) / (b.ymax - b.ymin));
    return { scale, x: (w - scale * (b.xmin + b.xmax)) * 0.5, y: (h - scale * (b.ymin + b.ymax)) * 0.5 };
  }

  // A browser encoder supplies each WebP picture. A RIFF container holds
  // independent alpha frames, so a curled tail never leaves a ghost trail.
  const le = (n, bytes) => Uint8Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255);
  function chunk(name, pieces) {
    const payload = new Blob(pieces);
    return new Blob([name, le(payload.size, 4), payload, new Uint8Array(payload.size & 1)]);
  }
  async function picture(canvas) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.935));
    if (!blob || blob.type !== 'image/webp') throw Error('需要支持 WebP 编码的浏览器');
    const view = new DataView(await blob.arrayBuffer());
    const payload = [];
    let seen = false;
    for (let i = 12; i + 8 <= view.byteLength;) {
      const end = i + 8 + view.getUint32(i + 4, true);
      const next = end + (end & 1);
      const type = String.fromCharCode(...new Uint8Array(view.buffer, i, 4));
      if (next > view.byteLength) throw Error('WebP 帧数据不完整');
      if (type === 'ALPH' || type === 'VP8 ' || type === 'VP8L') {
        payload.push(blob.slice(i, next));
        if (type !== 'ALPH') seen = true;
      }
      i = next;
    }
    if (!seen) throw Error('WebP 帧缺少图像');
    return payload;
  }
  async function loop(spec, progress = () => {}) {
    const size = 384,
      clip = clips[spec.key];
    const ms = Math.round(1000 * clip.duration),
      n = Math.round(ms / 40);
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const box = framing(plan(spec), size, size, 14);
    const pieces = [
      'WEBP',
      chunk('VP8X', [le(0x12, 4), le(size - 1, 3), le(size - 1, 3)]),
      chunk('ANIM', [le(0, 4), le(0, 2)]),
    ];
    for (let j = 0; j < n; j++) {
      const p = sample(spec, j / n);
      g.clearRect(0, 0, size, size);
      PawRig.draw(g, p, { coat: spec.id, ...box, quality: box.scale * 1.48, shadow: false });
      const payload = await picture(cv);
      const delay = Math.round(((j + 1) * ms) / n) - Math.round((j * ms) / n);
      pieces.push(
        chunk('ANMF', [le(0, 3), le(0, 3), le(size - 1, 3), le(size - 1, 3), le(delay, 3), le(2, 1), ...payload]),
      );
      progress(j + 1, n);
    }
    return new Blob([chunk('RIFF', pieces)], { type: 'image/webp' });
  }
  function invalidate(id) {
    for (const key of envelopes.keys()) if (key.endsWith('/' + id)) envelopes.delete(key);
  }
  window.PawStickers = { invalidate, pick, sample, still, png, loop, plan, framing };
})();
