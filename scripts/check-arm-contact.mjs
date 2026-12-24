import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Skeleton, AnimationState, AnimationStateData, Physics } from "@esotericsoftware/spine-core";
import { parseBundle } from "../engine/archive/bundle.js";
import { unpackZip } from "../engine/archive/zip.js";
import { parseSkeleton } from "../engine/spine/parse.js";
import { bearing, distance, radians, turn } from "../engine/rig/math.js";

// For front views with a planar upper arm, a cuff centred on the wrist
// and two parallel fingers raising an object. All measurements are projected.
export function checkArmContact(data, profile) {
  const { motion, bones, fps, substeps, designHeight, frames, tiltByFrame, rest, bend, upper, forearm, tolerance } = profile;
  const order = [0, frames.touch, frames.push, frames.top, frames.release, frames.down, frames.end];
  const positive = [data.height, designHeight, upper, forearm, tolerance, profile.downRadius, profile.minFingerSpacing,
    profile.maxFingerAngle, profile.minRise, profile.maxPushSpeed, profile.maxProjectionSpeed];
  if (!positive.every(n => Number.isFinite(n) && n > 0) || ![1, -1].includes(bend) ||
      ![fps, substeps].every(n => Number.isInteger(n) && n > 0) ||
      !order.every((n, i) => Number.isInteger(n) && (!i || n > order[i - 1]))) throw new Error("请检查臂长、阈值和动作分段。");
  const tilts = new Map(tiltByFrame);
  if (!tilts.size || tilts.size !== tiltByFrame.length || !tiltByFrame.every(([f, a]) =>
    Number.isInteger(f) && f >= 0 && f <= frames.end && Number.isFinite(a) && Math.abs(a) < 90)) throw new Error("请检查前探采样帧和角度。");
  const clip = data.findAnimation(motion);
  if (!clip) throw new Error("缺少动作 " + motion);
  const sk = new Skeleton(data), state = new AnimationState(new AnimationStateData(data));
  const track = state.setAnimation(0, motion, false);
  const ids = ["shoulder", "elbow", "wrist", "cuff", "index", "indexTip", "middle", "middleTip", "thumbTip", "target"];
  const nodes = ids.map(id => bones[id] && sk.findBone(bones[id]));
  if (!nodes.every(Boolean) || new Set(nodes).size !== ids.length) throw new Error("请分别指定肩肘腕、袖口、指根、指尖与目标骨骼。");
  const landmarks = ["wrist", "thumbTip", "indexTip", "middleTip"];
  if (!landmarks.every(id => rest[id]?.length === 2 && rest[id].every(Number.isFinite))) throw new Error("请标记垂腕和三个指尖的原画落点。");

  const issues = new Set(), projection = [], scale = designHeight / data.height, rate = fps * substeps;
  const sameDuration = Math.abs(clip.duration - frames.end / fps) <= 1e-5;
  if (!sameDuration) issues.add("动作时长不符");
  let maxGap = 0, maxAngle = 0, minSpacing = Infinity, maxCuffGap = 0, maxProjectionSpeed = 0, restError = 0;
  let previous, startY, highestY, lastY, rise, maxReverse = 0, maxPushSpeed = 0, downGap;
  const samples = frames.end * substeps + 1;
  for (let i = 0; i < samples; i++) {
    const frame = i / substeps;
    sk.setupPose();
    track.trackTime = sameDuration && i === samples - 1 ? clip.duration : Math.min(frame / fps, clip.duration);
    state.apply(sk);
    sk.updateWorldTransform(Physics.none);
    const points = Object.fromEntries(nodes.map(({ appliedPose: p }, j) =>
      [ids[j], { x: p.worldX * scale, y: designHeight - p.worldY * scale }]));
    const { shoulder: s, elbow: e, wrist: w, cuff, target, index, indexTip: u, middle, middleTip: v } = points;
    if (!Object.values(points).every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) throw new Error("无效骨点，帧 " + frame);
    const length = distance(e, w), cross = (e.x - s.x) * (w.y - e.y) - (e.y - s.y) * (w.x - e.x);
    if (cross * bend <= 0) issues.add("屈肘侧改变或退化");
    if (Math.abs(distance(s, e) - upper) > tolerance || length > forearm + tolerance) issues.add("臂长超限");
    if (previous !== undefined) maxProjectionSpeed = Math.max(maxProjectionSpeed, Math.abs(previous - length) * rate);
    previous = length;
    if (tilts.has(frame)) {
      const expected = forearm * Math.cos(radians(tilts.get(frame)));
      projection.push({ frame, expected, length });
      if (Math.abs(length - expected) > tolerance) issues.add("前臂投影偏差，帧 " + frame);
    }
    maxCuffGap = Math.max(maxCuffGap, distance(w, cuff));
    if (frame >= frames.touch && frame <= frames.release) {
      maxGap = Math.max(maxGap, distance({ x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 }, target));
      minSpacing = Math.min(minSpacing, distance(u, v));
      if (!distance(index, u) || !distance(middle, v)) issues.add("指轴退化");
      maxAngle = Math.max(maxAngle, Math.abs(turn(bearing(index, u) - bearing(middle, v))));
    }
    if (frame === frames.push) startY = highestY = lastY = target.y;
    if (frame >= frames.push && frame <= frames.top) {
      highestY = Math.min(highestY, target.y);
      maxReverse = Math.max(maxReverse, target.y - highestY);
      maxPushSpeed = Math.max(maxPushSpeed, Math.abs(lastY - target.y) * rate);
      lastY = target.y;
      rise = startY - target.y;
    }
    if (frame === frames.down) downGap = distance(w, { x: rest.wrist[0], y: rest.wrist[1] });
    if (frame === 0 || (sameDuration && frame === frames.end)) {
      for (const id of landmarks) restError = Math.max(restError, distance(points[id], { x: rest[id][0], y: rest[id][1] }));
    }
  }
  if (maxProjectionSpeed > profile.maxProjectionSpeed) issues.add("前臂投影变化过快");
  if (maxCuffGap > tolerance) issues.add("袖口脱腕");
  if (maxGap > tolerance) issues.add("指尖脱离接触点");
  if (maxAngle > profile.maxFingerAngle || minSpacing < profile.minFingerSpacing) issues.add("两指不平行或相叠");
  if (rise < profile.minRise || maxReverse > tolerance) issues.add("目标上移不足或中途回落");
  if (maxPushSpeed > profile.maxPushSpeed) issues.add("推举过快");
  if (downGap > profile.downRadius) issues.add("落手过迟");
  if (restError > tolerance) issues.add("首尾偏离原画");
  return { samples, projection, maxProjectionSpeed, maxCuffGap, maxGap, maxAngle, minSpacing, rise, maxReverse, maxPushSpeed, downGap, restError, issues: [...issues] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , path, config] = process.argv;
  if (!path || !config) throw new Error("用法 node scripts/check-arm-contact.mjs 工程包.zip 检查配置.json");
  const { data } = parseSkeleton(parseBundle(unpackZip(await readFile(path))));
  const report = checkArmContact(data, JSON.parse(await readFile(config, "utf8")));
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 1;
}
