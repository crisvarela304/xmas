// filepath: /src/scenes/sleigh.js
import { clamp, expDamp } from '../engine/math.js';

const SCENE_START_U = [0.0, 0.32, 0.54];
const SCENE_END_U = [0.32, 0.54, 1.0];
const NOMINAL_RATE = [0.32 / 12, 0.22 / 14, 0.46 / 12];

const RIBBON_CAP = 36;
const DUST_POOL_SIZE = 140;
const DUST_EMIT_STEP = 0.016;

// 3 renos grandes en salto grácil (x = +0.04 L, +0.23 L y Rodolfo líder en +0.41 L con hocico en +0.49 L)
const REINDEER_SLOTS = [
  { xFrac: 0.04, yFrac: 0.008, scale: 0.98, isRudolph: false, idx: 0 },
  { xFrac: 0.23, yFrac: -0.006, scale: 1.0, isRudolph: false, idx: 1 },
  { xFrac: 0.41, yFrac: 0.004, scale: 1.02, isRudolph: true, idx: 2 },
];

function computeConvoyLength(layout) {
  return layout.isPortrait
    ? Math.max(195, Math.min(250, layout.W * 0.48))
    : Math.max(255, Math.min(340, layout.W * 0.24));
}

function buildHermiteSpline(layout, L) {
  const { W, H, isPortrait, moonX, moonY, moonRadius, treeTopY } = layout;
  const spanX = W + 1.3 * L;
  const minTopY = Math.max(28, 0.08 * H);

  const px = [-0.65 * L, 0.5 * W, moonX, W + 0.65 * L];
  if (px[2] <= px[1] + 4) px[2] = px[1] + 4;
  if (px[3] <= px[2] + 4) px[3] = px[2] + 4;

  const py = [
    isPortrait ? 0.43 * H : 0.49 * H,
    Math.max(
      minTopY,
      isPortrait ? Math.min(0.165 * H, treeTopY - 68) : Math.min(0.15 * H, treeTopY - 52)
    ),
    Math.max(minTopY, moonY),
    Math.max(minTopY, moonY - 0.03 * H),
  ];

  // Pendientes secantes y tangentes armónicas monotónicas Fritsch-Carlson
  const s = [
    (py[1] - py[0]) / Math.max(1e-3, px[1] - px[0]),
    (py[2] - py[1]) / Math.max(1e-3, px[2] - px[1]),
    (py[3] - py[2]) / Math.max(1e-3, px[3] - px[2]),
  ];
  // Tangente inicial suave (0.30 * s[0]): mantiene entrada baja despejada bajo las cortinas sin sobrepaso
  const m = [s[0] * 0.3, 0, 0, s[2]];
  for (let k = 1; k <= 2; k++) {
    if (s[k - 1] * s[k] > 0) {
      m[k] = (2 * s[k - 1] * s[k]) / (s[k - 1] + s[k]);
    } else {
      m[k] = 0;
    }
  }

  const dampR = Math.max(moonRadius * 3, L * 0.45);

  function baseY(x) {
    const xc = clamp(x, px[0], px[3]);
    let k = 0;
    if (xc > px[2]) k = 2;
    else if (xc > px[1]) k = 1;

    const dx = Math.max(1e-3, px[k + 1] - px[k]);
    const t = clamp((xc - px[k]) / dx, 0, 1);
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return h00 * py[k] + h10 * dx * m[k] + h01 * py[k + 1] + h11 * dx * m[k + 1];
  }

  function evalY(x) {
    const uX = clamp((x + 0.65 * L) / spanX, 0, 1);
    const moonDamp = 1.0 - Math.exp(-Math.pow((x - moonX) / dampR, 2));
    return baseY(x) + Math.sin(uX * Math.PI * 6) * (H * 0.01) * moonDamp;
  }

  return { spanX, evalY };
}

