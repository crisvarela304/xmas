// filepath: /src/scenes/fireworks.js
import { clamp, lerp, powDrag, smoothstep } from '../engine/math.js';

const MAX_SLOTS = 12;
const MAX_SPARKS = 140;
const TRAIL_CAP = 24;
const TRAIL_STEP_SEC = 0.016;

const MAX_SUB_SLOTS = 24;
const MAX_SUB_SPARKS = 20;
const SUB_TRAIL_CAP = 14;

const ROCKET_SPARK_CAP = 16;
const ROCKET_EMIT_STEP = 0.018;
const GOLDEN_ANGLE = 2.399963229728653;

// 6 Paletas Joya Encantadoras
const PALETTES = {
  brocadeGold: {
    name: 'brocadeGold',
    primaryKey: 'gold',
    secondaryKey: 'amber',
    g0: ['#FFFDF2', '#FFD56B', '#E07A22'],
    g1: ['#FFE5A3', '#F59E2D', '#C45A10'],
    complements: ['ruby', 'sapphire', 'violet'],
  },
  imperialCoral: {
    name: 'imperialCoral',
    primaryKey: 'ruby',
    secondaryKey: 'peach',
    g0: ['#FFF0F3', '#FF4D6D', '#FFA85C'],
    g1: ['#FFFDF2', '#FFD56B', '#E07A22'],
    complements: ['gold', 'emerald', 'sapphire'],
  },
  celestialSapphire: {
    name: 'celestialSapphire',
    primaryKey: 'sapphire',
    secondaryKey: 'lunar',
    g0: ['#FFFFFF', '#6EC6FF', '#3B82F6'],
    g1: ['#FFFDF2', '#FFD56B', '#E07A22'],
    complements: ['gold', 'peach', 'sakura'],
  },
  amethystSakura: {
    name: 'amethystSakura',
    primaryKey: 'violet',
    secondaryKey: 'sakura',
    g0: ['#FFF5FC', '#C77DFF', '#FF9EBB'],
    g1: ['#FFFDF2', '#FFD56B', '#E07A22'],
    complements: ['gold', 'sapphire', 'peach'],
  },
  jadeChampagne: {
    name: 'jadeChampagne',
    primaryKey: 'emerald',
    secondaryKey: 'gold',
    g0: ['#ECFFF6', '#38D996', '#FFD56B'],
    g1: ['#FFF0F3', '#FF4D6D', '#C9184A'],
    complements: ['ruby', 'gold', 'violet'],
  },
  sunsetRose: {
    name: 'sunsetRose',
    primaryKey: 'peach',
    secondaryKey: 'ruby',
    g0: ['#FFF4E0', '#FF8A5B', '#F04E8A'],
    g1: ['#F2FAFF', '#6EC6FF', '#2563EB'],
    complements: ['sapphire', 'gold', 'violet'],
  },
};

const PALETTE_KEYS = Object.keys(PALETTES);

// Colores directos por clave joya para sub-explosiones y núcleos contrastantes
const JEWEL_TRAIL_HEX = {
  gold: ['#FFFDF0', '#FFD56B', '#E07A22'],
  amber: ['#FFE5A3', '#F59E2D', '#C45A10'],
  ruby: ['#FFF0F3', '#FF4D6D', '#C9184A'],
  sapphire: ['#F2FAFF', '#6EC6FF', '#2563EB'],
  violet: ['#FDF4FF', '#C77DFF', '#7B2CBF'],
  emerald: ['#ECFFF6', '#38D996', '#0F9D68'],
  peach: ['#FFF5EA', '#FF8A5B', '#E84A7F'],
  sakura: ['#FFF5FA', '#FF9EBB', '#D96890'],
  lunar: ['#FFFFFF', '#DCE8FA', '#8CB4E8'],
};

const SATURN_CORE_KEYS = ['sapphire', 'sakura', 'violet', 'ruby'];

