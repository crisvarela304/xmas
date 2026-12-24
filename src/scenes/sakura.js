// filepath: /src/scenes/sakura.js
import { clamp, easeOutCubic, lerp, mulberry32, smoothstep } from '../engine/math.js';

const BBOX_PAD = 32;
const MAX_PETALS = 240;
const COMPACT_PETALS = 180;

function makeBuffer(physW, physH) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, physW);
  c.height = Math.max(1, physH);
  return c;
}

function disposeBuffer(buf) {
  if (buf) {
    buf.width = 0;
    buf.height = 0;
  }
}

function evalQuad(s, t) {
  const mt = 1.0 - t;
  return {
    x: mt * mt * s.x0 + 2 * mt * t * s.cx + t * t * s.x1,
    y: mt * mt * s.y0 + 2 * mt * t * s.cy + t * t * s.y1,
  };
}

function drawTaperedBezier(ctx, seg, color, widthOffset = 0, shiftX = 0, shiftY = 0, alpha = 1) {
  const steps = seg.steps || 14;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = alpha;

  let prev = evalQuad(seg, 0);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const curr = evalQuad(seg, t);
    ctx.lineWidth = Math.max(0.55, lerp(seg.w0, seg.w1, Math.pow(t, 0.85)) + widthOffset);
    ctx.beginPath();
    ctx.moveTo(prev.x + shiftX, prev.y + shiftY);
    ctx.lineTo(curr.x + shiftX, curr.y + shiftY);
    ctx.stroke();
    prev = curr;
  }
  ctx.restore();
}