// 4 pasadas limpias de luz dorada con volumen sólido, siempre * sleighAlpha
function paintGoldenShape(ctx, traceFn, sleighAlpha) {
  // 1. Base cálida de cuerpo (volumen sólido incluso sobre el disco blanco lunar)
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#2A1808';
  ctx.globalAlpha = sleighAlpha * 0.48;
  traceFn(ctx);
  ctx.fill();

  // 2. Relleno luminoso dorado
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#FFDE88';
  ctx.globalAlpha = sleighAlpha * 0.3;
  traceFn(ctx);
  ctx.fill();

  // 3. Aura mágica exterior
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#F7C65C';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = sleighAlpha * 0.24;
  traceFn(ctx);
  ctx.stroke();

  // 4. Perfil nítido marfil-oro
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#FFF7DA';
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = sleighAlpha * 0.92;
  traceFn(ctx);
  ctx.stroke();
}

function paintGoldenStroke(ctx, traceFn, widthCore, sleighAlpha, coreColor = '#FFF7DA') {
  // Base cálida sutil
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = '#2A1808';
  ctx.lineWidth = widthCore + 1.0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = sleighAlpha * 0.42;
  traceFn(ctx);
  ctx.stroke();

  // Aura exterior dorada
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#F7C65C';
  ctx.lineWidth = widthCore + 2.4;
  ctx.globalAlpha = sleighAlpha * 0.24;
  traceFn(ctx);
  ctx.stroke();

  // Trazo nítido marfil-oro
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = widthCore;
  ctx.globalAlpha = sleighAlpha * 0.92;
  traceFn(ctx);
  ctx.stroke();
}

function drawArticulatedLegPair(ctx, hipX, hipY, upperLen, lowerLen, a1, a2, wThigh, wShin, sleighAlpha) {
  const kneeX = hipX + Math.sin(a1) * upperLen;
  const kneeY = hipY + Math.cos(a1) * upperLen;
  const footX = kneeX + Math.sin(a1 + a2) * lowerLen;
  const footY = kneeY + Math.cos(a1 + a2) * lowerLen;

  paintGoldenStroke(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(hipX, hipY);
      c.lineTo(kneeX, kneeY);
    },
    wThigh,
    sleighAlpha
  );

  paintGoldenStroke(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(kneeX, kneeY);
      c.lineTo(footX, footY);
      c.lineTo(footX + wShin * 0.95, footY + wShin * 0.2);
    },
    wShin,
    sleighAlpha
  );
}

