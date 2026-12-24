// filepath: /src/main.js
import './styles.css';
import { createWind } from './engine/wind.js';
import { createSpriteAtlas } from './engine/sprites.js';
import { createBackdrop } from './engine/backdrop.js';
import { createDirector } from './engine/director.js';
import { createSnowLayer } from './scenes/snow.js';
import { createLightCurtains } from './scenes/curtains.js';
import { createVolumetricTree } from './scenes/tree.js';
import { createSakuraScene } from './scenes/sakura.js';
import { createFireworksSystem } from './scenes/fireworks.js';
import { createSleighScene } from './scenes/sleigh.js';

function showCanvasFallback() {
  const fallback = document.getElementById('canvas-fallback');
  const app = document.getElementById('app');
  if (fallback) fallback.hidden = false;
  if (app) app.hidden = true;
}

function initExperience() {
  const appEl = document.getElementById('app');
  const canvas = document.getElementById('stage');
  const greetingEl = document.getElementById('greeting');
  const navEl = document.getElementById('scene-nav');
  const dotButtons = navEl ? Array.from(navEl.querySelectorAll('.scene-dot')) : [];

  if (!appEl || !canvas || typeof canvas.getContext !== 'function') {
    showCanvasFallback();
    return;
  }

  // Contexto principal con respaldo seguro
  const ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
  if (!ctx) {
    showCanvasFallback();
    return;
  }

  const sprites = createSpriteAtlas();
  const wind = createWind();
  const backdrop = createBackdrop(sprites);
  const snow = createSnowLayer(sprites);
  const curtains = createLightCurtains(sprites);
  const sakura = createSakuraScene();
  const fireworks = createFireworksSystem(sprites);
  const sleigh = createSleighScene();

  const tree = createVolumetricTree(sprites, {
    onClimaxFireworks(lx, ly, rx, ry) {
      fireworks.launch(lx, ly, 'willow');
      fireworks.launch(rx, ry, 'willow');
    },
  });

  function syncNavHighlight(highlightedIdx) {
    for (let i = 0; i < dotButtons.length; i++) {
      const active = i === highlightedIdx;
      dotButtons[i].classList.toggle('is-active', active);
      if (active) {
        dotButtons[i].setAttribute('aria-current', 'step');
      } else {
        dotButtons[i].removeAttribute('aria-current');
      }
    }
  }

  const director = createDirector({
    onResetTree() {
      tree.reset();
    },
    onStartTreeDissolve(duration) {
      tree.startDissolve(duration);
    },
    onClearTreeDissolve() {
      tree.clearDissolve();
    },
    isTreeClimaxReached() {
      return tree.isClimaxReached();
    },
    onStartSalvoOpening() {
      fireworks.startSalvoOpening();
    },
    onTriggerBonusSalvo() {
      fireworks.triggerBonusSalvo();
    },
    onClearPendingSalvos() {
      fireworks.clearPendingSalvos();
    },
    onFadeActiveFireworks(duration) {
      fireworks.fadeActive(duration);
    },
    hasActiveFireworks() {
      return fireworks.hasActiveObjects();
    },
    onSleighJumpTo(sceneIdx) {
      sleigh.jumpToScene(sceneIdx);
    },
    onSleighFadeOutAndExit() {
      sleigh.fadeOutAndExit();
    },
    onUiSceneChange(idx) {
      syncNavHighlight(idx);
    },
  });

  // Contrato obligatorio de layout (cero NaN, compatible con tree.js y curtains.js)
  const layout = {
    W: 1,
    H: 1,
    width: 1,
    height: 1,
    dpr: 1,
    isPortrait: false,
    isCompact: false,
    horizonY: 1,
    moonX: 1,
    moonY: 1,
    moonRadius: 18,
    treeTopY: 1,
  };

  let dpr = 1;
  let lastBuiltW = 0;
  let lastBuiltH = 0;
  let lastBuiltDpr = 0;
  let rebuildTimer = 0;

  function measureAppViewport() {
    const rect = appEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    return { w, h, nextDpr };
  }

  function populateLayoutMetrics(w, h, nextDpr) {
    const isPortrait = w < h;
    const horizonY = Math.round(isPortrait ? h * 0.77 : h * 0.79);
    const moonX = Math.round(isPortrait ? w * 0.78 : w * 0.74);
    const moonY = Math.round(h * 0.15);
    const moonRadius = Math.max(15, Math.min(26, Math.min(w, h) * 0.036));
    const treeTopY = horizonY - h * 0.012 - (isPortrait ? h * 0.52 : h * 0.56);

    layout.W = w;
    layout.H = h;
    layout.width = w;
    layout.height = h;
    layout.dpr = nextDpr;
    layout.isPortrait = isPortrait;
    layout.isCompact = w < 768;
    layout.horizonY = horizonY;
    layout.moonX = moonX;
    layout.moonY = moonY;
    layout.moonRadius = moonRadius;
    layout.treeTopY = treeTopY;
  }

  function rebuildHeavyBuffersNow() {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = 0;

    backdrop.rebuildBuffers(layout, dpr);
    const metrics = backdrop.getMetrics();
    sakura.rebuildBuffers(layout, metrics);
    lastBuiltW = layout.W;
    lastBuiltH = layout.H;
    lastBuiltDpr = dpr;
  }

  function syncViewport(forceRebuild = false) {
    const { w, h, nextDpr } = measureAppViewport();
    const sizeChanged = w !== layout.W || h !== layout.H || nextDpr !== dpr;

    if (!sizeChanged && !forceRebuild) return;

    const orientationChanged =
      lastBuiltW > 0 && (w < h) !== (lastBuiltW < lastBuiltH);
    const dprChanged = lastBuiltDpr > 0 && nextDpr !== lastBuiltDpr;
    const bigJump =
      lastBuiltW > 0 &&
      (Math.abs(w - lastBuiltW) > 60 || Math.abs(h - lastBuiltH) > 60);
    const initialBuild = lastBuiltW === 0;
    const mediumDelta =
      Math.abs(w - lastBuiltW) > 12 || Math.abs(h - lastBuiltH) > 40;

    dpr = nextDpr;
    populateLayoutMetrics(w, h, dpr);

    // Nunca asignar canvas.style.width/height desde JS; solo atributos físicos
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // En cambio de orientación o salto > 60 px, limpiar estela del trineo y meteoros
    if (orientationChanged || bigJump) {
      sleigh.clearTrail();
      backdrop.resetMeteors();
    }

    const rebuildImmediately =
      forceRebuild || initialBuild || orientationChanged || dprChanged || bigJump;

    backdrop.syncViewport(layout, dpr, rebuildImmediately);
    const metrics = backdrop.getMetrics();
    sakura.syncViewport(layout, metrics, rebuildImmediately);

    if (rebuildImmediately) {
      window.clearTimeout(rebuildTimer);
      rebuildTimer = 0;
      lastBuiltW = w;
      lastBuiltH = h;
      lastBuiltDpr = dpr;
    } else if (mediumDelta) {
      window.clearTimeout(rebuildTimer);
      rebuildTimer = window.setTimeout(rebuildHeavyBuffersNow, 150);
    }

    // Sincronizar módulos ligeros al instante sin reiniciar escenas ni partículas
    snow.syncViewport(layout, layout.horizonY);
    curtains.syncViewport(layout, layout.horizonY);
    tree.syncViewport(layout, metrics);
    fireworks.syncViewport(layout, metrics);
  }

  syncViewport(true);

  const onViewportEvent = () => {
    syncViewport(false);
  };

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(onViewportEvent);
    ro.observe(appEl);
  }
  window.addEventListener('resize', onViewportEvent);
  document.addEventListener('fullscreenchange', onViewportEvent);
  window.addEventListener('orientationchange', onViewportEvent);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onViewportEvent);
  }

  // Selector discreto de 4 escenas con aislamiento total de eventos
  if (navEl) {
    navEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    navEl.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  }

  for (let i = 0; i < dotButtons.length; i++) {
    const btn = dotButtons[i];
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetIdx = Number(btn.dataset.scene);
      if (Number.isFinite(targetIdx)) {
        director.goToScene(targetIdx);
      }
    });
  }

  // Cámara 100 % bloqueada: disparo manual exclusivo en #stage con guardia canManualFirework()
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!director.canManualFirework()) return;

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = (e.clientX - rect.left) * (layout.W / rect.width);
    const y = (e.clientY - rect.top) * (layout.H / rect.height);

    if (y < layout.horizonY - 24) {
      const tx = Math.max(layout.W * 0.08, Math.min(layout.W * 0.92, x));
      const ty = Math.max(layout.H * 0.1, Math.min(layout.horizonY - 40, y));
      fireworks.launch(tx, ty);
    }
  });

  // Bucle principal independiente de 60Hz/120Hz con autocorrección de viewport
  let rafId = 0;
  let paused = false;
  let lastNow = performance.now();
  let elapsed = 0;
  let lastGreetingStr = '0';

  const waterSources = [];

  function tick(now) {
    if (paused) return;
    rafId = requestAnimationFrame(tick);

    syncViewport(false);

    const rawDt = (now - lastNow) * 0.001;
    lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    elapsed += dt;

    // 1. Actualización física dt-independiente (nunca dentro de draw*)
    const dir = director.update(dt);

    wind.setBoost(dir.windBoost);
    wind.update(dt, elapsed);

    backdrop.update(dt, elapsed, dir);
    sleigh.update(dt, elapsed, dir, layout);
    curtains.update(dt, elapsed, wind, dir.curtainsAlpha);
    tree.update(dt, elapsed, wind, dir.treeAlpha);
    sakura.update(dt, elapsed, wind, dir.sakuraAlpha);
    fireworks.update(dt, elapsed, wind, dir.autoFireworks);
    snow.update(dt, elapsed, wind, dir.snowAlpha);

    // 2. Render 2.5D en el orden estricto de capas
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const flash = fireworks.getFlashState();

    // Capa 1: Cielo + Vía Láctea + 260 estrellas + 3 constelaciones + meteoros + luna
    backdrop.drawSkyAndMoon(ctx, elapsed, dir);

    // Capa 2: Trineo con Viejito Pascuero, 4 renos y Rodolfo (DELANTE de la luna, DETRÁS de montañas/escenas)
    sleigh.draw(ctx, sprites, layout);

    // Capa 3: Cordilleras Ridged Multifractal + bosques de pinos + snowRidgesBuffer
    backdrop.drawMountains(ctx, flash.power);

    // Capa 4: Lago alpino (clip y >= horizonY) + reflejo 1:1 de montañas + reflejos líquidos + velo inferior
    waterSources.length = 0;
    curtains.fillWaterSources(waterSources, dir.curtainsAlpha);
    tree.fillWaterSources(waterSources, dir.treeAlpha);
    fireworks.getWaterSources(waterSources);
    backdrop.drawWater(ctx, waterSources, elapsed);

    // Capa 5: snowBack -> fireworks -> curtains -> tree -> sakura -> snowFront
    snow.drawBack(ctx, sprites, layout, dir.snowAlpha);
    fireworks.draw(ctx, elapsed);
    curtains.draw(ctx, elapsed, wind, dir.curtainsAlpha, dir.phase === 'exiting');
    tree.draw(ctx, elapsed, wind, dir.treeAlpha);
    sakura.draw(ctx, elapsed, wind, dir.sakuraAlpha, dir.petalFlow, flash.power);
    snow.drawFront(ctx, sprites, layout, dir.snowAlpha);

    // Saludo inferior 100 % chino (exclusivo Escena 4)
    if (greetingEl) {
      const nextOp = dir.greetingAlpha < 0.004 ? '0' : dir.greetingAlpha.toFixed(3);
      if (nextOp !== lastGreetingStr) {
        lastGreetingStr = nextOp;
        greetingEl.style.opacity = nextOp;
      }
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      paused = true;
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else {
      paused = false;
      lastNow = performance.now();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    }
  });

  lastNow = performance.now();
  rafId = requestAnimationFrame(tick);
}

initExperience();