function drawDetailedBlossom(ctx, x, y, radius, rotation, isBud) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);

  if (isBud) {
    // Capullo cerrado delicado
    const grad = ctx.createLinearGradient(0, radius * 0.4, 0, -radius * 0.85);
    grad.addColorStop(0.0, '#C96E8E');
    grad.addColorStop(0.55, '#ECAAC2');
    grad.addColorStop(1.0, 'rgba(255, 244, 249, 0.9)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, radius * 0.35);
    ctx.bezierCurveTo(-radius * 0.45, 0, -radius * 0.38, -radius * 0.65, 0, -radius * 0.85);
    ctx.bezierCurveTo(radius * 0.38, -radius * 0.65, radius * 0.45, 0, 0, radius * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  // 5 pétalos individuales con muesca real separados 0.08 rad
  const pLen = radius;
  const pW = radius * 0.48;
  const stepAngle = (Math.PI * 2) / 5;

  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate(i * stepAngle + (i % 2 === 0 ? 0.04 : -0.04));

    const grad = ctx.createLinearGradient(0, -pLen * 0.08, 0, -pLen);
    grad.addColorStop(0.0, '#E49EB8');
    grad.addColorStop(0.45, 'rgba(245, 206, 222, 0.90)');
    grad.addColorStop(1.0, 'rgba(255, 245, 250, 0.88)');
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(0, -pLen * 0.14);
    ctx.bezierCurveTo(-pW * 0.88, -pLen * 0.32, -pW * 0.96, -pLen * 0.82, -pW * 0.24, -pLen);
    // Muesca real en el ápice
    ctx.lineTo(0, -pLen * 0.82);
    ctx.lineTo(pW * 0.24, -pLen);
    ctx.bezierCurveTo(pW * 0.96, -pLen * 0.82, pW * 0.88, -pLen * 0.32, 0, -pLen * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Centro carmesí suave (#C46384)
  ctx.fillStyle = '#C46384';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.95, radius * 0.16), 0, Math.PI * 2);
  ctx.fill();

  // 4 micro-estambres dorados (#F7DC8E)
  ctx.strokeStyle = 'rgba(247, 220, 142, 0.82)';
  ctx.lineWidth = Math.max(0.5, radius * 0.065);
  ctx.fillStyle = '#F7DC8E';
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI * 2) / 4 + 0.4;
    const len = radius * (0.32 + (s % 2) * 0.07);
    const sx = Math.cos(a) * len;
    const sy = Math.sin(a) * len;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(sx, sy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(0.55, radius * 0.075), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawRearShadowBlossom(ctx, x, y, radius, rotation, fillStyle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = fillStyle || 'rgba(145, 115, 145, 0.28)';
  const pLen = radius;
  const pW = radius * 0.52;
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.moveTo(0, -pLen * 0.12);
    ctx.bezierCurveTo(-pW * 0.9, -pLen * 0.3, -pW * 0.95, -pLen * 0.82, -pW * 0.24, -pLen);
    ctx.lineTo(0, -pLen * 0.82);
    ctx.lineTo(pW * 0.24, -pLen);
    ctx.bezierCurveTo(pW * 0.95, -pLen * 0.82, pW * 0.9, -pLen * 0.3, 0, -pLen * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawCurvedNotchedPetal(ctx, size, fill) {
  const len = size;
  const w = size * 0.54;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, len * 0.48);
  ctx.bezierCurveTo(-w, len * 0.18, -w * 1.04, -len * 0.34, -w * 0.25, -len * 0.52);
  ctx.lineTo(0, -len * 0.36);
  ctx.lineTo(w * 0.25, -len * 0.52);
  ctx.bezierCurveTo(w * 1.04, -len * 0.34, w, len * 0.18, 0, len * 0.48);
  ctx.closePath();
  ctx.fill();
}

export function createSakuraScene() {
  let width = 1;
  let height = 1;
  let dpr = 1;
  let horizonY = 1;
  let isPortrait = false;
  let isCompact = false;
  let moonX = 1;
  let moonY = 1;
  let moonRadius = 18;

  let bufW = 0;
  let bufH = 0;
  let bufDpr = 0;

  let leftGroup = null;
  let rightGroup = null;

  // Pool pre-asignado de pétalos 3D en 3 escalas reales (45 % lejanos, 40 % medios, 15 % primer plano)
  const petals = new Array(MAX_PETALS);
  const pRng = mulberry32(20260412);
  for (let i = 0; i < MAX_PETALS; i++) {
    const tierFrac = i / MAX_PETALS;
    let tier;
    let size;
    let alpha;
    let speedMult;
    if (tierFrac < 0.45) {
      // Lejanos (45 %): 5.0–7.5 px, deriva lenta
      tier = 0;
      size = 5.0 + pRng() * 2.5;
      alpha = 0.52 + pRng() * 0.26;
      speedMult = 0.72 + pRng() * 0.22;
    } else if (tierFrac < 0.85) {
      // Medios (40 %): 10–14 px, silueta con muesca y giro 3D muy visibles
      tier = 1;
      size = 10.0 + pRng() * 4.0;
      alpha = 0.70 + pRng() * 0.22;
      speedMult = 1.0 + pRng() * 0.28;
    } else {
      // Primer plano (15 %): 16–22 px, translúcidos (0.42–0.60), cruce rápido
      tier = 2;
      size = 16.0 + pRng() * 6.0;
      alpha = 0.42 + pRng() * 0.18;
      speedMult = 1.42 + pRng() * 0.36;
    }

    petals[i] = {
      tier,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size,
      alpha,
      speedMult,
      rx: pRng() * Math.PI * 2,
      ry: pRng() * Math.PI * 2,
      rz: pRng() * Math.PI * 2,
      vrx: (pRng() - 0.5) * (tier === 1 ? 2.8 : 2.1),
      vry: (pRng() - 0.5) * (tier === 1 ? 2.4 : 1.8),
      vrz: (pRng() - 0.5) * 1.7,
      phase: pRng() * Math.PI * 2,
      pinkMix: pRng(),
      compactKeep: i < COMPACT_PETALS,
    };
  }
  let petalsInitialized = false;
  const windSample = { x: 0, y: 0 };

  function pointTooCloseToMoon(x, y, keepout) {
    return Math.hypot(x - moonX, y - moonY) < keepout;
  }

  function segmentHitsMoon(seg, keepout) {
    for (let k = 0; k <= 6; k++) {
      const p = evalQuad(seg, k / 6);
      if (pointTooCloseToMoon(p.x, p.y, keepout)) return true;
    }
    return false;
  }

  function spawnSubBranches(segments, parent, depth, maxDepth, rng, dirSign, moonKeepout) {
    if (depth > maxDepth) return;
    const children = depth === 1 ? 2 : depth === 2 ? 2 : 1;

    for (let c = 0; c < children; c++) {
      const tAttach = clamp(0.34 + c * 0.36 + (rng() - 0.5) * 0.12, 0.25, 0.92);
      const orig = evalQuad(parent, tAttach);
      const dxP = parent.x1 - parent.x0;
      const dyP = parent.y1 - parent.y0;
      const pAngle = Math.atan2(dyP, dxP);
      const pLen = Math.hypot(dxP, dyP);
      const pW = lerp(parent.w0, parent.w1, tAttach);

      const side = c % 2 === 0 ? -1 : 1;
      const spread = (0.34 + rng() * 0.34) * side;
      const angle = pAngle + spread - 0.06 * dirSign * (c === 0 ? 1 : -0.35);
      const len = pLen * (0.48 + rng() * 0.22);

      const x1 = orig.x + Math.cos(angle) * len;
      const y1 = orig.y + Math.sin(angle) * len;
      const arch = (rng() - 0.45) * len * 0.26;
      const cx = (orig.x + x1) * 0.5 - Math.sin(angle) * arch;
      const cy = (orig.y + y1) * 0.5 + Math.cos(angle) * arch;

      const w0 = Math.max(1.0, pW * 0.68);
      const w1 = Math.max(0.65, w0 * 0.44);

      const child = {
        x0: orig.x,
        y0: orig.y,
        cx,
        cy,
        x1,
        y1,
        w0,
        w1,
        level: depth,
        steps: Math.max(6, 12 - depth * 2),
      };

      // Regla de exclusión lunar en el grupo derecho
      if (moonKeepout > 0 && segmentHitsMoon(child, moonKeepout)) continue;

      segments.push(child);
      spawnSubBranches(segments, child, depth + 1, maxDepth, rng, dirSign, moonKeepout);
    }
  }

  function buildGroupBuffers(side, anchorX, anchorY, segments, targetFlowers, moonKeepout, rng) {
    // 1. Generar flores individuales ceñidas a las ramitas en racimos aireados de 2–5 flores + capullos
    const fineSegs = segments.filter((s) => s.level >= 2);
    const midSegs = segments.filter((s) => s.level === 1);
    const poolSegs = fineSegs.length > 0 ? fineSegs : segments;

    const frontFlowers = [];
    const rearFlowers = [];
    const spawnPoints = [];

    // Asegurar al menos un pequeño racimo en los extremos de las ramas terminales
    const clusterCenters = [];
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (s.level >= 2 || (side > 0 && s.level === 0)) {
        const tip = evalQuad(s, 0.96);
        if (moonKeepout <= 0 || !pointTooCloseToMoon(tip.x, tip.y, moonKeepout)) {
          clusterCenters.push({ x: tip.x, y: tip.y, spread: 5 + rng() * 5 });
          spawnPoints.push({ x: tip.x, y: tip.y });
        }
      }
    }

    const desiredClusters = Math.max(clusterCenters.length, Math.round(targetFlowers / 3.4));
    let guard = 0;
    while (clusterCenters.length < desiredClusters && guard < 240) {
      guard++;
      const useMid = guard % 5 === 0 && midSegs.length > 0;
      const seg = useMid
        ? midSegs[Math.floor(rng() * midSegs.length)]
        : poolSegs[Math.floor(rng() * poolSegs.length)];
      const t = useMid ? 0.42 + rng() * 0.52 : 0.25 + rng() * 0.72;
      const pt = evalQuad(seg, t);
      if (moonKeepout > 0 && pointTooCloseToMoon(pt.x, pt.y, moonKeepout)) continue;

      clusterCenters.push({ x: pt.x, y: pt.y, spread: 4.5 + rng() * 6.5 });
      spawnPoints.push({ x: pt.x, y: pt.y });
    }

    if (clusterCenters.length === 0) {
      const fb = evalQuad(segments[0], 0.95);
      clusterCenters.push({ x: fb.x, y: fb.y, spread: 6 });
      spawnPoints.push({ x: fb.x, y: fb.y });
    }

    for (let f = 0; f < targetFlowers; f++) {
      const c = clusterCenters[Math.floor(rng() * clusterCenters.length)];
      const a = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 0.72) * c.spread;
      const fx = c.x + Math.cos(a) * dist;
      const fy = c.y + Math.sin(a) * dist;

      if (moonKeepout > 0 && pointTooCloseToMoon(fx, fy, moonKeepout)) continue;

      const radius = 6.2 + rng() * 8.8; // 6–15 px
      const rot = rng() * Math.PI * 2;
      const isBud = rng() < 0.16;

      if (rng() < 0.28) {
        rearFlowers.push({
          x: fx + 1.5,
          y: fy + 2.2,
          radius: radius * 0.94,
          rot,
          fill: 'rgba(145, 115, 145, 0.28)',
        });
      }
      frontFlowers.push({ x: fx, y: fy, radius, rot, isBud });
    }

    // Flores de fondo grandes y translúcidas (14–22 px, rgba(218,168,194,0.28)) en rearBuffer
    // respetando exclusión lunar e incluidas en el cálculo del bounding box
    const largeRearTarget = side < 0 ? 34 : 18;
    for (let lf = 0; lf < largeRearTarget; lf++) {
      const c = clusterCenters[Math.floor(rng() * clusterCenters.length)];
      const a = rng() * Math.PI * 2;
      const dist = rng() * (c.spread + 7);
      const fx = c.x + Math.cos(a) * dist;
      const fy = c.y + Math.sin(a) * dist;
      if (moonKeepout > 0 && pointTooCloseToMoon(fx, fy, moonKeepout)) continue;
      rearFlowers.push({
        x: fx,
        y: fy,
        radius: 14.0 + rng() * 8.0, // 14–22 px
        rot: rng() * Math.PI * 2,
        fill: 'rgba(218, 168, 194, 0.28)',
      });
    }

    // 2. Bounding box exacto en coordenadas de pantalla + pad = 32 px (incluye flores grandes traseras)
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    function expand(px, py) {
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }

    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      expand(s.x0 - s.w0, s.y0 - s.w0);
      expand(s.x0 + s.w0, s.y0 + s.w0);
      expand(s.cx, s.cy);
      expand(s.x1 - s.w1, s.y1 - s.w1);
      expand(s.x1 + s.w1, s.y1 + s.w1);
    }
    for (let i = 0; i < frontFlowers.length; i++) {
      const fl = frontFlowers[i];
      expand(fl.x - fl.radius, fl.y - fl.radius);
      expand(fl.x + fl.radius, fl.y + fl.radius);
    }
    for (let i = 0; i < rearFlowers.length; i++) {
      const rf = rearFlowers[i];
      expand(rf.x - rf.radius, rf.y - rf.radius);
      expand(rf.x + rf.radius, rf.y + rf.radius);
    }

    const bx = Math.floor(minX - BBOX_PAD);
    const by = Math.floor(minY - BBOX_PAD);
    const bw = Math.max(1, Math.ceil(maxX - minX + BBOX_PAD * 2));
    const bh = Math.max(1, Math.ceil(maxY - minY + BBOX_PAD * 2));
    const physW = Math.max(1, Math.round(bw * dpr));
    const physH = Math.max(1, Math.round(bh * dpr));

    // Buffers temporales de construcción (se liberan tras componer baseBuffer y glowBuffer)
    const rearBuffer = makeBuffer(physW, physH);
    const barkBuffer = makeBuffer(physW, physH);
    const flowersBuffer = makeBuffer(physW, physH);

    // Mapeo directo de coordenadas de pantalla al buffer recortado
    const rearCtx = rearBuffer.getContext('2d', { alpha: true });
    rearCtx.setTransform(dpr, 0, 0, dpr, -bx * dpr, -by * dpr);

    // Silueta trasera de ramas (#16213B) + flores sombra-malva (0.28)
    for (let i = 0; i < segments.length; i++) {
      drawTaperedBezier(rearCtx, segments[i], '#16213B', 0.4, side < 0 ? -2.2 : 2.2, 2.8, 0.72);
    }
    for (let i = 0; i < rearFlowers.length; i++) {
      const rf = rearFlowers[i];
      drawRearShadowBlossom(rearCtx, rf.x, rf.y, rf.radius, rf.rot, rf.fill);
    }

    // barkBuffer: corteza tinta #0A101E + perfilado lunar/escarcha #4B6591 en el borde superior
    const barkCtx = barkBuffer.getContext('2d', { alpha: true });
    barkCtx.setTransform(dpr, 0, 0, dpr, -bx * dpr, -by * dpr);

    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (s.level <= 2) {
        drawTaperedBezier(barkCtx, s, '#4B6591', 0.35, 0, -1.25, 0.84);
      }
    }
    for (let i = 0; i < segments.length; i++) {
      drawTaperedBezier(barkCtx, segments[i], '#0A101E', 0, 0, 0, 1.0);
    }
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      if (s.level === 0) {
        const rim = { ...s, w0: Math.max(0.85, s.w0 * 0.14), w1: Math.max(0.6, s.w1 * 0.16) };
        drawTaperedBezier(barkCtx, rim, '#4B6591', 0, 0, -Math.max(1.2, s.w0 * 0.32), 0.7);
      }
    }

    // flowersBuffer: 220–300 flores individuales con 5 pétalos con muesca real
    const flowerCtx = flowersBuffer.getContext('2d', { alpha: true });
    flowerCtx.setTransform(dpr, 0, 0, dpr, -bx * dpr, -by * dpr);

    for (let i = 0; i < frontFlowers.length; i++) {
      const fl = frontFlowers[i];
      drawDetailedBlossom(flowerCtx, fl.x, fl.y, fl.radius, fl.rot, fl.isBud);
    }

    // Composición física 1:1 (setTransform identidad, cero doble escalado DPR)
    const baseBuffer = makeBuffer(physW, physH);
    const baseCtx = baseBuffer.getContext('2d', { alpha: true });
    baseCtx.setTransform(1, 0, 0, 1, 0, 0);
    baseCtx.drawImage(rearBuffer, 0, 0);
    baseCtx.drawImage(barkBuffer, 0, 0);
    baseCtx.drawImage(flowersBuffer, 0, 0);

    // glowBuffer copia ÚNICAMENTE flowersBuffer y lo tiñe con source-atop en #FFD584
    const glowBuffer = makeBuffer(physW, physH);
    const glowCtx = glowBuffer.getContext('2d', { alpha: true });
    glowCtx.setTransform(1, 0, 0, 1, 0, 0);
    glowCtx.drawImage(flowersBuffer, 0, 0);
    glowCtx.globalCompositeOperation = 'source-atop';
    glowCtx.fillStyle = '#FFD584';
    glowCtx.fillRect(0, 0, glowBuffer.width, glowBuffer.height);
    glowCtx.globalCompositeOperation = 'source-over';

    // Liberar inmediatamente los 3 buffers temporales (bajo consumo de RAM)
    disposeBuffer(rearBuffer);
    disposeBuffer(barkBuffer);
    disposeBuffer(flowersBuffer);

    return {
      side,
      anchorX,
      anchorY,
      bx,
      by,
      bw,
      bh,
      baseBuffer,
      glowBuffer,
      spawnPoints,
      phase: side < 0 ? 0.4 : 2.15,
    };
  }

  function releaseGroups() {
    if (leftGroup) {
      disposeBuffer(leftGroup.baseBuffer);
      disposeBuffer(leftGroup.glowBuffer);
      leftGroup = null;
    }
    if (rightGroup) {
      disposeBuffer(rightGroup.baseBuffer);
      disposeBuffer(rightGroup.glowBuffer);
      rightGroup = null;
    }
  }

  function rebuildBuffers(layout, metrics) {
    width = layout.width;
    height = layout.height;
    isPortrait = layout.isPortrait;
    isCompact = layout.isCompact;
    dpr = metrics.dpr;
    horizonY = metrics.horizonY;
    moonX = metrics.moonX;
    moonY = metrics.moonY;
    moonRadius = metrics.moonRadius;

    releaseGroups();
    const rng = mulberry32(20261225);

    // --- GRUPO IZQUIERDO (majestuoso, en coordenadas de pantalla) ---
    const leftAnchorX = -width * 0.04;
    const leftAnchorY = isPortrait ? height * 0.24 : height * 0.64;
    const leftSegs = [];

    if (!isPortrait) {
      // Escritorio: tronco/rama principal elegante (11–18 px -> 1.2 px) hacia (0.36W, 0.14H)
      // + rama secundaria hacia (0.26W, 0.40H) + 4 niveles de sub-ramas
      // Escritorio: ramas ~25 % más gruesas en su base y ligeramente más cortas/arqueadas
      const t0 = {
        x0: leftAnchorX,
        y0: leftAnchorY,
        cx: width * 0.045,
        cy: height * 0.41,
        x1: width * 0.135,
        y1: height * 0.27,
        w0: clamp(width * 0.0195, 16, 26.5),
        w1: clamp(width * 0.0096, 8.8, 13.5),
        level: 0,
        steps: 18,
      };
      const t1 = {
        x0: t0.x1,
        y0: t0.y1,
        cx: width * 0.21,
        cy: height * 0.16,
        x1: width * 0.315,
        y1: height * 0.145,
        w0: t0.w1,
        w1: 1.5,
        level: 0,
        steps: 16,
      };
      const secOrig = evalQuad(t0, 0.44);
      const secBough = {
        x0: secOrig.x,
        y0: secOrig.y,
        cx: width * 0.125,
        cy: height * 0.40,
        x1: width * 0.225,
        y1: height * 0.385,
        w0: t0.w0 * 0.58,
        w1: 1.6,
        level: 0,
        steps: 14,
      };
      // Pequeño brote secundario en el borde superior izquierdo (incluido en el bounding box)
      const upperShoot = {
        x0: leftAnchorX,
        y0: height * 0.11,
        cx: width * 0.052,
        cy: height * 0.118,
        x1: width * 0.12,
        y1: height * 0.088,
        w0: clamp(width * 0.008, 6.8, 10.2),
        w1: 1.2,
        level: 1,
        steps: 12,
      };
      leftSegs.push(t0, t1, secBough, upperShoot);
      spawnSubBranches(leftSegs, upperShoot, 2, 3, rng, 1, 0);

      const mainForks = [
        { parent: t0, t: 0.68, dx: width * 0.12, dy: -height * 0.13, arch: -18, w0: 7.0, w1: 1.6 },
        { parent: t1, t: 0.26, dx: width * 0.13, dy: height * 0.06, arch: 13, w0: 5.8, w1: 1.4 },
        { parent: t1, t: 0.55, dx: width * 0.10, dy: -height * 0.085, arch: -11, w0: 4.5, w1: 1.2 },
        { parent: t1, t: 0.78, dx: width * 0.095, dy: height * 0.04, arch: 9, w0: 3.3, w1: 1.0 },
        { parent: secBough, t: 0.45, dx: width * 0.095, dy: -height * 0.075, arch: -9, w0: 4.4, w1: 1.2 },
        { parent: secBough, t: 0.72, dx: width * 0.08, dy: height * 0.055, arch: 9, w0: 3.4, w1: 1.0 },
      ];

      for (let i = 0; i < mainForks.length; i++) {
        const f = mainForks[i];
        const orig = evalQuad(f.parent, f.t);
        const seg = {
          x0: orig.x,
          y0: orig.y,
          cx: orig.x + f.dx * 0.52,
          cy: orig.y + f.dy * 0.52 + f.arch,
          x1: orig.x + f.dx,
          y1: orig.y + f.dy,
          w0: f.w0,
          w1: f.w1,
          level: 1,
          steps: 13,
        };
        leftSegs.push(seg);
        spawnSubBranches(leftSegs, seg, 2, 4, rng, 1, 0);
      }
    } else {
      // Móvil vertical: 2 boughs principales (8–13 px) desde (-0.04W, 0.14H y 0.34H)
      // hacia (0.48W, 0.16H) y (0.34W, 0.42H) dejando despejado el cielo central
      // Móvil vertical: ramas ~25 % más gruesas en su base y ligeramente más cortas/arqueadas
      const boughTop = {
        x0: leftAnchorX,
        y0: height * 0.14,
        cx: width * 0.19,
        cy: height * 0.105,
        x1: width * 0.41,
        y1: height * 0.155,
        w0: clamp(width * 0.037, 12.5, 19.2),
        w1: 1.55,
        level: 0,
        steps: 16,
      };
      const boughMid = {
        x0: leftAnchorX,
        y0: height * 0.34,
        cx: width * 0.13,
        cy: height * 0.34,
        x1: width * 0.295,
        y1: height * 0.40,
        w0: clamp(width * 0.031, 11.8, 17.0),
        w1: 1.45,
        level: 0,
        steps: 14,
      };
      const mobileUpperShoot = {
        x0: leftAnchorX,
        y0: height * 0.065,
        cx: width * 0.075,
        cy: height * 0.072,
        x1: width * 0.175,
        y1: height * 0.056,
        w0: clamp(width * 0.015, 5.8, 8.5),
        w1: 1.1,
        level: 1,
        steps: 10,
      };
      leftSegs.push(boughTop, boughMid, mobileUpperShoot);
      spawnSubBranches(leftSegs, mobileUpperShoot, 2, 3, rng, 1, 0);

      const mobileForks = [
        { parent: boughTop, t: 0.3, dx: width * 0.14, dy: -height * 0.05, arch: -9, w0: 6.0, w1: 1.3 },
        { parent: boughTop, t: 0.58, dx: width * 0.13, dy: height * 0.048, arch: 9, w0: 4.5, w1: 1.1 },
        { parent: boughTop, t: 0.8, dx: width * 0.095, dy: -height * 0.038, arch: -7, w0: 3.2, w1: 0.95 },
        { parent: boughMid, t: 0.34, dx: width * 0.14, dy: -height * 0.05, arch: -8, w0: 5.2, w1: 1.2 },
        { parent: boughMid, t: 0.66, dx: width * 0.105, dy: height * 0.04, arch: 7, w0: 3.6, w1: 1.0 },
      ];

      for (let i = 0; i < mobileForks.length; i++) {
        const f = mobileForks[i];
        const orig = evalQuad(f.parent, f.t);
        const seg = {
          x0: orig.x,
          y0: orig.y,
          cx: orig.x + f.dx * 0.5,
          cy: orig.y + f.dy * 0.5 + f.arch,
          x1: orig.x + f.dx,
          y1: orig.y + f.dy,
          w0: f.w0,
          w1: f.w1,
          level: 1,
          steps: 12,
        };
        leftSegs.push(seg);
        spawnSubBranches(leftSegs, seg, 2, 3, rng, 1, 0);
      }
    }

    // --- GRUPO DERECHO (rico y orgánico hacia (0.64W, 0.36H) + exclusión lunar moonRadius * 2.4) ---
    const rightAnchorX = width * 1.04;
    const rightAnchorY = height * 0.22;
    const moonKeepout = moonRadius * 2.4;
    const rightSegs = [];

    // Arco elegante ~25 % más grueso en base y más compacto/frondoso bajo la luna
    const rightMain = {
      x0: rightAnchorX,
      y0: rightAnchorY,
      cx: width * 0.88,
      cy: height * 0.31,
      x1: width * 0.69,
      y1: height * 0.34,
      w0: isPortrait ? 11.5 : 14.2,
      w1: 1.35,
      level: 0,
      steps: 18,
    };
    rightSegs.push(rightMain);

    const rightForks = [
      { t: 0.24, dx: -width * 0.10, dy: height * 0.072, arch: 11, w0: rightMain.w0 * 0.62, w1: 1.3 },
      { t: 0.52, dx: -width * 0.115, dy: height * 0.06, arch: 9, w0: rightMain.w0 * 0.5, w1: 1.1 },
      { t: 0.74, dx: -width * 0.09, dy: -height * 0.05, arch: -9, w0: rightMain.w0 * 0.38, w1: 1.0 },
      { t: 0.90, dx: -width * 0.045, dy: height * 0.022, arch: 5, w0: 2.2, w1: 0.8 },
    ];

    for (let i = 0; i < rightForks.length; i++) {
      const f = rightForks[i];
      const orig = evalQuad(rightMain, f.t);
      const seg = {
        x0: orig.x,
        y0: orig.y,
        cx: orig.x + f.dx * 0.5,
        cy: orig.y + f.dy * 0.5 + f.arch,
        x1: orig.x + f.dx,
        y1: orig.y + f.dy,
        w0: f.w0,
        w1: f.w1,
        level: 1,
        steps: 12,
      };
      if (segmentHitsMoon(seg, moonKeepout)) continue;
      rightSegs.push(seg);
      spawnSubBranches(rightSegs, seg, 2, 3, rng, -1, moonKeepout);
    }

    // 240 a 320 flores nítidas individuales en ramilletes frondosos aireados
    const leftFlowerTarget = isPortrait ? 175 : 220;
    const rightFlowerTarget = isPortrait ? 80 : 98;

    leftGroup = buildGroupBuffers(-1, leftAnchorX, leftAnchorY, leftSegs, leftFlowerTarget, 0, rng);
    rightGroup = buildGroupBuffers(
      1,
      rightAnchorX,
      rightAnchorY,
      rightSegs,
      rightFlowerTarget,
      moonKeepout,
      rng
    );

    bufW = width;
    bufH = height;
    bufDpr = dpr;
  }

  function respawnPetal(p, spreadInitial) {
    if (spreadInitial) {
      p.x = Math.random() * width;
      p.y = Math.random() * (horizonY * 0.92);
    } else {
      const pick = Math.random();
      if (pick < 0.6 && leftGroup && leftGroup.spawnPoints.length > 0) {
        const sp = leftGroup.spawnPoints[Math.floor(Math.random() * leftGroup.spawnPoints.length)];
        p.x = sp.x + (Math.random() - 0.5) * 24;
        p.y = sp.y + (Math.random() - 0.5) * 20;
      } else if (pick < 0.84 && rightGroup && rightGroup.spawnPoints.length > 0) {
        const sp = rightGroup.spawnPoints[Math.floor(Math.random() * rightGroup.spawnPoints.length)];
        p.x = sp.x + (Math.random() - 0.5) * 22;
        p.y = sp.y + (Math.random() - 0.5) * 18;
      } else {
        p.x = -14 + Math.random() * (width * 0.52);
        p.y = -12 - Math.random() * 24;
      }
    }

    p.vx = (18 + Math.random() * 24) * p.speedMult;
    p.vy = (20 + Math.random() * 26) * p.speedMult;
    p.rx = Math.random() * Math.PI * 2;
    p.ry = Math.random() * Math.PI * 2;
    p.rz = Math.random() * Math.PI * 2;
  }

  function syncViewport(layout, metrics, rebuildNow) {
    const prevW = width;
    const prevHorizon = horizonY;

    width = layout.width;
    height = layout.height;
    isPortrait = layout.isPortrait;
    isCompact = layout.isCompact;
    dpr = metrics.dpr;
    horizonY = metrics.horizonY;
    moonX = metrics.moonX;
    moonY = metrics.moonY;
    moonRadius = metrics.moonRadius;

    if (rebuildNow || !leftGroup || !rightGroup) {
      rebuildBuffers(layout, metrics);
    }

    if (!petalsInitialized) {
      petalsInitialized = true;
      for (let i = 0; i < MAX_PETALS; i++) {
        respawnPetal(petals[i], true);
      }
    } else if (prevW > 0 && prevHorizon > 0) {
      const sx = width / prevW;
      const sy = horizonY / prevHorizon;
      for (let i = 0; i < MAX_PETALS; i++) {
        petals[i].x *= sx;
        petals[i].y *= sy;
      }
    }
  }

  function update(dt, time, wind, sakuraAlpha) {
    if (sakuraAlpha <= 0.002 || width <= 0 || horizonY <= 0) return;

    const speedScale = clamp(Math.min(width, height) / 760, 0.74, 1.2);
    for (let i = 0; i < MAX_PETALS; i++) {
      const p = petals[i];
      if (isCompact && !p.compactKeep) continue;

      wind.sample(p.x, p.y, windSample);
      const flutterX = Math.sin(time * 2.0 + p.phase) * 18 * p.speedMult;
      const flutterY = Math.cos(time * 1.65 + p.phase * 1.3) * 9;

      p.x += (p.vx + windSample.x * 42 * p.speedMult + flutterX) * speedScale * dt;
      p.y += (p.vy + windSample.y * 16 + flutterY) * speedScale * dt;

      const spin = 0.85 + wind.state.gust * 0.55;
      p.rx += p.vrx * spin * dt;
      p.ry += p.vry * spin * dt;
      p.rz += p.vrz * spin * dt;

      if (p.y > horizonY + 12 || p.x > width + 32 || p.x < -54) {
        respawnPetal(p, false);
      }
    }
  }

  function drawGroup(ctx, grp, time, wind, sakuraAlpha, flashPower) {
    if (!grp) return;

    const easeIn = easeOutCubic(clamp(sakuraAlpha, 0, 1));
    const enterOffsetX = grp.side * 16 * (1.0 - easeIn);
    const swayAngle = clamp(
      wind.state.x * 0.0078 + Math.sin(time * 0.92 + grp.phase) * 0.0045,
      -0.013,
      0.013
    );

    ctx.save();
    ctx.translate(grp.anchorX + enterOffsetX, grp.anchorY);
    ctx.rotate(swayAngle);

    // Forma exacta de 5 argumentos en tamaño CSS lógico (bx - anchorX, by - anchorY, bw, bh)
    const drawX = grp.bx - grp.anchorX;
    const drawY = grp.by - grp.anchorY;
    ctx.globalAlpha = sakuraAlpha;
    ctx.drawImage(grp.baseBuffer, drawX, drawY, grp.bw, grp.bh);

    // Iluminación cálida exclusiva sobre flores acotada a <= 0.19
    if (flashPower > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(flashPower * 0.18, 0.19) * sakuraAlpha;
      ctx.drawImage(grp.glowBuffer, drawX, drawY, grp.bw, grp.bh);
    }

    ctx.restore();
  }

  function drawBranches(ctx, time, wind, sakuraAlpha, flashPower) {
    if (sakuraAlpha <= 0.004 || width <= 0) return;
    drawGroup(ctx, leftGroup, time, wind, sakuraAlpha, flashPower);
    drawGroup(ctx, rightGroup, time, wind, sakuraAlpha, flashPower);
  }

  function drawPetals(ctx, sakuraAlpha, petalFlow, flashPower) {
    if (sakuraAlpha <= 0.004 || petalFlow <= 0.01 || width <= 0) return;

    const fadeStart = horizonY - 30;
    const fadeEnd = horizonY;
    const warmMix = clamp(flashPower * 0.42, 0, 0.48);

    ctx.save();
    for (let i = 0; i < MAX_PETALS; i++) {
      const p = petals[i];
      if (isCompact && !p.compactKeep) continue;
      if (i / MAX_PETALS > petalFlow) continue;
      if (p.y < -20 || p.y >= fadeEnd) continue;

      // Desvanecimiento suave entre horizonY - 30 y horizonY; opacidad siempre * sakuraAlpha
      const horizonFade = 1.0 - smoothstep(fadeStart, fadeEnd, p.y);
      const topFade = smoothstep(-16, 16, p.y);
      const a = p.alpha * sakuraAlpha * horizonFade * topFade;
      if (a <= 0.006) continue;

      // Rotación 3D simulada (rx, ry, rz) con escorzo real
      const cosY = Math.cos(p.ry);
      const scaleX = (cosY >= 0 ? 1 : -1) * Math.max(0.2, Math.abs(cosY));
      const scaleY = 0.26 + 0.74 * Math.abs(Math.cos(p.rx));

      const baseR = p.tier === 0 ? 242 : lerp(255, 235, p.pinkMix);
      const baseG = p.tier === 0 ? 196 : lerp(240, 170, p.pinkMix);
      const baseB = p.tier === 0 ? 214 : lerp(246, 194, p.pinkMix);

      const rCol = Math.round(lerp(baseR, 255, warmMix));
      const gCol = Math.round(lerp(baseG, 228, warmMix));
      const bCol = Math.round(lerp(baseB, 178, warmMix));

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rz);
      ctx.scale(scaleX, scaleY);
      ctx.globalAlpha = a;
      drawCurvedNotchedPetal(ctx, p.size, `rgb(${rCol},${gCol},${bCol})`);
      ctx.restore();
    }
    ctx.restore();
  }

  function draw(ctx, time, wind, sakuraAlpha, petalFlow, flashPower) {
    drawBranches(ctx, time, wind, sakuraAlpha, flashPower);
    drawPetals(ctx, sakuraAlpha, petalFlow, flashPower);
  }

  return {
    syncViewport,
    rebuildBuffers,
    update,
    draw,
    drawBranches,
    drawPetals,
    getBufferInfo() {
      return { bufW, bufH, bufDpr };
    },
  };
}
