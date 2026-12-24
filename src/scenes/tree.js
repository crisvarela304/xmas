// filepath: /src/scenes/tree.js
import { clamp, easeInOutCubic, easeOutCubic, lerp, mulberry32, smoothstep } from '../engine/math.js';

const MAX_PARTICLES = 2600;
const COMPACT_PARTICLES = 2000;
const SPIRAL_SAMPLES = 280;
const SPIRAL_TURNS = 5.5;
const BUILD_DURATION = 4.4;
const WAVE_DURATION = 1.4;
const MAX_EMBERS = 240;

export function createVolumetricTree(sprites, callbacks) {
  const rng = mulberry32(20261225);

  // Partículas del cuerpo del árbol (pre-asignadas, sin GC ni Array.sort)
  const pH = new Float32Array(MAX_PARTICLES);
  const pAngle = new Float32Array(MAX_PARTICLES);
  const pRadialFrac = new Float32Array(MAX_PARTICLES);
  const pSize = new Float32Array(MAX_PARTICLES);
  const pPhase = new Float32Array(MAX_PARTICLES);
  const pSpeed = new Float32Array(MAX_PARTICLES);
  const pKind = new Uint8Array(MAX_PARTICLES); // 0: gold, 1: lunar(warm), 2: amber, 3: ruby, 4: emerald
  const pSwirlSpeed = new Float32Array(MAX_PARTICLES);
  const pLiftSpeed = new Float32Array(MAX_PARTICLES);
  const pDissolveDelay = new Float32Array(MAX_PARTICLES);

  // Buffers de proyección y cubetas O(N) pre-asignadas
  const projX = new Float32Array(MAX_PARTICLES);
  const projY = new Float32Array(MAX_PARTICLES);
  const projZ = new Float32Array(MAX_PARTICLES);
  const projScale = new Float32Array(MAX_PARTICLES);
  const projAlpha = new Float32Array(MAX_PARTICLES);
  const backBucket = new Int16Array(MAX_PARTICLES);
  const midBucket = new Int16Array(MAX_PARTICLES);
  const frontBucket = new Int16Array(MAX_PARTICLES);

  // Buffers pre-asignados para la doble espiral (280 puntos por hebra)
  const spiralX = [new Float32Array(SPIRAL_SAMPLES), new Float32Array(SPIRAL_SAMPLES)];
  const spiralY = [new Float32Array(SPIRAL_SAMPLES), new Float32Array(SPIRAL_SAMPLES)];
  const spiralZ = [new Float32Array(SPIRAL_SAMPLES), new Float32Array(SPIRAL_SAMPLES)];

  // Polvo de chispas doradas sobre la doble espiral
  const TIP_SPARKS = 90;
  const tipH = new Float32Array(TIP_SPARKS);
  const tipStrand = new Uint8Array(TIP_SPARKS);
  const tipOffR = new Float32Array(TIP_SPARKS);
  const tipOffY = new Float32Array(TIP_SPARKS);
  const tipSize = new Float32Array(TIP_SPARKS);
  const tipPhase = new Float32Array(TIP_SPARKS);

  // 240 brasas doradas muestreadas de la doble espiral al iniciar disolución cohesiva
  const emberX = new Float32Array(MAX_EMBERS);
  const emberY = new Float32Array(MAX_EMBERS);
  const emberVX = new Float32Array(MAX_EMBERS);
  const emberVY = new Float32Array(MAX_EMBERS);
  const emberSize = new Float32Array(MAX_EMBERS);
  const emberPhase = new Float32Array(MAX_EMBERS);
  let emberCount = 0;

  for (let i = 0; i < MAX_PARTICLES; i++) {
    const h = 1.0 - Math.pow(rng(), 0.72);
    pH[i] = h;
    pAngle[i] = rng() * Math.PI * 2;
    pRadialFrac[i] = 0.22 + Math.pow(rng(), 0.44) * 0.8;
    pPhase[i] = rng() * Math.PI * 2;
    pSpeed[i] = 1.4 + rng() * 2.1;

    // Paleta exacta: 72% oro champán, 14% blanco cálido, 6% ámbar, 4% rubí, 4% esmeralda
    const pick = rng();
    if (pick < 0.72) {
      pKind[i] = 0;
      pSize[i] = 4.4 + rng() * 5.6;
    } else if (pick < 0.86) {
      pKind[i] = 1;
      pSize[i] = 3.8 + rng() * 4.4;
    } else if (pick < 0.92) {
      pKind[i] = 2;
      pSize[i] = 5.0 + rng() * 5.2;
    } else if (pick < 0.96) {
      pKind[i] = 3;
      pSize[i] = 5.4 + rng() * 4.6;
      pRadialFrac[i] = 0.85 + rng() * 0.16;
    } else {
      pKind[i] = 4;
      pSize[i] = 5.0 + rng() * 4.4;
      pRadialFrac[i] = 0.84 + rng() * 0.17;
    }

    pSwirlSpeed[i] = 0.8 + rng() * 1.4;
    pLiftSpeed[i] = 0.48 + rng() * 0.95;
    pDissolveDelay[i] = rng() * 0.25;
  }

  for (let i = 0; i < TIP_SPARKS; i++) {
    tipH[i] = rng();
    tipStrand[i] = i % 2;
    tipOffR[i] = (rng() - 0.5) * 14;
    tipOffY[i] = (rng() - 0.5) * 10;
    tipSize[i] = 4.5 + rng() * 6.0;
    tipPhase[i] = rng() * Math.PI * 2;
  }

  const kindSprites = [
    sprites.bokeh.gold,
    sprites.bokeh.lunar,
    sprites.bokeh.amber,
    sprites.bokeh.ruby,
    sprites.bokeh.emerald,
  ];

  let width = 1;
  let height = 1;
  let horizonY = 1;
  let isPortrait = false;
  let isCompact = false;
  let moonX = 1;
  let moonY = 1;
  let cx = 0;
  let baseY = 0;
  let treeH = 300;
  let baseR = 100;
  let focal = 630;

  let rotY = 0;
  let buildElapsed = 0;
  let buildProgress = 0;
  let climaxFired = false;
  let climaxElapsed = 0;
  let dissolving = false;
  let dissolveElapsed = 0;
  let dissolveDuration = 1.8;

  function syncViewport(layout, metrics) {
    width = layout.width;
    height = layout.height;
    isPortrait = layout.isPortrait;
    isCompact = layout.isCompact;
    horizonY = metrics.horizonY;
    moonX = metrics.moonX;
    moonY = metrics.moonY;

    cx = width * 0.5;
    baseY = horizonY - height * 0.012;
    treeH = isPortrait ? height * 0.52 : height * 0.56;
    baseR = Math.min(treeH * 0.34, width * 0.36);
    focal = treeH * 2.1;
  }

  function radiusAt(h) {
    return baseR * Math.pow(Math.max(1.0 - h, 0), 0.88) * (0.84 + 0.16 * Math.sin(h * Math.PI * 11));
  }

  function reset() {
    buildElapsed = 0;
    buildProgress = 0;
    climaxFired = false;
    climaxElapsed = 0;
    dissolving = false;
    dissolveElapsed = 0;
    emberCount = 0;
  }

  function startDissolve(duration = 1.8) {
    dissolving = true;
    dissolveElapsed = 0;
    dissolveDuration = Math.max(0.4, duration);

    // Muestrear hasta 240 brasas sobre las coordenadas proyectadas actuales de la doble espiral
    // únicamente para h <= buildProgress (cero doble imagen)
    const maxH = clamp(buildProgress, 0, 1);
    if (maxH <= 0.02) {
      emberCount = 0;
      return;
    }

    const totalEmbers = Math.max(12, Math.floor(MAX_EMBERS * maxH));
    emberCount = Math.min(MAX_EMBERS, totalEmbers);
    const eRng = mulberry32(20261299);

    for (let i = 0; i < emberCount; i++) {
      const strand = i % 2;
      const frac = i / Math.max(1, emberCount - 1);
      const h = frac * maxH;
      const theta = h * Math.PI * 2 * SPIRAL_TURNS + strand * Math.PI + rotY;
      const r = radiusAt(h) * 1.04 + 2.0;
      const x3d = Math.cos(theta) * r;
      const z3d = Math.sin(theta) * r;
      const y3d = h * treeH;
      const sc = focal / (focal - z3d);

      emberX[i] = cx + x3d * sc + (eRng() - 0.5) * 6;
      emberY[i] = baseY - y3d * sc + (eRng() - 0.5) * 4;
      emberVX[i] = (32 + eRng() * 64) * (0.7 + 0.5 * (1.0 - h));
      emberVY[i] = -(42 + eRng() * 78);
      emberSize[i] = 4.6 + eRng() * 6.2;
      emberPhase[i] = eRng() * Math.PI * 2;
    }
  }

  function clearDissolve() {
    dissolving = false;
    dissolveElapsed = 0;
    emberCount = 0;
  }

  function fireClimaxSymmetrical() {
    if (!callbacks || !callbacks.onClimaxFireworks) return;
    const lx = width * 0.2;
    const ly = height * 0.28;
    const rx = width * 0.8;
    let ry = height * 0.36;

    // Respetar distancia >= min(W, H) * 0.20 respecto a la luna
    const minMoonDist = Math.min(width, height) * 0.2;
    const distMoon = Math.hypot(rx - moonX, ry - moonY);
    if (distMoon < minMoonDist) {
      ry = Math.min(horizonY - 48, moonY + minMoonDist + 10);
    }

    callbacks.onClimaxFireworks(lx, ly, rx, ry);
  }

  function update(dt, time, wind, activeAlpha) {
    if (activeAlpha <= 0.002 && !dissolving) return;

    rotY += 0.38 * dt;

    if (dissolving) {
      dissolveElapsed = Math.min(dissolveElapsed + dt, dissolveDuration);
      const windX = wind.state.x * 48;
      for (let i = 0; i < emberCount; i++) {
        emberX[i] += (emberVX[i] + windX + Math.sin(time * 2.6 + emberPhase[i]) * 26) * dt;
        emberY[i] += (emberVY[i] + Math.cos(time * 2.1 + emberPhase[i]) * 14) * dt;
      }
      return;
    }

    // Avanza buildProgress 0 -> 1 inmediatamente en Fase B sin segundo muerto
    buildElapsed += dt;
    buildProgress = easeInOutCubic(clamp(buildElapsed / BUILD_DURATION, 0, 1));

    if (buildProgress >= 0.98) {
      if (!climaxFired) {
        climaxFired = true;
        climaxElapsed = 0;
        fireClimaxSymmetrical();
      } else {
        climaxElapsed += dt;
      }
    }
  }

  // Trazo con regla exacta de cruce z = 0 (cero rayas cruzadas y cero huecos en bordes)
  function strokeSpiralHalf(ctx, xs, ys, zs, activeCount, drawFront) {
    if (activeCount < 2) return;
    let inSubpath = false;

    ctx.beginPath();
    for (let k = 0; k < activeCount; k++) {
      const cxp = xs[k];
      const cyp = ys[k];
      const czp = zs[k];
      const currIn = drawFront ? czp >= 0 : czp < 0;

      if (k === 0) {
        if (currIn) {
          ctx.moveTo(cxp, cyp);
          inSubpath = true;
        }
        continue;
      }

      const pxp = xs[k - 1];
      const pyp = ys[k - 1];
      const pzp = zs[k - 1];
      const prevIn = drawFront ? pzp >= 0 : pzp < 0;

      if (prevIn && currIn) {
        if (!inSubpath) {
          ctx.moveTo(pxp, pyp);
          inSubpath = true;
        }
        ctx.lineTo(cxp, cyp);
      } else if (prevIn !== currIn) {
        const dz = czp - pzp;
        if (Math.abs(dz) > 1e-6) {
          const t = -pzp / dz;
          const mx = pxp + (cxp - pxp) * t;
          const my = pyp + (cyp - pyp) * t;
          if (prevIn) {
            if (!inSubpath) ctx.moveTo(pxp, pyp);
            ctx.lineTo(mx, my);
            inSubpath = false;
          } else {
            ctx.moveTo(mx, my);
            ctx.lineTo(cxp, cyp);
            inSubpath = true;
          }
        } else if (currIn) {
          ctx.moveTo(cxp, cyp);
          inSubpath = true;
        } else {
          inSubpath = false;
        }
      }
    }
    ctx.stroke();
  }

  function draw(ctx, time, wind, treeAlpha) {
    const disProg = dissolving ? clamp(dissolveElapsed / dissolveDuration, 0, 1) : 0;
    const masterAlpha = dissolving ? treeAlpha * (1.0 - disProg) : treeAlpha;
    if (masterAlpha <= 0.004 && !dissolving) return;
    if (dissolving && disProg >= 1) return;

    // Durante los primeros 0.35 s de disolución, espiral continua, volumen, tronco y estrella bajan rápido a 0
    const structureFade = dissolving ? clamp(1.0 - dissolveElapsed / 0.35, 0, 1) : 1.0;
    const structureAlpha = treeAlpha * structureFade;

    const waveActive = !dissolving && climaxFired && climaxElapsed < WAVE_DURATION;
    const waveT = waveActive ? climaxElapsed / WAVE_DURATION : 0;
    const waveH = 1.05 - waveT * 1.15;
    const waveEnergy = waveActive ? Math.sin(waveT * Math.PI) : 0;

    // Proyectar los 280 puntos de ambas espirales una sola vez
    const activeSpiralPts = Math.max(2, Math.floor(SPIRAL_SAMPLES * buildProgress));
    if (structureAlpha > 0.005 && buildProgress > 0.005) {
      for (let strand = 0; strand < 2; strand++) {
        const phaseOff = strand * Math.PI;
        const xs = spiralX[strand];
        const ys = spiralY[strand];
        const zs = spiralZ[strand];
        for (let k = 0; k < activeSpiralPts; k++) {
          const h = k / (SPIRAL_SAMPLES - 1);
          const theta = h * Math.PI * 2 * SPIRAL_TURNS + phaseOff + rotY;
          const r = radiusAt(h) * 1.04 + 2.0;
          const x3d = Math.cos(theta) * r;
          const z3d = Math.sin(theta) * r;
          const sc = focal / (focal - z3d);
          xs[k] = cx + x3d * sc;
          ys[k] = baseY - h * treeH * sc;
          zs[k] = z3d;
        }
      }
    }

    // Proyección y clasificación O(N) en 3 cubetas (cero Array.sort)
    const activeParticles = isCompact ? COMPACT_PARTICLES : MAX_PARTICLES;
    let backCount = 0;
    let midCount = 0;
    let frontCount = 0;
    const frontSplitZ = baseR * 0.42;
    const windBoost = 1.0 + wind.state.x * 0.42;

    for (let i = 0; i < activeParticles; i++) {
      const h = pH[i];
      const reveal = smoothstep(h - 0.045, h + 0.03, buildProgress);
      if (reveal <= 0.01) continue;

      let localAlpha = reveal;
      let swirlAngle = pAngle[i] + rotY;
      let extraX = 0;
      let extraY = 0;

      if (dissolving) {
        const lDis = clamp((disProg - pDissolveDelay[i]) / (1.0 - pDissolveDelay[i]), 0, 1);
        const curve = lDis * lDis;
        swirlAngle += pSwirlSpeed[i] * lDis * 2.2;
        extraX = (0.55 + pLiftSpeed[i] * 0.65) * treeH * 0.42 * curve * windBoost;
        extraY = -pLiftSpeed[i] * treeH * 0.46 * curve;
        localAlpha *= 1.0 - easeOutCubic(lDis);
        if (localAlpha <= 0.008) continue;
      }

      const r = radiusAt(h) * pRadialFrac[i];
      const x3d = Math.cos(swirlAngle) * r;
      const z3d = Math.sin(swirlAngle) * r;
      const sc = focal / (focal - z3d);

      projX[i] = cx + x3d * sc + extraX;
      projY[i] = baseY - h * treeH * sc + extraY;
      projZ[i] = z3d;
      projScale[i] = sc;
      projAlpha[i] = localAlpha;

      if (z3d < 0) {
        backBucket[backCount++] = i;
      } else if (z3d < frontSplitZ) {
        midBucket[midCount++] = i;
      } else {
        frontBucket[frontCount++] = i;
      }
    }

    ctx.save();

    // --- CAPA 1: Pequeño tronco oscuro + halo sobre nieve + volumen nocturno suave (9 niveles) ---
    if (structureAlpha > 0.005) {
      const baseVis = smoothstep(0.02, 0.3, buildProgress) * structureAlpha;

      // Tronco oscuro sutil apoyado en la orilla nevada
      const trunkW = clamp(baseR * 0.12, 6, 14);
      const trunkH = clamp(treeH * 0.05, 10, 22);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = baseVis * 0.85;
      ctx.fillStyle = '#0D1524';
      ctx.fillRect(cx - trunkW * 0.5, baseY - trunkH * 0.65, trunkW, trunkH);

      // 9 niveles elípticos de gradiente radial suave sin borde duro
      const volLevels = 9;
      for (let lv = 0; lv < volLevels; lv++) {
        const h = (lv + 0.5) / volLevels;
        const lvReveal = smoothstep(h - 0.06, h + 0.05, buildProgress);
        if (lvReveal <= 0.01) continue;

        const rX = Math.max(12, radiusAt(h) * 0.94);
        const rY = Math.max(10, (treeH / volLevels) * 0.92);
        const ly = baseY - h * treeH;

        ctx.save();
        ctx.translate(cx, ly);
        ctx.scale(1, rY / rX);
        const vGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rX);
        vGrad.addColorStop(0.0, 'rgba(6, 18, 24, 0.44)');
        vGrad.addColorStop(0.55, 'rgba(6, 18, 24, 0.22)');
        vGrad.addColorStop(1.0, 'rgba(6, 18, 24, 0)');
        ctx.globalAlpha = lvReveal * structureAlpha;
        ctx.fillStyle = vGrad;
        ctx.beginPath();
        ctx.arc(0, 0, rX, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Halo elíptico cálido sobre la lengua de nieve en la base
      ctx.globalCompositeOperation = 'lighter';
      const gx = baseR * 1.45;
      const gy = Math.max(9, baseR * 0.24);
      ctx.globalAlpha = baseVis * (0.42 + waveEnergy * 0.22);
      ctx.drawImage(sprites.bokeh.gold, cx - gx, baseY + 2 - gy, gx * 2, gy * 2);
    }

    // --- CAPA 2: Cara trasera (z < 0) — doble espiral trasera + cubeta trasera de partículas ---
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (structureAlpha > 0.005 && buildProgress > 0.005) {
      ctx.strokeStyle = '#C87D28';
      ctx.lineWidth = 1.0;
      ctx.globalAlpha = 0.25 * structureAlpha;
      strokeSpiralHalf(ctx, spiralX[0], spiralY[0], spiralZ[0], activeSpiralPts, false);
      strokeSpiralHalf(ctx, spiralX[1], spiralY[1], spiralZ[1], activeSpiralPts, false);
    }

    const drawBucket = (bucket, count, alphaScale, sizeScale) => {
      for (let b = 0; b < count; b++) {
        const i = bucket[b];
        const h = pH[i];
        const twinkle = 0.62 + 0.38 * Math.sin(time * pSpeed[i] + pPhase[i]);
        const waveBoost = waveEnergy > 0.01 ? Math.exp(-Math.pow((h - waveH) * 9.5, 2)) * waveEnergy : 0;
        const a = projAlpha[i] * alphaScale * twinkle * (1.0 + waveBoost * 0.85) * treeAlpha;
        if (a <= 0.005) continue;

        const sz = pSize[i] * projScale[i] * sizeScale * (1.0 + waveBoost * 0.45);
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.drawImage(
          waveBoost > 0.4 ? sprites.bokeh.gold : kindSprites[pKind[i]],
          projX[i] - sz * 0.5,
          projY[i] - sz * 0.5,
          sz,
          sz
        );
      }
    };

    drawBucket(backBucket, backCount, 0.34, 0.78);

    // --- CAPA 3: Luminiscencia interior (6 sellos bokeh oro-ámbar a lo largo del eje central) ---
    if (structureAlpha > 0.005) {
      for (let c = 0; c < 6; c++) {
        const h = 0.1 + (c / 5) * 0.78;
        const rv = smoothstep(h - 0.05, h + 0.06, buildProgress);
        if (rv <= 0.01) continue;
        const glowR = Math.max(24, radiusAt(h) * 1.15);
        const cy = baseY - h * treeH;
        ctx.globalAlpha = 0.12 * rv * structureAlpha * (1.0 + waveEnergy * 0.4);
        ctx.drawImage(
          c % 2 === 0 ? sprites.bokeh.gold : sprites.bokeh.amber,
          cx - glowR,
          cy - glowR,
          glowR * 2,
          glowR * 2
        );
      }
    }

    // --- CAPA 4: Cara delantera (cubeta media + cubeta frontal + doble espiral frontal en 2 pasadas) ---
    drawBucket(midBucket, midCount, 0.68, 0.98);
    drawBucket(frontBucket, frontCount, 0.95, 1.16);

    if (structureAlpha > 0.005 && buildProgress > 0.005) {
      // Pasada 1: halo exterior ámbar (lineWidth 6.5, alpha 0.24)
      ctx.strokeStyle = '#E69A3A';
      ctx.lineWidth = 6.5;
      ctx.globalAlpha = 0.24 * structureAlpha * (1.0 + waveEnergy * 0.35);
      strokeSpiralHalf(ctx, spiralX[0], spiralY[0], spiralZ[0], activeSpiralPts, true);
      strokeSpiralHalf(ctx, spiralX[1], spiralY[1], spiralZ[1], activeSpiralPts, true);

      // Pasada 2: núcleo brillante #FFF8DC (lineWidth 2.1, alpha 0.96)
      ctx.strokeStyle = '#FFF8DC';
      ctx.lineWidth = 2.1;
      ctx.globalAlpha = 0.96 * structureAlpha;
      strokeSpiralHalf(ctx, spiralX[0], spiralY[0], spiralZ[0], activeSpiralPts, true);
      strokeSpiralHalf(ctx, spiralX[1], spiralY[1], spiralZ[1], activeSpiralPts, true);

      // Polvo de chispas doradas cerca de la espiral ascendente
      for (let i = 0; i < TIP_SPARKS; i++) {
        const h = tipH[i];
        if (h > buildProgress) continue;
        const theta = h * Math.PI * 2 * SPIRAL_TURNS + tipStrand[i] * Math.PI + rotY;
        const r = radiusAt(h) * 1.05 + tipOffR[i] * (1.0 - h * 0.5);
        const x3d = Math.cos(theta) * r;
        const z3d = Math.sin(theta) * r;
        if (z3d < -baseR * 0.25) continue;
        const sc = focal / (focal - z3d);
        const sx = cx + x3d * sc;
        const sy = baseY - (h * treeH + tipOffY[i]) * sc;
        const nearTip = buildProgress < 0.985 ? Math.exp(-Math.pow((h - buildProgress) * 16, 2)) : 0;
        const twinkle = 0.55 + 0.45 * Math.sin(time * 3.0 + tipPhase[i]);
        const a = (0.45 * twinkle + nearTip * 0.75) * structureAlpha;
        const sz = tipSize[i] * sc * (1.0 + nearTip * 0.65);
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.drawImage(sprites.bokeh.gold, sx - sz * 0.5, sy - sz * 0.5, sz, sz);
      }

      // Chispa brillante en la punta durante la construcción
      if (buildProgress > 0.01 && buildProgress < 0.985) {
        const lastIdx = activeSpiralPts - 1;
        const sx = spiralX[0][lastIdx];
        const sy = spiralY[0][lastIdx];
        const sparkSz = clamp(treeH * 0.15, 42, 74);
        ctx.globalAlpha = 0.95 * structureAlpha;
        ctx.drawImage(sprites.starburst, sx - sparkSz * 0.5, sy - sparkSz * 0.5, sparkSz, sparkSz);
      }
    }

    // Brasas doradas cohesivas en remolino durante la disolución (1.8 s)
    if (dissolving && emberCount > 0) {
      const emberFade = 1.0 - easeOutCubic(disProg);
      for (let i = 0; i < emberCount; i++) {
        const twinkle = 0.65 + 0.35 * Math.sin(time * 4.2 + emberPhase[i]);
        const a = emberFade * twinkle * treeAlpha;
        if (a <= 0.008) continue;
        const sz = emberSize[i] * (0.75 + 0.35 * emberFade);
        ctx.globalAlpha = clamp(a, 0, 1);
        ctx.drawImage(sprites.bokeh.gold, emberX[i] - sz * 0.5, emberY[i] - sz * 0.5, sz, sz);
      }
    }

    // --- CAPA 5: Estrella anamórfica en la cima al alcanzar buildProgress >= 0.98 ---
    const starAppear = smoothstep(0.92, 0.995, buildProgress);
    const starAlpha = starAppear * structureAlpha;
    if (starAlpha > 0.005) {
      const topY = baseY - treeH - 3;
      const burstPulse = climaxFired ? Math.exp(-climaxElapsed * 2.2) * 0.42 : 0;
      const breathe = 0.93 + 0.07 * Math.sin(time * 2.3);
      const starSz = clamp(treeH * 0.28, 76, 136) * easeOutCubic(starAppear) * (1.0 + burstPulse) * breathe;

      ctx.globalAlpha = clamp(starAlpha * (0.56 + burstPulse * 0.35), 0, 1);
      ctx.drawImage(sprites.bokeh.gold, cx - starSz * 0.52, topY - starSz * 0.52, starSz * 1.04, starSz * 1.04);

      ctx.globalAlpha = clamp(starAlpha * 0.98, 0, 1);
      ctx.drawImage(sprites.starburst, cx - starSz * 0.5, topY - starSz * 0.5, starSz, starSz);
    }

    ctx.restore();
  }

  // 4 WaterSource apilados verticalmente (base ancha -> punta estrecha) para columna cónica reflejada
  const waterColumn = [
    { x: 0, y: 0, radiusX: 90, radiusY: 22, colorKey: 'gold', intensity: 0 },
    { x: 0, y: 0, radiusX: 68, radiusY: 20, colorKey: 'amber', intensity: 0 },
    { x: 0, y: 0, radiusX: 46, radiusY: 18, colorKey: 'gold', intensity: 0 },
    { x: 0, y: 0, radiusX: 28, radiusY: 15, colorKey: 'gold', intensity: 0 },
  ];

  function fillWaterSources(outArray, treeAlpha) {
    const disProg = dissolving ? clamp(dissolveElapsed / dissolveDuration, 0, 1) : 0;
    const scaleAlpha = treeAlpha * (1.0 - disProg);
    if (scaleAlpha <= 0.01 || buildProgress <= 0.04 || width <= 0) return;

    const waveBoost = !dissolving && climaxFired && climaxElapsed < WAVE_DURATION
      ? Math.sin((climaxElapsed / WAVE_DURATION) * Math.PI) * 0.28
      : 0;

    const levels = [0.1, 0.34, 0.62, 0.92];
    const widthFracs = [1.28, 0.92, 0.58, 0.32];
    const intenWeights = [0.78, 0.64, 0.52, 0.44];

    for (let i = 0; i < 4; i++) {
      const h = levels[i];
      const rev = smoothstep(h - 0.12, h + 0.08, buildProgress);
      if (rev <= 0.02) continue;

      const src = waterColumn[i];
      src.x = cx;
      src.y = baseY - h * treeH;
      src.radiusX = Math.max(18, baseR * widthFracs[i]);
      src.radiusY = clamp((height - horizonY) * (0.18 - i * 0.02), 14, 34);
      src.intensity = clamp(scaleAlpha * rev * (intenWeights[i] + waveBoost), 0, 1);
      outArray.push(src);
    }
  }

  return {
    syncViewport,
    reset,
    startDissolve,
    clearDissolve,
    update,
    draw,
    fillWaterSources,
    isClimaxReached: () => climaxFired,
    isDissolving: () => dissolving,
    isDissolveDone: () => dissolving && dissolveElapsed >= dissolveDuration,
  };
}
