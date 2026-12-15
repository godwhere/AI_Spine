import { geometry } from "./geometry.js";
import { idleBindingWarning } from "../../shared/domain/idle-binding.mjs";
import { rotate, round } from "./math.js";
import { rigAttachmentGroups } from "../../shared/domain/rig.mjs";

// Evaluate delayed channels on a periodic clock, including at negative offsets.
// The blink windows use seconds so changing the loop length does not stretch a blink.
export function homeIdleFrames(duration) {
  if (!Number.isFinite(duration) || duration < .05 || duration > 30) throw new Error("待机时长应在 0.05 到 30 秒之间。");
  const cycles = Math.max(1, Math.round(duration / 4.8));
  const blinks = duration < 2 ? [] : Array.from({ length: cycles }, (_, i) =>
    round((i + (i % 2 ? .39 : .55)) * duration / cycles));
  const times = new Set([0, duration]);
  const steps = Math.max(12, Math.ceil(duration * 5));
  for (let i = 1; i < steps; i++) times.add(round(i * duration / steps));
  for (const at of blinks) for (const d of [-.05, 0, .083, .15]) times.add(round(at + d));
  return [...times].sort((a, b) => a - b).map((time) => {
    const t = time === duration ? 0 : time;
    const wave = (rate, delay = 0) => Math.sin(2 * Math.PI * rate * (t - delay) / duration);
    const breath = (delay) => wave(cycles, delay) + .12 * wave(2 * cycles, delay);
    const shut = blinks.find((at) => t >= round(at - .05) && t < round(at + .15));
    const eyes = shut === undefined ? "open" : t < shut || t >= round(shut + .083) ? "half" : "closed";
    return { time, eyes, rise: -.0021 * breath(0), torso: .34 * wave(1),
      head: .53 * wave(1, .42) - .38 * breath(.18),
      hair: 1.28 * wave(cycles, .36) + .64 * wave(1, .47),
      sleeve: .76 * breath(.27), hem: .42 * wave(1, .62), pendant: .93 * wave(cycles + 1, .19) };
  });
}

function blinkGroups(doc) {
  const groups = rigAttachmentGroups(doc).filter(({ id }) => /^(eyes|eyeLeft|eyeRight)$/i.test(id));
  const ids = groups.map(({ id }) => id.toLowerCase()).sort().join(",");
  if (ids !== "eyes" && ids !== "eyeleft,eyeright") return [];
  const pairs = groups.map(({ id, defaultPartId, parts }) => {
    const variant = (state) => parts.find((part) => part.image && part.completion === "ready" &&
      part.id.toLowerCase() === (id + state).toLowerCase())?.id;
    return { id, open: variant("open"), defaultPartId, half: variant("half"), closed: variant("closed") };
  });
  if (!pairs.every((v) => v.open && v.open === v.defaultPartId && v.closed)) return [];
  if (pairs.some((v) => !v.half)) for (const pair of pairs) pair.half = undefined;
  return pairs;
}

// Bind only known roles. Never make the root bob to simulate breathing or guess a facial attachment.
export function homeIdleMotion(document) {
  const { doc, byId, setupAngles } = geometry(document);
  const idle = doc.motions.find((m) => m.id === "idle");
  if (!idle?.loop || idle.origin !== "manual-placeholder" || idle.poses.length !== 2 ||
      idle.effectTracks?.length || doc.motionStudies?.idle || idle.poses.some((p) =>
        p.root.x || p.root.y || p.drawOrder || [p.angles, p.translations, p.scales, p.attachments, p.feet].some((map) => Object.keys(map || {}).length))) {
    throw new Error("只可为尚未制作的循环 idle 建立首页待机初稿。");
  }
  const torso = byId.get("chest") ?? byId.get("torso");
  if (!torso?.parent) throw new Error("需要独立的胸腔关节 torso 或 chest。请先检查骨架，也可按计划生成动作。");
  const planted = new Set(), feet = {};
  for (const side of ["left", "right"]) {
    const foot = byId.get(side + "Foot");
    if (foot?.parent === side + "Shin" && byId.get(foot.parent)?.parent === side + "Thigh") feet[side] = true;
    for (let joint = foot; joint; joint = byId.get(joint.parent)) planted.add(joint.id);
  }
  if (planted.has(torso.id)) throw new Error("胸腔会带动脚部，请将腿链挂到骨盆或固定根节点。");
  const conflict = idleBindingWarning(doc);
  if (conflict) throw new Error(conflict);
  const controls = new Map([[torso.id, "torso"]]);
  for (const { id, parent } of doc.joints) {
    if (!parent || planted.has(id)) continue;
    if (id === "head") controls.set(id, "head");
    if (/^(left|right)?hairTip$/i.test(id)) controls.set(id, "hair");
    if (/^(left|right)?sleeve$/i.test(id)) controls.set(id, "sleeve");
    if (/^(left|right)?(hem|skirt|train)(front|rear|back)?$/i.test(id)) controls.set(id, "hem");
    if (/^(left|right)?(pendant|earring)$/i.test(id)) controls.set(id, "pendant");
  }
  const eyes = idle.duration >= 2 ? blinkGroups(doc) : [];
  const poses = homeIdleFrames(idle.duration).map((v) => {
    const offset = rotate(0, v.rise * doc.height, -setupAngles[torso.parent]);
    const angles = Object.fromEntries([...controls].map(([id, role]) => [id, round(v[role])]));
    const attachments = Object.fromEntries(eyes.map((group) => [group.id, group[v.eyes] ?? group.open]));
    return { time: v.time, root: { x: 0, y: 0 }, ease: "linear", angles, feet,
      translations: { [torso.id]: { x: round(offset.x), y: round(offset.y) } },
      ...(eyes.length ? { attachments } : {}) };
  });
  return { ...idle, origin: "procedural-draft", poses };
}
