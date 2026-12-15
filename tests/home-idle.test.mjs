import { test } from "node:test";
import assert from "node:assert/strict";
import { canStartHomeIdle, createHomeIdlePlan, createProductionPlan, plannedMotionSlots, productionPrompt, productionReviewCurrent, productionStageIssues } from "../shared/domain/production.mjs";
import { createHumanoidDraft } from "../engine/rig/create-draft.js";
import { homeIdleFrames, homeIdleMotion } from "../engine/rig/home-idle.js";
import { inspectRigMotion } from "../engine/rig/inspect.js";
import { compileRigSkeleton } from "../engine/rig/compile.js";
import { createRigOperations } from "../src/application/rig-operations.js";
import { homeIdleFixture, productionArtwork } from "./support/production-fixture.mjs";

const fresh = () => ({ joints: [], parts: [], motions: [], production: createProductionPlan() });
const operations = createRigOperations({});
function humanoid(groups = ["eyes"]) {
  const rig = createHumanoidDraft({ id: "home-idle-test", width: 768, height: 1024 });
  rig.motions[0] = plannedMotionSlots({ production: createHomeIdlePlan(fresh()) })[0];
  rig.joints.push({ id: "hairTip", parent: "head", x: 200, y: 350 });
  const face = rig.parts.find((part) => part.id === "head");
  for (const group of groups) for (const state of ["Open", "Half", "Closed"]) {
    rig.parts.push({ ...face, id: group + state, z: 15 + groups.indexOf(group), attachmentGroup: group,
      image: productionArtwork(), completion: "ready", imageSource: "uploaded" });
  }
  return rig;
}

test("home idle starts from the base portrait, retaining the brief without replacing authored work", () => {
  const doc = fresh();
  doc.production.brief.identity = "莲，浅紫长发";
  doc.production.brief.style = "保留原立绘的发饰";
  assert.equal(canStartHomeIdle(doc), true);
  const home = { ...doc, production: createHomeIdlePlan(doc) };
  assert.deepEqual(doc.production.motions.map((m) => m.id), ["idle", "attack", "death"]);
  assert.deepEqual(home.production.motions.map((m) => m.id), ["idle"]);
  assert.equal(home.production.boards.length, 1);
  assert.ok(home.production.boards[0].reuseBase);
  assert.deepEqual(productionStageIssues(home, "brief"), []);
  const prompt = productionPrompt(home, "motion", "idle");
  for (const term of ["莲", "保留原立绘的发饰", "9.6秒", "双脚", "不换嘴型"]) assert.ok(prompt.includes(term));
  assert.throws(() => createHomeIdlePlan(home));
  for (const changed of [p => p.boards[0].prompt += "修改", p => p.motions[1].duration++, p => p.reviews.brief = {}]) {
    const other = fresh();
    changed(other.production);
    assert.equal(canStartHomeIdle(other), false);
  }
});

test("home idle wraps delayed channels, keeps support feet fixed and compiles real eyelid swaps", () => {
  const rig = humanoid(), next = operations.homeIdleDraft(rig), motion = next.motions[0];
  assert.deepEqual(next.motions.slice(1), rig.motions.slice(1));
  assert.equal(rig.motions[0].origin, "manual-placeholder");
  assert.equal(motion.origin, "procedural-draft");
  assert.deepEqual(motion.poses[0], { ...motion.poses.at(-1), time: 0 });
  assert.ok(motion.poses.every((p) => !p.root.x && !p.root.y && p.feet.left && p.feet.right));
  assert.ok(motion.poses.some((p) => p.angles.hairTip && p.angles.head && p.translations.torso.y < -2));
  assert.deepEqual([...new Set(motion.poses.map((p) => p.attachments.eyes))], ["eyesOpen", "eyesHalf", "eyesClosed"]);
  const { loop, maxFootSlide, finite, issues } = inspectRigMotion(next, "idle", { samples: 193 });
  assert.ok(finite && loop.attachmentsContinuous && maxFootSlide.left < .01 && maxFootSlide.right < .01);
  assert.deepEqual(issues, []);
  const keys = compileRigSkeleton(next).animations.idle.slots.group_eyes.attachment;
  assert.deepEqual(keys.filter((key) => key.name === "eyesClosed").map((key) => Math.round(key.time * 1000)), [2640, 6672]);
  assert.throws(() => homeIdleMotion(next), /尚未制作/);
});

test("one missing or unready eye keeps both eyes unchanged, and unrelated expressions stay intact", () => {
  const rig = humanoid(["eyeLeft", "eyeRight"]);
  const closed = homeIdleMotion(rig).poses.find((p) => p.attachments.eyeLeft === "eyeLeftClosed");
  assert.equal(closed.attachments.eyeRight, "eyeRightClosed");
  rig.parts.find((p) => p.id === "eyeLeftClosed").completion = "needs-inpaint";
  assert.ok(homeIdleMotion(rig).poses.every((p) => !p.attachments));
  const mouthOnly = humanoid(["mouth"]);
  assert.ok(homeIdleMotion(mouthOnly).poses.every((p) => !p.attachments));
});

test("review gates, authored keys and foot ancestry are protected", () => {
  const ready = homeIdleFixture();
  const next = operations.homeIdleDraft(ready);
  assert.ok(productionReviewCurrent(next, "binding"));
  assert.equal(productionReviewCurrent(next, "motion", "idle"), false);
  ready.production.brief.identity += " 已更改";
  assert.throws(() => operations.homeIdleDraft(ready), /确认/);
  const edited = humanoid([]);
  edited.motions[0].poses[1].angles.head = 5;
  assert.throws(() => homeIdleMotion(edited), /尚未制作/);
  const wrong = humanoid([]);
  wrong.joints.find((joint) => joint.id === "leftThigh").parent = "torso";
  assert.throws(() => homeIdleMotion(wrong), /胸腔/);
});

test("blink durations are independent of loop length, with no blink forced into a short loop", () => {
  for (const duration of [.1, 1, 2.4, 4.8, 9.6, 30]) {
    const frames = homeIdleFrames(duration);
    assert.deepEqual(frames[0], { ...frames.at(-1), time: 0 });
    assert.ok(frames.every((f, i) => !i || f.time > frames[i - 1].time));
    if (duration < 2) assert.ok(frames.every((f) => f.eyes === "open"));
    else {
      const start = frames.find((f) => f.eyes === "closed");
      const end = frames.find((f) => f.time > start.time && f.eyes !== "closed");
      assert.ok(Math.abs(end.time - start.time - .083) < 1e-6);
    }
  }
});
