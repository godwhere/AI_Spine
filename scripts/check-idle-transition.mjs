import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { Skeleton, AnimationState, AnimationStateData, Physics, RegionAttachment, MeshAttachment } from "@esotericsoftware/spine-core";
import { parseBundle } from "../engine/archive/bundle.js";
import { unpackZip } from "../engine/archive/zip.js";
import { parseSkeleton } from "../engine/spine/parse.js";

// Compare the exported surfaces independently of atlas packing. A re-cut seam
// must match the authored mask on the reference, even in its overlap strip.
async function readRig(bytes, fades = {}) {
  // Editable packages contain a second, pre-calibration atlas in the backup.
  const files = Object.fromEntries(Object.entries(unpackZip(bytes)).filter(([path]) => !path.startsWith(".ai-spine/")));
  const bundle = parseBundle(files), { data } = parseSkeleton(bundle);
  const art = new Map();
  for (const page of bundle.pages) {
    const image = await loadImage(Buffer.from(bundle.files[page.file]));
    assert(image.width === page.width && image.height === page.height, page.file);
    for (const p of bundle.parts.filter(p => p.pageId === page.id)) {
      assert(!p.pma && !p.degrees, "仅支持直通透明度、未旋转的拆件 " + p.id);
      const { width, height } = p;
      const ctx = createCanvas(width, height).getContext("2d");
      ctx.drawImage(image, p.x, p.y, width, height, 0, 0, width, height);
      if (Object.hasOwn(fades, p.id)) {
        const [opaque, clear] = fades[p.id];
        assert(opaque !== clear && [opaque, clear].every(y => Number.isFinite(y) && y >= 0 && y <= height), p.id);
        const mask = ctx.createLinearGradient(0, opaque, 0, clear);
        mask.addColorStop(0, "white");
        mask.addColorStop(1, "transparent");
        ctx.globalCompositeOperation = "destination-in";
        ctx.fillStyle = mask;
        ctx.fillRect(0, 0, width, height);
      }
      const pixels = ctx.getImageData(0, 0, width, height).data;
      art.set(p.id, [width, height, createHash("sha256").update(pixels).digest("hex")]);
    }
  }
  return { data, art };
}

function player({ data }, name, frames, fps) {
  const clip = data.findAnimation(name);
  assert(clip && Math.abs(clip.duration - frames / fps) < 1e-5, "缺少动作或时长不符 " + name);
  const sk = new Skeleton(data), state = new AnimationState(new AnimationStateData(data));
  const track = state.setAnimation(0, clip, false);
  return frame => {
    sk.setupPose();
    track.trackTime = frame === frames ? clip.duration : frame / fps;
    state.apply(sk);
    sk.updateWorldTransform(Physics.none);
    const slots = new Map();
    for (const slot of sk.drawOrder.appliedPose) {
      const p = slot.appliedPose, a = p.attachment;
      if (!a || !slot.bone.active) continue;
      const quad = a instanceof RegionAttachment;
      assert(quad || a instanceof MeshAttachment, "不支持的附件 " + a.name);
      const xy = new Float32Array(quad ? 8 : a.worldVerticesLength);
      if (quad) a.computeWorldVertices(slot, a.getOffsets(p), xy, 0, 2);
      else a.computeWorldVertices(sk, slot, 0, xy.length, xy, 0, 2);
      const region = a.sequence.regions[a.sequence.resolveIndex(p)];
      const color = ["r", "g", "b", "a"].map(k => p.color[k] * a.color[k]);
      slots.set(slot.data.name, { xy, color, blend: slot.data.blendMode, name: a.name, art: region.name,
        triangles: a.triangles, uvs: a.regionUVs });
    }
    const bones = new Map(sk.bones.map(b => [b.data.name, [b.appliedPose.worldX, b.appliedPose.worldY]]));
    return { slots, bones };
  };
}

