import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { zipSync, strToU8 } from "fflate";
import { checkIdleTransition } from "../scripts/check-idle-transition.mjs";

const profile = {
  idle: "idle", action: "reach", idleFrames: 4, actionFrames: 4, fps: 4, designHeight: 100,
  shared: ["shoulder"], retained: ["glove"], anchors: ["wrist"], tolerance: .005, retainedTolerance: .05
};

// Tiny real archives keep tests independent of local deliveries and the running workbench.
function rig({ action = false, lift = 1, hand = 0, wrist = 0, end = 0, repaint = false, fade = false, blink = false } = {}) {
  const canvas = createCanvas(8, 4), ctx = canvas.getContext("2d");
  const arm = action ? "fingers" : "glove";
  ctx.fillStyle = repaint ? "#fed" : "#ecf";
  ctx.fillRect(0, 0, 4, 4);
  if (fade) {
    const mask = ctx.createLinearGradient(0, 2, 0, 4);
    mask.addColorStop(0, "white");
    mask.addColorStop(1, "transparent");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, 4, 4);
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.fillStyle = action ? "#525" : "#325";
  ctx.fillRect(4, 0, 4, 4);
  const slots = ["shoulder", arm].map(name => ({ name, attachment: name, bone: name }));
  const attachments = Object.fromEntries(slots.map(({ name }) => [name, { [name]: { width: 4, height: 4 } }]));
  const data = {
    skeleton: { spine: "4.3.23", width: 100, height: 100 },
    bones: [{ name: "root" }, { name: "shoulder", parent: "root" },
      { name: "wrist", parent: "root", x: wrist }, { name: arm, parent: "wrist", x: hand }],
    slots, skins: [{ name: "default", attachments }],
    animations: {
      idle: {
        bones: { shoulder: { translate: [{}, { time: .5, y: lift }, { time: 1 }] } },
        slots: blink ? { shoulder: { attachment: [{ name: "shoulder" }, { time: .5, name: null }, { time: 1, name: "shoulder" }] } } : {}
      },
      reach: { bones: { wrist: { translate: [{}, { time: .5, x: 8 }, { time: 1, x: end }] } } }
    }
  };
  const atlas = "rig.png\nsize:8,4\nshoulder\nbounds:0,0,4,4\n" + arm + "\nbounds:4,0,4,4\n";
  return zipSync({
    "rig.json": strToU8(JSON.stringify(data)), "rig.atlas": strToU8(atlas), "rig.png": canvas.toBuffer("image/png"),
    ".ai-spine/original/rig.atlas": strToU8(atlas)
  });
}

const second = rig({ action: true }), first = rig();
test("distinct hand rigs join at the wrist while the idle retains its original glove", async () => {
  const result = await checkIdleTransition(profile, first, second, first);
  assert.equal(result.samples, 5);
  assert.equal(result.regions, 2);
  assert.deepEqual(result.max, { shared: 0, retained: 0, loop: 0, join: 0, anchors: 0 });
  await assert.rejects(checkIdleTransition(profile, first, second), /原待机/);
  await assert.rejects(checkIdleTransition(profile, rig({ hand: .1 }), second, first), /retained.*glove/);
});

test("matching endpoints cannot hide shoulder drift, changed artwork or a missing attachment mid-loop", async () => {
  await assert.rejects(checkIdleTransition(profile, rig({ lift: 2 }), second, first), /shared @1 shoulder/);
  await assert.rejects(checkIdleTransition(profile, rig({ repaint: true }), second, first), /shoulder.*像素/);
  await assert.rejects(checkIdleTransition(profile, rig({ blink: true }), second, first), /shared @2.*显隐/);
});

test("a re-cut shoulder passes only with the matching source fade", async () => {
  const masked = rig({ fade: true });
  await checkIdleTransition({ ...profile, sourceFades: { shoulder: [2, 4] } }, masked, second, first);
  await assert.rejects(checkIdleTransition({ ...profile, sourceFades: { shoulder: [1, 4] } }, masked, second, first), /像素/);
});

test("entry landmarks and one-shot recovery are independent checks", async () => {
  await assert.rejects(checkIdleTransition(profile, first, rig({ action: true, wrist: 1 }), first), /交接 @0 wrist/);
  await assert.rejects(checkIdleTransition(profile, first, rig({ action: true, end: 1 }), first), /join @4 fingers/);
});
