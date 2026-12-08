import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { DESIGN_FORMAT } from "../shared/domain/design.mjs";
import { newDesignPage } from "../src/application/design-project.js";
import { validateRequest } from "../server/jobs/generation-service.mjs";
import { fakeImageConnections, startIsolatedWorkbench } from "./support/isolated-workbench.mjs";

const document = () => ({ format: DESIGN_FORMAT, version: 1, id: `design-${randomUUID()}`, name: "星海界面", pages: [newDesignPage("blank", randomUUID)], assets: [] });

test("iDesign saves versioned projects apart from Spine data and confirms a replayed receipt", async () => {
  const server = await startIsolatedWorkbench({ seed: false, storageFormat: 2 });
  try {
    const design = document(), options = { expectedVersion: 0, mutationId: randomUUID() };
    const save = (value, version) => server.store.call("designs", "save", [value, version]);
    const saved = save(design, options);
    assert.deepEqual(save(design, options), saved);
    assert.throws(() => save({ ...design, name: "误覆盖" }, { ...options, mutationId: randomUUID() }), { code: "DESIGN_CHANGED" });
    const updated = save({ ...design, name: "星海界面 V2" }, { expectedVersion: 1, mutationId: randomUUID() });
    assert.equal(updated.revision, 2);
    assert.deepEqual(server.store.call("designs", "list").map((item) => item.name), [updated.name]);
    const { projects, trash } = server.store.call("projects", "summary");
    assert.deepEqual([projects, trash], [[], []]);
    await server.restart();
    assert.equal(server.store.call("designs", "get", [design.id]).document.name, updated.name);
  } finally { await server.close(); }
});

test("iDesign image jobs use ordered references, preserve original retry inputs, and accept complete opaque UI images", async () => {
  const design = document(), page = design.pages[0], requests = [];
  const image = (width, height, color) => {
    const canvas = createCanvas(width, height), context = canvas.getContext("2d");
    context.fillStyle = color; context.fillRect(0, 0, width, height);
    return canvas.toBuffer("image/png");
  };
  const layout = image(page.width, page.height, "#eeeeee"), style = image(32, 48, "#165287"), output = image(120, 160, "#56307e");
  const connections = fakeImageConnections({ generate: async (provider, options) => {
    requests.push({ provider, ...options, images: await Promise.all(options.references.map((file) => readFile(file))) });
    if (requests.length === 1) throw new Error("隔离测试首次请求失败");
    return { result: output.toString("base64"), model: "fixture-image-v1" };
  } });
  const server = await startIsolatedWorkbench({ seed: false, connections });
  try {
    const request = { kind: "design", version: 1, projectId: design.id, prompt: "深海幻想", design: { ...page, pageId: page.id },
      references: [{ role: "layout", base64: layout.toString("base64") }, { role: "style", base64: style.toString("base64") }] };
    assert.throws(() => validateRequest({ ...request, references: [...request.references].reverse() }), /按顺序/);
    assert.throws(() => validateRequest({ ...request, design: { ...request.design, width: 200 } }), /尺寸/);
    const first = await server.jobs.create(request);
    await server.jobs.drain();
    assert.equal((await server.jobs.get(first.id)).status, "failed");
    const retry = await server.jobs.retry(first.id);
    await server.jobs.drain();
    const done = await server.jobs.get(retry.id);
    assert.equal(done.status, "completed");
    assert.equal(done.design.pageId, page.id);
    assert.deepEqual(done.design.references.map((item) => item.role), ["layout", "style"]);
    assert.equal(requests[1].background, "opaque");
    assert.match(requests[1].prompt, /Image 1 is the layout reference/);
    assert.match(requests[1].prompt, /Image 2 is the style reference/);
    assert.deepEqual(requests[1].provider, requests[0].provider);
    assert.deepEqual(requests[1].images, [layout, style]);
    const ref = await fetch(server.origin + done.design.references[0].url);
    assert.equal(ref.status, 200);
    assert.deepEqual(Buffer.from(await ref.arrayBuffer()), layout);
    assert.deepEqual(await server.jobs.image(done.id, done.images[0].id), output);
  } finally { await server.close(); }
});
