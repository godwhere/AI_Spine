import assert from "node:assert/strict";
import test from "node:test";
import { MeshAttachment, SkeletonJson, Skin, SlotData } from "@esotericsoftware/spine-core";
import { createWaveTiming, projectFingerSegment, projectWaveArm, waveDigits } from "../engine/rig/hand-wave.js";
import { checkHandWave, measureTurns } from "../scripts/check-hand-wave.mjs";
import profile from "../scripts/rose-wave.json" with { type: "json" };

const sample = createWaveTiming(profile);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + " ≠ " + y);

test("the five fingers spread in order and gather in reverse, with no lag during either sweep", () => {
  for (const time of [.7, 3.55]) {
    const open = waveDigits.map((id) => sample(time).fingers[id]);
    assert.ok(open.every((v, i) => v > 0 && v < 1 && (!i || open[i - 1] > v)));
  }
  for (const [t, value] of profile.turns) near(sample(t).swing, value);
  for (let i = 84; i <= 180; i++) {
    assert.ok(Object.values(sample(i / 60).fingers).every((v) => v === 1));
  }
  near(sample(1.6).swing, 0);
  near(sample(1.8 - .00001).swing, 1);
  near(sample(1.8 + .00001).swing, 1);
  assert.throws(() => createWaveTiming({ ...profile, gather: [3, 4] }), /收拢/);
  assert.throws(() => createWaveTiming({ ...profile, turns: [[1.4, -1], [1.8, 0], [2.2, 1]] }), /换向/);
});

test("foreshortening preserves arm length, elbow flexion and finger length on both sides", () => {
  for (const side of [1, -1]) {
    const params = { shoulder: [0, 0], upper: 201, lower: 222, lift: 28, bend: 119, plane: 46, depth: .45, side };
    const { elbow, wrist } = projectWaveArm(params);
    const forearm = wrist.map((x, i) => x - elbow[i]);
    near(Math.hypot(...elbow), params.upper);
    near(Math.hypot(...forearm), params.lower);
    const dot = elbow.reduce((sum, x, i) => sum + x * forearm[i], 0);
    near(dot / (params.upper * params.lower), Math.cos(params.bend * Math.PI / 180));
    assert.ok(elbow[0] * side > 0 && Math.hypot(forearm[0], forearm[1]) < params.lower);
  }
  const segment = projectFingerSegment([3, -4], { fan: 13, curl: 30, yaw: 52, pitch: 27 });
  near(Math.hypot(...segment), 5);
  near(projectFingerSegment([0, -5], { fan: 0, curl: 90, yaw: 0, pitch: 0 })[2], 5);
});

test("matching reversal frames alone cannot hide an opposite swing or mid-sweep drift", () => {
  const forearm = [1, 0, 1, 2, 3, 4, 3, 2, 1, 0, 1];
  const palm = [1, 0, 1, 2, 6, 8, 7, 5, 3, 0, 1];
  const report = measureTurns({ forearm, palm, little: forearm.map((x) => -x) }, [1, 5, 9], 0);
  assert.deepEqual(report.reversals.palm, report.reversals.forearm);
  near(report.progressDelta, .25);
  assert.match(report.issues[0], /little.*逆向/);
});

// Exercise the real Spine world transform without including any character artwork.
function skeleton(lag = 0) {
  const b = profile.bones;
  const keys = (amount, delay) => [{ time: 0, value: 0 },
    ...profile.turns.map(([t, v]) => ({ time: t + delay, value: amount * v })),
    { time: 4.8, value: 0 }];
  return new SkeletonJson(null).readSkeletonData({
    skeleton: { spine: "4.3.23" },
    bones: [{ name: b.elbow }, { name: b.wrist, parent: b.elbow, y: 100 },
      { name: b.palm, parent: b.wrist, y: 15 },
      ...waveDigits.map((id, i) => ({ name: b[id], parent: b.wrist, x: (i - 2) * 6, y: 30 }))],
    animations: { wave: { bones: {
      [b.elbow]: { rotate: keys(-8, 0) },
      [b.wrist]: { rotate: keys(-12, lag) }
    } } }
  });
}

test("the exported skeleton check reads all five tips and catches delayed wrists and wrong hands", () => {
  const config = { ...profile, sleeves: [], handMeshes: [], restPose: null };
  const ok = checkHandWave(skeleton(), config);
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.seamGap, null);
  for (const id of waveDigits) assert.deepEqual(ok.reversals[id], [84, 108, 132, 156, 180]);
  const late = checkHandWave(skeleton(4 / 60), config);
  assert.deepEqual(late.reversals.forearm, ok.targets);
  assert.notDeepEqual(late.reversals.palm, ok.targets);
  assert.ok(late.issues.some((issue) => issue.includes("little")));
  assert.throws(() => checkHandWave(skeleton(), { ...config, thumbSide: "right" }), /拇指/);
  assert.throws(() => checkHandWave(skeleton(), profile), /缺少插槽/);
});

test("a synchronized wave can still start and end in the wrong pose, including on idle", () => {
  const rig = skeleton();
  const restPose = { wrist: [0, 0], elbow: [0, 200], points: { [profile.bones.thumb]: [-24, -60] }, tolerancePx: .01 };
  const config = { ...profile, sleeves: [], handMeshes: [], restPose };
  const ok = checkHandWave(rig, config);
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.restPose.samples, 2);
  const idle = skeleton().animations[0];
  idle.name = "idle";
  rig.animations.push(idle);
  restPose.idle = "idle";
  const drift = checkHandWave(rig, config);
  assert.deepEqual(drift.issues, ["手型偏离原画落点"]);
  assert.equal(drift.restPose.worst.motion, "idle");
  restPose.points[profile.bones.thumb] = [24, -60];
  delete restPose.idle;
  assert.ok(Math.abs(checkHandWave(rig, config).restPose.maxErrorPx - 48) < 1e-4);
});

test("the two sleeve rows must coincide after export, even with different vertex storage order", () => {
  const data = skeleton(), skin = new Skin("default");
  data.skins.push(skin);
  data.defaultSkin = skin;
  const panels = profile.sleeves.map((name, i) => {
    const slot = new SlotData(i, name, data.bones[0]);
    slot.attachmentName = name;
    data.slots.push(slot);
    const mesh = new MeshAttachment(name, null);
    mesh.worldVerticesLength = 8;
    mesh.regionUVs = [0, 0, 1, 0, 1, 1, 0, 1];
    mesh.triangles = [0, 1, 2, 2, 3, 0];
    mesh.vertices = [-1, 1 - i, 1, 1 - i, 1, -i, -1, -i];
    skin.setAttachment(i, name, mesh);
    return mesh;
  });
  const config = { ...profile, handMeshes: [], restPose: null };
  assert.equal(checkHandWave(data, config).seamGap, 0);
  panels[1].vertices[1] += .25;
  const gap = checkHandWave(data, config);
  assert.ok(gap.seamGap > .24);
  assert.deepEqual(gap.issues, ["肘缝超限"]);
  panels[1].vertices[1] = -1;
  assert.throws(() => checkHandWave(data, config), /三角形/);
});
