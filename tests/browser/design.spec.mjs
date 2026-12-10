import { readFile } from "node:fs/promises";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { test, expect } from "./fixtures.mjs";

async function download(page, name) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name, exact: true }).click()]);
  return readFile(await file.path());
}

test("iDesign removes and restores a template and its design independently", async ({ page }) => {
  await page.getByRole("navigation", { name: "AI Studio 模块" }).getByRole("link", { name: "iDesign", exact: true }).click();
  const templates = page.getByRole("region", { name: "原型模板" });
  const designs = page.getByRole("region", { name: "我的设计" });
  const useTemplate = templates.getByRole("button", { name: "使用模板 移动游戏大厅", exact: true });
  await useTemplate.click();
  const editor = page.getByRole("region", { name: "iDesign 原型工作台" });
  await expect(editor.getByRole("img", { name: "移动游戏大厅 原型" })).toBeVisible();
  await editor.getByRole("button", { name: "我的设计", exact: true }).click();
  await templates.getByRole("button", { name: "删除模板 移动游戏大厅", exact: true }).click();
  await expect(useTemplate).toHaveCount(0);
  const deleteDesign = designs.getByRole("button", { name: "删除设计 移动游戏大厅", exact: true });
  await expect(deleteDesign).toBeVisible();
  await deleteDesign.click();
  await expect(deleteDesign).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "回收站", exact: true }).click();
  const trash = page.getByRole("region", { name: "回收站", exact: true });
  const restoreDesign = trash.getByRole("button", { name: "恢复设计 移动游戏大厅", exact: true });
  await trash.getByRole("button", { name: "恢复模板 移动游戏大厅", exact: true }).click();
  await expect(restoreDesign).toBeVisible();
  await restoreDesign.click();
  await expect(trash.getByText("回收站为空", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "返回设计库", exact: true }).click();
  await expect(useTemplate).toBeVisible();
  await designs.getByRole("button", { name: /^移动游戏大厅/ }).click();
  await expect(editor.getByRole("button", { name: "星海航线", exact: true })).toBeVisible();
});

