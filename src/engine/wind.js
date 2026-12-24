// filepath: /src/engine/wind.js
import { expDamp } from './math.js';

export function createWind() {
  const state = {
    x: 0,
    y: 0,
    gust: 0,
    boost: 1.0,
    targetBoost: 1.0,
    time: 0,
  };

  function setBoost(multiplier) {
    state.targetBoost = multiplier;
  }

  function update(dt, elapsed) {
    state.time = elapsed;
    state.boost = expDamp(state.boost, state.targetBoost, 2.2, dt);

    const w1 = Math.sin(elapsed * 0.44 + 0.55);
    const w2 = Math.sin(elapsed * 0.96 + 2.05) * 0.52;
    const w3 = Math.sin(elapsed * 1.71 - 0.85) * 0.24;
    const envelope = 0.56 + 0.44 * Math.sin(elapsed * 0.24 - 0.4);
    const gustPulse = Math.pow(0.5 + 0.5 * Math.sin(elapsed * 0.36 + 1.4), 2.0);

    const energy = (0.62 + 0.38 * envelope + 0.44 * gustPulse) * state.boost;
    state.gust = Math.min(1.5, energy * 0.78);
    state.x = (0.44 + 0.52 * w1 + 0.28 * w2 + 0.14 * w3) * energy;
    state.y = (Math.sin(elapsed * 0.6 + 0.35) * 0.15 + Math.cos(elapsed * 1.15) * 0.08) * state.boost;
  }

  function sample(px, py, out) {
    const t = state.time;
    const phase = px * 0.0046 + py * 0.0032;
    const localWave = Math.sin(t * 1.18 - phase) * 0.34;
    const flutter = Math.cos(t * 2.1 - phase * 1.5) * 0.12;
    out.x = state.x + (localWave + flutter) * state.boost;
    out.y = state.y + Math.sin(t * 0.88 + phase) * 0.14 * state.boost;
    return out;
  }

  return {
    state,
    setBoost,
    update,
    sample,
  };
}
