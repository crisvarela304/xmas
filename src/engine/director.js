// filepath: /src/engine/director.js
import { clamp, easeOutCubic, expDamp } from './math.js';

export const SCENE_DURATIONS = [12.0, 14.0, 12.0, Infinity];

function getEnterDuration(sceneIdx) {
  return sceneIdx === 1 ? 0.4 : 1.0;
}

function getExitDuration(sceneIdx) {
  return sceneIdx === 1 ? 1.8 : 0.9;
}

function isSakuraPair(a, b) {
  return (a === 2 || a === 3) && (b === 2 || b === 3);
}

function isNaturalForwardSleigh(fromScene, toScene) {
  return (fromScene === 0 && toScene === 1) || (fromScene === 1 && toScene === 2);
}

export function createDirector(hooks) {
  let activeScene = 0;
  let pendingScene = null;
  let phase = 'entering'; // 'entering' | 'playing' | 'exiting'
  let phaseTime = 0;
  let sceneElapsed = 0;
  let scene4GreetingTimer = 0;
  let exitStartTreeAlpha = 1.0;
  let lastHighlighted = 0;

  const state = {
    activeScene: 0,
    pendingScene: null,
    phase: 'entering',
    remainingPlayingSec: SCENE_DURATIONS[0],
    curtainsAlpha: 0,
    treeAlpha: 0,
    sakuraAlpha: 0,
    petalFlow: 0,
    moonAlpha: 0.62,
    snowAlpha: 1.0,
    greetingAlpha: 0,
    windBoost: 1.0,
    autoFireworks: false,
  };

  function notifyUiHighlight() {
    const highlighted = pendingScene !== null ? pendingScene : activeScene;
    if (highlighted !== lastHighlighted) {
      lastHighlighted = highlighted;
      if (hooks.onUiSceneChange) hooks.onUiSceneChange(highlighted);
    }
  }

  function getCurrentForegroundAlpha() {
    if (phase === 'playing') return 1.0;
    if (phase === 'entering') {
      return clamp(phaseTime / getEnterDuration(activeScene), 0, 1);
    }
    if (activeScene === 1) {
      return exitStartTreeAlpha;
    }
    return clamp(1.0 - phaseTime / getExitDuration(activeScene), 0, 1);
  }

  function enterPhaseB(nextScene) {
    const prevScene = activeScene;

    if (prevScene === 1 && hooks.onClearTreeDissolve) {
      hooks.onClearTreeDissolve();
    }

    activeScene = nextScene;
    pendingScene = null;
    phase = 'entering';
    phaseTime = 0;
    sceneElapsed = 0;
    scene4GreetingTimer = 0;
    exitStartTreeAlpha = 1.0;

    if (activeScene === 1 && hooks.onResetTree) {
      hooks.onResetTree();
    }

    // Gestión del trineo al entrar en Fase B:
    // Continuación fluida SOLO en 0->1 y 1->2; salida en Escena 4; jumpToScene en cualquier otro salto
    if (activeScene === 3) {
      if (hooks.onSleighFadeOutAndExit) hooks.onSleighFadeOutAndExit();
    } else if (!isNaturalForwardSleigh(prevScene, activeScene)) {
      if (hooks.onSleighJumpTo) hooks.onSleighJumpTo(activeScene);
    }

    notifyUiHighlight();
  }

  function beginExitTo(targetScene, fromEntering) {
    const curAlpha = fromEntering
      ? clamp(phaseTime / getEnterDuration(activeScene), 0, 1)
      : 1.0;

    pendingScene = targetScene;
    phase = 'exiting';
    state.autoFireworks = false;
    scene4GreetingTimer = 0;

    if (hooks.onClearPendingSalvos) {
      hooks.onClearPendingSalvos();
    }

    if (
      (targetScene === 0 || targetScene === 1) &&
      hooks.hasActiveFireworks &&
      hooks.hasActiveFireworks()
    ) {
      if (hooks.onFadeActiveFireworks) hooks.onFadeActiveFireworks(0.6);
    }

    if (targetScene === 3 && hooks.onSleighFadeOutAndExit) {
      hooks.onSleighFadeOutAndExit();
    }

    const exitDur = getExitDuration(activeScene);
    if (activeScene === 1) {
      exitStartTreeAlpha = Math.max(0.05, curAlpha);
      phaseTime = fromEntering ? (1.0 - curAlpha) * exitDur : 0;
      if (hooks.onStartTreeDissolve) {
        hooks.onStartTreeDissolve(exitDur);
      }
    } else {
      phaseTime = fromEntering ? (1.0 - curAlpha) * exitDur : 0;
    }

    notifyUiHighlight();
  }

  function goToScene(rawTarget) {
    const target = clamp(Math.floor(rawTarget), 0, 3);

    // 1. Transición especial Escena 3 <-> Escena 4 (comparten cerezo sin ocultar)
    if (isSakuraPair(activeScene, target)) {
      if (phase === 'playing') {
        if (target === activeScene) {
          if (activeScene === 3) {
            // Re-pulsar punto 4 en Escena 4: salva extra SIN ocultar saludo ni reiniciar scene4GreetingTimer
            if (hooks.onTriggerBonusSalvo) hooks.onTriggerBonusSalvo();
          } else {
            // Re-pulsar punto 3 en Escena 3: reinicia duración y reubica trineo
            sceneElapsed = 0;
            if (hooks.onSleighJumpTo) hooks.onSleighJumpTo(2);
          }
          return;
        }

        const prevScene = activeScene;
        activeScene = target;
        pendingScene = null;
        sceneElapsed = 0;

        if (target === 3) {
          scene4GreetingTimer = 0;
          state.autoFireworks = true;
          if (hooks.onSleighFadeOutAndExit) hooks.onSleighFadeOutAndExit();
          if (hooks.onStartSalvoOpening) hooks.onStartSalvoOpening();
        } else {
          // 3 -> 2: baja saludo suave, cancela salvas pendientes y reubica el trineo en Escena 3
          scene4GreetingTimer = 0;
          state.autoFireworks = false;
          if (hooks.onClearPendingSalvos) hooks.onClearPendingSalvos();
          if (prevScene === 3 && hooks.onSleighJumpTo) hooks.onSleighJumpTo(2);
        }
        notifyUiHighlight();
        return;
      }

      if (phase === 'entering') {
        const prevScene = activeScene;
        activeScene = target;
        pendingScene = null;
        scene4GreetingTimer = 0;
        if (target === 3) {
          if (hooks.onSleighFadeOutAndExit) hooks.onSleighFadeOutAndExit();
        } else {
          if (hooks.onClearPendingSalvos) hooks.onClearPendingSalvos();
          if (prevScene === 3 && hooks.onSleighJumpTo) hooks.onSleighJumpTo(2);
        }
        notifyUiHighlight();
        return;
      }

      // phase === 'exiting' saliendo de 2 o 3 hacia 2 o 3: cancela salida sin parpadeo
      const prevScene = activeScene;
      const curAlpha = clamp(1.0 - phaseTime / getExitDuration(activeScene), 0, 1);
      activeScene = target;
      pendingScene = null;
      phase = 'entering';
      phaseTime = curAlpha * getEnterDuration(target);
      scene4GreetingTimer = 0;
      if (target === 3) {
        if (hooks.onSleighFadeOutAndExit) hooks.onSleighFadeOutAndExit();
      } else {
        if (hooks.onClearPendingSalvos) hooks.onClearPendingSalvos();
        if (prevScene === 3 && hooks.onSleighJumpTo) hooks.onSleighJumpTo(2);
      }
      notifyUiHighlight();
      return;
    }

    // 2. Pulsa el punto de la misma escena (0 o 1)
    if (target === activeScene) {
      if (phase === 'playing') {
        sceneElapsed = 0;
        if (activeScene === 1) {
          phase = 'entering';
          phaseTime = 0;
          if (hooks.onResetTree) hooks.onResetTree();
        }
        if (hooks.onSleighJumpTo) hooks.onSleighJumpTo(activeScene);
        notifyUiHighlight();
        return;
      }

      if (phase === 'entering') {
        pendingScene = null;
        notifyUiHighlight();
        return;
      }

      // phase === 'exiting'
      if (activeScene !== 1) {
        const curAlpha = clamp(1.0 - phaseTime / getExitDuration(activeScene), 0, 1);
        pendingScene = null;
        phase = 'entering';
        phaseTime = curAlpha * getEnterDuration(activeScene);
      } else {
        // Árbol disolviéndose: deja terminar disolución y re-entra con tree.reset() y jumpToScene(1)
        pendingScene = 1;
      }
      notifyUiHighlight();
      return;
    }

    // 3. Transición entre escenas incompatibles (2 fases estrictas sin crossfade)
    if (phase === 'playing') {
      beginExitTo(target, false);
    } else if (phase === 'entering') {
      beginExitTo(target, true);
    } else {
      pendingScene = target;
      if ((target === 0 || target === 1) && hooks.hasActiveFireworks && hooks.hasActiveFireworks()) {
        if (hooks.onFadeActiveFireworks) hooks.onFadeActiveFireworks(0.6);
      }
      if (target === 3 && hooks.onSleighFadeOutAndExit) {
        hooks.onSleighFadeOutAndExit();
      }
      notifyUiHighlight();
    }
  }

  function update(dt) {
    if (phase === 'entering') {
      const enterDur = getEnterDuration(activeScene);
      phaseTime += dt;
      if (phaseTime >= enterDur) {
        phase = 'playing';
        phaseTime = 0;
        sceneElapsed = 0;
        if (activeScene === 3) {
          scene4GreetingTimer = 0;
          state.autoFireworks = true;
          if (hooks.onSleighFadeOutAndExit) hooks.onSleighFadeOutAndExit();
          if (hooks.onStartSalvoOpening) hooks.onStartSalvoOpening();
        }
      }
    } else if (phase === 'playing') {
      sceneElapsed += dt;
      if (activeScene === 3) {
        scene4GreetingTimer += dt;
      }
      if (activeScene < 3 && sceneElapsed >= SCENE_DURATIONS[activeScene]) {
        goToScene(activeScene + 1);
      }
    } else if (phase === 'exiting') {
      const exitDur = getExitDuration(activeScene);
      phaseTime += dt;
      if (phaseTime >= exitDur) {
        const nextTarget = pendingScene !== null ? pendingScene : (activeScene + 1) % 4;
        enterPhaseB(nextTarget);
      }
    }

    const rawFg = getCurrentForegroundAlpha();
    const fgAlpha = phase === 'entering' ? easeOutCubic(rawFg) : rawFg;

    state.activeScene = activeScene;
    state.pendingScene = pendingScene;
    state.phase = phase;
    state.remainingPlayingSec =
      activeScene < 3 ? Math.max(0, SCENE_DURATIONS[activeScene] - sceneElapsed) : 0;
    state.curtainsAlpha = activeScene === 0 ? fgAlpha : 0;
    state.treeAlpha = activeScene === 1 ? fgAlpha : 0;
    state.sakuraAlpha = activeScene === 2 || activeScene === 3 ? fgAlpha : 0;
    state.autoFireworks = phase === 'playing' && activeScene === 3;

    const targetSceneForAtmos =
      phase === 'exiting' && pendingScene !== null ? pendingScene : activeScene;

    let targetSnow = 0.18;
    let targetMoon = 1.0;
    let targetWind = 1.0;
    let targetPetalFlow = 0.0;

    if (targetSceneForAtmos === 0) {
      targetSnow = 1.0;
      targetMoon = 0.62;
      targetWind = 1.0;
    } else if (targetSceneForAtmos === 1) {
      targetSnow = 0.75;
      targetMoon = 0.68;
      targetWind = 0.95;
    } else if (targetSceneForAtmos === 2) {
      targetSnow = 0.08;
      targetMoon = 1.0;
      targetWind = 1.38;
      targetPetalFlow = 1.0;
    } else {
      targetSnow = 0.08;
      targetMoon = 1.0;
      targetWind = 1.08;
      targetPetalFlow = 0.76;
    }

    state.snowAlpha = expDamp(state.snowAlpha, targetSnow, 2.4, dt);
    state.moonAlpha = expDamp(state.moonAlpha, targetMoon, 2.2, dt);
    state.windBoost = expDamp(state.windBoost, targetWind, 2.0, dt);
    state.petalFlow =
      activeScene === 2 || activeScene === 3
        ? expDamp(state.petalFlow, targetPetalFlow, 2.2, dt)
        : 0;

    // Saludo 100 % exclusivo de Escena 4 'playing' tras 1.1 s (jamás en Escena 2)
    if (phase === 'exiting') {
      state.greetingAlpha = Math.max(0, state.greetingAlpha - dt / 0.45);
    } else if (activeScene === 3 && phase === 'playing' && scene4GreetingTimer > 1.1) {
      // Sube suavemente 0 -> 1 en ~1.4 s
      state.greetingAlpha = expDamp(state.greetingAlpha, 1.0, 2.5, dt);
    } else {
      state.greetingAlpha = expDamp(state.greetingAlpha, 0.0, 3.4, dt);
    }

    if (state.greetingAlpha < 0.002) state.greetingAlpha = 0;
    return state;
  }

  function canManualFirework() {
    if (phase !== 'playing') return false;
    if (activeScene === 3 || activeScene === 2) return true;
    if (activeScene === 1 && hooks.isTreeClimaxReached && hooks.isTreeClimaxReached()) {
      return true;
    }
    return false;
  }

  return {
    update,
    goToScene,
    canManualFirework,
    getActiveScene: () => activeScene,
    getHighlightedScene: () => (pendingScene !== null ? pendingScene : activeScene),
  };
}
