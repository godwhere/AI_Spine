import test from "node:test";
import assert from "node:assert/strict";
import { createSupportLeg, bindForgeSupport } from "../engine/rig/forge-support.js";
import { retainSeededRegions } from "../engine/rig/visible-seams.js";
import { idleBindingConflicts } from "../shared/domain/idle-binding.mjs";
import { homeIdleMotion } from "../engine/rig/home-idle.js";
import { createHumanoidDraft } from "../engine/rig/create-draft.js";

const leg = { layer: "leg_near", hip: [69, 90], knee: [52, 157], ankle: [39, 211], toe: [35, 231] };
test("two rigid links, ankle and boot stay planted through three loops", () => {
  const { solve, deform, joints } = createSupportLeg(leg);
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  for (let i = 0; i < 3 * 576; i++) {
    const phase = i / 576 * Math.PI * 2;
    solve(69 + 3 * Math.cos(phase), 90 + 2 * Math.sin(phase));
    for (const [k, ref] of [leg.hip, leg.knee, leg.ankle, leg.toe].entries()) {
      const out = [];
      deform(...ref, out);
      assert.ok(dist(out, joints[k]) < 1e-8);
    }
    assert.ok(Math.abs(dist(joints[0], joints[1]) - dist(leg.hip, leg.knee)) < 1e-8);
    assert.ok(Math.abs(dist(joints[2], joints[1]) - dist(leg.ankle, leg.knee)) < 1e-8);
    assert.deepEqual(joints.slice(2), [leg.ankle, leg.toe]);
  }
});

test("the overlay shares the solver, does not replace fabric or partially bind an invalid pair", () => {
  const original = () => {}, p = { L: { name: leg.layer, path: "下装/脚" }, deform: original, mesh: { rest: [2, 3] } };
  const skirt = { L: { name: "hem", dressHem: true }, deform: original };
  const engine = { getMotionParts: () => [p, skirt], head: { bodyT(x, y, out) { out[0] = x + 3; out[1] = y - 2; } } };
  assert.throws(() => bindForgeSupport(engine, [leg, { ...leg, layer: "hem" }]), /独立/);
  assert.equal(p.deform, original);
  const binding = bindForgeSupport(engine, [leg]);
  p.deform(2, 3, []);
  assert.notDeepEqual(binding.chains[0].joints[1], leg.knee);
  assert.equal(skirt.deform, original);
  binding.dispose();
  assert.equal(p.deform, original);
});

test("connected regions do not wrap rows, multiple seeds preserve details and inputs are immutable", () => {
  const owner = Uint8Array.of(1, 1, 2, 1, 0, 2, 0, 1, 1);
  const result = retainSeededRegions(owner, 3, 3, [{ id: 2, seeds: [[2, 0]], behind: 1 }, { id: 1, seeds: [[0, 0]], behind: 0 }]);
  assert.deepEqual([...result.owner], [1,1,2,1,0,2,0,0,0]);
  assert.equal(result.reassigned[1], 2);
  assert.deepEqual(retainSeededRegions(owner, 3, 3, [{ id: 1, seeds: [[0,0],[2,2]], behind: 0 }]).owner, owner);
  assert.throws(() => retainSeededRegions(owner, 3, 3, [{ id: 1, seeds: [[0,2]], behind: 0 }]));
  assert.deepEqual([...retainSeededRegions(Uint8Array.of(0,1,1,0),2,2,[{id:1,seeds:[[1,0]],behind:0}]).owner], [0,1,0,0]);
});

test("home draft checks effective leg and fabric weights including parent chains", () => {
  const doc = createHumanoidDraft({id: "test-legs"});
  doc.joints.push({ id: "skirtFront", parent: "root", x: 355, y: 519 });
  doc.motions[0] = { ...doc.motions[0], origin: "manual-placeholder", poses: [0,2].map((time) => ({ time, angles: {}, root: {x:0,y:0} })) };
  const thigh = doc.parts.find(p => p.id === "leftThigh");
  assert.deepEqual(idleBindingConflicts(doc), []);
  thigh.influences.push("skirtFront");
  assert.deepEqual(idleBindingConflicts(doc), [thigh.label]);
  assert.throws(() => homeIdleMotion(doc), /裙摆/);
  thigh.mesh = {weights:[[{joint:"leftThigh",weight:1},{joint:"skirtFront",weight:0}]]};
  assert.deepEqual(idleBindingConflicts(doc), []);
  doc.joints.find(j=>j.id==="leftThigh").parent="skirtFront";
  assert.ok(idleBindingConflicts(doc).includes(thigh.label));
});
