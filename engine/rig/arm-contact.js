import { bearing, clamp, degrees, distance, radians, rotate, turn } from "./math.js";

// One curve maps playback seconds to the guide poses. Pressure on the prop
// gets its own curve in playback seconds. Stop at a reversal or a plateau.
export function createGestureCurve(keys) {
  if (!Array.isArray(keys) || keys.length < 2 || !keys.every((key, i) =>
    Array.isArray(key) && key.length === 2 && key.every(Number.isFinite) &&
    (!i || key[0] > keys[i - 1][0]))) throw new Error("动作曲线至少需要两个时间递增的关键点。");
  const slope = (i) => (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
  const points = keys.map(([time, value], i) => {
    const left = i ? slope(i - 1) : 0, right = i + 1 < keys.length ? slope(i) : 0;
    return [time, value, left * right > 0 ? 2 * left * right / (left + right) : 0];
  });
  return (time) => {
    if (!Number.isFinite(time)) throw new Error("请检查动作采样时间。");
    const i = points.findLastIndex(([t]) => t <= time);
    if (i < 0) return points[0][1];
    if (i === points.length - 1) return points[i][1];
    const [a, x, u] = points[i], [b, y, v] = points[i + 1];
    const t = (time - a) / (b - a);
    return x + (y - x) * t * t * (3 - 2 * t) + (b - a) * t * (1 - t) * (u * (1 - t) - v * t);
  };
}

// Source canvas, +y down, +z toward camera. In-plane bearings are degrees
// from +x. The upper arm stays in-plane. Bend is the reference cross sign.
// contact.offset is the rotated wrist-to-contact vector in canvas space.
export function solveArmReach({ shoulder, upper, forearm, tilt, upperAngle, forearmAngle, bend, contact }) {
  const weight = contact ? contact.weight ?? 1 : 0;
  if (![shoulder?.x, shoulder?.y, upper, forearm, tilt, upperAngle, forearmAngle, weight].every(Number.isFinite) ||
      upper <= 0 || forearm <= 0 || Math.abs(tilt) >= 90 || ![1, -1].includes(bend) || weight < 0 || weight > 1) {
    throw new Error("请检查肩点、臂长、投影角度、屈肘方向和接触权重。");
  }
  const projected = forearm * Math.cos(radians(tilt)), depth = forearm * Math.sin(radians(tilt));
  let flex = turn(forearmAngle - upperAngle);
  if (flex * bend < 0 || Math.abs(flex) === 180) throw new Error("引导姿势越过了选定的屈肘侧。");
  if (weight > 0) {
    const { target, offset } = contact;
    if (![target?.x, target?.y, offset?.x, offset?.y].every(Number.isFinite)) throw new Error("缺少接触点或腕到指腹的偏移。");
    const goal = { x: target.x - offset.x, y: target.y - offset.y };
    const reach = distance(shoulder, goal);
    if (reach <= Math.abs(upper - projected) || reach >= upper + projected) {
      throw new Error("腕点不可达或两圆相切，请调整肩位、前探角或接触点。");
    }
    const cos = (reach ** 2 - upper ** 2 - projected ** 2) / (2 * upper * projected);
    const hinge = bend * Math.acos(clamp(cos, -1, 1));
    const aim = bearing(shoulder, goal) - degrees(Math.atan2(projected * Math.sin(hinge), upper + projected * Math.cos(hinge)));
    // Blend angles, then reconstruct both segments. Blending elbow positions
    // directly would shorten the upper arm on entry and release.
    upperAngle += weight * turn(aim - upperAngle);
    flex += weight * (degrees(hinge) - flex);
  }
  forearmAngle = upperAngle + flex;
  const u = rotate(upper, 0, upperAngle), f = rotate(projected, 0, forearmAngle);
  const elbow = { x: shoulder.x + u.x, y: shoulder.y + u.y };
  const wrist = { x: elbow.x + f.x, y: elbow.y + f.y };
  return { elbow, wrist, upperAngle, forearmAngle, projected, depth };
}
