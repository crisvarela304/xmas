// filepath: /src/engine/backdrop.js
import { clamp, expDamp, lerp, mulberry32 } from './math.js';

const PAD_X = 6;
const MICRO_STAR_COUNT = 242;
const HERO_STAR_COUNT = 18;
const METEOR_POOL_SIZE = 3;

const CONSTELLATION_DEFS = [
  {
    name: 'cassiopeia',
    center: (W, H, isPortrait) => ({ x: (isPortrait ? 0.56 : 0.48) * W, y: 0.12 * H }),
    radiusFrac: 0.092,
    stars: [
      { dx: -0.95, dy: -0.25, tint: 'white', size: 2.1 },
      { dx: -0.45, dy: 0.3, tint: 'gold', size: 2.3 },
      { dx: 0.02, dy: -0.12, tint: 'ice', size: 2.2 },
      { dx: 0.5, dy: 0.28, tint: 'white', size: 2.0 },
      { dx: 0.95, dy: -0.22, tint: 'white', size: 2.0 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    name: 'ursaMajor',
    center: (W, H, isPortrait) => ({
      x: (isPortrait ? 0.26 : 0.22) * W,
      y: (isPortrait ? 0.28 : 0.23) * H,
    }),
    radiusFrac: 0.135,
    stars: [
      { dx: -1.0, dy: -0.25, tint: 'ice', size: 2.2 },
      { dx: -0.58, dy: -0.16, tint: 'white', size: 2.3 },
      { dx: -0.22, dy: -0.02, tint: 'white', size: 2.3 },
      { dx: 0.18, dy: 0.1, tint: 'white', size: 1.9 },
      { dx: 0.26, dy: 0.44, tint: 'white', size: 2.1 },
      { dx: 0.8, dy: 0.42, tint: 'white', size: 2.2 },
      { dx: 0.88, dy: 0.04, tint: 'gold', size: 2.4 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
  },
  {
    name: 'orion',
    center: (W, H) => ({ x: 0.72 * W, y: 0.44 * H }),
    radiusFrac: 0.115,
    stars: [
      { dx: -0.46, dy: -0.92, tint: 'gold', size: 2.6 }, // Betelgeuse
      { dx: 0.44, dy: -0.78, tint: 'ice', size: 2.2 }, // Bellatrix
      { dx: -0.18, dy: 0.02, tint: 'white', size: 2.1 }, // Cinturón
      { dx: 0.0, dy: -0.02, tint: 'white', size: 2.2 }, // Cinturón
      { dx: 0.18, dy: -0.06, tint: 'white', size: 2.1 }, // Cinturón
      { dx: -0.36, dy: 0.88, tint: 'white', size: 2.0 }, // Saiph
      { dx: 0.48, dy: 0.84, tint: 'ice', size: 2.6 }, // Rigel
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 4],
      [2, 3],
      [3, 4],
      [2, 5],
      [4, 6],
      [5, 6],
    ],
  },
];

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

// Hash 32-bit sin signo inmune a índices negativos
function hash01(i, s) {
  const a = Math.imul((i | 0) ^ (s | 0), 0x27d4eb2d);
  const b = Math.imul((i | 0) + 0x9e3779b9, 0x85ebca6b);
  return ((a ^ b) >>> 0) / 4294967296;
}

function valueNoise1D(t, seed, altSign) {
  const idx = Math.floor(t);
  const f = t - idx;
  const u = f * f * (3 - 2 * f);
  const v0 = altSign
    ? (idx & 1 ? 1 : -1) * (0.25 + 0.75 * hash01(idx, seed))
    : hash01(idx, seed) * 2 - 1;
  const i1 = idx + 1;
  const v1 = altSign
    ? (i1 & 1 ? 1 : -1) * (0.25 + 0.75 * hash01(i1, seed))
    : hash01(i1, seed) * 2 - 1;
  return lerp(v0, v1, u);
}

function ridgedOctaves(wx, baseFreq, seed, sharpness = 1.45) {
  let sum = 0;
  let ampSum = 0;
  let freq = baseFreq;
  let amp = 1.0;
  for (let o = 0; o < 4; o++) {
    const n = valueNoise1D(wx * freq, seed + o * 97, o === 0);
    const exp = o === 0 ? sharpness : 1.35;
    sum += Math.pow(1.0 - Math.abs(n), exp) * amp;
    ampSum += amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum / ampSum;
}

function traceChainPath(ctx, xs, ridgeY, mH) {
  const len = xs.length;
  ctx.beginPath();
  ctx.moveTo(xs[0], mH + 2);
  for (let i = 0; i < len; i++) {
    ctx.lineTo(xs[i], ridgeY[i]);
  }
  ctx.lineTo(xs[len - 1], mH + 2);
  ctx.closePath();
}

export function createBackdrop(sprites) {
  let width = 1;
  let height = 1;
  let dpr = 1;
  let isPortrait = false;
  let horizonY = 1;
  let moonX = 1;
  let moonY = 1;
  let moonRadius = 18;
  let moonBoxSize = 64;

  let bufW = 0;
  let bufH = 0;
  let bufDpr = 0;
  let bufMH = 0;
  let bufRefH = 0;

  let skyBuffer = null;
  let moonBuffer = null;
  let mountainsBuffer = null;
  let snowRidgesBuffer = null;
  let waterMountainsBuffer = null;

  // Estado animado en backdrop.update()
  let constellationDim = 0.55;
  let lastMoonAlpha = 0.62;

  // Campo estelar de 3 temperaturas (~260 estrellas: 242 micro-estrellas + 18 protagonistas)
  const microStars = new Array(MICRO_STAR_COUNT);
  const heroStars = new Array(HERO_STAR_COUNT);
  {
    const sRng = mulberry32(20261205);
    for (let i = 0; i < MICRO_STAR_COUNT; i++) {
      const p = sRng();
      const color = p < 0.55 ? '#FFFFFF' : p < 0.8 ? '#FFF1D4' : '#C8E0FF';
      microStars[i] = {
        u: sRng(),
        v: Math.pow(sRng(), 1.28),
        size: 1.0 + Math.pow(sRng(), 1.9) * 1.2,
        baseAlpha: 0.22 + sRng() * 0.56,
        f1: 0.55 + sRng() * 1.15,
        f2: 1.3 + sRng() * 1.8,
        p1: sRng() * Math.PI * 2,
        p2: sRng() * Math.PI * 2,
        color,
      };
    }

    for (let i = 0; i < HERO_STAR_COUNT; i++) {
      const p = sRng();
      const color = p < 0.5 ? '#FFFFFF' : p < 0.78 ? '#FFF1D4' : '#C8E0FF';
      const bokehKey = p < 0.5 ? 'lunar' : p < 0.78 ? 'gold' : 'lunar';
      heroStars[i] = {
        u: 0.04 + sRng() * 0.92,
        v: 0.04 + Math.pow(sRng(), 1.15) * 0.78,
        armLen: 5.5 + sRng() * 5.0,
        baseAlpha: 0.52 + sRng() * 0.36,
        f1: 0.45 + sRng() * 0.75,
        p1: sRng() * Math.PI * 2,
        color,
        bokehKey,
      };
    }
  }

  // Pool pre-asignado de 3 estrellas fugaces (流星)
  const meteors = new Array(METEOR_POOL_SIZE);
  for (let i = 0; i < METEOR_POOL_SIZE; i++) {
    meteors[i] = {
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      len: 90,
      age: 0,
      duration: 0.7,
    };
  }
  let meteorCooldown = 2.4;

  // Geometría precalculada de las 3 constelaciones invernales
  let computedConstellations = [];

  function updateGeometry(layout, newDpr) {
    width = layout.W;
    height = layout.H;
    dpr = newDpr;
    isPortrait = layout.isPortrait;
    horizonY = Math.round(isPortrait ? height * 0.77 : height * 0.79);
    moonX = Math.round(isPortrait ? width * 0.78 : width * 0.74);
    moonY = Math.round(height * 0.15);
    moonRadius = Math.max(15, Math.min(26, Math.min(width, height) * 0.036));
    computeConstellations();
  }

  function computeConstellations() {
    const S = Math.min(width, height);
    const keepout = moonRadius * 2.5;
    const out = [];

    for (let c = 0; c < CONSTELLATION_DEFS.length; c++) {
      const def = CONSTELLATION_DEFS[c];
      const ctr = def.center(width, height, isPortrait);
      const rad = def.radiusFrac * S;
      const pts = [];

      for (let i = 0; i < def.stars.length; i++) {
        const st = def.stars[i];
        const sx = ctr.x + st.dx * rad;
        const sy = ctr.y + st.dy * rad;
        const valid =
          sx > 8 &&
          sx < width - 8 &&
          sy > 8 &&
          sy < horizonY - 20 &&
          Math.hypot(sx - moonX, sy - moonY) >= keepout;
        pts.push({
          x: sx,
          y: sy,
          valid,
          tint: st.tint,
          size: st.size,
          phase: c * 1.9 + i * 0.85,
        });
      }

      const edges = [];
      for (let e = 0; e < def.edges.length; e++) {
        const [a, b] = def.edges[e];
        if (pts[a].valid && pts[b].valid) {
          edges.push([a, b]);
        }
      }

      out.push({ pts, edges, phase: c * 2.1 });
    }

    computedConstellations = out;
  }

  function buildSkyBuffer() {
    disposeBuffer(skyBuffer);
    const physW = Math.max(1, Math.round(width * dpr));
    const physH = Math.max(1, Math.round(height * dpr));
    skyBuffer = makeBuffer(physW, physH);

    const ctx = skyBuffer.getContext('2d', { alpha: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Cielo nocturno de 5 paradas sin banding
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0.0, '#02040D');
    skyGrad.addColorStop(0.28, '#050B1B');
    skyGrad.addColorStop(0.56, '#09132B');
    skyGrad.addColorStop(0.82, '#0F1E3F');
    skyGrad.addColorStop(1.0, '#172B52');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // Vía Láctea atmosférica multicapa (opacidad acumulada <= 0.12) + micro-polvo fino
    const rng = mulberry32(20261212);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, horizonY);
    ctx.clip();

    ctx.translate(width * 0.45, horizonY * 0.42);
    ctx.rotate(isPortrait ? -0.6 : -0.4);
    const bandLen = Math.hypot(width, horizonY) * 1.2;
    const bandThick = Math.min(width, horizonY) * (isPortrait ? 0.42 : 0.36);

    // Capa nebulosa ancha (#3B5E96)
    const outerBand = ctx.createLinearGradient(0, -bandThick, 0, bandThick);
    outerBand.addColorStop(0.0, 'rgba(59, 94, 150, 0)');
    outerBand.addColorStop(0.32, 'rgba(59, 94, 150, 0.045)');
    outerBand.addColorStop(0.5, 'rgba(59, 94, 150, 0.068)');
    outerBand.addColorStop(0.68, 'rgba(59, 94, 150, 0.042)');
    outerBand.addColorStop(1.0, 'rgba(59, 94, 150, 0)');
    ctx.fillStyle = outerBand;
    ctx.fillRect(-bandLen * 0.5, -bandThick, bandLen, bandThick * 2);

    // Vena central más luminosa (#587CB8) con ligera deriva orgánica
    const innerThick = bandThick * 0.46;
    const innerBand = ctx.createLinearGradient(0, -innerThick, 0, innerThick);
    innerBand.addColorStop(0.0, 'rgba(88, 124, 184, 0)');
    innerBand.addColorStop(0.5, 'rgba(88, 124, 184, 0.048)');
    innerBand.addColorStop(1.0, 'rgba(88, 124, 184, 0)');
    ctx.fillStyle = innerBand;
    ctx.fillRect(-bandLen * 0.5, -innerThick + bandThick * 0.05, bandLen, innerThick * 2);

    // Nubes tenues nebulosas a lo largo del eje galáctico
    for (let n = 0; n < 7; n++) {
      const nx = (n / 6 - 0.5) * bandLen * 0.78 + (rng() - 0.5) * 40;
      const ny = (rng() - 0.5) * innerThick * 0.7;
      const nr = innerThick * (0.65 + rng() * 0.75);
      const puff = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
      puff.addColorStop(0.0, 'rgba(110, 148, 210, 0.032)');
      puff.addColorStop(1.0, 'rgba(110, 148, 210, 0)');
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.arc(nx, ny, nr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Micro-estrellas finísimas salpicando la Vía Láctea
    const dustCount = isPortrait ? 190 : 280;
    for (let i = 0; i < dustCount; i++) {
      const dx = (rng() - 0.5) * bandLen * 0.94;
      const gauss = (rng() + rng() + rng() - 1.5) * 0.65;
      const dy = gauss * bandThick * 0.82;
      const sz = 0.65 + rng() * 0.85;
      ctx.fillStyle =
        rng() < 0.72 ? 'rgba(210, 228, 255, 0.26)' : 'rgba(255, 242, 214, 0.22)';
      ctx.fillRect(dx, dy, sz, sz);
    }

    ctx.restore();
  }

  function buildMoonBuffer() {
    disposeBuffer(moonBuffer);
    moonBoxSize = Math.ceil(moonRadius * 4.4);
    const physSize = Math.max(1, Math.round(moonBoxSize * dpr));
    moonBuffer = makeBuffer(physSize, physSize);

    const ctx = moonBuffer.getContext('2d', { alpha: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = moonBoxSize * 0.5;

    const discGrad = ctx.createRadialGradient(
      c - moonRadius * 0.24,
      c - moonRadius * 0.14,
      moonRadius * 0.1,
      c,
      c,
      moonRadius * 1.04
    );
    discGrad.addColorStop(0.0, '#FFFDF8');
    discGrad.addColorStop(0.64, '#EBF2FF');
    discGrad.addColorStop(1.0, '#C6D9F4');

    ctx.fillStyle = discGrad;
    ctx.beginPath();
    ctx.arc(c, c, moonRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.arc(c + moonRadius * 0.36, c - moonRadius * 0.18, moonRadius * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  function traceOrganicPine(ctx, x, baseY, treeH, treeW, asymSeed, rng) {
    const tiers = 4 + (asymSeed > 0.5 ? 1 : 0);
    const topY = baseY - treeH;
    const lean = (asymSeed - 0.5) * treeW * 0.12;

    ctx.beginPath();
    ctx.moveTo(x + lean, topY);
    // Lado derecho con ramas asimétricas escalonadas
    for (let t = 0; t < tiers; t++) {
      const f1 = (t + 1) / tiers;
      const yBot = lerp(topY + treeH * 0.15, baseY, f1);
      const yIn = lerp(topY + treeH * 0.11, baseY - treeH * 0.14, f1);
      const spreadR = treeW * (0.24 + f1 * 0.76) * (0.44 + rng() * 0.16);
      ctx.lineTo(x + spreadR, yBot);
      if (t < tiers - 1) {
        ctx.lineTo(x + spreadR * (0.36 + rng() * 0.14), yIn);
      } else {
        ctx.lineTo(x + spreadR * 0.32, baseY + 2);
      }
    }
    ctx.lineTo(x - treeW * 0.16, baseY + 2);
    // Lado izquierdo asimétrico
    for (let t = tiers - 1; t >= 0; t--) {
      const f1 = (t + 1) / tiers;
      const yBot = lerp(topY + treeH * 0.15, baseY, f1);
      const yIn = lerp(topY + treeH * 0.11, baseY - treeH * 0.14, f1);
      const spreadL = treeW * (0.24 + f1 * 0.76) * (0.42 + rng() * 0.16);
      if (t < tiers - 1) {
        ctx.lineTo(x - spreadL * (0.36 + rng() * 0.14), yIn);
      }
      ctx.lineTo(x - spreadL, yBot);
    }
    ctx.closePath();
  }

  function buildMountainsAndReflection() {
    disposeBuffer(mountainsBuffer);
    disposeBuffer(snowRidgesBuffer);
    disposeBuffer(waterMountainsBuffer);

    const rng = mulberry32(20261224);
    // Cordilleras alpinas monumentales en anfiteatro (34 % PC / 30 % móvil), con reflejo acotado al lago
    const mH = Math.max(64, Math.round(height * (isPortrait ? 0.3 : 0.34)));
    const lakeSpan = Math.max(48, height - horizonY);
    const refH = Math.max(24, Math.round(Math.min(mH * 0.46, lakeSpan * 0.68)));
    bufMH = mH;
    bufRefH = refH;

    const physW = Math.max(1, Math.round(width * dpr));
    const physPadX = Math.max(1, Math.round(PAD_X * dpr));
    const totalPhysW = physW + physPadX * 2;
    const totalPhysH = Math.max(1, Math.round((mH + 2) * dpr));

    mountainsBuffer = makeBuffer(totalPhysW, totalPhysH);
    snowRidgesBuffer = makeBuffer(totalPhysW, totalPhysH);

    const mCtx = mountainsBuffer.getContext('2d', { alpha: true });
    const rCtx = snowRidgesBuffer.getContext('2d', { alpha: true });

    // Limpiar el 100 % físico (incluyendo physPadX) antes de fijar transform lógico
    mCtx.setTransform(1, 0, 0, 1, 0, 0);
    mCtx.clearRect(0, 0, totalPhysW, totalPhysH);
    rCtx.setTransform(1, 0, 0, 1, 0, 0);
    rCtx.clearRect(0, 0, totalPhysW, totalPhysH);

    mCtx.setTransform(dpr, 0, 0, dpr, physPadX, 0);
    rCtx.setTransform(dpr, 0, 0, dpr, physPadX, 0);

    // Muestreo cada 4 px cubriendo [-PAD_X, W + PAD_X]
    const xs = [];
    for (let x = -PAD_X; x < width + PAD_X; x += 4) {
      xs.push(x);
    }
    xs.push(width + PAD_X);
    const sampleCount = xs.length;
    const denom = Math.max(380, Math.min(width, 900));

    // 3 cadenas alpinas Ridged Multifractal escalonadas con macizos flanqueantes asimétricos y valle central
    const chains = [
      {
        baseFreq: 2.6,
        sharpness: 1.72,
        maxChainH: 0.96 * mH,
        floorFrac: 0.14,
        seed: 101,
        leftPeakU: 0.17,
        leftSpread: 0.145,
        leftWeight: 0.58,
        shoulderU: 0.34,
        shoulderWeight: 0.24,
        rightButtressU: 0.63,
        rightButtressWeight: 0.2,
        rightPeakU: 0.89,
        rightSpread: 0.14,
        rightWeight: 0.64,
        valleyDepth: 0.34,
        orionDipDepth: isPortrait ? 0.14 : 0.26,
        shadowTop: '#10203D',
        shadowBot: '#060E1F',
        snowAlpha: 1.0,
        rimAlpha: 0.34,
        rimWidth: 1.15,
        ridgeGlowAlpha: 0.92,
      },
      {
        baseFreq: 3.6,
        sharpness: 1.5,
        maxChainH: 0.64 * mH,
        floorFrac: 0.1,
        seed: 257,
        leftPeakU: 0.09,
        leftSpread: 0.16,
        leftWeight: 0.54,
        shoulderU: 0.27,
        shoulderWeight: 0.26,
        rightButtressU: 0.72,
        rightButtressWeight: 0.24,
        rightPeakU: 0.84,
        rightSpread: 0.15,
        rightWeight: 0.56,
        valleyDepth: 0.4,
        orionDipDepth: 0.08,
        shadowTop: '#0B172E',
        shadowBot: '#050C1A',
        snowAlpha: 0.78,
        rimAlpha: 0.24,
        rimWidth: 0.9,
        ridgeGlowAlpha: 0.66,
      },
      {
        baseFreq: 5.2,
        sharpness: 1.32,
        maxChainH: 0.38 * mH,
        floorFrac: 0.05,
        seed: 431,
        leftPeakU: 0.22,
        leftSpread: 0.16,
        leftWeight: 0.46,
        shoulderU: 0.05,
        shoulderWeight: 0.34,
        rightButtressU: 0.78,
        rightButtressWeight: 0.3,
        rightPeakU: 0.95,
        rightSpread: 0.14,
        rightWeight: 0.5,
        valleyDepth: 0.48,
        orionDipDepth: 0.0,
        shadowTop: '#081225',
        shadowBot: '#040A16',
        snowAlpha: 0.54,
        rimAlpha: 0.16,
        rimWidth: 0.75,
        ridgeGlowAlpha: 0.42,
      },
    ];

    const ridgeRaw = new Float32Array(sampleCount);
    const ridgeY = new Float32Array(sampleCount);

    for (let k = 0; k < chains.length; k++) {
      const ch = chains[k];
      let minRaw = 1e9;
      let maxRaw = -1e9;

      for (let i = 0; i < sampleCount; i++) {
        const x = xs[i];
        const nx = x / denom;
        const wx = nx + 0.14 * valueNoise1D(nx * 1.4, ch.seed + 17, false);
        const rVal = ridgedOctaves(wx, ch.baseFreq, ch.seed, ch.sharpness);
        ridgeRaw[i] = rVal;
        if (rVal < minRaw) minRaw = rVal;
        if (rVal > maxRaw) maxRaw = rVal;
      }
      const rawSpan = Math.max(0.05, maxRaw - minRaw);

      let minChainY = mH;
      for (let i = 0; i < sampleCount; i++) {
        const x = xs[i];
        const u = x / Math.max(width, 1);
        const rNorm = clamp((ridgeRaw[i] - minRaw) / rawSpan, 0, 1);

        // Envolvente escultórica de cordillera en anfiteatro + despeje suave bajo Orión (0.72 W)
        const leftMassif = ch.leftWeight * Math.exp(-Math.pow((u - ch.leftPeakU) / ch.leftSpread, 2));
        const leftShoulder = ch.shoulderWeight * Math.exp(-Math.pow((u - ch.shoulderU) / 0.105, 2));
        const rightButtress =
          ch.rightButtressWeight * Math.exp(-Math.pow((u - ch.rightButtressU) / 0.105, 2));
        const rightMassif =
          ch.rightWeight * Math.exp(-Math.pow((u - ch.rightPeakU) / ch.rightSpread, 2));
        const macroEnv = clamp(0.25 + leftMassif + leftShoulder + rightButtress + rightMassif, 0.24, 1.0);

        const valleyFactor = 1.0 - ch.valleyDepth * Math.exp(-Math.pow((u - 0.5) / 0.19, 2));
        const orionDip =
          ch.orionDipDepth > 0
            ? 1.0 - ch.orionDipDepth * Math.exp(-Math.pow((u - 0.72) / 0.088, 2))
            : 1.0;

        // Crestas esculpidas sobre masa alpina real (usa 85–95 % de mH en macizos laterales)
        const ridgeShape = 0.34 + 0.66 * Math.pow(rNorm, 0.88);
        const rawH =
          (ch.floorFrac + (1.0 - ch.floorFrac) * macroEnv * ridgeShape) *
          ch.maxChainH *
          valleyFactor *
          orionDip;
        const y = mH - rawH;
        ridgeY[i] = y;
        if (y < minChainY) minChainY = y;
      }

      // 1. Silueta de sombra completa en mountainsBuffer
      const baseGrad = mCtx.createLinearGradient(0, minChainY, 0, mH + 2);
      baseGrad.addColorStop(0.0, ch.shadowTop);
      baseGrad.addColorStop(1.0, ch.shadowBot);
      traceChainPath(mCtx, xs, ridgeY, mH);
      mCtx.fillStyle = baseGrad;
      mCtx.fill();

      // 2. Oclusión real en snowRidgesBuffer (borrar crestas traseras tapadas por cadena k)
      rCtx.globalCompositeOperation = 'destination-out';
      traceChainPath(rCtx, xs, ridgeY, mH);
      rCtx.fillStyle = '#000000';
      rCtx.fill();
      rCtx.globalCompositeOperation = 'source-over';

      // 3. Detección de picos prominentes ordenados con ventana escalada winPx
      const winPx = Math.max(18, Math.round(denom / (ch.baseFreq * 2.4)));
      const winSamples = Math.max(2, Math.round(winPx / 4));
      const peaks = [];

      for (let i = 1; i < sampleCount - 1; i++) {
        const yi = ridgeY[i];
        if (mH - yi < ch.maxChainH * 0.24) continue;
        let isPeak = true;
        const leftBound = Math.max(0, i - winSamples);
        const rightBound = Math.min(sampleCount - 1, i + winSamples);
        // En canvas y menor = mayor altura (<= izquierda, < derecha)
        for (let j = leftBound; j < i; j++) {
          if (!(yi <= ridgeY[j])) {
            isPeak = false;
            break;
          }
        }
        if (!isPeak) continue;
        for (let j = i + 1; j <= rightBound; j++) {
          if (!(yi < ridgeY[j])) {
            isPeak = false;
            break;
          }
        }
        if (isPeak) peaks.push(i);
      }

      // 4. Caras iluminadas por la luna con orden horario estricto (cero auto-intersección)
      mCtx.save();
      traceChainPath(mCtx, xs, ridgeY, mH);
      mCtx.clip();

      rCtx.save();
      traceChainPath(rCtx, xs, ridgeY, mH);
      rCtx.clip();

      const spineSteps = 5;
      const spinePts = new Array(spineSteps + 1);

      for (let m = 0; m < peaks.length; m++) {
        const pIdx = peaks[m];
        const px = xs[pIdx];
        const py = ridgeY[pIdx];
        const drop = Math.max(8, mH + 2 - py);

        // Arista divisoria quebrada diagonal descendiendo hacia abajo-izquierda
        for (let s = 0; s <= spineSteps; s++) {
          const t = s / spineSteps;
          const jitter = s === 0 || s === spineSteps ? 0 : (rng() - 0.5) * drop * 0.09;
          spinePts[s] = {
            x: px - 0.34 * drop * t + jitter,
            y: py + drop * t,
          };
        }
        const baseLeftX = spinePts[spineSteps].x;

        // Fondo más bajo del valle (máximo global de ridgeY) hasta el siguiente pico o borde derecho
        const searchEnd = m + 1 < peaks.length ? peaks[m + 1] : sampleCount - 1;
        let valleyIdx = Math.min(sampleCount - 1, pIdx + 1);
        let maxValleyY = ridgeY[valleyIdx];
        for (let j = pIdx + 1; j <= searchEnd; j++) {
          if (ridgeY[j] >= maxValleyY) {
            maxValleyY = ridgeY[j];
            valleyIdx = j;
          }
        }
        const valleyX = xs[valleyIdx];
        const valleyY = ridgeY[valleyIdx];
        const vDrop = Math.max(0, mH + 2 - valleyY);
        // Bajada diagonal paralela a la arista divisoria (elimina paredes verticales de 90°
        // y garantiza matemáticamente valleyBaseX > baseLeftX sin auto-intersección)
        const valleyBaseX = Math.max(baseLeftX + 2, valleyX - 0.34 * vDrop);
        const rightEdgeSteps = 3;
        const rightEdgePts = new Array(rightEdgeSteps + 1);
        for (let rs = 0; rs <= rightEdgeSteps; rs++) {
          const rt = rs / rightEdgeSteps;
          const rJit = rs === 0 || rs === rightEdgeSteps ? 0 : (rng() - 0.5) * vDrop * 0.05;
          rightEdgePts[rs] = {
            x: Math.max(baseLeftX + 1.5, lerp(valleyX, valleyBaseX, rt) + rJit),
            y: lerp(valleyY, mH + 2, rt),
          };
        }

        const traceLitFace = (targetCtx) => {
          targetCtx.beginPath();
          targetCtx.moveTo(px, py);
          for (let j = pIdx + 1; j <= valleyIdx; j++) {
            targetCtx.lineTo(xs[j], ridgeY[j]);
          }
          for (let rs = 1; rs <= rightEdgeSteps; rs++) {
            targetCtx.lineTo(rightEdgePts[rs].x, rightEdgePts[rs].y);
          }
          targetCtx.lineTo(baseLeftX, mH + 2);
          for (let s = spineSteps - 1; s >= 0; s--) {
            targetCtx.lineTo(spinePts[s].x, spinePts[s].y);
          }
          targetCtx.closePath();
        };

        // Degradado nocturno cinematográfico sutil (sin planchas celestes de cartón)
        const snowGrad = mCtx.createLinearGradient(0, py, 0, py + drop * 0.9);
        snowGrad.addColorStop(0.0, 'rgba(74, 108, 158, 0.72)');
        snowGrad.addColorStop(0.38, 'rgba(40, 66, 108, 0.50)');
        snowGrad.addColorStop(0.78, 'rgba(18, 34, 64, 0.22)');
        snowGrad.addColorStop(1.0, 'rgba(10, 20, 42, 0)');
        mCtx.globalAlpha = ch.snowAlpha;
        mCtx.fillStyle = snowGrad;
        traceLitFace(mCtx);
        mCtx.fill();

        // 2–3 vetas diagonales irregulares de nieve en las pendientes altas
        const veinCount = 2 + (rng() > 0.5 ? 1 : 0);
        const faceSpanX = Math.max(8, valleyX - px);
        const veins = [];
        for (let v = 0; v < veinCount; v++) {
          const vt = 0.16 + v * 0.22 + rng() * 0.08;
          const v0x = lerp(spinePts[0].x, spinePts[3].x, vt);
          const v0y = lerp(spinePts[0].y, spinePts[3].y, vt);
          const vCx = v0x + faceSpanX * (0.28 + rng() * 0.14);
          const vCy = v0y + drop * (0.12 + rng() * 0.08);
          const v1x = v0x + faceSpanX * (0.52 + rng() * 0.22);
          const v1y = v0y + drop * (0.28 + rng() * 0.12);
          veins.push({ v0x, v0y, vCx, vCy, v1x, v1y });
        }

        mCtx.strokeStyle = 'rgba(155, 188, 232, 0.24)';
        mCtx.lineWidth = 1.05;
        mCtx.lineCap = 'round';
        for (let v = 0; v < veins.length; v++) {
          const vn = veins[v];
          mCtx.beginPath();
          mCtx.moveTo(vn.v0x, vn.v0y);
          mCtx.quadraticCurveTo(vn.vCx, vn.vCy, vn.v1x, vn.v1y);
          mCtx.stroke();
        }

        // Filo lunar sutil en la arista superior de la ladera iluminada (separa cumbres contra el cielo)
        const rimGrad = mCtx.createLinearGradient(px, py, valleyX, valleyY);
        rimGrad.addColorStop(0.0, `rgba(186, 214, 248, ${ch.rimAlpha})`);
        rimGrad.addColorStop(0.55, `rgba(140, 174, 222, ${(ch.rimAlpha * 0.48).toFixed(3)})`);
        rimGrad.addColorStop(1.0, 'rgba(110, 146, 200, 0)');
        mCtx.globalAlpha = 1;
        mCtx.strokeStyle = rimGrad;
        mCtx.lineWidth = ch.rimWidth;
        mCtx.lineJoin = 'round';
        mCtx.beginPath();
        mCtx.moveTo(px, py + 0.5);
        for (let j = pIdx + 1; j <= valleyIdx; j++) {
          mCtx.lineTo(xs[j], ridgeY[j] + 0.5);
        }
        mCtx.stroke();

        // Replicar cara iluminada y vetas en snowRidgesBuffer (#FFE2A6 -> transparente)
        const warmGrad = rCtx.createLinearGradient(0, py, 0, mH + 2);
        warmGrad.addColorStop(0.0, 'rgba(255, 226, 166, 0.92)');
        warmGrad.addColorStop(0.45, 'rgba(255, 226, 166, 0.36)');
        warmGrad.addColorStop(0.82, 'rgba(255, 226, 166, 0.08)');
        warmGrad.addColorStop(1.0, 'rgba(255, 226, 166, 0)');
        rCtx.globalAlpha = ch.ridgeGlowAlpha;
        rCtx.fillStyle = warmGrad;
        traceLitFace(rCtx);
        rCtx.fill();

        rCtx.strokeStyle = 'rgba(255, 226, 166, 0.55)';
        rCtx.lineWidth = 1.1;
        for (let v = 0; v < veins.length; v++) {
          const vn = veins[v];
          rCtx.beginPath();
          rCtx.moveTo(vn.v0x, vn.v0y);
          rCtx.quadraticCurveTo(vn.vCx, vn.vCy, vn.v1x, vn.v1y);
          rCtx.stroke();
        }
        rCtx.globalAlpha = 1;
      }

      mCtx.restore();
      rCtx.restore();

      // 5. Bruma envolvente en la base usando obligatoriamente source-atop (sin manchar el cielo)
      if (k < 2) {
        const mistTop = mH - ch.maxChainH * 0.74;
        const mistGrad = mCtx.createLinearGradient(0, mistTop, 0, mH + 2);
        mistGrad.addColorStop(0.0, 'rgba(26, 48, 86, 0)');
        mistGrad.addColorStop(1.0, 'rgba(26, 48, 86, 0.36)');
        mCtx.globalCompositeOperation = 'source-atop';
        mCtx.fillStyle = mistGrad;
        mCtx.fillRect(-PAD_X, mistTop, width + PAD_X * 2, mH + 2 - mistTop);
        mCtx.globalCompositeOperation = 'source-over';
      }
    }

    // --- Orillas nevadas, península baja central y bosques de pinos laterales imponentes ---
    const leftBankGrad = mCtx.createLinearGradient(0, mH - 16, 0, mH + 2);
    leftBankGrad.addColorStop(0.0, '#20365A');
    leftBankGrad.addColorStop(1.0, '#0E1A32');
    mCtx.fillStyle = leftBankGrad;
    mCtx.beginPath();
    mCtx.moveTo(-PAD_X, mH + 2);
    mCtx.lineTo(-PAD_X, mH - 14);
    mCtx.bezierCurveTo(width * 0.09, mH - 15, width * 0.21, mH - 8, width * 0.31, mH + 2);
    mCtx.closePath();
    mCtx.fill();

    const rightBankGrad = mCtx.createLinearGradient(0, mH - 16, 0, mH + 2);
    rightBankGrad.addColorStop(0.0, '#20365A');
    rightBankGrad.addColorStop(1.0, '#0E1A32');
    mCtx.fillStyle = rightBankGrad;
    mCtx.beginPath();
    mCtx.moveTo(width * 0.69, mH + 2);
    mCtx.bezierCurveTo(width * 0.79, mH - 8, width * 0.91, mH - 15, width + PAD_X, mH - 14);
    mCtx.lineTo(width + PAD_X, mH + 2);
    mCtx.closePath();
    mCtx.fill();

    // Suave lengua baja de nieve central (W*0.35..W*0.65) donde apoya el árbol en Escena 2
    const penH = isPortrait ? 7 : 9;
    const penGrad = mCtx.createLinearGradient(0, mH - penH, 0, mH + 2);
    penGrad.addColorStop(0.0, '#263F68');
    penGrad.addColorStop(0.55, '#172A4B');
    penGrad.addColorStop(1.0, '#0D182F');
    mCtx.fillStyle = penGrad;
    mCtx.beginPath();
    mCtx.moveTo(width * 0.35, mH + 2);
    mCtx.bezierCurveTo(
      width * 0.42,
      mH - penH * 0.95,
      width * 0.58,
      mH - penH * 0.95,
      width * 0.65,
      mH + 2
    );
    mCtx.closePath();
    mCtx.fill();

    mCtx.strokeStyle = 'rgba(104, 140, 192, 0.32)';
    mCtx.lineWidth = 1.05;
    mCtx.beginPath();
    mCtx.moveTo(width * 0.36, mH - 0.5);
    mCtx.bezierCurveTo(
      width * 0.43,
      mH - penH * 0.92,
      width * 0.57,
      mH - penH * 0.92,
      width * 0.64,
      mH - 0.5
    );
    mCtx.stroke();

    // Bosques laterales densos pero proporcionales (< 30 % de mH para escala monumental de cordillera)
    const pineList = [];
    const maxEdgePineH = isPortrait ? Math.min(62, mH * 0.25) : Math.min(68, mH * 0.28);
    const minCenterPineH = Math.min(22, mH * 0.095);
    const clusterCentersLeft = isPortrait ? [0.03, 0.12, 0.23] : [0.025, 0.095, 0.18, 0.26];
    const clusterCentersRight = isPortrait ? [0.97, 0.88, 0.77] : [0.975, 0.905, 0.82, 0.74];

    const populateClusters = (centers, isLeft) => {
      for (let c = 0; c < centers.length; c++) {
        const treesInCluster = isPortrait ? 3 + Math.floor(rng() * 3) : 4 + Math.floor(rng() * 4);
        const centerX = centers[c] * width;
        const spread = width * (isPortrait ? 0.052 : 0.044);

        for (let t = 0; t < treesInCluster; t++) {
          const px = clamp(
            centerX + (rng() - 0.5) * spread * 2.0,
            isLeft ? -PAD_X + 2 : width * 0.7,
            isLeft ? width * 0.3 : width + PAD_X - 2
          );
          const normToCenter = clamp(
            isLeft ? px / (width * 0.3) : (width - px) / (width * 0.3),
            0,
            1
          );
          const targetH = lerp(maxEdgePineH, minCenterPineH, Math.pow(normToCenter, 0.88));
          const th = clamp(targetH * (0.76 + rng() * 0.36), minCenterPineH * 0.82, maxEdgePineH);
          const tw = th * (0.36 + rng() * 0.2);
          const bankY = mH - lerp(11, 2, normToCenter) + (rng() - 0.5) * 3;
          pineList.push({ px, bankY, th, tw, asym: rng() });
        }
      }
    };

    populateClusters(clusterCentersLeft, true);
    populateClusters(clusterCentersRight, false);

    // Pintar abetos (#040A17 + escarcha #385482) y borrar sus siluetas en snowRidgesBuffer
    rCtx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < pineList.length; i++) {
      const p = pineList[i];
      const pineSeedRng = mulberry32(20265000 + i * 31);
      traceOrganicPine(mCtx, p.px, p.bankY, p.th, p.tw, p.asym, pineSeedRng);
      mCtx.fillStyle = '#040A17';
      mCtx.fill();

      mCtx.strokeStyle = 'rgba(56, 84, 130, 0.62)';
      mCtx.lineWidth = 0.9;
      mCtx.lineCap = 'round';
      const topY = p.bankY - p.th;
      for (let b = 0; b < 3; b++) {
        const f0 = b * 0.24;
        const f1 = f0 + 0.26;
        mCtx.beginPath();
        mCtx.moveTo(p.px, lerp(topY, p.bankY, f0));
        mCtx.lineTo(p.px + p.tw * (0.2 + f1 * 0.34), lerp(topY, p.bankY, f1));
        mCtx.stroke();
      }

      const maskRng = mulberry32(20265000 + i * 31);
      traceOrganicPine(rCtx, p.px, p.bankY, p.th, p.tw, p.asym, maskRng);
      rCtx.fillStyle = '#000000';
      rCtx.fill();
    }
    rCtx.globalCompositeOperation = 'source-over';

    // --- waterMountainsBuffer: inversión física 1:1 WebKit-safe (opacidad máxima sutil 0.28) ---
    const physRefH = Math.max(1, Math.round(refH * dpr));
    const physMH = Math.min(mountainsBuffer.height, Math.round(mH * dpr));
    const maxSrcX = Math.max(0, mountainsBuffer.width - physW);

    waterMountainsBuffer = makeBuffer(physW, physRefH);
    const wCtx = waterMountainsBuffer.getContext('2d', { alpha: true });
    wCtx.setTransform(1, 0, 0, 1, 0, 0);

    for (let ry = 0; ry < physRefH; ry++) {
      const srcY = Math.max(
        0,
        Math.min(mountainsBuffer.height - 1, physMH - 1 - Math.floor((ry / physRefH) * physMH))
      );
      const waveShift = Math.sin(ry * 0.14) * 2.5 * dpr;
      const srcX = Math.max(0, Math.min(maxSrcX, Math.round(physPadX + waveShift)));
      wCtx.drawImage(mountainsBuffer, srcX, srcY, physW, 1, 0, ry, physW, 1);
    }

    wCtx.globalCompositeOperation = 'destination-in';
    const maskGrad = wCtx.createLinearGradient(0, 0, 0, physRefH);
    maskGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.28)');
    maskGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.12)');
    maskGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    wCtx.fillStyle = maskGrad;
    wCtx.fillRect(0, 0, physW, physRefH);
    wCtx.globalCompositeOperation = 'source-over';
  }

  function rebuildBuffers(layout, newDpr) {
    updateGeometry(layout, newDpr);
    buildSkyBuffer();
    buildMoonBuffer();
    buildMountainsAndReflection();
    bufW = width;
    bufH = height;
    bufDpr = dpr;
  }

  function syncViewport(layout, newDpr, rebuildNow) {
    updateGeometry(layout, newDpr);
    if (rebuildNow || !skyBuffer || !mountainsBuffer) {
      rebuildBuffers(layout, newDpr);
    }
  }

  function resetMeteors() {
    for (let i = 0; i < METEOR_POOL_SIZE; i++) {
      meteors[i].active = false;
    }
    meteorCooldown = 2.4;
  }

  function spawnMeteor() {
    let slot = null;
    for (let i = 0; i < METEOR_POOL_SIZE; i++) {
      if (!meteors[i].active) {
        slot = meteors[i];
        break;
      }
    }
    if (!slot) return;

    const goRight = Math.random() < 0.58;
    const deg = 18 + Math.random() * 14; // 18°–32° diagonal descendente
    const rad = (deg * Math.PI) / 180;
    const speed = 340 + Math.random() * 210;

    slot.active = true;
    slot.age = 0;
    slot.duration = 0.55 + Math.random() * 0.3; // 0.55–0.85 s
    slot.len = 65 + Math.random() * 65; // 65–130 px
    slot.x = goRight ? lerp(width * 0.08, width * 0.62, Math.random()) : lerp(width * 0.38, width * 0.92, Math.random());
    slot.y = lerp(height * 0.05, height * 0.34, Math.random());
    slot.vx = Math.cos(rad) * speed * (goRight ? 1 : -1);
    slot.vy = Math.sin(rad) * speed;
  }

  // Método público 1: actualización dt-independiente (nunca en draw*)
  function update(dt, time, directorState) {
    const targetScene =
      directorState.phase === 'exiting' && directorState.pendingScene !== null
        ? directorState.pendingScene
        : directorState.activeScene;
    const targetDim = targetScene >= 2 ? 1.0 : 0.55;
    constellationDim = expDamp(constellationDim, targetDim, 2.2, dt);
    lastMoonAlpha = directorState.moonAlpha;

    // Pool de 3 estrellas fugaces (流星)
    meteorCooldown -= dt;
    if (meteorCooldown <= 0 && width > 10 && height > 10) {
      spawnMeteor();
      meteorCooldown = 4.5 + Math.random() * 3.0;
    }

    for (let i = 0; i < METEOR_POOL_SIZE; i++) {
      const m = meteors[i];
      if (!m.active) continue;
      m.age += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.age >= m.duration || m.y > horizonY + 30) {
        m.active = false;
      }
    }
  }

  // Método público 2: cielo con Vía Láctea -> 260 estrellas -> 3 constelaciones -> meteoros -> luna
  function drawSkyAndMoon(ctx, time, directorState) {
    const moonAlpha = directorState ? directorState.moonAlpha : lastMoonAlpha;

    ctx.save();

    // 1. Cielo + Vía Láctea (cubre siempre (0, 0, W, H))
    if (skyBuffer) {
      ctx.drawImage(skyBuffer, 0, 0, width, height);
    } else {
      ctx.fillStyle = '#02040D';
      ctx.fillRect(0, 0, width, height);
    }

    const starMaxY = Math.max(10, horizonY - 10);

    // 2a. 242 micro-estrellas ligeras en 3 temperaturas (fillRect 1–2.2 px)
    for (let i = 0; i < MICRO_STAR_COUNT; i++) {
      const s = microStars[i];
      const sx = s.u * width;
      const sy = 4 + s.v * starMaxY;
      const twinkle =
        0.52 +
        0.32 * Math.sin(time * s.f1 + s.p1) +
        0.16 * Math.cos(time * s.f2 + s.p2);
      ctx.globalAlpha = clamp(s.baseAlpha * twinkle, 0.05, 1);
      ctx.fillStyle = s.color;
      ctx.fillRect(sx, sy, s.size, s.size);
    }

    // 2b. 18 estrellas protagonistas con núcleo suave + cruz delicada de 4 puntas
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < HERO_STAR_COUNT; i++) {
      const s = heroStars[i];
      const sx = s.u * width;
      const sy = 6 + s.v * starMaxY;
      if (Math.hypot(sx - moonX, sy - moonY) < moonRadius * 2.1) continue;

      const breath = 0.68 + 0.32 * Math.sin(time * s.f1 + s.p1);
      const a = s.baseAlpha * breath;
      const arm = s.armLen * (0.85 + 0.22 * breath);

      ctx.globalAlpha = a * 0.42;
      ctx.drawImage(sprites.bokeh[s.bokehKey], sx - arm, sy - arm, arm * 2, arm * 2);

      ctx.strokeStyle = s.color;
      ctx.lineWidth = 0.7;
      ctx.globalAlpha = a * 0.72;
      ctx.beginPath();
      ctx.moveTo(sx - arm, sy);
      ctx.lineTo(sx + arm, sy);
      ctx.moveTo(sx, sy - arm);
      ctx.lineTo(sx, sy + arm);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. 3 constelaciones invernales (Casiopea, Osa Mayor, Orión)
    ctx.globalCompositeOperation = 'source-over';
    for (let c = 0; c < computedConstellations.length; c++) {
      const con = computedConstellations[c];
      const lineBreath = 0.07 + 0.07 * (0.5 + 0.5 * Math.sin(time * 0.55 + con.phase));
      const lineAlpha = lineBreath * constellationDim;

      if (con.edges.length > 0 && lineAlpha > 0.005) {
        ctx.strokeStyle = `rgba(188, 218, 255, ${lineAlpha.toFixed(3)})`;
        ctx.lineWidth = 0.6;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        for (let e = 0; e < con.edges.length; e++) {
          const pA = con.pts[con.edges[e][0]];
          const pB = con.pts[con.edges[e][1]];
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
        }
        ctx.stroke();
      }

      // Estrellas de la constelación con punto nítido (1.8–2.6 px) + micro-halo bokeh
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < con.pts.length; i++) {
        const pt = con.pts[i];
        if (!pt.valid) continue;
        const tw = 0.78 + 0.22 * Math.sin(time * 1.1 + pt.phase);
        const haloSz = pt.size * 5.2;
        const spr = pt.tint === 'gold' ? sprites.bokeh.gold : sprites.bokeh.lunar;
        const dotCol =
          pt.tint === 'gold' ? '#FFE2AE' : pt.tint === 'ice' ? '#CFE5FF' : '#FFFFFF';

        ctx.globalAlpha = 0.42 * tw * constellationDim;
        ctx.drawImage(spr, pt.x - haloSz * 0.5, pt.y - haloSz * 0.5, haloSz, haloSz);

        ctx.globalAlpha = clamp(0.88 * tw * (0.5 + 0.5 * constellationDim), 0, 1);
        ctx.fillStyle = dotCol;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.52, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // 4. Estrellas fugaces (流星) — dibujadas detrás de las montañas
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < METEOR_POOL_SIZE; i++) {
      const m = meteors[i];
      if (!m.active) continue;
      const frac = clamp(m.age / m.duration, 0, 1);
      const env = Math.sin(frac * Math.PI);
      const speed = Math.hypot(m.vx, m.vy) || 1;
      const ux = m.vx / speed;
      const uy = m.vy / speed;
      const tailX = m.x - ux * m.len * (0.5 + 0.5 * env);
      const tailY = m.y - uy * m.len * (0.5 + 0.5 * env);

      const mGrad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
      mGrad.addColorStop(0.0, '#FFFFFF');
      mGrad.addColorStop(0.35, 'rgba(218, 236, 255, 0.62)');
      mGrad.addColorStop(1.0, 'rgba(190, 220, 255, 0)');

      ctx.strokeStyle = mGrad;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = clamp(env * 0.92, 0, 1);
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      ctx.globalAlpha = clamp(env * 0.65, 0, 1);
      ctx.drawImage(sprites.bokeh.lunar, m.x - 5, m.y - 5, 10, 10);
    }

    // 5. Luna creciente HiDPI + halo atmosférico plateado tenue
    ctx.globalCompositeOperation = 'source-over';
    if (moonAlpha > 0.004 && moonBuffer) {
      const haloR = moonRadius * 7.6;
      const haloGrad = ctx.createRadialGradient(
        moonX,
        moonY,
        moonRadius * 0.2,
        moonX,
        moonY,
        haloR
      );
      haloGrad.addColorStop(0.0, 'rgba(170, 200, 245, 0.11)');
      haloGrad.addColorStop(0.42, 'rgba(145, 180, 232, 0.042)');
      haloGrad.addColorStop(1.0, 'rgba(145, 180, 232, 0)');

      ctx.globalAlpha = moonAlpha;
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(moonX, moonY, haloR, 0, Math.PI * 2);
      ctx.fill();

      const halfBox = moonBoxSize * 0.5;
      ctx.drawImage(moonBuffer, moonX - halfBox, moonY - halfBox, moonBoxSize, moonBoxSize);
    }

    ctx.restore();
  }

  // Método público 3: cordilleras nevadas + brillo cálido de crestas ocluidas
  function drawMountains(ctx, flashPower) {
    if (!mountainsBuffer) return;
    const drawMH = bufMH || Math.round(height * 0.24);

    ctx.save();
    ctx.drawImage(mountainsBuffer, -PAD_X, horizonY - drawMH, width + PAD_X * 2, drawMH + 2);

    if (flashPower > 0.02 && snowRidgesBuffer) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(flashPower * 0.22, 0.24);
      ctx.drawImage(snowRidgesBuffer, -PAD_X, horizonY - drawMH, width + PAD_X * 2, drawMH + 2);
    }

    ctx.restore();
  }

  function resolveWaterSprite(colorKey) {
    if (sprites.bokeh[colorKey]) return sprites.bokeh[colorKey];
    return sprites.bokeh.gold;
  }

  // Método público 4: lago alpino con reflejos líquidos de tiras finas y 32 % brechas oscuras
  function drawWater(ctx, waterSources, time) {
    const waterH = height - horizonY;
    if (waterH <= 0) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, width, waterH);
    ctx.clip();

    // Base oscura del lago alpino
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    waterGrad.addColorStop(0.0, '#09142B');
    waterGrad.addColorStop(0.55, '#040917');
    waterGrad.addColorStop(1.0, '#02050D');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, width, waterH);

    // Reflejo líquido 1:1 pre-invertido de cordilleras y pinos
    if (waterMountainsBuffer) {
      const drawRefH = bufRefH || Math.round(waterH * 0.52);
      ctx.globalAlpha = 1;
      ctx.drawImage(waterMountainsBuffer, 0, horizonY, width, drawRefH);
    }

    // Reflejos líquidos finos en lighter con ~32 % brechas oscuras reales entre ondas
    ctx.globalCompositeOperation = 'lighter';

    const drawLiquidSource = (sx, sy, rx, ry, sprite, intensity) => {
      if (intensity <= 0.005) return;
      const relY = Math.max(0, Math.min(1, (horizonY - sy) / Math.max(horizonY, 1)));
      const waterY = horizonY + relY * waterH * 0.72;
      const refSpanY = Math.max(24, Math.min(waterH, ry * 2.2));
      const numStrips = Math.max(18, Math.min(34, Math.round(refSpanY / 3.2)));
      const stepY = refSpanY / numStrips;
      const stripH = Math.max(1.4, stepY * 0.68); // ~32 % de brecha oscura entre tiras

      const startY = Math.max(horizonY + 1, waterY - refSpanY * 0.5);

      for (let row = 0; row < numStrips; row++) {
        const destY = startY + row * stepY;
        if (destY >= height) break;

        const uRow = (row + 0.5) / numStrips;
        const distNorm = (uRow - 0.5) * 2;
        const verticalBell = Math.max(0, 1.0 - distNorm * distNorm);
        const depthFade =
          1.0 - Math.pow(clamp((destY - horizonY) / Math.max(waterH, 1), 0, 1), 1.45);
        const wave = Math.sin(time * 2.4 + row * 0.72 + sx * 0.02);
        const shimmer = 0.68 + 0.32 * wave;
        // Tope de opacidad por tira subido a 0.36 para reflejos coloridos vivos con ~32 % brechas oscuras
        const rowAlpha = Math.min(0.36, intensity * verticalBell * depthFade * shimmer * 0.52);
        if (rowAlpha <= 0.004) continue;

        const waveShift = wave * (3.2 + uRow * 7.8);
        const widthMod = 0.74 + 0.32 * uRow + 0.12 * Math.cos(time * 2.4 + row * 0.72);
        const rowW = rx * 2 * widthMod;
        const srcY = Math.min(sprite.height - 1, Math.floor(uRow * sprite.height));
        const srcH = Math.max(1, Math.ceil(sprite.height / numStrips));

        ctx.globalAlpha = rowAlpha;
        ctx.drawImage(
          sprite,
          0,
          srcY,
          sprite.width,
          srcH,
          sx + waveShift - rowW * 0.5,
          destY,
          rowW,
          stripH
        );
      }
    };

    // Reflejo lunar persistente (nunca desplazado por los fuegos)
    if (lastMoonAlpha > 0.02) {
      drawLiquidSource(
        moonX,
        moonY,
        moonRadius * 2.2,
        Math.max(24, waterH * 0.34),
        sprites.bokeh.lunar,
        lastMoonAlpha * 0.65
      );
    }

    // Reflejos de cortinas, árbol y fuegos (hasta 6 fuegos más intensos ya filtrados)
    for (let i = 0; i < waterSources.length; i++) {
      const src = waterSources[i];
      if (!src || src.intensity <= 0.004) continue;
      drawLiquidSource(
        src.x,
        src.y,
        src.radiusX,
        src.radiusY,
        resolveWaterSprite(src.colorKey),
        src.intensity
      );
    }

    // Velo vertical oscuro suave en el 14 % inferior del lago
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const veilStart = height - waterH * 0.14;
    const veilGrad = ctx.createLinearGradient(0, veilStart, 0, height);
    veilGrad.addColorStop(0.0, 'rgba(2, 4, 13, 0)');
    veilGrad.addColorStop(1.0, 'rgba(2, 4, 13, 0.80)');
    ctx.fillStyle = veilGrad;
    ctx.fillRect(0, veilStart, width, height - veilStart);

    // Línea fina de orilla sobre horizonY (1.2 px)
    ctx.strokeStyle = 'rgba(180, 205, 245, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 0.6);
    ctx.lineTo(width, horizonY + 0.6);
    ctx.stroke();

    ctx.restore();
  }

  return {
    syncViewport,
    rebuildBuffers,
    resetMeteors,
    update,
    drawSkyAndMoon,
    drawMountains,
    drawWater,
    getMetrics() {
      return {
        width,
        height,
        dpr,
        isPortrait,
        horizonY,
        moonX,
        moonY,
        moonRadius,
        bufW,
        bufH,
        bufDpr,
      };
    },
  };
}
