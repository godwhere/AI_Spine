import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DESIGN_FORMAT, validateDesignDocument } from "../shared/domain/design.mjs";
import { newDesignPage, newDesignNode } from "../src/application/design-project.js";
import { PANEL_GUIDES, PANEL_SOURCES } from "../src/application/design-panels.js";
import { addPanelBrief, findPanels, panelExample, suggestedPanel, PANEL_GROUPS } from "../src/application/design-panel-library.js";

const byId = (id) => PANEL_GUIDES.find((g) => g.id === id);
const createId = () => randomUUID();

test("panel guide covers all registered owners and distinguishes working examples from retired states", () => {
  assert.equal(PANEL_GROUPS.length, 11);
  assert.equal(PANEL_GUIDES.length, 70);
  assert.equal(new Set(PANEL_GUIDES.map((item) => item.id)).size, PANEL_GUIDES.length);
  assert.equal(Object.keys(PANEL_SOURCES).length, 47);
  assert.deepEqual(new Set(PANEL_GUIDES.map((item) => item.panel)), new Set(Object.keys(PANEL_SOURCES)));
  for (const item of PANEL_GUIDES) {
    assert.ok(item.layout && item.goal && item.interaction && item.check && item.pages.length && item.project);
    assert.equal(item.pages.length, new Set(item.pages).size);
    assert.ok(!item.pages.includes("挂机设置"));
    const example = panelExample(item, item.pages[0], null, createId);
    assert.deepEqual(example.pages[0].nodes, []);
    const page = validateDesignDocument({ ...example, id: "design-" + createId() }).pages[0];
    assert.equal(suggestedPanel(example, page).id, item.id);
    assert.ok(page.prompt.includes(item.interaction));
    assert.ok(page.prompt.length < 4000);
  }
  assert.equal(findPanels("肉鸽 刻印选择")[0].id, "imprint");
  assert.equal(findPanels("战斗详情")[0].id, "units");
  assert.equal(findPanels("角色装备背包")[0].id, "bag");
  assert.equal(findPanels("CharacterDetailPanel.prefab")[0].panel, "Character.DetailsFrame");
  assert.ok(findPanels("EquipmentDetail", "背包与装备").some((g) => g.id === "equipment-detail"));
  assert.deepEqual(findPanels("命途", "系统与设置"), []);
  assert.ok(byId("sheet").layout.includes("头部中心") && byId("sheet").interaction.includes("下滑清屏"));
  assert.match(byId("gear").interaction, /只切换部位/);
  assert.match(byId("units").interaction, /仅为长按/);
  assert.match(byId("haven").layout, /四枚刻印.*四件遗物/);
});

test("single-page reuse retains matching assets and corrected controls without mutating drafts", () => {
  const item = byId("home"), page = newDesignPage("blank", createId, item.pages[0]);
  const asset = (id) => ({ id, name: id, source: "data:image/png;base64,iVBORw0KGgoAAA==" });
  const picture = (label, asset) => ({ ...newDesignNode("image", page, createId), label, asset });
  page.nodes = [picture("设置", "cfg"), picture("邮箱", "mail"), picture("立绘", "hero")];
  page.templateReference = "previous";
  page.styleAsset = "style";
  const source = { format: DESIGN_FORMAT, name: item.project, referenceAssets: ["previous", "unused"],
    pages: [page, newDesignPage("blank", createId, "另一个页面")], assets: ["cfg", "mail", "hero", "previous", "style", "unused"].map(asset) };
  const before = JSON.stringify(source);
  const example = panelExample(item, page.name, source, createId);
  validateDesignDocument({ ...example, id: "design-" + createId() });
  assert.equal(JSON.stringify(source), before);
  assert.equal(example.pages.length, 1);
  assert.notEqual(example.pages[0].id, page.id);
  assert.deepEqual(example.pages[0].nodes.map((n) => n.label), ["立绘"]);
  assert.deepEqual(example.referenceAssets, ["previous"]);
  assert.deepEqual(example.assets.map((n) => n.id), ["hero", "previous", "style"]);
  assert.equal(panelExample(item, "已移除", source, createId).pages[0].nodes.length, 0);
  const set = byId("set");
  const inventory = { ...source, name: set.project, pages: [{ ...page, width: 900, height: 1948, name: set.pages[0] }] };
  const detail = panelExample(set, set.pages[0], inventory, createId);
  assert.ok(detail.pages[0].nodes.some((n) => n.label.includes("60%") && n.label.includes("40%")));
});

test("appending requirements is explicit, reversible and idempotent for the same lesson", () => {
  const original = "保持自己的标题\n  我的要求", item = byId("gear");
  const text = addPanelBrief(original, item);
  assert.ok(text.startsWith(original + "\n\n"));
  assert.equal(addPanelBrief(text, item), text);
  assert.equal(addPanelBrief(text, byId("bag")).split("以图形为主").length, 2);
  assert.ok(addPanelBrief("一".repeat(3960), item).length > 4000);
});
