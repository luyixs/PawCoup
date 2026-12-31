const { chromium } = require('playwright-core'),
  { pathToFileURL } = require('url'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
process.chdir(path.resolve(__dirname, '..'));
const ids = ['panda', 'redpanda', 'beaver', 'rabbit', 'hamster', 'teddy', 'pig', 'duck', 'chick', 'capybara'];
(async () => {
  fs.mkdirSync('tests/out', { recursive: true });
  const b = await chromium.launch({
    executablePath: process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe',
    args: ['--mute-audio'],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.stack));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errs.push(r.url());
    });
    p.on('requestfailed', (r) => {
      if (r.failure()?.errorText !== 'net::ERR_ABORTED') errs.push(r.url());
    });
    p.setDefaultTimeout(6500);
    const goto = async (file) => {
      await p.goto(new URL(file, pathToFileURL(path.resolve('index.html'))).href, { waitUntil: 'commit' });
      await p.locator('#animals button').first().waitFor({ state: 'attached' });
      await p.evaluate(() => document.fonts.ready.then(() => true));
    };
    const click = (s) => p.locator(s).click();
    const shot = async (name) => {
      await p.waitForTimeout(120);
      await p.screenshot({ path: 'tests/out/' + name + '.png' });
    };
    await goto('index.html');
    assert.equal(new URL(p.url()).hash, '#play');
    await goto('shortcuts/Play.html');
    assert.deepEqual(
      await p.locator('#animals [data-coat]').evaluateAll((b) => b.map((el) => el.dataset.coat)),
      ids,
    );
    assert.equal(await p.locator('#moves button').count(), 13);
    await shot('play');
    const ground = await p.locator('#field').boundingBox();
    const marked = (key) => p.locator('#move-' + key + '.on').waitFor();
    await p.mouse.click(ground.x + 0.76 * ground.width, ground.y + 0.68 * ground.height);
    await marked('reaction');
    await p.mouse.move(ground.x + 0.33 * ground.width, ground.y + 0.56 * ground.height);
    await p.mouse.down();
    await marked('affection');
    await p.mouse.up();
    await p.keyboard.press('r');
    await marked('reaction');
    await p.keyboard.press('h');
    await marked('affection');
    await p.mouse.move(500, 300);
    await p.mouse.move(1000, 401, { steps: 13 });
    await p.mouse.click(440, 320);
    await p.mouse.click(630, 340, { button: 'right' });
    await p.mouse.click(460, 370, { button: 'middle' });
    await p.mouse.wheel(0, 180);
    await p.mouse.down();
    await p.mouse.move(560, 410, { steps: 8 });
    await p.mouse.up();
    await p.locator('.file').first().click({ button: 'right' });
    await p.getByRole('menuitem', { name: '制作副本' }).click();
    assert.equal(await p.locator('.file').count(), 2);
    await click('#sound');
    for (const el of await p.locator('#moves button').all()) await el.click();
    await click('nav a[href="#sheet"]');
    await p.locator('#view-sheet').waitFor();
    for (const [q, n] of [
      ['#clips button', 18],
      ['#dirs button', 8],
      ['#speed button', 3],
      ['#rows section', 18],
    ])
      assert.equal(await p.locator(q).count(), n, q);
    for (const id of ids) {
      await click('#animals [data-coat=' + id + ']');
      assert.equal(await p.evaluate(() => PawRig.animal), id);
      for (const key of ['reaction', 'affection']) {
        assert.equal(
          await p.locator('#clips [data-clip=' + key + ']').innerText(),
          await p.evaluate((k) => PawRig.ANIMALS[PawRig.animal][k], key),
        );
      }
      assert.equal(
        await p.locator('#clips [data-clip=signature]').innerText(),
        await p.evaluate(() => PawRig.ANIMALS[PawRig.animal].signature),
      );
    }
    await click('[data-coat=rabbit]');
    await click('#bones');
    assert.equal(await p.locator('#bones').getAttribute('aria-pressed'), 'true');
    await p.locator('#scrub').press('Home');
    await click('#next');
    assert.equal(await p.locator('#scrub').inputValue(), '1');
    await click('#prev');
    assert.equal(await p.locator('#scrub').inputValue(), '0');
    await p.locator('#scrub').fill('18');
    await shot('sheet');
    async function saveSticker() {
      const [download] = await Promise.all([p.waitForEvent('download'), click('#sticker')]);
      assert.equal(download.suggestedFilename(), 'PawCoup-兔子-竖耳探听-19.png');
      const bytes = fs.readFileSync(await download.path());
      assert.equal(bytes.readUInt32BE(16), 512);
      assert.equal(bytes.readUInt32BE(20), 512);
      assert.equal(bytes[25], 6, 'RGBA sticker');
      await download.delete();
      return bytes;
    }
    // The download must match the inspected phase, even with a bone overlay.
    const exported = await saveSticker();
    const expected = await p.evaluate(() => {
      const pose = PawClips.clips.signature.pose(18 / 39);
      return PawPaint.sticker(pose).toDataURL().split(',')[1];
    });
    assert(exported.equals(Buffer.from(expected, 'base64')), 'sticker does not match the selected frame');
    await click('#silhouette');
    assert.equal(await p.locator('#silhouette').getAttribute('aria-pressed'), 'true');
    const view = await p.locator('#view').boundingBox();
    const x = view.x + 0.43 * view.width,
      y = view.y + 0.53 * view.height;
    const scrub = await p.locator('#scrub').inputValue();
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + view.width * 0.22, y, { steps: 6 });
    await p.mouse.up();
    assert.equal(await p.locator('#scrub').inputValue(), scrub);
    assert.equal(await p.locator('#dirs [data-dir="2"]').getAttribute('aria-pressed'), 'true');
    await click('#bones');
    await shot('silhouette');
    const turned = await saveSticker();
    assert(!turned.equals(exported), 'camera angle lost in sticker');
    assert.equal(await p.locator('#scrub').inputValue(), scrub);
    await click('#silhouette');
    await click('#square');
    await click('#sq-clips [data-clip=signature]');
    await click('#sq-one button');
    await click('[data-tab=rig]');
    await click('#next');
    await click('[data-dir="3"]');
    await click('[data-tab=play]');
    await click('#square');
    await goto('shortcuts/Expressions.html');
    await p.locator('#view-expressions').waitFor();
    assert.equal(await p.locator('#album-cast button').count(), ids.length);
    await p.emulateMedia({ reducedMotion: 'reduce' });
    for (const mode of ['sit', 'signature', 'affection', 'reaction']) {
      await click('#album-tabs [data-series=' + mode + ']');
      for (const id of ids) {
        await click('#album-cast [data-id=' + id + ']');
        const name = await p.evaluate(({ mode, id }) => PawStickers.pick(id, mode).name, { mode, id });
        assert.equal(await p.locator('#album-title').innerText(), name);
      }
      if (mode === 'affection') {
        await click('#album-cast [data-id=rabbit]');
        await shot('affection-album');
        await click('#album-open');
        await p.locator('#view-sheet').waitFor();
        assert.equal(await p.locator('#clips [data-clip=affection]').getAttribute('aria-pressed'), 'true');
        assert.equal(await p.locator('#scrub').inputValue(), String(Math.round(47 * 0.533)));
        await click('nav a[href="#expressions"]');
      }
    }
    await click('#album-cast [data-id=redpanda]');
    await shot('album');
    const [still] = await Promise.all([p.waitForEvent('download'), click('#album-still')]);
    assert.equal(still.suggestedFilename(), 'PawCoup-小熊猫-reaction.png');
    const stillBytes = fs.readFileSync(await still.path());
    const matchesSelection = (file, frame) =>
      p.evaluate(
        async ({ data, frame }) => {
          const spec = PawStickers.pick('redpanda');
          const expected = PawStickers.still(frame == null ? spec : { ...spec, time: frame / 55 });
          const img = await createImageBitmap(
            new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }),
          );
          const a = document.createElement('canvas');
          a.width = img.width;
          a.height = img.height;
          const g = a.getContext('2d');
          g.drawImage(img, 0, 0);
          img.close();
          const pixels = g.getImageData(0, 0, a.width, a.height).data;
          const reference = expected.getContext('2d').getImageData(0, 0, 512, 512).data;
          return a.width === 512 && a.height === 512 && pixels.every((x, i) => Math.abs(x - reference[i]) <= 1);
        },
        { data: file.toString('base64'), frame },
      );
    assert(await matchesSelection(stillBytes), 'downloaded sticker pixels');
    await click('#album-stage');
    assert.equal(await p.locator('#album-stage').getAttribute('data-play'), 'true');
    await p.waitForTimeout(470);
    await click('#album-stage');
    assert.equal(await p.locator('#album-stage').getAttribute('data-play'), 'false');
    const [custom] = await Promise.all([p.waitForEvent('download'), click('#album-still')]);
    const paused = fs.readFileSync(await custom.path());
    assert(!paused.equals(stillBytes), 'pause selects another exposure');
    const [anim] = await Promise.all([p.waitForEvent('download', { timeout: 45000 }), click('#album-loop')]);
    const bytes = fs.readFileSync(await anim.path());
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.length, bytes.readUInt32LE(4) + 8);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
    assert.equal(bytes.readUIntLE(24, 3) + 1, 384);
    assert.equal(
      await p.evaluate(async (payload) => {
        const blob = Uint8Array.from(atob(payload), (ch) => ch.charCodeAt(0));
        const decoder = new ImageDecoder({ data: blob, type: 'image/webp' });
        await decoder.tracks.ready;
        const track = decoder.tracks.selectedTrack;
        const count = track.frameCount;
        if (!track.animated || track.repetitionCount !== Infinity) throw Error('Invalid loop');
        const img = await decoder.decode({ frameIndex: count - 1 });
        img.image.close();
        decoder.close();
        return count;
      }, bytes.toString('base64')),
      80,
    );
    await click('#album-open');
    await p.locator('#view-sheet').waitFor();
    assert.equal(await p.locator('#clips [data-clip=reaction]').getAttribute('aria-pressed'), 'true');
    const pausedFrame = Number(await p.locator('#scrub').inputValue());
    assert.notEqual(pausedFrame, Math.round(55 * 0.392));
    assert(await matchesSelection(paused, pausedFrame), 'paused selection opens frame ' + pausedFrame);
    await goto('shortcuts/Expressions.html?pet=redpanda&clip=reaction');
    await p.locator('#view-expressions').waitFor();
    await click('#album-open');
    await p.locator('#view-sheet').waitFor();
    assert.equal(await p.locator('#scrub').inputValue(), String(Math.round(55 * 0.392)));
    await shot('reaction');
    await goto('shortcuts/Expressions.html?pet=rabbit&clip=affection');
    await p.locator('#view-expressions').waitFor();
    assert.equal(await p.locator('#album-title').innerText(), '长耳比心');
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    await goto('shortcuts/Hamster.html');
    assert.equal(await p.evaluate(() => PawRig.animal), 'hamster');
    await goto('shortcuts/Square.html');
    await p.locator('#tabs').waitFor();
    await goto('shortcuts/Mechanism.html');
    await p.locator('#sq-rig').waitFor();
    await goto('site/index.html?pet=panda&clip=roll&dir=2&speed=0.5#sheet');
    await p.locator('#view-sheet').waitFor();
    for (const sel of ['#clips [data-clip=roll]', '#dirs [data-dir="2"]', '#speed [data-speed="0.5"]'])
      assert.equal(await p.locator(sel).getAttribute('aria-pressed'), 'true', sel);
    await goto('site/index.html?pet=pig&clip=walk&dir=4#sheet');
    await p.locator('#view-sheet').waitFor();
    assert.equal(await p.locator('#dirs [data-dir="4"]').getAttribute('aria-pressed'), 'true');
    await goto('index.html?pet=beaver&clip=roll&dir=0&frame=17#sheet');
    await p.locator('#view-sheet').waitFor();
    await p.waitForFunction(() => document.querySelector('#scrub').value === '16');
    assert.equal(await p.locator('#run').getAttribute('aria-label'), '播放');
    assert.equal(await p.locator('#dirs [data-dir="0"]').getAttribute('aria-pressed'), 'true');
    await click('#animals [data-coat=pig]');
    assert.equal(await p.locator('#scrub').inputValue(), '16');
    const [folded] = await Promise.all([p.waitForEvent('download'), click('#sticker')]);
    assert.equal(folded.suggestedFilename(), 'PawCoup-小猪-团身前滚翻-17.png');
    await folded.delete();
    await goto('shortcuts/Sprite sheet.html');
    await p.locator('#view-sheet').waitFor();
    await p.setViewportSize({ width: 390, height: 844 });
    await click('[data-coat=duck]');
    await shot('mobile');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const geometry = await p.evaluate((ids) => {
      const requireTest = (ok, fact) => {
        if (!ok) throw Error(fact);
      };
      const c = document.createElement('canvas');
      c.width = c.height = 160;
      const g = c.getContext('2d', { willReadFrequently: true });
      let projected = 0,
        rendered = 0;
      const sig = (t) => PawRig.solve(PawClips.clips.signature.pose(t));
      for (const id of ids) {
        PawRig.coat = id;
        for (const [name, clip] of Object.entries(PawClips.clips)) {
          for (let d = 0; d < 8; d++) {
            for (let i = 0; i < clip.frames; i++) {
              const pose = clip.pose(i / (clip.frames - (clip.loop ? 0 : 1)));
              pose.root.yaw += (d * Math.PI) / 4;
              const r = PawRig.solve(pose);
              const joints = [
                r.head,
                r.t,
                r.pelvis,
                r.chest,
                ...r.tail,
                ...r.feet.flatMap((s) => [s.hip, s.knee, s.foot]),
                ...r.arms.flatMap((s) => [s.shoulder, s.elbow, s.wrist]),
                ...r.ears.flatMap((s) => [s.base, s.mid, s.tip]),
              ];
              for (const pt of joints) {
                const v = r.view(pt);
                if (!Number.isFinite(v.x + v.y + v.depth)) throw Error([id, name, i, d].join(' '));
              }
              projected++;
              if (i !== Math.floor(clip.frames * 0.45)) continue;
              g.clearRect(0, 0, 160, 160);
              PawRig.draw(g, pose, { x: 80, y: 104, scale: 0.79, shadow: false });
              const bytes = g.getImageData(0, 0, 160, 160).data;
              let solid = 0;
              for (let j = 3; j < bytes.length; j += 4) if (bytes[j] > 100) solid++;
              requireTest(solid > 600, id + ' ' + name + ' empty');
              rendered++;
            }
          }
        }
        const r = sig(0.53);
        if (id === 'panda') requireTest(Math.abs(r.arms[0].wrist.y - r.arms[1].wrist.y) > 5, 'bamboo grips');
        if (id === 'redpanda') {
          // In the supplied proportion reference the wrists frame the eyes.
          // An older test demanded wrists far above the face and encouraged long arms.
          for (let step = 37; step <= 73; step += 3) {
            const pose = sig(step * 0.01);
            const short = pose.arms.every((a, j) => {
              const length = PawMath.len(PawMath.sub(a.wrist, a.shoulder));
              const ear = pose.onHead(pose.ears[j].tip);
              return (
                length < 29.3 &&
                a.wrist.y > a.shoulder.y + 17 &&
                Math.abs(a.wrist.y - pose.head.y) < 4 &&
                a.wrist.y + pose.a.paw[1] < ear.y - 4 &&
                Math.abs(a.wrist.x - pose.head.x) > 27
              );
            });
            requireTest(short && pose.head.y > sig(0).head.y + 29, 'red panda paws, stance and ear line');
          }
        }
        if (id === 'beaver')
          requireTest(sig(0.32).arms[0].wrist.y > sig(0.66).arms[0].wrist.y + 12, 'face to belly');
        if (id === 'rabbit')
          requireTest(Math.abs(sig(0.31).ears[1].tip.x - sig(0.61).ears[1].tip.x) > 9, 'ear flexion');
        if (id === 'hamster') requireTest(PawClips.clips.signature.pose(0.8).puff > 0.95, 'filled cheeks');
        if (id === 'teddy') requireTest(r.chest.y + 9 < r.pelvis.y, 'play bow');
        if (id === 'pig') requireTest(r.arms[0].wrist.x > r.arms[1].wrist.x, 'crossed hooves');
        if (r.bird) {
          const w = PawRig.solve(PawClips.clips.pawLeft.pose(0.25));
          requireTest(
            w.arms[0].wing > w.arms[1].wing + 0.5 && w.feet[0].foot.y === w.feet[1].foot.y,
            'independent wings',
          );
          const s = PawRig.solve(PawClips.clips.walk.pose(0));
          requireTest(s.feet[0].foot.y !== s.feet[1].foot.y, 'biped step');
        }
        if (id === 'chick') requireTest(sig(0.48).head.y < sig(0.37).head.y - 19, 'pecking');
      }
      for (const [dx, dt, action] of [
        [20, 140, 'signature'],
        [82, 80, 'spinFall'],
      ]) {
        const ctrl = PawController.create();
        for (let j = 0; j < 4; j++) ctrl.pointerMove(j % 2 ? 0 : dx, 0, (j + 1) * dt);
        requireTest(ctrl.state === action, 'shake ' + action);
      }
      const ctrl = PawController.create({ deterministic: true });
      for (let j = 0; j < 300; j++) ctrl.update(1 / 60);
      requireTest(ctrl.state === 'sleep', 'sleep');
      ctrl.pointerMove(20, 1, 5100);
      requireTest(ctrl.state === 'wake', 'wake');
      return { projected, rendered };
    }, ids);
    // Read the actual projected support surface and silhouette after placement,
    // including the packed cross sections. Ground contact excludes props.
    const contact = await p.evaluate((ids) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 160;
      const g = cv.getContext('2d', { willReadFrequently: true });
      const se = Math.sin(PawRig.ELEVATION),
        ce = Math.cos(PawRig.ELEVATION);
      const y = (v) => se * v.z - ce * v.y;
      const opts = { x: 80, y: 132, scale: 1, quality: 1.5, shadow: false, fx: false };
      function baseOf(r, pose) {
        const lift = (pt) => y(r.view(pt));
        const span = (v) => y(r.rotate(v));
        let floor = Infinity;
        const measure = (f, v) => {
          if (f >= 0 && f !== 4) floor = Math.min(floor, v);
        };
        PawSculpt.sculpt(
          r,
          pose,
          (o, x, y, z, col, f) => measure(f, lift(o) - Math.hypot(span(x), span(y), span(z))),
          (a, b, ra, rb, col, f) => measure(f, Math.min(lift(a) - ra, lift(b) - rb)),
          (rings, f) => {
            for (const ring of rings) measure(f, lift(ring.p) - Math.hypot(span(ring.x), span(ring.z)));
          },
        );
        return floor;
      }
      let samples = 0,
        error = 0,
        aspect = 1,
        padded = 160,
        grounded = 0;
      const peakLift = { rabbit: 0, chick: 0 };
      const reduced = { ...opts, quality: 0.79 };
      const restore = PawRig.coat;
      for (const id of ids) {
        PawRig.coat = id;
        for (const [key, clip] of Object.entries(PawClips.clips)) {
          for (let j = 0; j < clip.frames; j++) {
            const pose = clip.pose(j / (clip.frames - (clip.loop ? 0 : 1)));
            pose.root.yaw += (Math.PI * (j % 8)) / 4;
            const r = PawRig.draw(g, pose, reduced);
            const low = baseOf(r, pose);
            if (!Number.isFinite(low) || low < pose.root.y - 1e-5)
              throw Error('Ground overlap ' + [id, key, j, low, pose.root.y]);
            if ((id === 'rabbit' && key === 'run') || (id === 'chick' && key === 'affection'))
              peakLift[id] = Math.max(peakLift[id], low);
            grounded++;
          }
        }
        for (let j = 0; j < 48; j++) {
          const pose = PawClips.clips.roll.pose(0.22 + (0.5 * j) / 47);
          pose.root.yaw += (Math.PI * (j % 8)) / 4;
          g.clearRect(0, 0, 160, 160);
          const frame = PawPaint.prepare(pose);
          const r = frame.draw(g, opts);
          const floor = baseOf(r, pose) - PawRig.FLOOR_INSET * ce - pose.root.y;
          error = Math.max(error, Math.abs(floor));
          let x1 = 160,
            y1 = 160,
            x2 = 0,
            y2 = 0;
          const img = g.getImageData(0, 0, 160, 160).data;
          for (let i = 0; i < 160 * 160; i++)
            if (img[i * 4 + 3] > 120) {
              const px = i % 160,
                py = Math.floor(i / 160);
              x1 = Math.min(x1, px);
              x2 = Math.max(x2, px);
              y1 = Math.min(y1, py);
              y2 = Math.max(y2, py);
            }
          const w = x2 - x1 + 1,
            h = y2 - y1 + 1;
          if (Math.min(w, h) < 32) throw Error('Missing ' + id + ' silhouette on frame ' + j);
          aspect = Math.max(aspect, w / h, h / w);
          padded = Math.min(padded, x1, 159 - x2, y1, 159 - y2);
          if (j === 18) {
            // Another draw can replace the shared geometry. A prepared
            // frame must then recompute using its original animal.
            const ref = cv.toDataURL();
            PawRig.coat = id === 'pig' ? 'rabbit' : 'pig';
            PawRig.draw(g, PawClips.clips.run.pose(0.34), opts);
            g.clearRect(0, 0, 160, 160);
            frame.draw(g, opts);
            if (ref !== cv.toDataURL()) throw Error('Corrupt prepared frame ' + id);
            PawRig.coat = id;
          }
          samples++;
        }
      }
      PawRig.coat = restore;
      return { samples, error, aspect, padded, grounded, peakLift };
    }, ids);
    console.log('Roll and ground contact', contact);
    assert.equal(contact.samples, ids.length * 48);
    assert.equal(contact.grounded, ids.length * 550);
    assert(contact.peakLift.rabbit > 13 && contact.peakLift.chick > 15, 'lift lost in airborne poses');
    assert(contact.error < 1e-5, 'folded roll above or below ground');
    assert(contact.aspect < 1.35, 'extended silhouette in folded pose');
    assert(contact.padded > 1, 'clipped roll');
    assert.deepEqual(errs, []);
    assert.deepEqual(geometry, { projected: ids.length * 4400, rendered: ids.length * 144 });
    console.log(
      `PASS ${ids.length} animals, all entry pages, player, demo controls, pointer inputs, gestures, offline and mobile.`,
      geometry,
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
