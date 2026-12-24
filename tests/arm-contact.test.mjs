import test from "node:test";
import assert from "node:assert/strict";
import { SkeletonJson } from "@esotericsoftware/spine-core";
import { createGestureCurve, solveArmReach } from "../engine/rig/arm-contact.js";
import { distance } from "../engine/rig/math.js";
import { checkArmContact } from "../scripts/check-arm-contact.mjs";
import grace from "../scripts/grace-goggles.json" with { type: "json" };

const near = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) < tolerance, a + " ≠ " + b);

test("retiming preserves shared pose landmarks while pressure rises and releases on a separate clock", () => {
  const { touch, push, top, release, down, end } = grace.frames;
  const passage = createGestureCurve([[0, 0], [touch, 1.62], [push, 1.91], [release, 3.98], [down, 5.21], [end, 5.6]]);
  const pressure = createGestureCurve([[push, 0], [114, .55], [top, 1], [154, 1], [release, 0]]);
  near(passage(touch), 1.62);
  near(passage(release), 3.98);
  near(pressure(touch), 0);
  near(pressure(151), 1);
  near(pressure(end), 0);
  for (let i = 0; i < end; i += .25) {
    assert.ok(passage(i) < passage(i + .25));
    assert.ok(pressure(i) >= 0 && pressure(i) <= 1);
    assert.ok(i < top ? pressure(i + .25) >= pressure(i) : pressure(i + .25) <= pressure(i));
  }
  assert.throws(() => createGestureCurve([[0, 0], [0, 1]]), /递增/);
});

test("Grace's forward reach shortens the projected forearm on both passes without changing its spatial length", () => {
  for (const [x, y, upperAngle, forearmAngle, tilt, wristX, wristY] of [
    [563.331, 254.208, 125.138, 169.342, 33.012, 334.661, 395.611],
    [562.598, 260.985, 126.648, 168.462, 32.976, 331.355, 402.543]
  ]) {
    const shoulder = { x, y };
    const { elbow, wrist, projected, depth } = solveArmReach({ ...grace, shoulder, upperAngle, forearmAngle, tilt });
    near(distance(shoulder, elbow), grace.upper);
    near(Math.hypot(distance(elbow, wrist), depth), grace.forearm);
    near(projected, 151.5, .1);
    near(wrist.x, wristX, .01);
    near(wrist.y, wristY, .01);
  }
});

test("a moving target locks to the finger offset on either bend side, including angle wrap and partial contact", () => {
  for (const bend of [-1, 1]) {
    let prior;
    for (let i = 0; i <= 60; i++) {
      const shoulder = { x: i / 8, y: 2 }, target = { x: 90, y: bend * (22 - i / 4) };
      const offset = { x: 12, y: bend * 4 };
      const pose = solveArmReach({ shoulder, upper: 50, forearm: 60, tilt: 23, bend,
        upperAngle: 360 - bend * 22, forearmAngle: bend * 18, contact: { target, offset, weight: Math.min(i / 30, 1) } });
      const { elbow, wrist, depth } = pose;
      near(distance(shoulder, elbow), 50);
      near(Math.hypot(distance(elbow, wrist), depth), 60);
      assert.equal(Math.sign((elbow.x - shoulder.x) * (wrist.y - elbow.y) - (elbow.y - shoulder.y) * (wrist.x - elbow.x)), bend);
      if (prior) assert.ok(Math.abs(pose.upperAngle - prior.upperAngle) < 3);
      if (i >= 30) near(distance(target, { x: wrist.x + offset.x, y: wrist.y + offset.y }), 0);
      prior = pose;
    }
  }
});

test("unreachable contact, edge-on projection and elbow reversal are explicit failures", () => {
  const arm = { shoulder: { x: 0, y: 0 }, upper: 10, forearm: 7, tilt: 0, upperAngle: 10, forearmAngle: 30, bend: 1 };
  for (const x of [0, 3, 17, 18]) {
    assert.throws(() => solveArmReach({ ...arm, contact: { target: { x, y: 0 }, offset: { x: 0, y: 0 } } }), /不可达/);
  }
  assert.throws(() => solveArmReach({ ...arm, tilt: 90 }), /投影/);
  assert.throws(() => solveArmReach({ ...arm, bend: -1 }), /屈肘侧/);
});

// No artwork or external volume is required. Move all the bones together so
// a late jump can have perfect contact and the correct total displacement.
const profile = {
  ...grace, fps: 10, designHeight: 200, upper: 40, forearm: 30, tiltByFrame: [[0, 0], [4, 0]],
  frames: { touch: 1, push: 2, top: 6, release: 7, down: 9, end: 10 },
  rest: { wrist: [50, 130], thumbTip: [55, 135], indexTip: [75, 135], middleTip: [75, 125] },
  maxPushSpeed: 35, downRadius: 1
};
function skeleton({ start = .2, lift = 10, drift = 0, cuff = 0, down = .9, thumb = 5 } = {}) {
  const b = profile.bones;
  return new SkeletonJson(null).readSkeletonData({
    skeleton: { spine: "4.3.23", height: 200 },
    bones: [
      { name: b.shoulder, x: 10, y: 100 }, { name: b.elbow, parent: b.shoulder, x: 40 },
      { name: b.wrist, parent: b.elbow, y: -30 }, { name: b.cuff, parent: b.elbow, x: cuff, y: -30 },
      { name: b.index, parent: b.wrist, y: -5 }, { name: b.indexTip, parent: b.index, x: 25 },
      { name: b.middle, parent: b.wrist, y: 5 }, { name: b.middleTip, parent: b.middle, x: 25 },
      { name: b.thumbTip, parent: b.wrist, x: thumb, y: -5 }, { name: b.target, parent: b.shoulder, x: 65 + drift, y: -30 }
    ],
    animations: { adjust: { bones: { [b.shoulder]: { translate: [
      { time: start }, { time: .6, y: lift }, { time: .7, y: lift }, { time: down }, { time: 1 }
    ] } } } }
  });
}

test("world playback distinguishes slow pressure from a last-frame jump, counter-motion and broken contact", () => {
  const good = checkArmContact(skeleton(), profile);
  assert.deepEqual(good.issues, []);
  assert.equal(good.samples, 41);
  near(good.rise, 10, .001);
  assert.deepEqual(checkArmContact(skeleton({ start: .5 }), profile).issues, ["推举过快"]);
  assert.ok(checkArmContact(skeleton({ lift: 0 }), profile).issues.includes("目标上移不足或中途回落"));
  const broken = checkArmContact(skeleton({ drift: 1, cuff: 3 }), { ...profile, tiltByFrame: [[4, 35]] });
  assert.ok(broken.issues.includes("前臂投影偏差，帧 4"));
  assert.ok(broken.issues.includes("指尖脱离接触点"));
  assert.ok(broken.issues.includes("袖口脱腕"));
});

test("a closed loop can still return too late or repeat the wrong resting hand at both ends", () => {
  assert.deepEqual(checkArmContact(skeleton({ down: .98 }), profile).issues, ["落手过迟"]);
  assert.deepEqual(checkArmContact(skeleton({ thumb: 7 }), profile).issues, ["首尾偏离原画"]);
});