// The action rig includes its own reference idle. Its arm may have a completely
// different topology, so compare landmarks across rigs and vertices within each.
export async function checkIdleTransition(profile, idleZip, actionZip, oldZip) {
  const { idle, action, fps, idleFrames, actionFrames, designHeight, shared, retained,
    anchors, tolerance, retainedTolerance, sourceFades = {} } = profile;
  assert([fps, idleFrames, actionFrames].every(n => Number.isInteger(n) && n > 0), "检查帧率与时长");
  assert([designHeight, tolerance, ...(retained.length ? [retainedTolerance] : [])].every(n => Number.isFinite(n) && n > 0), "检查设计高度与容差");
  const all = [...shared, ...retained];
  assert(shared.length && new Set(all).size === all.length && anchors.length, "检查共享部位、保留部位与关节");
  assert(!retained.length || oldZip, "保留部位需要原待机包");
  const current = await readRig(idleZip);
  assert.deepEqual(current.data.slots.map(s => s.name).sort(), [...all].sort(), "待机插槽未按分工完整覆盖");
  const reference = await readRig(actionZip, sourceFades);
  const old = retained.length ? await readRig(oldZip, sourceFades) : null;
  const { width, height, x, y } = current.data, scale = designHeight / height;
  assert(height > 0 && width > 0 && [reference, old].filter(Boolean).every(({ data }) =>
    data.width === width && data.height === height && data.x === x && data.y === y), "画布或原点不一致");
  const phase = player(current, idle, idleFrames, fps);
  const base = player(reference, idle, idleFrames, fps);
  const gesture = player(reference, action, actionFrames, fps);
  const original = old && player(old, idle, idleFrames, fps);
  const checked = new Set(), seen = new Set();
  const max = { shared: 0, retained: 0, loop: 0, join: 0, anchors: 0 };
  function distance(a, b, group, label) {
    assert(a && b && a.length === b.length, label + " 关节缺失或顶点数不同");
    let d = 0;
    for (let i = 0; i < a.length; i += 2) d = Math.max(d, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1]) * scale);
    assert(d <= (group === "retained" ? retainedTolerance : tolerance), label + " 偏移 " + d);
    max[group] = Math.max(max[group], d);
  }
  function compare(a, b, names, group, frame, source) {
    const order = pose => [...pose.slots.keys()].filter(s => names.includes(s));
    const stage = group + " @" + frame;
    const active = order(a);
    assert.deepEqual(active, order(b), stage + " 附件显隐或绘制顺序不同");
    for (const id of active) {
      const u = a.slots.get(id), v = b.slots.get(id), label = stage + " " + id;
      assert(u.name === v.name && u.art === v.art && u.blend === v.blend, label + " 附件或混合模式不同");
      assert.deepEqual(u.triangles, v.triangles, label + " 三角形不同");
      assert.deepEqual(u.uvs, v.uvs, label + " 局部 UV 不同");
      assert(u.color.every((c, i) => Math.abs(c - v.color[i]) < 1e-5), label + " 颜色或透明度不同");
      distance(u.xy, v.xy, group, label);
      if (source) {
        seen.add(id);
        assert.deepEqual(current.art.get(u.art), source.art.get(u.art), label + " 拆件像素不同 " + u.art);
        checked.add(u.art);
      }
    }
  }

  const start = phase(0), rest = base(0);
  for (let frame = 0; frame <= idleFrames; frame++) {
    const pose = phase(frame);
    compare(pose, base(frame), shared, "shared", frame, reference);
    if (old) compare(pose, original(frame), retained, "retained", frame, old);
    if (frame === idleFrames) compare(pose, start, all, "loop", frame);
  }
  for (const id of all) assert(seen.has(id), "整个待机未显示 " + id);
  for (const id of Object.keys(sourceFades)) assert(checked.has(id), "未检查接缝 " + id);
  for (const frame of [0, actionFrames]) {
    const pose = gesture(frame);
    compare(start, pose, shared, "join", frame);
    compare(rest, pose, reference.data.slots.map(s => s.name), "join", frame);
    for (const id of anchors) distance(start.bones.get(id), pose.bones.get(id), "anchors", "交接 @" + frame + " " + id);
  }
  return { samples: idleFrames + 1, shared: shared.length, retained: retained.length, regions: checked.size, designHeight, max };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [profile, idle, action, old] = process.argv.slice(2);
  assert(action, "node scripts/check-idle-transition.mjs 配置.json 待机.zip 含待机的交互.zip [原待机.zip]");
  console.log(await checkIdleTransition(JSON.parse(await readFile(profile, "utf8")),
    await readFile(idle), await readFile(action), old && await readFile(old)));
}
