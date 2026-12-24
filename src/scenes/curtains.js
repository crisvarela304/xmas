// filepath: /src/scenes/curtains.js
import { clamp, lerp, mulberry32, powDrag } from '../engine/math.js';

function catenaryY(u, topY, sag) {
  const c = (u - 0.5) * 2;
  return topY + sag * (1.0 - c * c);
}

function ledArchDropRatio(u) {
  // Tiras de micro-LEDs caen hasta H * 0.38 lateral / H * 0.22 centro (despejando el corredor del trineo)
  const edge = Math.abs(u - 0.5) * 2;
  return lerp(0.22, 0.38, Math.pow(edge, 1.45));
}

function orbArchDropRatio(u) {
  // Dosel de esferas opacas en arco superior: H * 0.21 lateral / H * 0.13 centro
  const edge = Math.abs(u - 0.5) * 2;
  return lerp(0.13, 0.21, Math.pow(edge, 1.45));
}

export function createLightCurtains(sprites) {
  const rng = mulberry32(20261203);

  let width = 1;
  let height = 1;
  let horizonY = 1;
  let isCompact = false;
  let moonX = 0;
  let moonY = 0;
  let moonRadius = 0;

  // Capa fondo: tiras verticales con largos orgánicos irregulares (armónicos + mulberry32)
  const bgStrandCount = 56;
  const bgStrands = new Array(bgStrandCount);
  for (let i = 0; i < bgStrandCount; i++) {
    const u = (i + 0.18 + rng() * 0.64) / bgStrandCount;
    const harmonic = 0.78 + 0.14 * Math.sin(i * 1.9) + 0.08 * Math.cos(i * 3.3);
    const lenRatio = ledArchDropRatio(u) * harmonic * (0.66 + rng() * 0.34);
    const bulbCount = 5 + Math.floor(rng() * 5);
    const bulbs = new Array(bulbCount);
    for (let b = 0; b < bulbCount; b++) {
      bulbs[b] = {
        t: (b + 0.35) / bulbCount,
        size: 5.5 + rng() * 5.2,
        phase: rng() * Math.PI * 2,
        speed: 1.1 + rng() * 1.6,
        amber: rng() < 0.38,
      };
    }
    bgStrands[i] = {
      u,
      lenRatio,
      phase: rng() * Math.PI * 2,
      compactKeep: i % 5 < 3,
      bulbs,
    };
  }

  // 20 orbes de bokeh cálido (gold y amber, jamás gris) en [H * 0.15, H * 0.70]
  const bgBokehCount = 20;
  const bgBokeh = new Array(bgBokehCount);
  for (let i = 0; i < bgBokehCount; i++) {
    bgBokeh[i] = {
      u: rng(),
      v: 0.15 + rng() * 0.55,
      radius: 26 + rng() * 46,
      alpha: 0.10 + rng() * 0.12,
      driftSpeed: 0.004 + rng() * 0.008,
      bobAmp: 6 + rng() * 14,
      bobSpeed: 0.32 + rng() * 0.45,
      phase: rng() * Math.PI * 2,
      amber: rng() < 0.72,
    };
  }

  // Capa principal: tiras verticales de micro-LEDs curvadas en Bezier cuadrática
  const mainStrandCount = 46;
  const mainStrands = new Array(mainStrandCount);
  for (let i = 0; i < mainStrandCount; i++) {
    const u = (i + 0.15 + rng() * 0.7) / mainStrandCount;
    const harmonic = 0.8 + 0.12 * Math.cos(i * 2.1) + 0.08 * Math.sin(i * 3.7);
    const lenRatio = ledArchDropRatio(u) * harmonic * (0.64 + rng() * 0.36);
    const bulbCount = 5 + Math.floor(rng() * 5);
    const bulbs = new Array(bulbCount);
    for (let b = 0; b < bulbCount; b++) {
      const isTip = b === bulbCount - 1;
      bulbs[b] = {
        t: (b + 0.3) / bulbCount,
        size: isTip ? 11.8 + rng() * 4.5 : 6.5 + rng() * 5.0,
        phase: rng() * Math.PI * 2,
        speed: 1.4 + rng() * 2.0,
        amber: rng() < 0.34,
      };
    }
    mainStrands[i] = {
      u,
      cableIdx: i % 2,
      lenRatio,
      phase: rng() * Math.PI * 2,
      compactKeep: i % 5 < 3,
      bulbs,
    };
  }

  // Esferas equilibradas exactas por tono:
  // Escritorio: 19 (7 gold / 7 ruby / 5 emerald)
  // Compacto:   12 (6 gold / 4 ruby / 2 emerald)
  const desktopKinds = [
    'gold', 'ruby', 'emerald', 'gold', 'ruby', 'gold', 'emerald', 'ruby', 'gold', 'ruby',
    'emerald', 'gold', 'ruby', 'emerald', 'gold', 'ruby', 'emerald', 'gold', 'ruby',
  ];
  const compactKinds = [
    'gold', 'ruby', 'gold', 'emerald', 'ruby', 'gold',
    'gold', 'ruby', 'emerald', 'gold', 'ruby', 'gold',
  ];

  function buildOrnamentSet(kinds, seedOffset) {
    const oRng = mulberry32(20261210 + seedOffset);
    const list = new Array(kinds.length);
    for (let i = 0; i < kinds.length; i++) {
      const u = ((i + 0.5) / kinds.length) * 0.9 + 0.05 + (oRng() - 0.5) * 0.012;
      const archMax = orbArchDropRatio(u);
      const dropRatio = lerp(0.55, 1.0, oRng()) * archMax;
      list[i] = {
        u,
        cableIdx: i % 2,
        dropRatio,
        radiusScale: 0.84 + oRng() * 0.34,
        kind: kinds[i],
        angle: (oRng() - 0.5) * 0.04,
        vel: 0,
        phase: oRng() * Math.PI * 2,
      };
    }
    return list;
  }

  const desktopOrnaments = buildOrnamentSet(desktopKinds, 1);
  const compactOrnaments = buildOrnamentSet(compactKinds, 2);

  // Capa primer plano: ÚNICAMENTE 6 destellos bokeh radiales suaves y cálidos en esquinas superiores
  const fgBokeh = [
    { u: 0.05, v: 0.09, radius: 44, alpha: 0.28, amber: false, phase: 0.4 },
    { u: 0.13, v: 0.16, radius: 34, alpha: 0.22, amber: true, phase: 1.7 },
    { u: 0.07, v: 0.27, radius: 38, alpha: 0.2, amber: false, phase: 2.9 },
    { u: 0.95, v: 0.09, radius: 44, alpha: 0.28, amber: false, phase: 4.0 },
    { u: 0.87, v: 0.17, radius: 34, alpha: 0.22, amber: true, phase: 5.1 },
    { u: 0.93, v: 0.28, radius: 38, alpha: 0.2, amber: false, phase: 1.1 },
  ];

  const windSample = { x: 0, y: 0 };

  function syncViewport(layout, newHorizonY) {
    width = layout.width;
    height = layout.height;
    horizonY = newHorizonY;
    isCompact = layout.isCompact;
    moonX = layout.moonX || 0;
    moonY = layout.moonY || 0;
    moonRadius = layout.moonRadius || 0;
  }

  function clampStrandDropForMoon(x0, y0, dropLen) {
    if (moonRadius <= 0) return dropLen;
    const clearX = moonRadius * 1.45;
    if (Math.abs(x0 - moonX) >= clearX) return dropLen;
    const maxY = moonY - moonRadius * 1.25;
    if (y0 + dropLen <= maxY) return dropLen;
    return Math.max(14, maxY - y0);
  }

  function resolveOrnamentMount(o, cables, baseOrbR) {
    const ax = o.u * width;
    const cfg = cables[o.cableIdx];
    let ay = catenaryY(o.u, cfg.topY, cfg.sag);
    const r = baseOrbR * o.radiusScale;
    let targetBobY = o.dropRatio * height;

    if (moonRadius > 0) {
      const clearX = moonRadius + r + 16;
      const dxMoon = Math.abs(ax - moonX);
      if (dxMoon < clearX) {
        const prox = 1.0 - dxMoon / clearX;
        const safeY = moonY - moonRadius - r - 14 - 4 * prox;
        if (ay + 16 > safeY) {
          ay = catenaryY(o.u, cables[0].topY, cables[0].sag);
        }
        targetBobY = Math.min(targetBobY, Math.max(ay + 14, safeY));
      }
    }

    const lenPx = Math.max(14, targetBobY - ay);
    return { ax, ay, r, lenPx };
  }

  function update(dt, time, wind, curtainsAlpha) {
    if (curtainsAlpha <= 0.004 || width <= 0 || height <= 0) return;

    for (let i = 0; i < bgBokeh.length; i++) {
      const b = bgBokeh[i];
      b.u += (b.driftSpeed + wind.state.x * 0.0032) * dt;
      if (b.u > 1.08) b.u -= 1.16;
      if (b.u < -0.08) b.u += 1.16;
    }

    // Física de péndulo claramente visible (±0.055 rad) 100% dt-independiente
    const activeOrnaments = isCompact ? compactOrnaments : desktopOrnaments;
    const drag = powDrag(0.976, dt);
    const gPx = 280;

    for (let i = 0; i < activeOrnaments.length; i++) {
      const o = activeOrnaments[i];
      const ax = o.u * width;
      const lenPx = Math.max(44, o.dropRatio * height);
      wind.sample(ax, lenPx * 0.5, windSample);

      const drive = windSample.x * 16 + Math.sin(time * 1.45 + o.phase) * 14.5;
      const acc = -(gPx / lenPx) * Math.sin(o.angle) + drive / lenPx;
      o.vel = (o.vel + acc * dt) * drag;
      o.angle = clamp(o.angle + o.vel * dt, -0.085, 0.085);
    }
  }

  function draw(ctx, time, wind, alpha, isExiting) {
    if (alpha <= 0.004 || width <= 0 || height <= 0) return;

    const liftY = isExiting ? -height * 0.12 * (1.0 - alpha) : -height * 0.04 * (1.0 - alpha);
    const baseOrbR = isCompact ? clamp(width * 0.027, 10, 14) : clamp(height * 0.019, 12, 17);
    const cables = [
      { topY: -2, sag: height * 0.055 },
      { topY: height * 0.01, sag: height * 0.095 },
    ];

    ctx.save();
    ctx.translate(0, liftY);

    // 1. Capa fondo: 20 bokeh cálidos (gold y amber) flotando despacio
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bgBokeh.length; i++) {
      const b = bgBokeh[i];
      const bx = b.u * width;
      const by = b.v * height + Math.sin(time * b.bobSpeed + b.phase) * b.bobAmp;
      if (by > horizonY + b.radius) continue;
      const pulse = 0.82 + 0.18 * Math.sin(time * 0.72 + b.phase);
      ctx.globalAlpha = b.alpha * alpha * pulse;
      const spr = b.amber ? sprites.bokeh.amber : sprites.bokeh.gold;
      ctx.drawImage(spr, bx - b.radius, by - b.radius, b.radius * 2, b.radius * 2);
    }

    // Tiras de fondo finísimas
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(255, 234, 184, 0.11)';
    ctx.lineWidth = 0.5;
    ctx.globalAlpha = 0.42 * alpha;
    for (let i = 0; i < bgStrands.length; i++) {
      const s = bgStrands[i];
      if (isCompact && !s.compactKeep) continue;
      const x0 = s.u * width;
      const y0 = catenaryY(s.u, -4, height * 0.052);
      const dropLen = clampStrandDropForMoon(x0, y0, s.lenRatio * height);
      const sway = (wind.state.x * 8 + Math.sin(time * 0.95 + s.phase) * 4) * (dropLen / height);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + sway * 0.45, y0 + dropLen * 0.52, x0 + sway, y0 + dropLen);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < bgStrands.length; i++) {
      const s = bgStrands[i];
      if (isCompact && !s.compactKeep) continue;
      const x0 = s.u * width;
      const y0 = catenaryY(s.u, -4, height * 0.052);
      const dropLen = clampStrandDropForMoon(x0, y0, s.lenRatio * height);
      const sway = (wind.state.x * 8 + Math.sin(time * 0.95 + s.phase) * 4) * (dropLen / height);
      for (let j = 0; j < s.bulbs.length; j++) {
        const b = s.bulbs[j];
        const bx = x0 + sway * b.t * b.t;
        const by = y0 + dropLen * b.t;
        const twinkle = 0.55 + 0.45 * Math.sin(time * b.speed + b.phase);
        ctx.globalAlpha = clamp(0.46 * twinkle * alpha, 0, 1);
        const spr = b.amber ? sprites.bokeh.amber : sprites.bokeh.gold;
        ctx.drawImage(spr, bx - b.size * 0.5, by - b.size * 0.5, b.size, b.size);
      }
    }

    // 2. Capa principal: 2 cables catenarios finos
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(255, 234, 184, 0.22)';
    ctx.lineWidth = 0.8;
    ctx.globalAlpha = alpha;
    for (let c = 0; c < cables.length; c++) {
      const cfg = cables[c];
      ctx.beginPath();
      const segs = 36;
      for (let k = 0; k <= segs; k++) {
        const u = k / segs;
        const px = u * width;
        const py = catenaryY(u, cfg.topY, cfg.sag);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Tiras principales curvadas en Bezier cuadrática con el viento
    ctx.strokeStyle = 'rgba(255, 234, 184, 0.16)';
    ctx.lineWidth = 0.55;
    for (let i = 0; i < mainStrands.length; i++) {
      const s = mainStrands[i];
      if (isCompact && !s.compactKeep) continue;
      const cfg = cables[s.cableIdx];
      const x0 = s.u * width;
      const y0 = catenaryY(s.u, cfg.topY, cfg.sag);
      const dropLen = clampStrandDropForMoon(x0, y0, s.lenRatio * height);
      const sway = (wind.state.x * 13 + Math.sin(time * 1.2 + s.phase) * 6.5) * (dropLen / height);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + sway * 0.42, y0 + dropLen * 0.52, x0 + sway, y0 + dropLen);
      ctx.stroke();
    }

    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < mainStrands.length; i++) {
      const s = mainStrands[i];
      if (isCompact && !s.compactKeep) continue;
      const cfg = cables[s.cableIdx];
      const x0 = s.u * width;
      const y0 = catenaryY(s.u, cfg.topY, cfg.sag);
      const dropLen = clampStrandDropForMoon(x0, y0, s.lenRatio * height);
      const sway = (wind.state.x * 13 + Math.sin(time * 1.2 + s.phase) * 6.5) * (dropLen / height);
      for (let j = 0; j < s.bulbs.length; j++) {
        const b = s.bulbs[j];
        const bx = x0 + sway * b.t * b.t;
        const by = y0 + dropLen * b.t;
        const twinkle = 0.58 + 0.42 * Math.sin(time * b.speed + b.phase);
        ctx.globalAlpha = clamp(1.0 * twinkle * alpha, 0, 1);
        const spr = b.amber ? sprites.bokeh.amber : sprites.bokeh.gold;
        const sz = b.size * (0.9 + 0.15 * twinkle);
        ctx.drawImage(spr, bx - sz * 0.5, by - sz * 0.5, sz, sz);
      }
    }

    // Esferas metálicas nítidas con péndulo visible (±0.055 rad) y despeje lunar limpio
    ctx.globalCompositeOperation = 'source-over';
    const activeOrnaments = isCompact ? compactOrnaments : desktopOrnaments;
    for (let i = 0; i < activeOrnaments.length; i++) {
      const o = activeOrnaments[i];
      const { ax, ay, r, lenPx } = resolveOrnamentMount(o, cables, baseOrbR);
      const bx = ax + Math.sin(o.angle) * lenPx;
      const by = ay + Math.cos(o.angle) * lenPx;
      const drawSize = r * 3.0;

      ctx.strokeStyle = 'rgba(247, 223, 160, 0.38)';
      ctx.lineWidth = 0.6;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by - r * 0.85);
      ctx.stroke();

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(-o.angle * 0.9);
      ctx.globalAlpha = 0.98 * alpha;
      ctx.drawImage(sprites.orbs[o.kind], -drawSize * 0.5, -drawSize * 0.56, drawSize, drawSize);
      ctx.restore();
    }

    // 3. Capa primer plano: únicamente 6 destellos bokeh cálidos suaves en esquinas superiores
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < fgBokeh.length; i++) {
      const f = fgBokeh[i];
      const fx = f.u * width + wind.state.x * 5;
      const fy = f.v * height + Math.sin(time * 0.9 + f.phase) * 6;
      const pulse = 0.82 + 0.18 * Math.sin(time * 1.15 + f.phase);
      const spr = f.amber ? sprites.bokeh.amber : sprites.bokeh.gold;
      ctx.globalAlpha = f.alpha * pulse * alpha;
      ctx.drawImage(spr, fx - f.radius, fy - f.radius, f.radius * 2, f.radius * 2);
    }

    ctx.restore();
  }

  const waterSources = [
    { x: 0, y: 0, radiusX: 110, radiusY: 36, colorKey: 'gold', intensity: 0 },
    { x: 0, y: 0, radiusX: 130, radiusY: 40, colorKey: 'amber', intensity: 0 },
    { x: 0, y: 0, radiusX: 110, radiusY: 36, colorKey: 'gold', intensity: 0 },
  ];

  function fillWaterSources(outArray, curtainsAlpha) {
    if (curtainsAlpha <= 0.01 || width <= 0) return;
    const rx = clamp(width * 0.22, 85, 195);
    const ry = clamp((height - horizonY) * 0.34, 24, 54);

    waterSources[0].x = width * 0.2;
    waterSources[0].y = height * 0.32;
    waterSources[0].radiusX = rx;
    waterSources[0].radiusY = ry;
    waterSources[0].intensity = curtainsAlpha * 0.52;

    waterSources[1].x = width * 0.5;
    waterSources[1].y = height * 0.24;
    waterSources[1].radiusX = rx * 1.15;
    waterSources[1].radiusY = ry * 1.05;
    waterSources[1].intensity = curtainsAlpha * 0.44;

    waterSources[2].x = width * 0.8;
    waterSources[2].y = height * 0.32;
    waterSources[2].radiusX = rx;
    waterSources[2].radiusY = ry;
    waterSources[2].intensity = curtainsAlpha * 0.52;

    outArray.push(waterSources[0], waterSources[1], waterSources[2]);
  }

  return {
    syncViewport,
    update,
    draw,
    fillWaterSources,
  };
}
