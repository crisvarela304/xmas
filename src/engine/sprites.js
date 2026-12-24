// filepath: /src/engine/sprites.js

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function traceCapsule(ctx, x, y, w, h, r) {
  const cr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function hexToRgbTuple(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function createBokehSprite(coreHex, midHex, outerHex) {
  const size = 64;
  const half = size * 0.5;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d', { alpha: true });

  const rgbMid = hexToRgbTuple(midHex);
  const rgbOuter = hexToRgbTuple(outerHex);

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, coreHex);
  grad.addColorStop(0.28, `rgba(${rgbMid}, 0.86)`);
  grad.addColorStop(0.62, `rgba(${rgbOuter}, 0.24)`);
  grad.addColorStop(1.0, `rgba(${rgbOuter}, 0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function createSoftFlashSprite(coreHex, midHex, outerHex) {
  // Paradas ultra-suaves exactas (cero núcleo blanco duro)
  const size = 256;
  const c = size * 0.5;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d', { alpha: true });

  const rgbCore = hexToRgbTuple(coreHex);
  const rgbMid = hexToRgbTuple(midHex);
  const rgbOuter = hexToRgbTuple(outerHex);

  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, `rgba(${rgbCore}, 0.30)`);
  grad.addColorStop(0.22, `rgba(${rgbMid}, 0.14)`);
  grad.addColorStop(0.55, `rgba(${rgbOuter}, 0.04)`);
  grad.addColorStop(1.0, `rgba(${rgbOuter}, 0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

function createStarburstSprite() {
  const size = 180;
  const c = size * 0.5;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d', { alpha: true });

  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.58);
  core.addColorStop(0.0, 'rgba(255, 253, 245, 0.98)');
  core.addColorStop(0.14, 'rgba(255, 244, 212, 0.78)');
  core.addColorStop(0.36, 'rgba(247, 214, 128, 0.24)');
  core.addColorStop(0.7, 'rgba(247, 214, 128, 0.05)');
  core.addColorStop(1.0, 'rgba(247, 214, 128, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  function drawRay(angle, length, halfW, alpha) {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const grad = ctx.createLinearGradient(-length, 0, length, 0);
    grad.addColorStop(0.0, 'rgba(255, 245, 214, 0)');
    grad.addColorStop(0.35, `rgba(255, 245, 214, ${alpha * 0.34})`);
    grad.addColorStop(0.5, `rgba(255, 253, 246, ${alpha})`);
    grad.addColorStop(0.65, `rgba(255, 245, 214, ${alpha * 0.34})`);
    grad.addColorStop(1.0, 'rgba(255, 245, 214, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.quadraticCurveTo(0, -halfW, length, 0);
    ctx.quadraticCurveTo(0, halfW, -length, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawRay(0, c * 0.96, 2.7, 0.95);
  drawRay(Math.PI * 0.5, c * 0.88, 2.4, 0.92);
  drawRay(Math.PI * 0.25, c * 0.44, 1.5, 0.54);
  drawRay(-Math.PI * 0.25, c * 0.44, 1.5, 0.54);

  return canvas;
}

function createOrnamentSprite(palette) {
  const size = 72;
  const cx = size * 0.5;
  const cy = size * 0.56;
  const r = 24;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d', { alpha: true });

  ctx.strokeStyle = 'rgba(247, 223, 160, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy - r - 6.5, 3.1, 0, Math.PI * 2);
  ctx.stroke();

  const capGrad = ctx.createLinearGradient(cx - 5.5, cy - r - 4, cx + 5.5, cy - r + 2);
  capGrad.addColorStop(0.0, '#b58d3c');
  capGrad.addColorStop(0.45, '#fff5d4');
  capGrad.addColorStop(0.75, '#e8c470');
  capGrad.addColorStop(1.0, '#7c5d20');
  ctx.fillStyle = capGrad;
  traceCapsule(ctx, cx - 5.2, cy - r - 4.2, 10.4, 6.2, 1.8);
  ctx.fill();

  const sphereGrad = ctx.createRadialGradient(
    cx - r * 0.34,
    cy - r * 0.36,
    r * 0.08,
    cx,
    cy,
    r * 1.04
  );
  sphereGrad.addColorStop(0.0, palette.highlight);
  sphereGrad.addColorStop(0.28, palette.bright);
  sphereGrad.addColorStop(0.68, palette.mid);
  sphereGrad.addColorStop(0.92, palette.shadow);
  sphereGrad.addColorStop(1.0, palette.rim);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = sphereGrad;
  ctx.fill();
  ctx.clip();

  ctx.save();
  ctx.translate(cx - r * 0.34, cy - r * 0.35);
  ctx.rotate(-0.62);
  const specGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.42);
  specGrad.addColorStop(0.0, 'rgba(255, 253, 246, 0.92)');
  specGrad.addColorStop(0.55, 'rgba(255, 248, 232, 0.38)');
  specGrad.addColorStop(1.0, 'rgba(255, 248, 232, 0)');
  ctx.fillStyle = specGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.34, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const bounceGrad = ctx.createRadialGradient(
    cx + r * 0.28,
    cy + r * 0.55,
    1,
    cx + r * 0.2,
    cy + r * 0.52,
    r * 0.72
  );
  bounceGrad.addColorStop(0.0, palette.bounce);
  bounceGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bounceGrad;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  ctx.strokeStyle = 'rgba(255, 242, 206, 0.16)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
  return canvas;
}

const JEWEL_STOPS = {
  gold: ['#FFFDF0', '#FFD56B', '#E07A22'],
  amber: ['#FFE5A3', '#F59E2D', '#C45A10'],
  ruby: ['#FFF0F3', '#FF4D6D', '#C9184A'],
  sapphire: ['#F2FAFF', '#6EC6FF', '#2563EB'],
  violet: ['#FDF4FF', '#C77DFF', '#7B2CBF'],
  emerald: ['#ECFFF6', '#38D996', '#0F9D68'],
  peach: ['#FFF5EA', '#FF8A5B', '#E84A7F'],
  sakura: ['#FFF5FA', '#FF9EBB', '#D96890'],
  lunar: ['#FFFFFF', '#DCE8FA', '#A8C4EC'],
};

export function createSpriteAtlas() {
  const bokeh = {};
  const flashes = {};
  const keys = Object.keys(JEWEL_STOPS);

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const [c0, c1, c2] = JEWEL_STOPS[key];
    bokeh[key] = createBokehSprite(c0, c1, c2);
    flashes[key] = createSoftFlashSprite(c0, c1, c2);
  }

  const orbs = {
    gold: createOrnamentSprite({
      highlight: '#FFFBF0',
      bright: '#F7DC94',
      mid: '#C99A42',
      shadow: '#6D4B16',
      rim: '#3D2709',
      bounce: 'rgba(255, 225, 152, 0.42)',
    }),
    ruby: createOrnamentSprite({
      highlight: '#FFD2D5',
      bright: '#D82E3A',
      mid: '#8F121D',
      shadow: '#4A070D',
      rim: '#280307',
      bounce: 'rgba(255, 142, 110, 0.34)',
    }),
    emerald: createOrnamentSprite({
      highlight: '#C8F4DC',
      bright: '#2A7A54',
      mid: '#144931',
      shadow: '#092418',
      rim: '#04120C',
      bounce: 'rgba(170, 236, 198, 0.28)',
    }),
  };

  return {
    bokeh,
    flashes,
    flash: flashes,
    orbs,
    starburst: createStarburstSprite(),
  };
}