function drawGoldenReindeer(ctx, sprites, L, rx, ry, scale, time, idx, isRudolph, sleighAlpha) {
  const rLen = 0.165 * L * scale;
  const rH = 0.12 * L * scale;
  const gallop = Math.sin(time * 9.0 + idx * 1.4);
  const gallopOpp = Math.sin(time * 9.0 + idx * 1.4 + Math.PI);
  const bob = Math.cos(time * 9.0 + idx * 1.4) * rH * 0.065;

  const wThigh = Math.max(1.8, L * 0.011);
  const wShin = Math.max(1.2, L * 0.007);

  ctx.save();
  ctx.translate(rx, ry + bob);

  // Par de patas lejanas (ligeramente más suaves para profundidad)
  drawArticulatedLegPair(
    ctx,
    -rLen * 0.24,
    rH * 0.08,
    rH * 0.34,
    rH * 0.36,
    -0.58 - gallopOpp * 0.44,
    0.58 + gallopOpp * 0.24,
    wThigh * 0.9,
    wShin * 0.9,
    sleighAlpha * 0.72
  );
  drawArticulatedLegPair(
    ctx,
    rLen * 0.2,
    rH * 0.05,
    rH * 0.32,
    rH * 0.36,
    0.46 + gallopOpp * 0.5,
    -0.7 - Math.max(0, gallopOpp) * 0.34,
    wThigh * 0.9,
    wShin * 0.9,
    sleighAlpha * 0.72
  );

  // Silueta Bezier rellena orgánica del reno mirando hacia +x
  // En Rodolfo (rx = 0.41L, rLen = 0.165*1.02*L ≈ 0.1683L): noseX = 0.475 * rLen ≈ +0.08L -> +0.49L exacto
  const noseX = rLen * 0.475;
  const noseY = -rH * 0.35;

  const traceBody = (c) => {
    c.beginPath();
    // Cola corta erguida
    c.moveTo(-rLen * 0.44, -rH * 0.06);
    c.quadraticCurveTo(-rLen * 0.52, -rH * 0.16, -rLen * 0.45, -rH * 0.21);
    c.quadraticCurveTo(-rLen * 0.38, -rH * 0.16, -rLen * 0.34, -rH * 0.13);
    // Grupa y lomo arqueado elegante
    c.bezierCurveTo(-rLen * 0.18, -rH * 0.22, rLen * 0.02, -rH * 0.14, rLen * 0.16, -rH * 0.16);
    // Cuello erguido musculoso
    c.bezierCurveTo(rLen * 0.24, -rH * 0.27, rLen * 0.28, -rH * 0.42, rLen * 0.34, -rH * 0.48);
    // Oreja fina
    c.lineTo(rLen * 0.30, -rH * 0.60);
    c.lineTo(rLen * 0.37, -rH * 0.50);
    // Cabeza y hocico hacia +x
    c.bezierCurveTo(rLen * 0.42, -rH * 0.48, rLen * 0.46, -rH * 0.42, noseX, noseY);
    // Mandíbula inferior y garganta
    c.bezierCurveTo(rLen * 0.45, -rH * 0.26, rLen * 0.38, -rH * 0.26, rLen * 0.33, -rH * 0.24);
    // Pecho arqueado y vientre grácil
    c.bezierCurveTo(rLen * 0.32, -rH * 0.05, rLen * 0.28, rH * 0.15, rLen * 0.17, rH * 0.18);
    c.bezierCurveTo(rLen * 0.0, rH * 0.19, -rLen * 0.16, rH * 0.12, -rLen * 0.31, rH * 0.17);
    c.bezierCurveTo(-rLen * 0.42, rH * 0.15, -rLen * 0.46, rH * 0.05, -rLen * 0.44, -rH * 0.06);
    c.closePath();
  };

  paintGoldenShape(ctx, traceBody, sleighAlpha);

  // Par de patas cercanas en primer plano
  drawArticulatedLegPair(
    ctx,
    -rLen * 0.21,
    rH * 0.09,
    rH * 0.35,
    rH * 0.37,
    -0.54 - gallop * 0.48,
    0.56 + gallop * 0.28,
    wThigh,
    wShin,
    sleighAlpha
  );
  drawArticulatedLegPair(
    ctx,
    rLen * 0.22,
    rH * 0.06,
    rH * 0.33,
    rH * 0.37,
    0.5 + gallop * 0.52,
    -0.72 - Math.max(0, gallop) * 0.38,
    wThigh,
    wShin,
    sleighAlpha
  );

  // Astas ramificadas de 3 puntas claramente legibles
  const ax = rLen * 0.34;
  const ay = -rH * 0.5;
  paintGoldenStroke(
    ctx,
    (c) => {
      c.beginPath();
      // Tronco principal arqueado hacia atrás-arriba
      c.moveTo(ax, ay);
      c.quadraticCurveTo(ax - rLen * 0.06, ay - rH * 0.26, ax - rLen * 0.17, ay - rH * 0.38);
      // Punta 1 (delantera)
      c.moveTo(ax - rLen * 0.02, ay - rH * 0.12);
      c.lineTo(ax + rLen * 0.07, ay - rH * 0.28);
      // Punta 2 (media alta)
      c.moveTo(ax - rLen * 0.07, ay - rH * 0.23);
      c.lineTo(ax - rLen * 0.02, ay - rH * 0.42);
      // Punta 3 (posterior)
      c.moveTo(ax - rLen * 0.12, ay - rH * 0.31);
      c.lineTo(ax - rLen * 0.11, ay - rH * 0.46);
    },
    Math.max(1.2, L * 0.0055),
    sleighAlpha
  );

  // Rodolfo líder: nariz rojo rubí luminosa (#FF2E43, núcleo 2.8 px + halo bokeh ruby en lighter)
  if (isRudolph) {
    const pulse = 0.82 + 0.18 * Math.sin(time * 5.2);
    const rubyBokeh = sprites.bokeh.ruby || sprites.bokeh.gold;
    const glowSz = Math.max(24, rLen * 0.92) * (0.9 + 0.18 * pulse);

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = clamp(pulse * 0.92 * sleighAlpha, 0, 1);
    ctx.drawImage(rubyBokeh, noseX - glowSz * 0.5, noseY - glowSz * 0.5, glowSz, glowSz);

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = clamp(pulse * sleighAlpha, 0, 1);
    ctx.fillStyle = '#FF2E43';
    ctx.beginPath();
    ctx.arc(noseX, noseY, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFE4E8';
    ctx.beginPath();
    ctx.arc(noseX, noseY, 1.15, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawGoldenSleighAndSanta(ctx, sprites, L, time, sleighAlpha) {
  const runnerY = 0.044 * L;

  // 1. Patín trasero (desplazado suavemente para volumen)
  paintGoldenStroke(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(-0.47 * L, runnerY - 0.007 * L);
      c.lineTo(-0.18 * L, runnerY - 0.007 * L);
      c.bezierCurveTo(
        -0.138 * L,
        runnerY - 0.007 * L,
        -0.125 * L,
        runnerY - 0.044 * L,
        -0.158 * L,
        runnerY - 0.048 * L
      );
    },
    Math.max(1.2, L * 0.006),
    sleighAlpha * 0.72,
    '#FFE8A5'
  );

  // Montantes verticales del trineo
  paintGoldenStroke(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(-0.41 * L, runnerY);
      c.lineTo(-0.39 * L, 0.008 * L);
      c.moveTo(-0.23 * L, runnerY);
      c.lineTo(-0.22 * L, 0.008 * L);
    },
    Math.max(1.3, L * 0.0065),
    sleighAlpha
  );

  // 2. Saco abultado de regalos relleno en [-0.43 L, -0.30 L]
  paintGoldenShape(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(-0.43 * L, -0.006 * L);
      c.bezierCurveTo(-0.452 * L, -0.052 * L, -0.418 * L, -0.088 * L, -0.372 * L, -0.082 * L);
      c.bezierCurveTo(-0.345 * L, -0.098 * L, -0.306 * L, -0.082 * L, -0.298 * L, -0.044 * L);
      c.lineTo(-0.298 * L, 0.004 * L);
      c.closePath();
    },
    sleighAlpha
  );

  // 3. Figura clara y reconocible del Viejito Pascuero en [-0.27 L, -0.17 L]
  const headX = -0.228 * L;
  const headY = -0.072 * L;
  paintGoldenShape(
    ctx,
    (c) => {
      c.beginPath();
      // Torso abrigado sentado mirando hacia +x con brazo sosteniendo riendas
      c.moveTo(-0.278 * L, 0.008 * L);
      c.bezierCurveTo(-0.284 * L, -0.036 * L, -0.264 * L, -0.060 * L, -0.232 * L, -0.062 * L);
      // Hombro, brazo extendido hacia las riendas y puño
      c.bezierCurveTo(-0.202 * L, -0.056 * L, -0.184 * L, -0.038 * L, -0.168 * L, -0.025 * L);
      c.lineTo(-0.186 * L, -0.015 * L);
      c.lineTo(-0.198 * L, 0.010 * L);
      c.closePath();
    },
    sleighAlpha
  );

  // Cabeza + gorro largo caído hacia atrás con borla marfil-oro
  paintGoldenShape(
    ctx,
    (c) => {
      c.beginPath();
      c.arc(headX, headY, 0.0165 * L, 0, Math.PI * 2);
    },
    sleighAlpha
  );
  paintGoldenShape(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(headX + 0.015 * L, headY - 0.004 * L);
      c.quadraticCurveTo(headX - 0.006 * L, headY - 0.042 * L, headX - 0.052 * L, headY - 0.022 * L);
      c.quadraticCurveTo(headX - 0.020 * L, headY - 0.002 * L, headX - 0.015 * L, headY + 0.003 * L);
      c.closePath();
    },
    sleighAlpha
  );

  // Borla marfil-oro del gorro
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = sleighAlpha * 0.95;
  ctx.fillStyle = '#FFF7DA';
  ctx.beginPath();
  ctx.arc(headX - 0.054 * L, headY - 0.021 * L, Math.max(2.0, 0.008 * L), 0, Math.PI * 2);
  ctx.fill();

  // 4. Carrocería curva grácil del trineo con respaldo alto ([-0.48 L, -0.14 L])
  paintGoldenShape(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(-0.478 * L, -0.062 * L);
      c.bezierCurveTo(-0.488 * L, -0.012 * L, -0.456 * L, 0.026 * L, -0.39 * L, 0.028 * L);
      c.lineTo(-0.195 * L, 0.028 * L);
      c.bezierCurveTo(-0.155 * L, 0.028 * L, -0.135 * L, -0.008 * L, -0.144 * L, -0.036 * L);
      c.bezierCurveTo(-0.168 * L, -0.028 * L, -0.184 * L, -0.002 * L, -0.22 * L, -0.004 * L);
      c.bezierCurveTo(-0.29 * L, -0.006 * L, -0.36 * L, -0.012 * L, -0.432 * L, -0.026 * L);
      c.bezierCurveTo(-0.458 * L, -0.032 * L, -0.464 * L, -0.058 * L, -0.478 * L, -0.062 * L);
      c.closePath();
    },
    sleighAlpha
  );

  // 5. Patín delantero principal con rizo frontal amplio y brillo dorado
  paintGoldenStroke(
    ctx,
    (c) => {
      c.beginPath();
      c.moveTo(-0.47 * L, runnerY);
      c.lineTo(-0.172 * L, runnerY);
      c.bezierCurveTo(
        -0.130 * L,
        runnerY,
        -0.118 * L,
        runnerY - 0.044 * L,
        -0.152 * L,
        runnerY - 0.050 * L
      );
    },
    Math.max(1.6, L * 0.008),
    sleighAlpha,
    '#FFF5CC'
  );

  // 6. Farolito frontal radiante en -0.13 L
  const lampX = -0.13 * L;
  const lampY = -0.016 * L;
  const lampPulse = 0.86 + 0.14 * Math.sin(time * 4.6);
  const goldBokeh = sprites.bokeh.gold;
  const lampSz = Math.max(20, L * 0.12) * lampPulse;

  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(sleighAlpha * 0.85 * lampPulse, 0, 1);
  ctx.drawImage(goldBokeh, lampX - lampSz * 0.5, lampY - lampSz * 0.5, lampSz, lampSz);

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = clamp(sleighAlpha * 0.96, 0, 1);
  ctx.fillStyle = '#FFFDF0';
  ctx.beginPath();
  ctx.arc(lampX, lampY, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

export function createSleighScene() {
  let u = 0;
  let sleighAlpha = 1.0;
  let alphaTarget = 1.0;
  let fadeSpeed = 4.5;

  let curCx = -260;
  let curCy = 140;
  let curTilt = 0;
  let curL = 260;
  let curRunnerX = -380;
  let curRunnerY = 148;
  let lastTime = 0;

  // Cinta mágica muestreada por distancia recorrida (anillo Float32Array(36), largo ~0.52 L)
  const ribbonX = new Float32Array(RIBBON_CAP);
  const ribbonY = new Float32Array(RIBBON_CAP);
  let ribbonHead = 0;
  let ribbonCount = 0;

  // Pool pre-asignado de 140 micro-chispas de polvo estelar dorado y marfil
  const dustX = new Float32Array(DUST_POOL_SIZE);
  const dustY = new Float32Array(DUST_POOL_SIZE);
  const dustVX = new Float32Array(DUST_POOL_SIZE);
  const dustVY = new Float32Array(DUST_POOL_SIZE);
  const dustLife = new Float32Array(DUST_POOL_SIZE);
  const dustMaxLife = new Float32Array(DUST_POOL_SIZE);
  const dustSize = new Float32Array(DUST_POOL_SIZE);
  const dustIvory = new Uint8Array(DUST_POOL_SIZE);
  let dustCursor = 0;
  let emitAccum = 0;

  function clearTrail() {
    ribbonHead = 0;
    ribbonCount = 0;
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      dustLife[i] = 0;
      dustMaxLife[i] = 1;
    }
    emitAccum = 0;
  }

  function jumpToScene(sceneIndex) {
    if (sceneIndex >= 0 && sceneIndex <= 2) {
      u = SCENE_START_U[sceneIndex];
      clearTrail();
      sleighAlpha = 0;
      alphaTarget = 1.0;
      fadeSpeed = 4.5;
    } else {
      fadeOutAndExit();
    }
  }

  function fadeOutAndExit() {
    alphaTarget = 0;
    fadeSpeed = 3.5;
  }

  function emitDustSpark(worldX, worldY, fromHooves) {
    const idx = dustCursor;
    dustCursor = (dustCursor + 1) % DUST_POOL_SIZE;
    dustX[idx] = worldX + (Math.random() - 0.5) * (fromHooves ? 10 : 5);
    dustY[idx] = worldY + (Math.random() - 0.5) * 4;
    dustVX[idx] = -(14 + Math.random() * 24);
    dustVY[idx] = 14 + Math.random() * 18;
    const maxL = 0.9 + Math.random() * 0.6; // 0.9–1.5 s
    dustMaxLife[idx] = maxL;
    dustLife[idx] = maxL;
    dustSize[idx] = (fromHooves ? 3.8 : 4.6) + Math.random() * 5.2;
    dustIvory[idx] = Math.random() < 0.34 ? 1 : 0;
  }

  function update(dt, time, directorState, layout) {
    lastTime = time;
    if (!layout || layout.W <= 1 || layout.H <= 1) return;

    const { activeScene, pendingScene, phase, remainingPlayingSec } = directorState;

    // 1. Avance u, invariante de Escena 4 y opacidad auto-reparable
    if (activeScene === 3) {
      alphaTarget = 0;
      fadeSpeed = 3.5;
      if (u < 1 && sleighAlpha > 0.005) {
        u = Math.min(1, u + 0.038 * dt);
      }
    } else if (phase === 'playing') {
      alphaTarget = 1.0;
      fadeSpeed = 4.5;
      const endU = SCENE_END_U[activeScene];
      const rem = Math.max(remainingPlayingSec, 0.4);
      const rate = Math.max(0.004, (endU - u) / rem);
      u = Math.min(1, u + rate * dt);
    } else if (phase === 'entering') {
      alphaTarget = 1.0;
      fadeSpeed = 4.5;
      u = Math.min(1, u + 0.35 * NOMINAL_RATE[activeScene] * dt);
    } else if (phase === 'exiting') {
      const isNaturalForward =
        (activeScene === 0 && pendingScene === 1) ||
        (activeScene === 1 && pendingScene === 2);
      if (isNaturalForward) {
        alphaTarget = 1.0;
        fadeSpeed = 4.5;
        u = Math.min(1, u + 0.35 * NOMINAL_RATE[activeScene] * dt);
      } else if (pendingScene === 3) {
        alphaTarget = 0;
        fadeSpeed = 3.5;
        u = Math.min(1, u + 0.038 * dt);
      } else {
        alphaTarget = 0;
        fadeSpeed = 4.5;
      }
    }

    sleighAlpha = expDamp(sleighAlpha, alphaTarget, fadeSpeed, dt);
    if (alphaTarget === 0 && sleighAlpha < 0.002) sleighAlpha = 0;

    // 2. Evaluar Spline Cúbico de Hermite monotónico + inclinación
    curL = computeConvoyLength(layout);
    const spline = buildHermiteSpline(layout, curL);
    curCx = -0.65 * curL + u * spline.spanX;
    curCy = spline.evalY(curCx);
    const yBefore = spline.evalY(curCx - 4);
    const yAfter = spline.evalY(curCx + 4);
    curTilt = clamp(Math.atan2(yAfter - yBefore, 8), -0.54, 0.24);

    // Punta trasera del patín en coordenadas de mundo: rotar (-0.46 L, +0.035 L)
    const cosT = Math.cos(curTilt);
    const sinT = Math.sin(curTilt);
    const locX = -0.46 * curL;
    const locY = 0.035 * curL;
    curRunnerX = curCx + locX * cosT - locY * sinT;
    curRunnerY = curCy + locX * sinT + locY * cosT;

    // 3. Cinta mágica muestreada por distancia recorrida (>= max(2.5, L * 0.015), ~0.52 L total)
    if (sleighAlpha > 0.02 && u < 0.995) {
      const minStep = Math.max(2.5, curL * 0.015);
      if (ribbonCount === 0) {
        ribbonX[0] = curRunnerX;
        ribbonY[0] = curRunnerY;
        ribbonHead = 0;
        ribbonCount = 1;
      } else {
        const dx = curRunnerX - ribbonX[ribbonHead];
        const dy = curRunnerY - ribbonY[ribbonHead];
        if (Math.hypot(dx, dy) >= minStep) {
          ribbonHead = (ribbonHead + 1) % RIBBON_CAP;
          ribbonX[ribbonHead] = curRunnerX;
          ribbonY[ribbonHead] = curRunnerY;
          if (ribbonCount < RIBBON_CAP) ribbonCount++;
        }
      }
    }

    // 4. Emisión de polvo estelar dorado cada 0.016 s desde patín y cascos traseros
    if (u < 0.98 && sleighAlpha > 0.05 && curCx + 0.6 * curL >= 0 && curCx - 0.6 * curL <= layout.W) {
      emitAccum += dt;
      // Posición aproximada de los cascos traseros del reno de cola (+0.04 L, +0.045 L)
      const hoofLocX = 0.03 * curL;
      const hoofLocY = 0.046 * curL;
      const hoofWorldX = curCx + hoofLocX * cosT - hoofLocY * sinT;
      const hoofWorldY = curCy + hoofLocX * sinT + hoofLocY * cosT;

      while (emitAccum >= DUST_EMIT_STEP) {
        emitAccum -= DUST_EMIT_STEP;
        emitDustSpark(curRunnerX, curRunnerY, false);
        if (Math.random() < 0.48) {
          emitDustSpark(hoofWorldX, hoofWorldY, true);
        }
      }
    } else {
      emitAccum = 0;
    }

    // 5. Actualizar chispas vivas de polvo estelar (apagado natural por su propia vida)
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      if (dustLife[i] <= 0) continue;
      dustLife[i] -= dt;
      if (dustLife[i] <= 0) {
        dustLife[i] = 0;
        continue;
      }
      dustX[i] += dustVX[i] * dt;
      dustY[i] += dustVY[i] * dt;
    }
  }

  function drawRibbon(ctx, ribbonAlpha) {
    if (ribbonCount < 2 || ribbonAlpha <= 0.005) return;

    const seg1End = Math.min(ribbonCount, Math.max(2, Math.ceil(ribbonCount * 0.34)));
    const seg2End = Math.min(ribbonCount, Math.max(seg1End, Math.ceil(ribbonCount * 0.68)));

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Tramo 1 (cabeza cercana al patín): 3.4 px
    ctx.strokeStyle = '#FFF2BE';
    ctx.lineWidth = 3.4;
    ctx.globalAlpha = clamp(ribbonAlpha * 0.62, 0, 1);
    ctx.beginPath();
    ctx.moveTo(curRunnerX, curRunnerY);
    let lastX = curRunnerX;
    let lastY = curRunnerY;
    for (let k = 0; k < seg1End; k++) {
      const idx = (ribbonHead - k + RIBBON_CAP) % RIBBON_CAP;
      lastX = ribbonX[idx];
      lastY = ribbonY[idx];
      ctx.lineTo(lastX, lastY);
    }
    ctx.stroke();

    // Tramo 2 (cuerpo dorado): 1.8 px
    if (seg2End > seg1End) {
      ctx.strokeStyle = '#FFD56B';
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = clamp(ribbonAlpha * 0.38, 0, 1);
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      for (let k = seg1End; k < seg2End; k++) {
        const idx = (ribbonHead - k + RIBBON_CAP) % RIBBON_CAP;
        lastX = ribbonX[idx];
        lastY = ribbonY[idx];
        ctx.lineTo(lastX, lastY);
      }
      ctx.stroke();
    }

    // Tramo 3 (cola afinada hacia transparente): 0.6 px
    if (ribbonCount > seg2End) {
      ctx.strokeStyle = '#E07A22';
      ctx.lineWidth = 0.6;
      ctx.globalAlpha = clamp(ribbonAlpha * 0.18, 0, 1);
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      for (let k = seg2End; k < ribbonCount; k++) {
        const idx = (ribbonHead - k + RIBBON_CAP) % RIBBON_CAP;
        lastX = ribbonX[idx];
        lastY = ribbonY[idx];
        ctx.lineTo(lastX, lastY);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  function draw(ctx, sprites, layout) {
    if (!layout || layout.W <= 1) return;

    ctx.save();

    // 1. Cinta mágica dorada (~0.52 L) con desvanecimiento natural al salir (u: 0.90 -> 0.99)
    const ribbonExitFade = clamp((0.99 - u) / 0.09, 0, 1);
    const ribbonAlpha = sleighAlpha * ribbonExitFade;
    if (ribbonCount > 1 && ribbonAlpha > 0.005) {
      drawRibbon(ctx, ribbonAlpha);
    }

    // 2. Polvo estelar dorado y marfil (140 micro-chispas, se apagan solas por su propia vida)
    ctx.globalCompositeOperation = 'lighter';
    const goldSpr = sprites.bokeh.gold;
    const lunarSpr = sprites.bokeh.lunar || goldSpr;
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      const life = dustLife[i];
      if (life <= 0) continue;
      const frac = clamp(life / dustMaxLife[i], 0, 1);
      const a = frac * frac * 0.82;
      if (a <= 0.008) continue;
      const sz = dustSize[i] * (0.42 + 0.58 * frac);
      ctx.globalAlpha = a;
      ctx.drawImage(dustIvory[i] ? lunarSpr : goldSpr, dustX[i] - sz * 0.5, dustY[i] - sz * 0.5, sz, sz);
    }

    // 3. Cuerpo del convoy (recorte independiente de la cinta/polvo)
    if (
      sleighAlpha > 0.005 &&
      curCx - 0.6 * curL <= layout.W &&
      curCx + 0.6 * curL >= 0
    ) {
      ctx.translate(curCx, curCy);
      ctx.rotate(curTilt);

      const L = curL;

      // Riendas doradas brillantes (0.8 px, #FFE8A5, alpha = sleighAlpha * 0.65)
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#FFE8A5';
      ctx.lineWidth = 0.8;
      ctx.globalAlpha = sleighAlpha * 0.65;
      const prowX = -0.14 * L;
      const prowY = -0.02 * L;
      for (let r = 0; r < REINDEER_SLOTS.length; r++) {
        const rd = REINDEER_SLOTS[r];
        const rLen = 0.165 * L * rd.scale;
        const rH = 0.12 * L * rd.scale;
        const harnessX = rd.xFrac * L + rLen * 0.22;
        const harnessY = rd.yFrac * L - rH * 0.08;
        ctx.beginPath();
        ctx.moveTo(prowX, prowY);
        ctx.quadraticCurveTo(
          (prowX + harnessX) * 0.5,
          Math.max(prowY, harnessY) + 0.02 * L,
          harnessX,
          harnessY
        );
        ctx.stroke();
      }

      // Trineo + saco + Viejito Pascuero + farolito
      drawGoldenSleighAndSanta(ctx, sprites, L, lastTime, sleighAlpha);

      // 3 renos grandes en salto grácil + Rodolfo líder
      for (let r = 0; r < REINDEER_SLOTS.length; r++) {
        const rd = REINDEER_SLOTS[r];
        drawGoldenReindeer(
          ctx,
          sprites,
          L,
          rd.xFrac * L,
          rd.yFrac * L,
          rd.scale,
          lastTime,
          rd.idx,
          rd.isRudolph,
          sleighAlpha
        );
      }
    }

    ctx.restore();
  }

  return {
    update,
    draw,
    jumpToScene,
    fadeOutAndExit,
    clearTrail,
  };
}
