import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AnimationState, AnimationStateData, Physics, Skeleton } from "@esotericsoftware/spine-core";
import { parseBundle } from "../engine/archive/bundle.js";
import { unpackZip } from "../engine/archive/zip.js";
import { validateWaveTurns, waveDigits } from "../engine/rig/hand-wave.js";
import { degrees, turn } from "../engine/rig/math.js";
import { attachmentVertices } from "../engine/spine/geometry.js";
import { parseSkeleton } from "../engine/spine/parse.js";

// Measure final world directions (Spine +y up), not local rotation keys.
function angle(from, to) {
  const x = to.worldX - from.worldX, y = to.worldY - from.worldY;
  if (!(Math.hypot(x, y) > 1e-6)) throw new Error("挥手方向缺少有效长度，请核对骨骼映射。");
  return degrees(Math.atan2(x, y));
}

export function measureTurns(tracks, targets, margin) {
  const reversals = {}, issues = [];
  const first = targets[0] - margin, last = targets.at(-1) + margin;
  for (const [id, values] of Object.entries(tracks)) {
    const frames = reversals[id] = [];
    for (let i = first; i <= last; i++) {
      if ((values[i] - values[i - 1]) * (values[i] - values[i + 1]) > 0) frames.push(i);
    }
    if (frames.length !== targets.length || frames.some((f, i) => f !== targets[i])) issues.push(id + " 换向帧不符");
  }
  let progressDelta = 0;
  for (let j = 1; j < targets.length; j++) {
    const start = targets[j - 1], end = targets[j];
    const span = (a) => a[end] - a[start];
    const progress = (a, i) => (a[i] - a[start]) / span(a);
    const { forearm, palm } = tracks;
    for (const [id, values] of Object.entries(tracks)) {
      if (!(span(values) * span(forearm) > 0)) issues.push(id + " 停滞或逆向，起始帧 " + start);
    }
    if (span(forearm) && span(palm)) {
      for (let i = start; i <= end; i++) {
        progressDelta = Math.max(progressDelta, Math.abs(progress(forearm, i) - progress(palm, i)));
      }
    }
  }
  return { reversals, progressDelta, issues };
}

// Match rows by the original mesh UVs. Atlas rotation and vertex storage order can differ.
function meshReader(skeleton, id, edge) {
  const slot = skeleton.findSlot(id);
  if (!slot) throw new Error("缺少插槽 " + id);
  let original, indices;
  const winding = [];
  return (frame) => {
    const { vertices: v, attachment: mesh } = attachmentVertices(skeleton, slot) ?? {};
    if (!mesh?.triangles?.length || (original && original !== mesh)) throw new Error(id + " 网格缺失或切换，帧 " + frame);
    if (!original && edge !== undefined) {
      const uv = mesh.regionUVs;
      indices = Array.from({ length: uv.length / 2 }, (_, i) => 2 * i)
        .filter((i) => Math.abs(uv[i + 1] - edge) < 1e-6).sort((a, b) => uv[a] - uv[b]);
      if (indices.length < 2) throw new Error(id + " 缺少肘缝边界");
    }
    original = mesh;
    const tri = mesh.triangles;
    for (let k = 0; k < tri.length; k += 3) {
      const a = 2 * tri[k], b = 2 * tri[k + 1], c = 2 * tri[k + 2];
      const area = (v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[c] - v[a]) * (v[b + 1] - v[a + 1]);
      winding[k] ??= Math.sign(area);
      if (!(area * winding[k] > 0)) throw new Error(id + " 三角形翻转或退化，帧 " + frame);
    }
    return indices?.map((i) => [v[i], v[i + 1]]);
  };
}

// Use an independently marked drawing. A loop can close perfectly on the wrong hand.
// Normalize by the relaxed forearm projection only for the same camera and rest pose.
function restReader(sk, bones, { wrist, elbow, points, tolerancePx }) {
  const finitePair = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  const marks = Object.entries(points ?? {});
  if (![wrist, elbow].every(finitePair) || !marks.length || !Number.isFinite(tolerancePx) || tolerancePx < 0 ||
      !marks.every(([id, p]) => finitePair(p) && sk.findBone(id))) throw new Error("请检查原画落点坐标、骨骼映射和容差。");
  const length = Math.hypot(wrist[0] - elbow[0], wrist[1] - elbow[1]);
  const pose = (id) => sk.findBone(id).appliedPose;
  const report = { maxErrorPx: 0, samples: 0, worst: null };
  function read(motion, frame) {
    const w = pose(bones.wrist), e = pose(bones.elbow);
    const scale = length / Math.hypot(w.worldX - e.worldX, w.worldY - e.worldY);
    if (!Number.isFinite(scale) || scale <= 0) throw new Error("落点检查需要有效的前臂投影。");
    report.samples++;
    for (const [id, [x, y]] of marks) {
      const p = pose(id);
      const error = Math.hypot((p.worldX - w.worldX) * scale - (x - wrist[0]),
        (w.worldY - p.worldY) * scale - (y - wrist[1]));
      if (!Number.isFinite(error)) throw new Error("无效手部坐标 " + id);
      if (error > report.maxErrorPx) {
        report.maxErrorPx = error;
        report.worst = { motion, frame, id };
      }
    }
  }
  return { read, report };
}

