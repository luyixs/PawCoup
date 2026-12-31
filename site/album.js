// Local sticker shelf. Only the selected performance is animated.
(() => {
  'use strict';
  const { pick, sample, png, loop, framing, plan } = PawStickers;
  const $ = (key) => document.getElementById('album-' + key);
  const ids = PawRig.ids;
  function download(blob, name) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function create(inspect) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let spec,
      playing = false,
      hold = 0,
      elapsed = 0,
      dirty = true,
      geometry = null,
      series = 'reaction',
      busy = false;
    const fromQuery = new URLSearchParams(location.search).get('clip');
    if ([...$('tabs').children].some((button) => button.dataset.series === fromQuery)) series = fromQuery;
    const choices = ids.map((id) => {
      const b = document.createElement('button');
      const cv = document.createElement('canvas'),
        caption = document.createElement('span');
      b.type = 'button';
      b.dataset.id = id;
      b.append(cv, caption);
      $('cast').append(b);
      b.onclick = () => {
        select(id, true);
        if ($('heading').getBoundingClientRect().top < 0)
          $('heading').scrollIntoView({ block: 'start', behavior: reduced.matches ? 'instant' : 'smooth' });
      };
      return { b, cv, caption, id };
    });
    function transport(value) {
      playing = value;
      $('stage').setAttribute('aria-label', value ? '暂停表演' : '播放表演');
      $('stage').dataset.play = String(value);
    }
    function select(id, replay = false) {
      spec = pick(id, series);
      const number = ids.indexOf(id) + 1;
      $('name').textContent = String(number).padStart(2, '0') + ' / ' + String(ids.length).padStart(2, '0') + '　' + (series === 'sit' ? '日常' : spec.label);
      $('title').textContent = spec.name;
      if (!busy) $('status').textContent = '';
      for (const el of $('tabs').children) el.setAttribute('aria-pressed', String(series === el.dataset.series));
      for (const opt of choices) opt.b.setAttribute('aria-pressed', String(id === opt.id));
      hold = replay && !reduced.matches ? 0 : 0.96;
      elapsed = hold ? spec.time * PawClips.clips[spec.key].duration : 0;
      transport(!reduced.matches);
      geometry = null;
      dirty = true;
    }
    function begin(key) {
      series = key;
      select(spec.id);
      layout();
    }
    for (const b of $('tabs').children) b.onclick = () => begin(b.dataset.series);
    function selectedFrame() {
      if (playing || hold > 0) return spec;
      const clip = PawClips.clips[spec.key],
        last = clip.frames - (clip.loop ? 0 : 1);
      const frame = Math.round((elapsed / clip.duration) * last) % clip.frames;
      return { ...spec, frame, time: frame / last };
    }
    $('stage').onclick = () => {
      if (playing) {
        transport(false);
        elapsed = selectedFrame().time * PawClips.clips[spec.key].duration;
      } else {
        hold = 0;
        transport(true);
      }
      dirty = true;
    };
    $('open').onclick = () => {
      const shot = selectedFrame();
      inspect(shot.id, shot.key, shot.frame, shot.angle);
    };
    $('still').onclick = async () => {
      const shot = selectedFrame();
      try {
        download(await png(shot), 'PawCoup-' + shot.label + '-' + shot.key + '.png');
      } catch (e) {
        $('status').textContent = e.message;
      }
    };
    $('loop').onclick = async () => {
      if (busy) return;
      const shot = spec;
      busy = true;
      $('loop').disabled = true;
      $('status').textContent = '正在生成 ' + shot.name + ' · WebP';
      try {
        const blob = await loop(
          shot,
          (n, total) => ($('loop').textContent = Math.round((n * 100) / total) + '%'),
        );
        download(blob, 'PawCoup-' + shot.label + '-' + shot.key + '.webp');
        $('status').textContent = shot.name + ' · 384 × 384 · 透明 WebP';
      } catch (e) {
        $('status').textContent = e.message;
      } finally {
        busy = false;
        $('loop').disabled = false;
        $('loop').textContent = '保存动图';
      }
    };
    function layout() {
      if (!spec) return;
      geometry = null;
      dirty = true;
      for (const { b, cv, caption, id } of choices) {
        const at = pick(id, series);
        caption.textContent = at.name;
        b.title = at.label + ' · ' + at.name;
        const stamp = series + '/' + (window.PawCustomize?.version(id) || 0);
        if (cv.dataset.series === stamp) continue;
        const p = sample(at);
        const bounds = PawPaint.bounds(p, { coat: id });
        cv.width = 324;
        cv.height = 258;
        PawRig.draw(cv.getContext('2d'), p, {
          ...framing(bounds, 324, 258, 15),
          coat: id,
          shadow: false,
          quality: 3.95,
        });
        cv.dataset.series = stamp;
      }
    }
    function draw(dt) {
      const cv = $('preview');
      if (!spec || (!playing && !dirty)) return;
      const clip = PawClips.clips[spec.key];
      if (playing && !dirty) {
        if (hold > 0) {
          hold = Math.max(0, hold - dt);
          if (hold > 0) return;
        }
        // Pause AT the highlight, then carry on from that pose. Never
        // cut from the end of the loop directly to a different joint pose.
        const peak = spec.time * clip.duration;
        const distance = peak >= elapsed ? peak - elapsed : peak + clip.duration - elapsed;
        if (distance > 0 && distance <= dt) {
          elapsed = peak;
          hold = spec.key === 'sit' ? 0 : 0.54;
        } else elapsed = (elapsed + dt) % clip.duration;
      }
      const t = hold > 0 ? spec.time : elapsed / clip.duration;
      const p = sample(spec, t);
      if (!geometry) {
        const scale = Math.min(1.7, devicePixelRatio || 1);
        cv.width = Math.max(2, Math.round(cv.clientWidth * scale));
        cv.height = Math.max(2, Math.round(cv.clientHeight * scale));
        geometry = framing(plan(spec), cv.width, cv.height, Math.min(cv.width, cv.height) * 0.051);
      }
      const g = cv.getContext('2d');
      g.clearRect(0, 0, cv.width, cv.height);
      PawRig.draw(g, p, {
        ...geometry,
        coat: spec.id,
        quality: playing && hold <= 0 ? 3.54 : 6.2,
        shadow: false,
      });
      dirty = false;
    }
    function keydown(e) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 3, ArrowUp: -3 }[e.key];
      if (step) {
        e.preventDefault();
        const idx = (ids.indexOf(spec.id) + step + ids.length) % ids.length;
        select(ids[idx]);
        choices[idx].b.focus({ preventScroll: true });
      } else if (e.key === ' ' && !e.target.closest('button,a')) {
        e.preventDefault();
        $('stage').click();
      }
    }
    return { select, draw, keydown, layout, get animal() { return spec.id; } };
  }
  window.PawAlbum = { create };
})();