test("the five iDesign templates preserve their editable pages and finished reference images", async ({ page, workbench }) => {
  await page.getByRole("navigation", { name: "AI Studio 模块" }).getByRole("link", { name: "iDesign", exact: true }).click();
  const gallery = page.getByRole("region", { name: "原型模板" });
  const editor = page.getByRole("region", { name: "iDesign 原型工作台" });
  const templates = [
    ["RPG UI 原型", ["春日庆典大厅", "关卡选择", "背包原型", "试炼大厅"], "UI原型", [1, 4, 6, 2]],
    ["游戏概念设计", ["幻想城镇大厅", "概念 UI 组件板", "冒险大厅方案", "冒险大厅组件板", "幻想剧情关卡", "剧情关卡组件板"], "游戏概念设计", [5, 6, 1, 2, 3, 4]],
    ["Q版游戏 UI", ["Q版装备", "Q版背包", "Q版背包 · 居中标题", "Q版背包 · 横向状态栏"], "Q版游戏UI", [1, 2, 3, 4]],
    ["游戏主画面", ["海岛经营大厅", "岛屿建设主页", "森林冒险主页"], "游戏主画面", [1, 2, 3]],
    ["热血武侠大厅", ["热血武侠大厅", "武侠角色与场景", "武侠装饰与组件板"], "热血qq", [2, 1, 3]],
  ];
  await expect(gallery.getByRole("button", { name: /^使用模板/ })).toHaveCount(8);
  await expect(gallery.getByRole("img", { name: /^Tooliva ·/ })).toHaveCount(5);
  let backup;
  for (const [name, pages, source, references] of templates) {
    const card = gallery.getByRole("button", { name: `使用模板 ${name}`, exact: true });
    const imageName = (number) => `Tooliva · ${source} ${number}`;
    const cover = card.getByRole("img", { name: imageName(references[0]), exact: true });
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => cover.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await card.click();
    await expect(editor.getByLabel("设计名称", { exact: true })).toHaveValue(name);
    await expect(editor.getByRole("img", { name: `${pages[0]} 原型`, exact: true })).toBeVisible();
    for (const title of pages) await expect(editor.getByRole("button", { name: title, exact: true })).toBeVisible();
    const saved = workbench.store.call("designs", "list").find((design) => design.name === name);
    expect(saved.pageCount).toBe(pages.length);
    const { document } = workbench.store.call("designs", "get", [saved.id]);
    expect(document.pages.map(({ name }) => name)).toEqual(pages);
    expect(document.pages.every(({ prompt, nodes }) => prompt.length > 0 && nodes.length > 0)).toBe(true);
    const assets = new Map(document.assets.map((asset) => [asset.id, asset]));
    expect(document.referenceAssets.map((id) => assets.get(id)?.name)).toEqual(references.map(imageName));
    expect(document.pages.map(({ styleAsset }) => styleAsset)).toEqual(document.referenceAssets);
    expect(document.pages.map(({ templateReference }) => templateReference)).toEqual(document.referenceAssets);
    const inspectedPage = name === "RPG UI 原型" ? 2 : pages.length - 1;
    const original = document.pages[inspectedPage];
    await editor.getByRole("button", { name: original.name, exact: true }).click();
    await editor.getByRole("button", { name: "效果图生成", exact: true }).click();
    await expect(editor.getByRole("textbox", { name: "生成要求" })).toHaveValue(original.prompt);
    const preview = editor.getByRole("img", { name: "模板成品参考图", exact: true });
    await expect.poll(() => preview.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    const originalSource = assets.get(original.templateReference).source;
    expect((await preview.getAttribute("src")) === originalSource).toBe(true);
    const picker = editor.getByRole("group", { name: "模板风格图", exact: true });
    await expect(picker.getByRole("button")).toHaveCount(references.length);
    await expect(picker.getByRole("button", { name: `选用 ${imageName(references[inspectedPage])}`, exact: true })).toHaveAttribute("aria-pressed", "true");
    if (name === "RPG UI 原型") {
      await editor.getByRole("button", { name: "移除风格图", exact: true }).click();
      await expect(preview).toBeVisible();
      const alternative = picker.getByRole("button", { name: `选用 ${imageName(references.at(-1))}`, exact: true });
      await alternative.click();
      await expect(alternative).toHaveAttribute("aria-pressed", "true");
      expect((await preview.getAttribute("src")) === originalSource).toBe(true);
      await editor.getByRole("button", { name: "保存项目", exact: true }).click();
      await expect(editor.getByRole("status").filter({ hasText: "已保存到本机" })).toBeVisible();
      const after = workbench.store.call("designs", "get", [saved.id]).document;
      expect(after.referenceAssets).toEqual(document.referenceAssets);
      expect(after.pages[inspectedPage].styleAsset).toBe(document.referenceAssets.at(-1));
      expect(after.pages[inspectedPage].templateReference).toBe(original.templateReference);
      backup = await download(page, "导出可编辑 JSON");
    }
    expect(await workbench.jobs.list(saved.id)).toEqual([]);
    await editor.getByRole("button", { name: "我的设计", exact: true }).click();
  }
  expect(workbench.store.call("designs", "list")).toHaveLength(5);
  const exported = JSON.parse(backup);
  expect(exported.assets.map(({ id }) => id)).toEqual(exported.referenceAssets);
  await page.getByLabel("导入 iDesign JSON", { exact: true }).setInputFiles({ name: "template.idesign.json", mimeType: "application/json", buffer: backup });
  await editor.getByRole("button", { name: "背包原型", exact: true }).click();
  await editor.getByRole("button", { name: "效果图生成", exact: true }).click();
  const restored = editor.getByRole("group", { name: "模板风格图", exact: true });
  await expect(restored.getByRole("button")).toHaveCount(4);
  await expect(restored.getByRole("button", { name: "选用 Tooliva · UI原型 2", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByText("Tooliva · UI原型 6", { exact: true })).toBeVisible();
});

test("AI Studio creates, edits, exports and reopens an iDesign prototype with a saved generation", async ({ page, workbench }) => {
  const nav = page.getByRole("navigation", { name: "工作台导航" });
  const modules = page.getByRole("navigation", { name: "AI Studio 模块" });
  const design = modules.getByRole("link", { name: "iDesign", exact: true });
  await expect(modules.getByRole("link", { name: "iSpine", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "AI Studio 首页" }).click();
  await expect(page).toHaveURL(`${workbench.origin}/ai-studio`);
  await expect(page.getByRole("heading", { name: "AI Studio", exact: true })).toBeVisible();
  await expect(modules.getByRole("link")).toHaveText(["iSpine", "iDesign"]);
  await design.click();
  await expect(page).toHaveURL(`${workbench.origin}/ai-studio/idesign`);
  await expect(design).toHaveAttribute("aria-current", "page");
  await expect(nav).toHaveCount(0);
  await page.getByRole("button", { name: "使用模板 移动游戏大厅" }).click();
  const editor = page.getByRole("region", { name: "iDesign 原型工作台" });
  const title = editor.getByLabel("设计名称", { exact: true });
  await title.fill("海底大厅 · 测试"); await title.press("Enter");
  await editor.getByRole("button", { name: "星海航线", exact: true }).click();
  const x = editor.getByRole("spinbutton", { name: "X 坐标", exact: true });
  await expect(x).toHaveValue("34");
  const board = await editor.getByRole("img", { name: "移动游戏大厅 原型" }).boundingBox();
  const from = { x: board.x + board.width * 90 / 540, y: board.y + board.height * 58 / 960 };
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(from.x + board.width * 48 / 540, from.y, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => Math.abs(Number(await x.inputValue()) - 82)).toBeLessThanOrEqual(2);
  const movedX = await x.inputValue();
  await editor.getByRole("button", { name: "撤销", exact: true }).click(); await expect(x).toHaveValue("34");
  await editor.getByRole("button", { name: "重做", exact: true }).click(); await expect(x).toHaveValue(movedX);
  await editor.getByRole("button", { name: "添加页面" }).click();
  await expect(editor.getByRole("button", { name: "页面 2", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("checkbox", { name: "透明背景" }).check();
  const png = await download(page, "导出当前页 PNG"), jpg = await download(page, "导出当前页 JPG");
  const preview = createCanvas(540, 960), context = preview.getContext("2d");
  context.drawImage(await loadImage(png), 0, 0);
  expect([...context.getImageData(0, 0, 1, 1).data]).toEqual([0, 0, 0, 0]);
  context.drawImage(await loadImage(jpg), 0, 0);
  expect([...context.getImageData(0, 0, 1, 1).data]).toEqual([255, 255, 255, 255]);
  await editor.getByRole("button", { name: "移动游戏大厅", exact: true }).click();
  await editor.getByRole("button", { name: "效果图生成", exact: true }).click();
  const reference = createCanvas(60, 80), paint = reference.getContext("2d");
  paint.fillStyle = "#176179"; paint.fillRect(0, 0, 60, 80);
  await editor.getByLabel("风格参考图", { exact: true }).setInputFiles({ name: "fixture-style.png", mimeType: "image/png", buffer: reference.toBuffer("image/png") });
  await expect(editor.getByRole("img", { name: "当前风格参考图" })).toBeVisible();
  await editor.getByRole("textbox", { name: "生成要求" }).fill("海底幻想与珊瑚色按钮");
  await editor.getByRole("button", { name: "生成 UI 效果图" }).click();
  await expect(editor.getByRole("img", { name: "生成的 UI 效果图" })).toBeVisible();
  await expect(editor.getByRole("img", { name: "生成时提交的原型" })).toBeVisible();
  await expect(editor.getByRole("img", { name: "生成时提交的风格图" })).toBeVisible();
  const original = workbench.store.call("designs", "list")[0];
  const [job] = await workbench.jobs.list(original.id);
  expect(job.design.references.map(({ role }) => role)).toEqual(["layout", "style"]);
  expect(job.design.width).toBe(540);
  expect(job.status).toBe("completed");
  expect((await download(page, "下载效果图")).subarray(1, 4).toString()).toBe("PNG");
  const json = await download(page, "导出可编辑 JSON");
  expect(JSON.parse(json).pages[0].nodes[0].x).toBe(Number(movedX));

  await workbench.restart(); await page.reload();
  await expect(design).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: /^海底大厅 · 测试/ }).click();
  await expect(editor.getByRole("button", { name: "页面 2", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "效果图生成", exact: true }).click();
  await expect(editor.getByRole("img", { name: "生成的 UI 效果图" })).toBeVisible();
  const layerImage = createCanvas(48, 48), layerPixels = layerImage.getContext("2d");
  layerPixels.fillStyle = "#613bc8"; layerPixels.fillRect(10, 10, 28, 28);
  const snapshot = JSON.parse(json), { width, height, id: imageId } = job.images[0];
  const image = { ...snapshot.pages[0].nodes[0], label: "立绘 PNG", type: "image", transparent: true, x: 28, y: 27, width: 48, height: 48, asset: "cutout" };
  const layered = { ...snapshot,
    pages: [{ ...snapshot.pages[0], name: "分层稿", width, height, background: null, styleAsset: null, nodes: [image],
      layerSource: { pageId: job.design.pageId, jobId: job.id, imageId } }],
    assets: [{ id: "cutout", name: "cutout.png", source: `data:image/png;base64,${layerImage.toBuffer("image/png").toString("base64")}` }],
  };
  await editor.getByLabel("导入分层页", { exact: true }).setInputFiles({ name: "layers.idesign.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(layered)) });
  await expect(editor.getByRole("button", { name: "分层编辑", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "立绘 PNG", exact: true }).click();
  const size = editor.getByRole("spinbutton", { name: "图层宽度", exact: true });
  await size.fill("64"); await size.press("Enter");
  const extracted = await loadImage(await download(page, "导出图层 PNG"));
  expect([extracted.width, extracted.height]).toEqual([64, 48]);
  const isolated = createCanvas(64, 48).getContext("2d");
  isolated.drawImage(extracted, 0, 0);
  expect(isolated.getImageData(0, 0, 1, 1).data[3]).toBe(0);
  expect(isolated.getImageData(32, 24, 1, 1).data[3]).toBe(255);
  await editor.getByRole("button", { name: "隐藏图层 立绘 PNG", exact: true }).click();
  const withoutLayer = await loadImage(await download(page, "导出当前页 PNG"));
  const empty = createCanvas(width, height).getContext("2d");
  empty.drawImage(withoutLayer, 0, 0);
  expect(empty.getImageData(60, 51, 1, 1).data[3]).toBe(0);
  await editor.getByRole("button", { name: "我的设计", exact: true }).click();
  const savedLayer = workbench.store.call("designs", "get", [original.id]).document.pages.find((page) => page.name === "分层稿");
  expect(savedLayer.layerSource).toEqual(layered.pages[0].layerSource);
  expect(savedLayer.nodes[0]).toMatchObject({ width: 64, transparent: true, hidden: true });
  await page.getByLabel("导入 iDesign JSON", { exact: true }).setInputFiles({ name: "fixture.idesign.json", mimeType: "application/json", buffer: json });
  await expect(editor.getByLabel("设计名称", { exact: true })).toHaveValue("海底大厅 · 测试");
  const projects = workbench.store.call("designs", "list");
  expect(projects).toHaveLength(2);
  const imported = projects.find((item) => item.id !== original.id);
  expect(await workbench.jobs.list(imported.id)).toEqual([]);
  expect(workbench.store.call("designs", "get", [imported.id]).document.pages).toEqual(JSON.parse(json).pages);
  const importedName = editor.getByLabel("设计名称", { exact: true });
  await importedName.fill("离开工作台前保存"); await importedName.press("Enter");
  await modules.getByRole("link", { name: "iSpine", exact: true }).click();
  await expect(page).toHaveURL(`${workbench.origin}/ai-studio/ispine`);
  await expect(nav.getByRole("button", { name: /^模板库/ })).toHaveAttribute("aria-current", "page");
  expect(workbench.store.call("designs", "get", [imported.id]).document.name).toBe("离开工作台前保存");
});