export function createFireworksSystem(sprites) {
  let width = 1;
  let height = 1;
  let horizonY = 1;
  let isPortrait = false;
  let isCompact = false;
  let moonX = 1;
  let moonY = 1;
  let gravity = 74;

  let flashPower = 0;

  // Anti-repetición para disparos automáticos/manuales sin estilo explícito
  let lastPaletteName = '';
  let lastShapeName = '';

  const pendingSalvos = [];
  let autoSalvoTimer = 0;
  let lastSalvoX = -9999;

  // Pool principal: 12 explosiones (140 chispas máx. × anillo 24 muestras)
  const slots = new Array(MAX_SLOTS);
  const primaryWaterPool = new Array(MAX_SLOTS);

  for (let s = 0; s < MAX_SLOTS; s++) {
    slots[s] = {
      state: 0, // 0: libre, 1: cohete ascendiendo, 2: explosión activa
      shape: 'brocade',
      palette: PALETTES.brocadeGold,
      g0Cols: PALETTES.brocadeGold.g0,
      g1Cols: PALETTES.brocadeGold.g1,
      g0Key: 'gold',
      g1Key: 'amber',
      scaleMul: 1.0,
      activeSparks: 0,
      age: 0,
      remainingRatio: 0,
      fading: false,
      fadeDur: 0.6,
      fadeAlpha: 1,
      burstRadius: 120,
      burstSpeed: 280,
      targetX: 0,
      targetY: 0,
      flashAge: 0,
      flashKey: 'gold',

      // Cohete orgánico/espiral sin línea láser recta (mini-pool de 16 chispas)
      startX: 0,
      startY: 0,
      rocketX: 0,
      rocketY: 0,
      rocketElapsed: 0,
      rocketDuration: 0.54,
      spiralAmp: 8,
      spiralFreq: 5,
      rocketEmitTimer: 0,
      rSparkX: new Float32Array(ROCKET_SPARK_CAP),
      rSparkY: new Float32Array(ROCKET_SPARK_CAP),
      rSparkVX: new Float32Array(ROCKET_SPARK_CAP),
      rSparkVY: new Float32Array(ROCKET_SPARK_CAP),
      rSparkLife: new Float32Array(ROCKET_SPARK_CAP),
      rSparkCursor: 0,

      // Chispas principales con propiedades propias por chispa
      sx: new Float32Array(MAX_SPARKS),
      sy: new Float32Array(MAX_SPARKS),
      vx: new Float32Array(MAX_SPARKS),
      vy: new Float32Array(MAX_SPARKS),
      life: new Float32Array(MAX_SPARKS),
      maxLife: new Float32Array(MAX_SPARKS),
      drag60: new Float32Array(MAX_SPARKS),
      gravityMul: new Float32Array(MAX_SPARKS),
      headSize: new Float32Array(MAX_SPARKS),
      crackleSeed: new Float32Array(MAX_SPARKS),
      colorGroup: new Uint8Array(MAX_SPARKS), // 0 | 1
      isComet: new Uint8Array(MAX_SPARKS),
      isPalmHead: new Uint8Array(MAX_SPARKS),
      subTimer: new Float32Array(MAX_SPARKS),
      subColorKey: new Array(MAX_SPARKS).fill('gold'),

      // Anillo de 24 muestras a paso fijo 0.016 s
      trailX: new Float32Array(MAX_SPARKS * TRAIL_CAP),
      trailY: new Float32Array(MAX_SPARKS * TRAIL_CAP),
      trailHead: new Uint8Array(MAX_SPARKS),
      trailCount: new Uint8Array(MAX_SPARKS),
      trailTimer: new Float32Array(MAX_SPARKS),
    };

    primaryWaterPool[s] = {
      x: 0,
      y: 0,
      radiusX: 120,
      radiusY: 42,
      colorKey: 'gold',
      intensity: 0,
    };
  }

  // Pool dedicado: 24 sub-explosiones secundarias (20 chispas × anillo 14 muestras)
  const subSlots = new Array(MAX_SUB_SLOTS);
  const subWaterPool = new Array(MAX_SUB_SLOTS);

  for (let b = 0; b < MAX_SUB_SLOTS; b++) {
    subSlots[b] = {
      active: false,
      age: 0,
      remainingRatio: 0,
      fading: false,
      fadeDur: 0.6,
      fadeAlpha: 1,
      x: 0,
      y: 0,
      colorKey: 'gold',
      cols: JEWEL_TRAIL_HEX.gold,
      burstRadius: 56,
      activeSparks: 0,
      flashAge: 0,

      sx: new Float32Array(MAX_SUB_SPARKS),
      sy: new Float32Array(MAX_SUB_SPARKS),
      vx: new Float32Array(MAX_SUB_SPARKS),
      vy: new Float32Array(MAX_SUB_SPARKS),
      life: new Float32Array(MAX_SUB_SPARKS),
      maxLife: new Float32Array(MAX_SUB_SPARKS),
      drag60: new Float32Array(MAX_SUB_SPARKS),
      gravityMul: new Float32Array(MAX_SUB_SPARKS),
      headSize: new Float32Array(MAX_SUB_SPARKS),
      crackleSeed: new Float32Array(MAX_SUB_SPARKS),

      trailX: new Float32Array(MAX_SUB_SPARKS * SUB_TRAIL_CAP),
      trailY: new Float32Array(MAX_SUB_SPARKS * SUB_TRAIL_CAP),
      trailHead: new Uint8Array(MAX_SUB_SPARKS),
      trailCount: new Uint8Array(MAX_SUB_SPARKS),
      trailTimer: new Float32Array(MAX_SUB_SPARKS),
    };

    subWaterPool[b] = {
      x: 0,
      y: 0,
      radiusX: 70,
      radiusY: 28,
      colorKey: 'gold',
      intensity: 0,
    };
  }

  function syncViewport(layout, metrics) {
    width = layout.W;
    height = layout.H;
    isPortrait = layout.isPortrait;
    isCompact = layout.isCompact;
    horizonY = metrics.horizonY;
    moonX = metrics.moonX;
    moonY = metrics.moonY;
    gravity = 74 * (height / 850);
  }

  function pickNonRepeatingPalette() {
    let pick = PALETTE_KEYS[Math.floor(Math.random() * PALETTE_KEYS.length)];
    for (let k = 0; k < 4 && pick === lastPaletteName; k++) {
      pick = PALETTE_KEYS[Math.floor(Math.random() * PALETTE_KEYS.length)];
    }
    lastPaletteName = pick;
    return PALETTES[pick];
  }

  function pickWeightedShape() {
    const roll = () => {
      const r = Math.random();
      if (r < 0.25) return 'brocade'; // 25 %
      if (r < 0.45) return 'saturn'; // 20 %
      if (r < 0.7) return 'cluster'; // 25 %
      if (r < 0.9) return 'doublePeony'; // 20 %
      return 'palm'; // 10 %
    };
    let chosen = roll();
    for (let k = 0; k < 4 && chosen === lastShapeName; k++) {
      chosen = roll();
    }
    lastShapeName = chosen;
    return chosen;
  }

  function resolveLaunchConfig(explicitStyle) {
    // Respetar estrictamente estilos explícitos de tree.js u otros callers
    if (explicitStyle === 'willow') {
      return { shape: 'brocade', palette: PALETTES.brocadeGold, scaleMul: 1.0 };
    }
    if (explicitStyle === 'peony') {
      return { shape: 'doublePeony', palette: PALETTES.imperialCoral, scaleMul: 1.0 };
    }
    if (explicitStyle === 'pearlWillow') {
      return { shape: 'brocade', palette: PALETTES.amethystSakura, scaleMul: 1.0 };
    }
    if (explicitStyle && typeof explicitStyle === 'object') {
      const shape = explicitStyle.shape || pickWeightedShape();
      const palette =
        (explicitStyle.palette && PALETTES[explicitStyle.palette]) || pickNonRepeatingPalette();
      return {
        shape,
        palette,
        scaleMul: explicitStyle.scaleMul || 1.0,
      };
    }
    return {
      shape: pickWeightedShape(),
      palette: pickNonRepeatingPalette(),
      scaleMul: 1.0,
    };
  }

  function acquirePrimarySlot() {
    let chosen = -1;
    let lowestRem = Infinity;
    let oldestAge = -1;

    for (let s = 0; s < MAX_SLOTS; s++) {
      if (slots[s].state === 0) return s;
      const slot = slots[s];
      if (slot.state === 2 && slot.remainingRatio < lowestRem) {
        lowestRem = slot.remainingRatio;
        chosen = s;
      } else if (chosen === -1 && slot.age > oldestAge) {
        oldestAge = slot.age;
        chosen = s;
      }
    }
    return chosen === -1 ? 0 : chosen;
  }

  function acquireSubSlot() {
    let chosen = -1;
    let lowestRem = Infinity;
    let oldestAge = -1;

    for (let b = 0; b < MAX_SUB_SLOTS; b++) {
      if (!subSlots[b].active) return b;
      const sb = subSlots[b];
      if (sb.remainingRatio < lowestRem) {
        lowestRem = sb.remainingRatio;
        chosen = b;
      } else if (chosen === -1 && sb.age > oldestAge) {
        oldestAge = sb.age;
        chosen = b;
      }
    }
    return chosen === -1 ? 0 : chosen;
  }

  function launch(tx, ty, explicitStyle) {
    if (width <= 0 || height <= 0) return;

    const cfg = resolveLaunchConfig(explicitStyle);
    const slot = slots[acquirePrimarySlot()];

    const clampedX = clamp(tx, width * 0.08, width * 0.92);
    const clampedY = clamp(ty, height * 0.1, Math.max(height * 0.14, horizonY - 40));
    const startX = clampedX + (Math.random() - 0.5) * Math.min(44, width * 0.065);

    slot.state = 1;
    slot.shape = cfg.shape;
    slot.palette = cfg.palette;
    slot.g0Cols = cfg.palette.g0;
    slot.g1Cols = cfg.palette.g1;
    slot.g0Key = cfg.palette.primaryKey;
    slot.g1Key = cfg.palette.secondaryKey;
    slot.flashKey = cfg.palette.primaryKey;
    slot.scaleMul = cfg.scaleMul;

    slot.activeSparks = 0;
    slot.age = 0;
    slot.remainingRatio = 1;
    slot.fading = false;
    slot.fadeDur = 0.6;
    slot.fadeAlpha = 1;

    slot.startX = startX;
    slot.startY = horizonY;
    slot.targetX = clampedX;
    slot.targetY = clampedY;
    slot.rocketX = startX;
    slot.rocketY = horizonY;
    slot.rocketElapsed = 0;
    slot.rocketDuration = 0.45 + Math.random() * 0.2; // 0.45–0.65 s

    // 80 % curva orgánica suave, 20 % espiral marcada (螺旋升空)
    const isSpiral = Math.random() < 0.2;
    const sign = Math.random() < 0.5 ? -1 : 1;
    slot.spiralAmp = sign * (isSpiral ? 16 + Math.random() * 10 : 5 + Math.random() * 6);
    slot.spiralFreq = isSpiral ? 14 + Math.random() * 4 : 4 + Math.random() * 2;
    slot.rocketEmitTimer = 0;
    slot.rSparkCursor = 0;
    for (let k = 0; k < ROCKET_SPARK_CAP; k++) {
      slot.rSparkLife[k] = 0;
    }
  }

  function initSparkPosition(slot, i, ex, ey, vx, vy, offsetPx) {
    slot.vx[i] = vx;
    slot.vy[i] = vy;
    const len2D = Math.hypot(vx, vy);
    const ux = len2D > 1e-3 ? vx / len2D : Math.cos(i * GOLDEN_ANGLE);
    const uy = len2D > 1e-3 ? vy / len2D : Math.sin(i * GOLDEN_ANGLE);
    const initX = ex + ux * offsetPx;
    const initY = ey + uy * offsetPx;

    slot.sx[i] = initX;
    slot.sy[i] = initY;
    slot.life[i] = 0;
    slot.crackleSeed[i] = Math.random() * 90;

    const base = i * TRAIL_CAP;
    slot.trailX[base] = initX;
    slot.trailY[base] = initY;
    slot.trailHead[i] = 0;
    slot.trailCount[i] = 1;
    slot.trailTimer[i] = 0;
  }

  function spawnSubBurst(ex, ey, parentBurstSpeed, colorKey) {
    const sb = subSlots[acquireSubSlot()];
    const count = 18 + Math.floor(Math.random() * 3); // 18–20 chispas finas
    const cols = JEWEL_TRAIL_HEX[colorKey] || JEWEL_TRAIL_HEX.gold;
    const subSpeed = parentBurstSpeed * 0.48;

    sb.active = true;
    sb.age = 0;
    sb.flashAge = 0;
    sb.remainingRatio = 1;
    sb.fading = false;
    sb.fadeDur = 0.6;
    sb.fadeAlpha = 1;
    sb.x = ex;
    sb.y = ey;
    sb.colorKey = colorKey;
    sb.cols = cols;
    sb.burstRadius = Math.max(30, subSpeed / 3.2);
    sb.activeSparks = count;

    flashPower = clamp(flashPower + 0.24, 0, 1);

    for (let i = 0; i < count; i++) {
      const yUnit = 1.0 - ((i + 0.5) / count) * 2.0;
      const ringR = Math.sqrt(Math.max(0, 1.0 - yUnit * yUnit));
      const theta = GOLDEN_ANGLE * i + (Math.random() - 0.5) * 0.28;
      const nx = Math.cos(theta) * ringR + (Math.random() - 0.5) * 0.08;
      const ny = yUnit + (Math.random() - 0.5) * 0.08;
      const sp = subSpeed * (0.76 + Math.random() * 0.38);

      const vx = nx * sp;
      const vy = ny * sp - 10;
      const len2D = Math.hypot(vx, vy);
      const ux = len2D > 1e-3 ? vx / len2D : Math.cos(i * GOLDEN_ANGLE);
      const uy = len2D > 1e-3 ? vy / len2D : Math.sin(i * GOLDEN_ANGLE);
      const ix = ex + ux * 3; // Desplazamiento inicial 3 px anti-NaN
      const iy = ey + uy * 3;

      sb.sx[i] = ix;
      sb.sy[i] = iy;
      sb.vx[i] = vx;
      sb.vy[i] = vy;
      sb.life[i] = 0;
      sb.maxLife[i] = 1.0 + Math.random() * 0.5; // 1.0–1.5 s
      sb.drag60[i] = 0.94;
      sb.gravityMul[i] = 0.85;
      sb.headSize[i] = 4.6 + Math.random() * 2.8;
      sb.crackleSeed[i] = Math.random() * 90;

      const base = i * SUB_TRAIL_CAP;
      sb.trailX[base] = ix;
      sb.trailY[base] = iy;
      sb.trailHead[i] = 0;
      sb.trailCount[i] = 1;
      sb.trailTimer[i] = 0;
    }
  }

  function detonate(slot) {
    if (slot.fading) {
      slot.state = 0;
      return;
    }

    slot.state = 2;
    slot.age = 0;
    slot.flashAge = 0;
    slot.remainingRatio = 1;

    const ex = slot.targetX;
    const ey = slot.targetY;
    const pal = slot.palette;

    // Calibración visual: 32–42 % W en móvil, 18–26 % W en PC
    const diamFrac = isPortrait ? lerp(0.32, 0.42, Math.random()) : lerp(0.18, 0.26, Math.random());
    const targetRadius = width * diamFrac * 0.5 * slot.scaleMul;
    const burstSpeed = targetRadius * 2.45;
    slot.burstRadius = targetRadius;
    slot.burstSpeed = burstSpeed;

    flashPower = clamp(flashPower + 0.78, 0, 1);

    const shape = slot.shape;

    if (shape === 'brocade') {
      // Forma 1: Gran Crisantemo / Sauce Brocado (125–140 filamentos largos, 0.72–1.14x velocidad)
      const count = isCompact ? 125 : 140;
      slot.activeSparks = count;
      slot.g0Cols = pal.g0;
      slot.g1Cols = pal.g1;
      slot.g0Key = pal.primaryKey;
      slot.g1Key = pal.secondaryKey;
      slot.flashKey = pal.primaryKey;

      for (let i = 0; i < count; i++) {
        const yUnit = 1.0 - ((i + 0.5) / count) * 2.0;
        const ringR = Math.sqrt(Math.max(0, 1.0 - yUnit * yUnit));
        const theta = GOLDEN_ANGLE * i + (Math.random() - 0.5) * 0.24;
        const nx = Math.cos(theta) * ringR + (Math.random() - 0.5) * 0.08;
        const ny = yUnit + (Math.random() - 0.5) * 0.08;
        const speed = burstSpeed * (0.72 + Math.random() * 0.42);

        initSparkPosition(slot, i, ex, ey, nx * speed, ny * speed - targetRadius * 0.14, 6);
        slot.drag60[i] = 0.96;
        slot.gravityMul[i] = 1.0 + Math.random() * 0.14;
        slot.maxLife[i] = 2.9 + Math.random() * 0.7; // 2.9–3.6 s
        slot.headSize[i] = 5.4 + Math.random() * 3.8;
        slot.colorGroup[i] = i % 5 === 0 ? 1 : 0;
        slot.isComet[i] = 0;
        slot.isPalmHead[i] = 0;
        slot.subTimer[i] = 0;
      }
      return;
    }

    if (shape === 'saturn') {
      // Forma 2: Anillo de Saturno en cascada dorada (64 chispas) + Esfera central joya (48 chispas)
      const ringCount = 64;
      const coreCount = 48;
      slot.activeSparks = ringCount + coreCount;

      const coreKey = SATURN_CORE_KEYS[Math.floor(Math.random() * SATURN_CORE_KEYS.length)];
      slot.g0Key = 'gold';
      slot.g1Key = coreKey;
      slot.g0Cols = PALETTES.brocadeGold.g0;
      slot.g1Cols = JEWEL_TRAIL_HEX[coreKey] || JEWEL_TRAIL_HEX.sapphire;
      slot.flashKey = coreKey;

      const tiltZ = (Math.random() * 2 - 1) * 0.16; // [-0.16, 0.16]
      const cosTZ = Math.cos(tiltZ);
      const sinTZ = Math.sin(tiltZ);
      const sinPitch = Math.sin(0.34);

      for (let i = 0; i < ringCount; i++) {
        const theta = (i / ringCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
        const rx = Math.cos(theta);
        const rz = Math.sin(theta);
        const y1 = -rz * sinPitch;
        const dx = rx * cosTZ - y1 * sinTZ;
        const dy = rx * sinTZ + y1 * cosTZ;
        const sp = burstSpeed * 1.85 * (0.94 + Math.random() * 0.12);

        initSparkPosition(slot, i, ex, ey, dx * sp, dy * sp, 6);
        slot.drag60[i] = 0.935;
        slot.gravityMul[i] = 1.85;
        slot.maxLife[i] = 2.4 + Math.random() * 0.6; // 2.4–3.0 s
        slot.headSize[i] = 5.2 + Math.random() * 3.0;
        slot.colorGroup[i] = 0;
        slot.isComet[i] = 0;
        slot.isPalmHead[i] = 0;
        slot.subTimer[i] = 0;
      }

      for (let j = 0; j < coreCount; j++) {
        const idx = ringCount + j;
        const yUnit = 1.0 - ((j + 0.5) / coreCount) * 2.0;
        const rR = Math.sqrt(Math.max(0, 1.0 - yUnit * yUnit));
        const theta = GOLDEN_ANGLE * j + (Math.random() - 0.5) * 0.22;
        const nx = Math.cos(theta) * rR;
        const ny = yUnit;
        const sp = burstSpeed * 0.62 * (0.86 + Math.random() * 0.26);

        initSparkPosition(slot, idx, ex, ey, nx * sp, ny * sp, 6);
        slot.drag60[idx] = 0.945;
        slot.gravityMul[idx] = 0.45;
        slot.maxLife[idx] = 2.0 + Math.random() * 0.5; // 2.0–2.5 s
        slot.headSize[idx] = 5.6 + Math.random() * 3.2;
        slot.colorGroup[idx] = 1;
        slot.isComet[idx] = 0;
        slot.isPalmHead[idx] = 0;
        slot.subTimer[idx] = 0;
      }
      return;
    }

    if (shape === 'cluster') {
      // Forma 3: Multi-Etapa con 6–8 cometas + 30 chispas en núcleo (sub-explosiones en pool de 24)
      const cometCount = 6 + Math.floor(Math.random() * 3); // 6–8
      const coreCount = 30;
      slot.activeSparks = cometCount + coreCount;
      slot.g0Key = pal.primaryKey;
      slot.g1Key = pal.secondaryKey;
      slot.g0Cols = pal.g0;
      slot.g1Cols = pal.g1;
      slot.flashKey = pal.primaryKey;

      const angleBase = Math.random() * Math.PI * 2;
      for (let i = 0; i < cometCount; i++) {
        const theta = angleBase + (i / cometCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
        const sp = burstSpeed * 0.82 * (0.88 + Math.random() * 0.24);
        const vx = Math.cos(theta) * sp;
        const vy = Math.sin(theta) * sp - targetRadius * 0.1;

        initSparkPosition(slot, i, ex, ey, vx, vy, 6);
        slot.drag60[i] = 0.965;
        slot.gravityMul[i] = 0.75;
        slot.maxLife[i] = 1.4;
        slot.headSize[i] = 9.0; // Núcleo bokeh brillante
        slot.colorGroup[i] = 0;
        slot.isComet[i] = 1;
        slot.isPalmHead[i] = 0;
        slot.subTimer[i] = 0.45 + (i / cometCount) * 0.16 + Math.random() * 0.06; // [0.45, 0.67] s
        slot.subColorKey[i] = pal.complements[i % pal.complements.length];
      }

      for (let j = 0; j < coreCount; j++) {
        const idx = cometCount + j;
        const yUnit = 1.0 - ((j + 0.5) / coreCount) * 2.0;
        const rR = Math.sqrt(Math.max(0, 1.0 - yUnit * yUnit));
        const theta = GOLDEN_ANGLE * j + (Math.random() - 0.5) * 0.24;
        const sp = burstSpeed * 0.48 * (0.68 + Math.random() * 0.52);

        initSparkPosition(slot, idx, ex, ey, Math.cos(theta) * rR * sp, yUnit * sp, 6);
        slot.drag60[idx] = 0.952;
        slot.gravityMul[idx] = 0.7;
        slot.maxLife[idx] = 1.15 + Math.random() * 0.5;
        slot.headSize[idx] = 4.8 + Math.random() * 2.8;
        slot.colorGroup[idx] = 1;
        slot.isComet[idx] = 0;
        slot.isPalmHead[idx] = 0;
        slot.subTimer[idx] = 0;
      }
      return;
    }

    if (shape === 'doublePeony') {
      // Forma 4: Peonía Imperial de Doble Corona (45 núcleo + 75 corona exterior contrastante)
      const innerCount = 45;
      const outerCount = 75;
      slot.activeSparks = innerCount + outerCount;

      const compKey = pal.complements[Math.floor(Math.random() * pal.complements.length)];
      slot.g0Key = pal.primaryKey;
      slot.g1Key = compKey;
      slot.g0Cols = pal.g0;
      slot.g1Cols = JEWEL_TRAIL_HEX[compKey] || pal.g1;
      slot.flashKey = pal.primaryKey;

      for (let i = 0; i < innerCount; i++) {
        const yUnit = 1.0 - ((i + 0.5) / innerCount) * 2.0;
        const rR = Math.sqrt(Math.max(0, 1.0 - yUnit * yUnit));
        const theta = GOLDEN_ANGLE * i + (Math.random() - 0.5) * 0.22;
        const sp = burstSpeed * 0.56 * (0.84 + Math.random() * 0.28);

        initSparkPosition(slot, i, ex, ey, Math.cos(theta) * rR * sp, yUnit * sp, 6);
        slot.drag60[i] = 0.955;
        slot.gravityMul[i] = 0.85;
        slot.maxLife[i] = 1.85 + Math.random() * 0.55;
        slot.headSize[i] = 5.8 + Math.random() * 3.0;
        slot.colorGroup[i] = 0;
        slot.isComet[i] = 0;
        slot.isPalmHead[i] = 0;
        slot.subTimer[i] = 0;
      }

      for (let j = 0; j < outerCount; j++) {
        const idx = innerCount + j;
        const yUnit = 1.0 - ((j + 0.5) / outerCount) * 2.0;
        const rR = Math.sqrt(Math.max(0, 1.0 - yUnit * yUnit));
        const theta = GOLDEN_ANGLE * j + (Math.random() - 0.5) * 0.22;
        const sp = burstSpeed * 1.04 * (0.86 + Math.random() * 0.24);

        initSparkPosition(slot, idx, ex, ey, Math.cos(theta) * rR * sp, yUnit * sp - targetRadius * 0.08, 6);
        slot.drag60[idx] = 0.958;
        slot.gravityMul[idx] = 0.98;
        slot.maxLife[idx] = 2.35 + Math.random() * 0.65;
        slot.headSize[idx] = 5.4 + Math.random() * 3.4;
        slot.colorGroup[idx] = 1;
        slot.isComet[idx] = 0;
        slot.isPalmHead[idx] = 0;
        slot.subTimer[idx] = 0;
      }
      return;
    }

    // Forma 5: Palmera Imperial con Puntas Joya (16–18 brazos × 5 chispas + 32 estrellas joya)
    const armCount = 16 + Math.floor(Math.random() * 3); // 16–18
    const outerStars = 32;
    slot.activeSparks = Math.min(MAX_SPARKS, armCount * 5 + outerStars);

    const jewelTipKey = pal.primaryKey === 'gold' ? pal.complements[0] : pal.primaryKey;
    slot.g0Key = 'gold';
    slot.g1Key = jewelTipKey;
    slot.g0Cols = ['#FFFDF0', '#FFD56B', '#E07A22'];
    slot.g1Cols = JEWEL_TRAIL_HEX[jewelTipKey] || JEWEL_TRAIL_HEX.ruby;
    slot.flashKey = jewelTipKey;

    let cursor = 0;
    const baseAngle = Math.random() * Math.PI * 2;
    for (let a = 0; a < armCount && cursor + 5 <= slot.activeSparks; a++) {
      const theta = baseAngle + (a / armCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
      const elev = 0.72 + Math.random() * 0.34;
      const dirX = Math.cos(theta) * elev;
      const dirY = Math.sin(theta) * elev - 0.22;
      const armLife = 2.5 + Math.random() * 0.6;

      // 1 cabeza isPalmHead + 4 chispas de cola a 0.78–0.94× velocidad
      const fracs = [1.0, 0.94, 0.88, 0.83, 0.78];
      for (let f = 0; f < 5; f++) {
        const sp = burstSpeed * 1.04 * fracs[f];
        initSparkPosition(slot, cursor, ex, ey, dirX * sp, dirY * sp, 6);
        slot.drag60[cursor] = 0.952;
        slot.gravityMul[cursor] = 1.15;
        slot.maxLife[cursor] = armLife * (1.0 - f * 0.03);
        slot.headSize[cursor] = f === 0 ? 7.6 : 4.8;
        slot.colorGroup[cursor] = 0;
        slot.isComet[cursor] = 0;
        slot.isPalmHead[cursor] = f === 0 ? 1 : 0;
        slot.subTimer[cursor] = 0;
        cursor++;
      }
    }

    for (let sIdx = 0; sIdx < outerStars && cursor < slot.activeSparks; sIdx++) {
      const yUnit = 1.0 - ((sIdx + 0.5) / outerStars) * 2.0;
      const rR = Math.sqrt(Math.max(0, 1.0 - yUnit * yUnit));
      const theta = GOLDEN_ANGLE * sIdx + (Math.random() - 0.5) * 0.2;
      const sp = burstSpeed * 1.08 * (0.86 + Math.random() * 0.22);

      initSparkPosition(slot, cursor, ex, ey, Math.cos(theta) * rR * sp, yUnit * sp, 6);
      slot.drag60[cursor] = 0.956;
      slot.gravityMul[cursor] = 0.95;
      slot.maxLife[cursor] = 2.2 + Math.random() * 0.7;
      slot.headSize[cursor] = 6.0 + Math.random() * 3.0;
      slot.colorGroup[cursor] = 1;
      slot.isComet[cursor] = 0;
      slot.isPalmHead[cursor] = 0;
      slot.subTimer[cursor] = 0;
      cursor++;
    }
    slot.activeSparks = cursor;
  }

  function pickSalvoTarget(prevX, yMinFrac, yMaxFrac) {
    const minX = width * 0.15;
    const maxX = width * 0.85;
    const minY = height * yMinFrac;
    const maxY = horizonY * yMaxFrac;
    const minMoonDist = Math.min(width, height) * 0.2;
    const minPrevDx = width * 0.16;

    for (let attempt = 0; attempt < 12; attempt++) {
      const cx = lerp(minX, maxX, Math.random());
      const cy = lerp(minY, maxY, Math.random());
      if (Math.hypot(cx - moonX, cy - moonY) < minMoonDist) continue;
      if (Math.abs(cx - prevX) < minPrevDx) continue;
      return { x: cx, y: cy };
    }
    return { x: width * 0.32, y: height * 0.26 };
  }

  function startSalvoOpening() {
    clearPendingSalvos();
    // Apertura exacta Escena 4: brocade dorado (0.0 s) + cluster coral/zafiro (0.40 s) + saturn (0.85 s)
    const p1 = pickSalvoTarget(width * 0.7, 0.16, 0.44);
    const p2 = pickSalvoTarget(p1.x, 0.18, 0.5);
    const p3 = pickSalvoTarget(p2.x, 0.15, 0.46);
    lastSalvoX = p3.x;

    pendingSalvos.push(
      { delay: 0.0, x: p1.x, y: p1.y, style: { shape: 'brocade', palette: 'brocadeGold', scaleMul: 1.04 } },
      {
        delay: 0.4,
        x: p2.x,
        y: p2.y,
        style: {
          shape: 'cluster',
          palette: Math.random() < 0.5 ? 'imperialCoral' : 'celestialSapphire',
          scaleMul: 1.0,
        },
      },
      { delay: 0.85, x: p3.x, y: p3.y, style: { shape: 'saturn', palette: 'amethystSakura', scaleMul: 1.0 } }
    );
    autoSalvoTimer = 1.9 + Math.random() * 0.5;
  }

  function scheduleVariedSalvo() {
    // 1 explosión protagonista + 1–2 acentos a distintas alturas y paletas
    const accentCount = Math.random() < 0.5 ? 2 : 1;
    let prevX = lastSalvoX;

    const heroPt = pickSalvoTarget(prevX, 0.14, 0.44);
    prevX = heroPt.x;
    pendingSalvos.push({
      delay: 0.0,
      x: heroPt.x,
      y: heroPt.y,
      style: { shape: pickWeightedShape(), palette: pickNonRepeatingPalette(), scaleMul: 1.04 },
    });

    let accDelay = 0;
    for (let i = 0; i < accentCount; i++) {
      accDelay += 0.28 + Math.random() * 0.26;
      const pt = pickSalvoTarget(prevX, 0.22, 0.56);
      prevX = pt.x;
      pendingSalvos.push({
        delay: accDelay,
        x: pt.x,
        y: pt.y,
        style: {
          shape: pickWeightedShape(),
          palette: pickNonRepeatingPalette(),
          scaleMul: 0.82 + Math.random() * 0.14,
        },
      });
    }
    lastSalvoX = prevX;
  }

  function triggerBonusSalvo() {
    scheduleVariedSalvo();
  }

  function clearPendingSalvos() {
    pendingSalvos.length = 0;
  }

  // Cancelación por elemento (NUNCA bandera global): nuevos lanzamientos funcionan de inmediato
  function fadeActive(duration = 0.6) {
    const dur = Math.max(0.1, duration);
    for (let s = 0; s < MAX_SLOTS; s++) {
      if (slots[s].state !== 0) {
        slots[s].fading = true;
        slots[s].fadeDur = dur;
      }
    }
    for (let b = 0; b < MAX_SUB_SLOTS; b++) {
      if (subSlots[b].active) {
        subSlots[b].fading = true;
        subSlots[b].fadeDur = dur;
      }
    }
  }

  function hasActiveObjects() {
    for (let s = 0; s < MAX_SLOTS; s++) {
      if (slots[s].state !== 0) return true;
    }
    for (let b = 0; b < MAX_SUB_SLOTS; b++) {
      if (subSlots[b].active) return true;
    }
    return false;
  }

  function update(dt, time, wind, autoFireworks) {
    flashPower *= Math.exp(-4.5 * dt);

    for (let i = pendingSalvos.length - 1; i >= 0; i--) {
      pendingSalvos[i].delay -= dt;
      if (pendingSalvos[i].delay <= 0) {
        const item = pendingSalvos[i];
        pendingSalvos.splice(i, 1);
        launch(item.x, item.y, item.style);
      }
    }

    if (autoFireworks && width > 0) {
      autoSalvoTimer -= dt;
      if (autoSalvoTimer <= 0) {
        scheduleVariedSalvo();
        autoSalvoTimer = 1.6 + Math.random() * 0.7; // 1.6–2.3 s
      }
    }

    const windDriftX = wind.state.x * 16;
    let sparkGlowSum = 0;

    // 1. Actualizar slots principales (cohetes + explosiones)
    for (let s = 0; s < MAX_SLOTS; s++) {
      const slot = slots[s];
      if (slot.state === 0) continue;

      slot.age += dt;
      if (slot.fading) {
        slot.fadeAlpha -= dt / slot.fadeDur;
        if (slot.fadeAlpha <= 0.005) {
          slot.state = 0;
          slot.fadeAlpha = 0;
          slot.remainingRatio = 0;
          continue;
        }
      }

      if (slot.state === 1) {
        slot.rocketElapsed += dt;
        const t = clamp(slot.rocketElapsed / slot.rocketDuration, 0, 1);
        // Curva ascendente suave con desaceleración balística + ondulación que se anula en t=0 y t=1
        const easeY = 1.0 - Math.pow(1.0 - t, 1.45);
        const offset = Math.sin(t * Math.PI) * Math.sin(slot.rocketElapsed * slot.spiralFreq) * slot.spiralAmp;
        slot.rocketX = lerp(slot.startX, slot.targetX, t) + offset;
        slot.rocketY = lerp(slot.startY, slot.targetY, easeY);

        // Emitir mini-chispas del cohete cada 0.018 s (cero línea recta láser)
        slot.rocketEmitTimer += dt;
        while (slot.rocketEmitTimer >= ROCKET_EMIT_STEP) {
          slot.rocketEmitTimer -= ROCKET_EMIT_STEP;
          const cIdx = slot.rSparkCursor;
          slot.rSparkCursor = (slot.rSparkCursor + 1) % ROCKET_SPARK_CAP;
          slot.rSparkX[cIdx] = slot.rocketX + (Math.random() - 0.5) * 3;
          slot.rSparkY[cIdx] = slot.rocketY + (Math.random() - 0.5) * 3;
          slot.rSparkVX[cIdx] = (Math.random() - 0.5) * 34;
          slot.rSparkVY[cIdx] = 18 + Math.random() * 26;
          slot.rSparkLife[cIdx] = 0.28;
        }

        for (let k = 0; k < ROCKET_SPARK_CAP; k++) {
          if (slot.rSparkLife[k] <= 0) continue;
          slot.rSparkLife[k] = Math.max(0, slot.rSparkLife[k] - dt);
          slot.rSparkX[k] += slot.rSparkVX[k] * dt;
          slot.rSparkY[k] += slot.rSparkVY[k] * dt;
        }

        if (slot.rocketElapsed >= slot.rocketDuration) {
          detonate(slot);
        }
      } else if (slot.state === 2) {
        slot.flashAge += dt;
        let aliveCount = 0;
        let maxRem = 0;
        const count = slot.activeSparks;

        for (let i = 0; i < count; i++) {
          const nextLife = slot.life[i] + dt;
          slot.life[i] = nextLife;
          const maxL = slot.maxLife[i];
          if (nextLife >= maxL) continue;

          const drag = powDrag(slot.drag60[i], dt);
          slot.vx[i] = slot.vx[i] * drag + windDriftX * dt;
          slot.vy[i] = slot.vy[i] * drag + gravity * slot.gravityMul[i] * dt;
          slot.sx[i] += slot.vx[i] * dt;
          slot.sy[i] += slot.vy[i] * dt;

          // Cometas de Forma 3 (cluster): disparar mini-explosión secundaria si no está en fading
          if (slot.isComet[i] === 1) {
            slot.subTimer[i] -= dt;
            if (slot.subTimer[i] <= 0) {
              slot.isComet[i] = 0;
              slot.life[i] = maxL;
              const cxp = slot.sx[i];
              const cyp = slot.sy[i];
              if (
                !slot.fading &&
                cxp >= 24 &&
                cxp <= width - 24 &&
                cyp >= 24 &&
                cyp <= horizonY - 36
              ) {
                spawnSubBurst(cxp, cyp, slot.burstSpeed, slot.subColorKey[i]);
              }
              continue;
            }
          }

          aliveCount++;
          const rem = 1.0 - nextLife / maxL;
          if (rem > maxRem) maxRem = rem;

          // Acumulador fijo 0.016 s para anillo de 24 muestras
          slot.trailTimer[i] += dt;
          while (slot.trailTimer[i] >= TRAIL_STEP_SEC) {
            slot.trailTimer[i] -= TRAIL_STEP_SEC;
            const nextHead = (slot.trailHead[i] + 1) % TRAIL_CAP;
            slot.trailHead[i] = nextHead;
            const base = i * TRAIL_CAP;
            slot.trailX[base + nextHead] = slot.sx[i];
            slot.trailY[base + nextHead] = slot.sy[i];
            if (slot.trailCount[i] < TRAIL_CAP) slot.trailCount[i]++;
          }
        }

        slot.remainingRatio = maxRem;
        if (maxRem > 0.3) {
          sparkGlowSum += (maxRem - 0.3) * 0.52 * slot.fadeAlpha;
        }
        if (aliveCount === 0) {
          slot.state = 0;
          slot.remainingRatio = 0;
        }
      }
    }

    // 2. Actualizar pool dedicado de 24 sub-explosiones secundarias
    for (let b = 0; b < MAX_SUB_SLOTS; b++) {
      const sb = subSlots[b];
      if (!sb.active) continue;

      sb.age += dt;
      sb.flashAge += dt;
      if (sb.fading) {
        sb.fadeAlpha -= dt / sb.fadeDur;
        if (sb.fadeAlpha <= 0.005) {
          sb.active = false;
          sb.fadeAlpha = 0;
          sb.remainingRatio = 0;
          continue;
        }
      }

      let aliveCount = 0;
      let maxRem = 0;
      const count = sb.activeSparks;

      for (let i = 0; i < count; i++) {
        const nextLife = sb.life[i] + dt;
        sb.life[i] = nextLife;
        const maxL = sb.maxLife[i];
        if (nextLife >= maxL) continue;

        aliveCount++;
        const rem = 1.0 - nextLife / maxL;
        if (rem > maxRem) maxRem = rem;

        const drag = powDrag(sb.drag60[i], dt);
        sb.vx[i] = sb.vx[i] * drag + windDriftX * dt;
        sb.vy[i] = sb.vy[i] * drag + gravity * sb.gravityMul[i] * dt;
        sb.sx[i] += sb.vx[i] * dt;
        sb.sy[i] += sb.vy[i] * dt;

        sb.trailTimer[i] += dt;
        while (sb.trailTimer[i] >= TRAIL_STEP_SEC) {
          sb.trailTimer[i] -= TRAIL_STEP_SEC;
          const nextHead = (sb.trailHead[i] + 1) % SUB_TRAIL_CAP;
          sb.trailHead[i] = nextHead;
          const base = i * SUB_TRAIL_CAP;
          sb.trailX[base + nextHead] = sb.sx[i];
          sb.trailY[base + nextHead] = sb.sy[i];
          if (sb.trailCount[i] < SUB_TRAIL_CAP) sb.trailCount[i]++;
        }
      }

      sb.remainingRatio = maxRem;
      if (maxRem > 0.25) {
        sparkGlowSum += (maxRem - 0.25) * 0.26 * sb.fadeAlpha;
      }
      if (aliveCount === 0) {
        sb.active = false;
        sb.remainingRatio = 0;
      }
    }

    flashPower = clamp(Math.max(flashPower, Math.min(0.65, sparkGlowSum)), 0, 1);
    if (flashPower < 0.002) flashPower = 0;
  }

  function drawBatchedPrimaryBurst(ctx, slot, time, slotAlpha) {
    const count = slot.activeSparks;
    const flashSpr = sprites.flashes[slot.flashKey] || sprites.flashes.gold;

    // Flash suave expandiéndose de 0.45 a 1.6 * burstRadius con decay Math.exp(-5.5 * age)
    const flashDecay = Math.exp(-5.5 * slot.flashAge);
    if (flashDecay > 0.015) {
      const fR = slot.burstRadius * lerp(0.45, 1.6, 1.0 - flashDecay);
      ctx.globalAlpha = clamp(flashDecay * slotAlpha, 0, 1);
      ctx.drawImage(flashSpr, slot.targetX - fR, slot.targetY - fR, fR * 2, fR * 2);
    }

    // Envelope global de la explosión para batched strokes (máx. 6 llamadas stroke() por explosión bicolor)
    const burstEnvelope =
      Math.pow(clamp(slot.remainingRatio, 0, 1), 1.25) *
      (0.2 + 0.8 * smoothstep(0.0, 0.15, slot.age)) *
      slotAlpha;

    if (burstEnvelope > 0.01) {
      const tierWidths = [2.1, 1.2, 0.55];
      const tierAlphas = [0.92, 0.56, 0.28];

      for (let group = 0; group <= 1; group++) {
        const cols = group === 0 ? slot.g0Cols : slot.g1Cols;
        for (let tier = 0; tier <= 2; tier++) {
          let hasSeg = false;
          ctx.beginPath();

          for (let i = 0; i < count; i++) {
            if (slot.colorGroup[i] !== group) continue;
            const life = slot.life[i];
            const maxL = slot.maxLife[i];
            if (life >= maxL) continue;
            const hy = slot.sy[i];
            if (hy >= horizonY) continue;

            const tCount = slot.trailCount[i];
            const head = slot.trailHead[i];
            const base = i * TRAIL_CAP;
            const seg1End = Math.min(tCount, Math.max(2, Math.ceil(tCount * 0.3)));
            const seg2End = Math.min(tCount, Math.max(seg1End, Math.ceil(tCount * 0.65)));

            if (tier === 0) {
              ctx.moveTo(slot.sx[i], hy);
              for (let k = 0; k < seg1End; k++) {
                const idx = (head - k + TRAIL_CAP) % TRAIL_CAP;
                ctx.lineTo(slot.trailX[base + idx], slot.trailY[base + idx]);
              }
              hasSeg = true;
            } else if (tier === 1 && seg2End > seg1End) {
              const prevIdx = (head - (seg1End - 1) + TRAIL_CAP) % TRAIL_CAP;
              ctx.moveTo(slot.trailX[base + prevIdx], slot.trailY[base + prevIdx]);
              for (let k = seg1End; k < seg2End; k++) {
                const idx = (head - k + TRAIL_CAP) % TRAIL_CAP;
                ctx.lineTo(slot.trailX[base + idx], slot.trailY[base + idx]);
              }
              hasSeg = true;
            } else if (tier === 2 && tCount > seg2End) {
              const prevIdx = (head - (seg2End - 1) + TRAIL_CAP) % TRAIL_CAP;
              ctx.moveTo(slot.trailX[base + prevIdx], slot.trailY[base + prevIdx]);
              for (let k = seg2End; k < tCount; k++) {
                const idx = (head - k + TRAIL_CAP) % TRAIL_CAP;
                ctx.lineTo(slot.trailX[base + idx], slot.trailY[base + idx]);
              }
              hasSeg = true;
            }
          }

          if (hasSeg) {
            ctx.strokeStyle = cols[tier];
            ctx.lineWidth = tierWidths[tier];
            ctx.globalAlpha = clamp(burstEnvelope * tierAlphas[tier], 0, 1);
            ctx.stroke();
          }
        }
      }
    }

    // Cabezas bokeh + cometas brillantes + puntas joya de Palmera + chisporroteo (闪星)
    const spr0 = sprites.bokeh[slot.g0Key] || sprites.bokeh.gold;
    const spr1 = sprites.bokeh[slot.g1Key] || sprites.bokeh.gold;

    for (let i = 0; i < count; i++) {
      const life = slot.life[i];
      const maxL = slot.maxLife[i];
      if (life >= maxL) continue;
      const hx = slot.sx[i];
      const hy = slot.sy[i];
      if (hy >= horizonY) continue;

      const horizonFade = 1.0 - smoothstep(horizonY - 24, horizonY, hy);
      const igniteRamp = smoothstep(0.0, 0.15, life);
      const lifeFrac = life / maxL;
      const baseFade = Math.pow(1.0 - lifeFrac, 1.45) * horizonFade * (0.18 + 0.82 * igniteRamp) * slotAlpha;
      if (baseFade <= 0.008) continue;

      let spr = slot.colorGroup[i] === 0 ? spr0 : spr1;
      let sz = slot.headSize[i] * (0.72 + 0.32 * (1.0 - lifeFrac));
      let a = baseFade * 0.85;

      // Cometa de cluster: núcleo bokeh brillante
      if (slot.isComet[i] === 1) {
        sz = slot.headSize[i] * 1.35;
        a = clamp(slotAlpha * horizonFade * 0.96, 0, 1);
      } else if (slot.isPalmHead[i] === 1 && lifeFrac > 0.55) {
        // Palmera Imperial: tras el 55 % de vida, cabeza y chisporroteo viran al color joya secundario
        spr = spr1;
        const palmFlicker = Math.sin(time * 36.0 + slot.crackleSeed[i]) > 0.4 ? 1.55 : 0.95;
        sz *= palmFlicker;
        a = clamp(baseFade * 1.15, 0, 1);
      } else if (lifeFrac > 0.7) {
        // Micro-chisporroteo (闪星) en el último 30 % de vida
        const wave = Math.sin(time * 38.0 + slot.crackleSeed[i]);
        if (wave > 0.55) {
          sz *= 1.48;
          a = clamp(baseFade * 1.15, 0, 1);
        } else {
          a *= 0.45;
        }
      }

      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.drawImage(spr, hx - sz * 0.5, hy - sz * 0.5, sz, sz);
    }
  }

  function drawBatchedSubBurst(ctx, sb, time) {
    const subAlpha = clamp(sb.fadeAlpha, 0, 1);
    if (subAlpha <= 0.005) return;

    const flashSpr = sprites.flashes[sb.colorKey] || sprites.flashes.gold;
    const flashDecay = Math.exp(-6.2 * sb.flashAge);
    if (flashDecay > 0.02) {
      const fR = sb.burstRadius * lerp(0.5, 1.5, 1.0 - flashDecay);
      ctx.globalAlpha = clamp(flashDecay * 0.75 * subAlpha, 0, 1);
      ctx.drawImage(flashSpr, sb.x - fR, sb.y - fR, fR * 2, fR * 2);
    }

    const count = sb.activeSparks;
    const env =
      Math.pow(clamp(sb.remainingRatio, 0, 1), 1.3) *
      (0.22 + 0.78 * smoothstep(0.0, 0.12, sb.age)) *
      subAlpha;

    if (env > 0.01) {
      const widths = [1.65, 1.0, 0.5];
      const alphas = [0.9, 0.55, 0.26];

      for (let tier = 0; tier <= 2; tier++) {
        let hasSeg = false;
        ctx.beginPath();

        for (let i = 0; i < count; i++) {
          const life = sb.life[i];
          if (life >= sb.maxLife[i]) continue;
          const hy = sb.sy[i];
          if (hy >= horizonY) continue;

          const tCount = sb.trailCount[i];
          const head = sb.trailHead[i];
          const base = i * SUB_TRAIL_CAP;
          const s1 = Math.min(tCount, Math.max(2, Math.ceil(tCount * 0.35)));
          const s2 = Math.min(tCount, Math.max(s1, Math.ceil(tCount * 0.7)));

          if (tier === 0) {
            ctx.moveTo(sb.sx[i], hy);
            for (let k = 0; k < s1; k++) {
              const idx = (head - k + SUB_TRAIL_CAP) % SUB_TRAIL_CAP;
              ctx.lineTo(sb.trailX[base + idx], sb.trailY[base + idx]);
            }
            hasSeg = true;
          } else if (tier === 1 && s2 > s1) {
            const pIdx = (head - (s1 - 1) + SUB_TRAIL_CAP) % SUB_TRAIL_CAP;
            ctx.moveTo(sb.trailX[base + pIdx], sb.trailY[base + pIdx]);
            for (let k = s1; k < s2; k++) {
              const idx = (head - k + SUB_TRAIL_CAP) % SUB_TRAIL_CAP;
              ctx.lineTo(sb.trailX[base + idx], sb.trailY[base + idx]);
            }
            hasSeg = true;
          } else if (tier === 2 && tCount > s2) {
            const pIdx = (head - (s2 - 1) + SUB_TRAIL_CAP) % SUB_TRAIL_CAP;
            ctx.moveTo(sb.trailX[base + pIdx], sb.trailY[base + pIdx]);
            for (let k = s2; k < tCount; k++) {
              const idx = (head - k + SUB_TRAIL_CAP) % SUB_TRAIL_CAP;
              ctx.lineTo(sb.trailX[base + idx], sb.trailY[base + idx]);
            }
            hasSeg = true;
          }
        }

        if (hasSeg) {
          ctx.strokeStyle = sb.cols[tier];
          ctx.lineWidth = widths[tier];
          ctx.globalAlpha = clamp(env * alphas[tier], 0, 1);
          ctx.stroke();
        }
      }
    }

    const headSpr = sprites.bokeh[sb.colorKey] || sprites.bokeh.gold;
    for (let i = 0; i < count; i++) {
      const life = sb.life[i];
      const maxL = sb.maxLife[i];
      if (life >= maxL) continue;
      const hx = sb.sx[i];
      const hy = sb.sy[i];
      if (hy >= horizonY) continue;

      const hf = 1.0 - smoothstep(horizonY - 24, horizonY, hy);
      const frac = life / maxL;
      let a = Math.pow(1.0 - frac, 1.45) * hf * (0.2 + 0.8 * smoothstep(0.0, 0.12, life)) * subAlpha * 0.86;
      let sz = sb.headSize[i] * (0.7 + 0.35 * (1.0 - frac));
      if (frac > 0.7 && Math.sin(time * 38.0 + sb.crackleSeed[i]) > 0.55) {
        sz *= 1.45;
        a = clamp(a * 1.25, 0, 1);
      }
      if (a <= 0.008) continue;
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.drawImage(headSpr, hx - sz * 0.5, hy - sz * 0.5, sz, sz);
    }
  }

  function draw(ctx, time) {
    if (width <= 0 || horizonY <= 0) return;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, horizonY);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Cohetes orgánicos/espirales (solo micro-chispas + bokeh, cero línea láser) y explosiones primarias
    for (let s = 0; s < MAX_SLOTS; s++) {
      const slot = slots[s];
      if (slot.state === 0) continue;
      const slotAlpha = clamp(slot.fadeAlpha, 0, 1);
      if (slotAlpha <= 0.005) continue;

      if (slot.state === 1) {
        const sparkSpr = sprites.bokeh.gold;
        const headSpr = sprites.bokeh[slot.g0Key] || sprites.bokeh.gold;

        for (let k = 0; k < ROCKET_SPARK_CAP; k++) {
          const rLife = slot.rSparkLife[k];
          if (rLife <= 0) continue;
          const frac = clamp(rLife / 0.28, 0, 1);
          const sz = 3.2 + frac * 5.2;
          ctx.globalAlpha = frac * frac * 0.82 * slotAlpha;
          ctx.drawImage(sparkSpr, slot.rSparkX[k] - sz * 0.5, slot.rSparkY[k] - sz * 0.5, sz, sz);
        }

        ctx.globalAlpha = 0.94 * slotAlpha;
        ctx.drawImage(headSpr, slot.rocketX - 6.5, slot.rocketY - 6.5, 13, 13);
        continue;
      }

      drawBatchedPrimaryBurst(ctx, slot, time, slotAlpha);
    }

    // 2. Sub-explosiones secundarias del pool dedicado de 24 slots
    for (let b = 0; b < MAX_SUB_SLOTS; b++) {
      if (subSlots[b].active) {
        drawBatchedSubBurst(ctx, subSlots[b], time);
      }
    }

    ctx.restore();
  }

  function getFlashState() {
    return { power: flashPower };
  }

  const activeWaterList = [];

  function getWaterSources(outArray) {
    const waterH = Math.max(24, height - horizonY);
    activeWaterList.length = 0;

    for (let s = 0; s < MAX_SLOTS; s++) {
      const slot = slots[s];
      if (slot.state !== 2) continue;

      const flashPeak = Math.exp(-4.5 * slot.flashAge) * 0.75;
      const sparkSustain = slot.remainingRatio * 0.65;
      const rawInt = Math.max(flashPeak, sparkSustain) * slot.fadeAlpha;
      if (rawInt <= 0.02) continue;

      const src = primaryWaterPool[s];
      src.x = slot.targetX;
      src.y = Math.min(horizonY - 12, slot.targetY + (1.0 - slot.remainingRatio) * slot.burstRadius * 0.42);
      src.radiusX = slot.burstRadius * (0.76 + (1.0 - slot.remainingRatio) * 0.42);
      src.radiusY = clamp(waterH * 0.36, 24, 64);
      src.colorKey = slot.flashKey;
      src.intensity = clamp(rawInt, 0, 0.75);
      activeWaterList.push(src);
    }

    for (let b = 0; b < MAX_SUB_SLOTS; b++) {
      const sb = subSlots[b];
      if (!sb.active) continue;

      const rawInt = Math.max(Math.exp(-5.0 * sb.flashAge) * 0.62, sb.remainingRatio * 0.52) * sb.fadeAlpha;
      if (rawInt <= 0.02) continue;

      const src = subWaterPool[b];
      src.x = sb.x;
      src.y = Math.min(horizonY - 12, sb.y + (1.0 - sb.remainingRatio) * sb.burstRadius * 0.36);
      src.radiusX = sb.burstRadius * 1.1;
      src.radiusY = clamp(waterH * 0.28, 20, 48);
      src.colorKey = sb.colorKey;
      src.intensity = clamp(rawInt, 0, 0.72);
      activeWaterList.push(src);
    }

    if (activeWaterList.length > 6) {
      activeWaterList.sort((a, b) => b.intensity - a.intensity);
    }
    const limit = Math.min(6, activeWaterList.length);
    for (let i = 0; i < limit; i++) {
      outArray.push(activeWaterList[i]);
    }
  }

  return {
    syncViewport,
    launch,
    startSalvoOpening,
    triggerBonusSalvo,
    clearPendingSalvos,
    fadeActive,
    hasActiveObjects,
    update,
    draw,
    getFlashState,
    getWaterSources,
  };
}
