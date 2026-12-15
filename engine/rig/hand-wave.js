import { clamp, radians } from "./math.js";

export const waveDigits = Object.freeze(["thumb", "index", "middle", "ring", "little"]);
function smooth([start, end], time) {
  const t = clamp((time - start) / (end - start), 0, 1);
  return t * t * (3 - 2 * t);
}

export function validateWaveTurns(turns) {
  if (!Array.isArray(turns) || turns.length < 2 || !turns.every((key, i) =>
    Array.isArray(key) && key.length === 2 && key.every(Number.isFinite) &&
    (!i || (key[0] > turns[i - 1][0] && key[1] !== turns[i - 1][1])) &&
    (i < 2 || (key[1] - turns[i - 1][1]) * (turns[i - 1][1] - turns[i - 2][1]) < 0))) {
    throw new Error("请按时间顺序填写交替换向的挥手关键点。");
  }
}

// Time in seconds. Only spreading and gathering get a per-finger offset.
// Hold the first/last swing value outside the sweep for joining lift and return curves.
export function createWaveTiming({ turns, spread, gather, delays }) {
  validateWaveTurns(turns);
  if (![spread, gather].every((range) => Array.isArray(range) && range.length === 2 && range.every(Number.isFinite) && range[1] > range[0]) ||
      spread[1] > turns[0][0] || gather[0] < turns.at(-1)[0] ||
      !waveDigits.every((id) => Number.isFinite(delays?.[id]) &&
        spread[1] + delays[id] <= turns[0][0] && gather[0] - delays[id] >= turns.at(-1)[0])) {
    throw new Error("五指须在主摆动前展开，最后一次换向后再收拢。");
  }
  return (time) => {
    let i = 1;
    while (i < turns.length - 1 && time > turns[i][0]) i++;
    const [t0, a] = turns[i - 1], [t1, b] = turns[i];
    const u = clamp((time - t0) / (t1 - t0), 0, 1);
    const swing = a + (b - a) * (.5 - .5 * Math.cos(Math.PI * u));
    const openness = (delay) => smooth(spread, time - delay) * (1 - smooth(gather, time + delay));
    return { swing, open: openness(0), fingers: Object.fromEntries(waveDigits.map((id) => [id, openness(delays[id])])) };
  };
}

// Source coordinates, +y down and +z towards the viewer. Angles in degrees.
// Upper and lower are spatial lengths. Depth is the upper arm's z component per unit length.
export function projectWaveArm({ shoulder: [x, y], upper, lower, depth, lift, bend, plane, side = 1 }) {
  if (![x, y, upper, lower, depth, lift, bend, plane].every(Number.isFinite) ||
      upper <= 0 || lower <= 0 || Math.abs(depth) > 1 || ![1, -1].includes(side)) {
    throw new Error("请检查肩点、臂长、角度、深度比例和画面方向。");
  }
  const a = radians(lift), b = radians(bend), h = radians(plane);
  const flat = Math.sqrt(1 - depth ** 2);
  const elbow = [x + side * upper * flat * Math.sin(a), y + upper * flat * Math.cos(a), upper * depth];
  const along = Math.cos(b) * flat - Math.sin(b) * Math.sin(h) * depth;
  const across = Math.sin(b) * Math.cos(h);
  const dz = Math.cos(b) * depth + Math.sin(b) * Math.sin(h) * flat;
  const wrist = [
    elbow[0] + side * lower * (Math.sin(a) * along + Math.cos(a) * across),
    elbow[1] + lower * (Math.cos(a) * along - Math.sin(a) * across),
    elbow[2] + lower * dz
  ];
  return { elbow, wrist };
}

// Input is one rest vector in the palm, not a fingertip position. Accumulate
// the results from the registered root, then apply the wrist's in-plane rotation once.
export function projectFingerSegment([x, y], { fan = 0, curl = 0, yaw = 0, pitch = 0 }) {
  if (![x, y, fan, curl, yaw, pitch].every(Number.isFinite)) throw new Error("请检查指节向量和掌指角度。");
  const a = radians(fan), b = radians(curl), h = radians(yaw), p = radians(pitch);
  const u = x * Math.cos(a) - y * Math.sin(a);
  const v = -x * Math.sin(a) - y * Math.cos(a);
  const z = v * Math.sin(b), forward = u * Math.sin(h) + z * Math.cos(h);
  return [u * Math.cos(h) - z * Math.sin(h),
    -v * Math.cos(b) * Math.cos(p) + forward * Math.sin(p),
    v * Math.cos(b) * Math.sin(p) + forward * Math.cos(p)];
}
