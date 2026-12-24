// filepath: /src/scenes/snow.js
import { mulberry32, smoothstep } from '../engine/math.js';

export function createSnowLayer(defaultSprites) {
  const MAX_COUNT = 175;
  const rng = mulberry32(20261202);
  const flakes = new Array(MAX_COUNT);

  for (let i = 0; i < MAX_COUNT; i++) {
    // 80 % copos lejanos/medios (!isFront), 20 % primer plano cercano (isFront)
    const isFront = i >= Math.floor(MAX_COUNT * 0.8);
    const depth = isFront ? 0.8 + rng() * 0.2 : rng() * 0.78;
    flakes[i] = {
      u: rng(),
      v: rng(),
      x: 0,
      y: 0,
      isFront,
      radius: isFront ? 3.2 + rng() * 2.4 : 1.2 + Math.pow(depth, 1.8) * 2.8,
      speedY: isFront ? 36 + rng() * 22 : 14 + depth * 28,
      drift: isFront ? 1.15 + rng() * 0.45 : 0.42 + depth * 0.78,
      alpha: isFront ? 0.18 + rng() * 0.16 : 0.18 + depth * 0.46,
      phase: rng() * Math.PI * 2,
      swayAmp: isFront ? 14 + rng() * 14 : 6 + rng() * 12,
      swayFreq: 0.55 + rng() * 0.8,
      soft: isFront || depth > 0.36,
      compactKeep: i % 10 < 7,
    };
  }

  let width = 0;
  let height = 0;
  let horizonY = 0;
  let isCompact = false;
  let initialized = false;
  const windSample = { x: 0, y: 0 };

  function syncViewport(layout, newHorizonY) {
    const prevW = width;
    const prevH = height;
    width = layout.W;
    height = layout.H;
    horizonY = newHorizonY;
    isCompact = layout.isCompact;

    if (!initialized) {
      initialized = true;
      for (let i = 0; i < MAX_COUNT; i++) {
        const f = flakes[i];
        f.x = f.u * width;
        f.y = f.v * (f.isFront ? height : horizonY);
      }
      return;
    }

    if (prevW > 0 && prevH > 0) {
      const sx = width / prevW;
      const sy = height / prevH;
      for (let i = 0; i < MAX_COUNT; i++) {
        flakes[i].x *= sx;
        flakes[i].y *= sy;
      }
    }
  }

  function update(dt, time, wind, snowAlpha) {
    if (snowAlpha <= 0.004 || width <= 0 || height <= 0) return;

    for (let i = 0; i < MAX_COUNT; i++) {
      const f = flakes[i];
      if (isCompact && !f.compactKeep) continue;

      wind.sample(f.x, f.y, windSample);
      f.x += (windSample.x * 16 * f.drift + Math.sin(time * f.swayFreq + f.phase) * f.swayAmp) * dt;
      f.y += (f.speedY + windSample.y * 8) * dt;

      const limitY = f.isFront ? height + 14 : horizonY + 4;
      if (f.y > limitY) {
        f.y = -12 - Math.random() * 16;
        f.x = ((f.x % width) + width) % width;
      }
      if (f.x > width + 18) f.x -= width + 36;
      else if (f.x < -18) f.x += width + 36;
    }
  }

  function drawLayer(ctx, sprites, layout, alpha, frontLayer) {
    if (alpha <= 0.004) return;
    const spr = sprites || defaultSprites;
    const curW = layout ? layout.W : width;
    const curH = layout ? layout.H : height;
    const curHorizon = layout ? layout.horizonY : horizonY;
    const compact = layout ? layout.isCompact : isCompact;
    if (curW <= 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < MAX_COUNT; i++) {
      const f = flakes[i];
      if (f.isFront !== frontLayer) continue;
      if (compact && !f.compactKeep) continue;
      if (f.y < -16) continue;

      let verticalFade = smoothstep(-10, 28, f.y);
      if (!frontLayer) {
        if (f.y >= curHorizon) continue;
        verticalFade *= 1.0 - smoothstep(curHorizon - 26, curHorizon, f.y);
      } else {
        verticalFade *= 1.0 - smoothstep(curH - 32, curH + 6, f.y);
      }

      const a = f.alpha * alpha * verticalFade;
      if (a <= 0.004) continue;

      ctx.globalAlpha = a;
      if (f.soft) {
        const sz = f.radius * 3.5;
        ctx.drawImage(spr.bokeh.lunar, f.x - sz * 0.5, f.y - sz * 0.5, sz, sz);
      } else {
        ctx.fillStyle = '#EBF2FF';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawBack(ctx, sprites, layout, alpha) {
    drawLayer(ctx, sprites, layout, alpha, false);
  }

  function drawFront(ctx, sprites, layout, alpha) {
    drawLayer(ctx, sprites, layout, alpha, true);
  }

  return {
    syncViewport,
    update,
    drawBack,
    drawFront,
  };
}
