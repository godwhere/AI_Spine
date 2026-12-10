import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { DESIGN_FORMAT, fitDesignRect, validateDesignDocument } from "../shared/domain/design.mjs";
import { createDesignWorkflow, newDesignPage } from "../src/application/design-project.js";
import { createDesignRepository } from "../src/infrastructure/design-projects.js";
import { validateRequest } from "../server/jobs/generation-service.mjs";
import { fakeImageConnections, startIsolatedWorkbench } from "./support/isolated-workbench.mjs";

const document = () => ({ format: DESIGN_FORMAT, version: 1, id: `design-${randomUUID()}`, name: "星海界面", pages: [newDesignPage("blank", randomUUID)], assets: [] });

test("every built-in finished reference has a matching editable page and a stable source", async () => {
  const workflow = createDesignWorkflow({
    createId: randomUUID,
    generation: {},
    repository: { save: async (design) => validateDesignDocument(design) },
    media: { readTemplateReference: async ({ url }, id) => {
      const name = url.split("/").at(-1);
      const bytes = await readFile(new URL(`../public${url}`, import.meta.url));
      return { id, name, source: `data:image/png;base64,${bytes.toString("base64")}` };
    } },
  });
  const cases = {
    "rpg-prototype": ["rpg-1", "rpg-4", "rpg-6", "rpg-2"],
    "game-concept": ["concept-5", "concept-6", "concept-1", "concept-2", "concept-3", "concept-4"],
    "chibi-ui": ["chibi-1", "chibi-2", "chibi-3", "chibi-4"],
    "game-home": ["main-1", "main-2", "main-3"],
    "martial-lobby": ["martial-2", "martial-1", "martial-3"],
  };
  for (const [preset, files] of Object.entries(cases)) {
    const { document: design } = await workflow.create(preset);
    const assets = new Map(design.assets.map((asset) => [asset.id, asset]));
    assert.deepEqual(design.pages.map((page) => assets.get(page.templateReference).name), files.map((file) => `${file}.png`));
    for (const page of design.pages) {
      assert.equal(page.styleAsset, page.templateReference);
      const header = Buffer.from(assets.get(page.templateReference).source.slice(22, 54), "base64");
      assert.equal(page.width * header.readUInt32BE(20), page.height * header.readUInt32BE(16), page.name);
      assert.ok(page.nodes.length > 1 && page.nodes.every((node) => node.asset === null));
      for (const { x, y, width, height } of page.nodes) {
        const rect = { x, y, width, height };
        assert.deepEqual(fitDesignRect(rect, page), rect, page.name);
      }
    }
    const [first, ...otherPages] = design.pages;
    const restyled = { ...design, pages: [{ ...first, styleAsset: otherPages[0].templateReference }, ...otherPages] };
    const restored = validateDesignDocument(JSON.parse(JSON.stringify(restyled)));
    assert.equal(restored.pages[0].templateReference, first.templateReference);
    assert.equal(restored.pages[0].styleAsset, otherPages[0].templateReference);
  }
});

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

test("iDesign trash persists for templates and designs and rejects saves from stale editors", async () => {
  const server = await startIsolatedWorkbench({ seed: false, storageFormat: 2 });
  try {
    const repository = createDesignRepository((path, options) => fetch(server.origin + path,
      { ...options, headers: { ...options.headers, Origin: server.origin } }));
    const workflow = createDesignWorkflow({ createId: randomUUID, repository, generation: {} });
    const template = { kind: "template", id: "lobby" };
    const created = await workflow.create(template.id);
    const canvas = createCanvas(32, 32), context = canvas.getContext("2d");
    context.fillStyle = "#5a4284"; context.fillRect(0, 0, 32, 32);
    const style = { id: randomUUID(), name: "紫色.png", source: `data:image/png;base64,${canvas.toBuffer("image/png").toString("base64")}` };
    const page = { ...created.document.pages[0], styleAsset: style.id };
    const document = { ...created.document, name: "独立设计", pages: [page], assets: [style] };
    const saved = await repository.save(document, { expectedVersion: created.revision, mutationId: randomUUID() });
    const item = { kind: "design", id: saved.id, revision: saved.revision };
    const layout = createCanvas(page.width, page.height), paint = layout.getContext("2d");
    paint.fillStyle = "#f4f1ed"; paint.fillRect(0, 0, page.width, page.height);
    const job = await server.jobs.create({ kind: "design", version: 1, projectId: saved.id, prompt: "大厅效果图",
      design: { ...page, pageId: page.id }, references: [{ role: "layout", base64: layout.toBuffer("image/png").toString("base64") }] });
    await server.jobs.drain();

    await repository.trash(template);
    assert.deepEqual((await repository.get(item.id)).document, document);
    await assert.rejects(workflow.create(template.id), { code: "DESIGN_TEMPLATE_TRASHED" });
    await assert.rejects(repository.trash({ ...item, revision: created.revision }), { code: "DESIGN_CHANGED" });
    await repository.trash(item);
    await repository.trash(item);
    assert.deepEqual(await repository.list(), []);
    assert.equal(await repository.get(item.id), null);
    const staleSave = () => repository.save({ ...document, name: "迟到的编辑" }, { expectedVersion: item.revision, mutationId: randomUUID() });
    await assert.rejects(staleSave, { code: "DESIGN_TRASHED" });

    await server.restart();
    const trash = await repository.library();
    assert.deepEqual(trash.projects, []);
    assert.deepEqual(trash.trashedTemplates.map(({ id }) => id), [template.id]);
    assert.deepEqual(trash.trashedDesigns.map(({ id }) => id), [item.id]);
    assert.equal((await server.jobs.get(job.id)).status, "completed");
    await repository.restore({ ...item, revision: trash.trashedDesigns[0].revision });
    const restored = await repository.get(item.id);
    assert.deepEqual(restored.document, document);
    assert.equal(restored.revision, item.revision + 2);
    await assert.rejects(staleSave, { code: "DESIGN_CHANGED" });
    await assert.rejects(repository.trash(item), { code: "DESIGN_CHANGED" });
    await repository.restore(template);
    assert.equal((await workflow.create(template.id)).document.name, created.document.name);
    const library = await repository.library();
    assert.deepEqual([library.projects.length, library.trashedDesigns.length, library.trashedTemplates.length], [2, 0, 0]);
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
    assert.match(requests[1].prompt, /Use wireframe boxes as placement guides/);
    assert.match(requests[1].prompt, /Vary scale, contour, and material by function/);
    assert.match(requests[1].prompt, /Image 2 is the style reference/);
    assert.equal(requests[0].prompt, requests[1].prompt);
    assert.deepEqual(requests[1].provider, requests[0].provider);
    assert.deepEqual(requests[1].images, [layout, style]);
    const ref = await fetch(server.origin + done.design.references[0].url);
    assert.equal(ref.status, 200);
    assert.deepEqual(Buffer.from(await ref.arrayBuffer()), layout);
    assert.deepEqual(await server.jobs.image(done.id, done.images[0].id), output);
  } finally { await server.close(); }
});