export function checkHandWave(data, profile) {
  const { motion, fps, turns, bones, thumbSide, marginFrames, sleeves = [], handMeshes = [] } = profile;
  validateWaveTurns(turns);
  const targets = turns.map(([t]) => Math.round(t * fps));
  const clip = data.findAnimation(motion);
  if (!clip) throw new Error("缺少动作 " + motion);
  const end = Math.round(clip.duration * fps);
  if (!Number.isInteger(fps) || fps <= 0 || !Number.isInteger(marginFrames) || marginFrames < 0 ||
      targets[0] <= marginFrames || targets.at(-1) + marginFrames >= end ||
      targets.some((t, i) => i && t <= targets[i - 1])) throw new Error("请检查帧率、换向时间和测量区间。");
  if (!["left", "right"].includes(thumbSide) || !(profile.maxProgressDelta >= 0) ||
      (sleeves.length && (sleeves.length !== 2 || !(profile.maxSeamGap >= 0)))) throw new Error("请确认掌向和检查范围。");
  const sk = new Skeleton(data), state = new AnimationState(new AnimationStateData(data));
  const track = state.setAnimation(0, motion, false);
  const landmarks = ["elbow", "wrist", "palm", ...waveDigits];
  const nodes = landmarks.map((id) => bones?.[id] && sk.findBone(bones[id]));
  if (!nodes.every(Boolean) || new Set(nodes).size !== nodes.length) throw new Error("请分别指定肘、腕、中指根和五个指尖的骨骼。");
  const panels = sleeves.map((id, i) => meshReader(sk, id, 1 - i));
  const hand = handMeshes.map((id) => meshReader(sk, id));
  const rest = profile.restPose && restReader(sk, bones, profile.restPose);
  const tracks = { wristX: [], middleX: [] };
  let seamGap = 0;
  for (let frame = 0; frame <= end; frame++) {
    sk.setupPose();
    track.trackTime = frame === end ? clip.duration : frame / fps;
    state.apply(sk);
    sk.updateWorldTransform(Physics.none);
    if (frame === 0 || frame === end) rest?.read(motion, frame);
    for (const read of hand) read(frame);
    if (panels.length) {
      const [a, b] = panels.map((read) => read(frame));
      if (a.length !== b.length) throw new Error("肘缝两侧顶点数不同。");
      for (const [i, [x, y]] of a.entries()) seamGap = Math.max(seamGap, Math.hypot(x - b[i][0], y - b[i][1]));
    }
    if (frame < targets[0] - marginFrames - 1 || frame > targets.at(-1) + marginFrames + 1) continue;
    const [elbow, wrist, palm, ...tips] = nodes.map((b) => b.appliedPose);
    const record = (id, value) => {
      const values = tracks[id] ??= [], last = values[frame - 1];
      values[frame] = last === undefined ? value : last + turn(value - last);
    };
    record("forearm", angle(elbow, wrist));
    record("palm", angle(wrist, palm));
    waveDigits.forEach((id, i) => record(id, angle(wrist, tips[i])));
    tracks.wristX[frame] = wrist.worldX;
    tracks.middleX[frame] = tips[2].worldX;
    const side = thumbSide === "left" ? -1 : 1;
    if (frame >= targets[0] && frame <= targets.at(-1) &&
        !(side * turn(tracks.thumb[frame] - tracks.palm[frame]) > 0 &&
          side * turn(tracks.little[frame] - tracks.palm[frame]) < 0)) throw new Error("拇指或小指方向错误，帧 " + frame);
  }
  const report = measureTurns(tracks, targets, marginFrames);
  if (rest) {
    const { idle, tolerancePx } = profile.restPose;
    if (idle) {
      const clip = data.findAnimation(idle);
      if (!clip) throw new Error("缺少回接动作 " + idle);
      const ambient = new AnimationState(new AnimationStateData(data));
      const track = ambient.setAnimation(0, idle, false);
      const last = Math.max(1, Math.round(clip.duration * fps));
      for (let i = 0; i <= last; i++) {
        sk.setupPose();
        track.trackTime = i === last ? clip.duration : i / fps;
        ambient.apply(sk);
        sk.updateWorldTransform(Physics.none);
        rest.read(idle, i);
      }
    }
    report.restPose = rest.report;
    if (rest.report.maxErrorPx > tolerancePx) report.issues.push("手型偏离原画落点");
  }
  if (report.progressDelta > profile.maxProgressDelta) report.issues.push("前臂与掌心半程进度差超限");
  if (seamGap > profile.maxSeamGap) report.issues.push("肘缝超限");
  return { samples: end + 1, targets, seamGap: panels.length ? seamGap : null, ...report };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , path, config] = process.argv;
  if (!path || !config) throw new Error("用法 node scripts/check-hand-wave.mjs 工程包.zip 检查配置.json");
  const { data } = parseSkeleton(parseBundle(unpackZip(await readFile(path))));
  const report = checkHandWave(data, JSON.parse(await readFile(config, "utf8")));
  console.log(JSON.stringify(report, null, 2));
  if (report.issues.length) process.exitCode = 1;
}
