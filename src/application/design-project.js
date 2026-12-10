import { DESIGN_FORMAT, fitDesignRect, validateDesignDocument } from "../../shared/domain/design.mjs";
import { imageDataBytes } from "../../shared/codec/image-data.mjs";
import { REFERENCE_DESIGN_TEMPLATES } from "./design-templates.js";

export const DESIGN_COMPONENTS = {
  text: { name: "文字", width: 220, height: 48, fill: "#ffffff", ink: "#262740", fontSize: 27, radius: 0 },
  button: { name: "按钮", width: 184, height: 54, fill: "#6549be", ink: "#ffffff", fontSize: 23, radius: 14 },
  panel: { name: "面板", width: 238, height: 112, fill: "#f2eefb", ink: "#50426e", fontSize: 21, radius: 14 },
  image: { name: "图片", width: 236, height: 220, fill: "#eee8f7", ink: "#7c699a", fontSize: 20, radius: 16 },
  divider: { name: "分隔线", width: 234, height: 12, fill: "#c5b9df", ink: "#55456d", fontSize: 16, radius: 0 },
};

const BASIC_PAGES = {
  blank: { name: "空白页", width: 540, height: 960, background: "#ffffff", nodes: [] },
  lobby: { name: "移动游戏大厅", width: 540, height: 960, background: "#f8f5ff", nodes: [
    ["text", 34, 28, 280, 60, "星海航线", { fontSize: 39 }],
    ["panel", 346, 35, 160, 38, "星币  1,280", { fontSize: 16 }],
    ["image", 32, 112, 476, 478, "角色立绘", { fill: "#e8dff7", fontSize: 25 }],
    ["panel", 48, 132, 101, 42, "每日任务", { fontSize: 15, fill: "#ffffff" }],
    ["panel", 391, 132, 101, 42, "活动入口", { fontSize: 15, fill: "#ffffff" }],
    ["text", 32, 610, 430, 48, "探索 · 观星港", { fontSize: 29 }],
    ["panel", 32, 680, 476, 62, "当前章节   01 / 启航", { fontSize: 19 }],
    ["button", 32, 770, 476, 65, "开始探索", { fontSize: 26 }],
    ["divider", 32, 864, 476, 9, ""],
    ["panel", 32, 886, 111, 48, "主页", { fontSize: 17, fill: "#e5daf9" }],
    ["panel", 154, 886, 111, 48, "旅队", { fontSize: 17 }],
    ["panel", 276, 886, 110, 48, "收藏", { fontSize: 17 }],
    ["panel", 397, 886, 111, 48, "补给", { fontSize: 17 }],
  ] },
  character: { name: "角色详情页", width: 540, height: 960, background: "#f8f5ff", nodes: [
    ["text", 32, 25, 476, 64, "角色详情", { fontSize: 37 }],
    ["image", 32, 104, 476, 378, "角色立绘", { fill: "#e8dff7", fontSize: 25 }],
    ["text", 32, 497, 476, 50, "灯塔守望者", { fontSize: 31 }],
    ["panel", 32, 561, 476, 58, "属性          技能          装备"],
    ["panel", 32, 638, 228, 70, "生命   2,400"], ["panel", 280, 638, 228, 70, "攻击   380"],
    ["panel", 32, 723, 228, 70, "防御   120"], ["panel", 280, 723, 228, 70, "速度   86"],
    ["button", 32, 837, 476, 70, "提升等级"],
  ] },
  battle: { name: "横屏战斗 HUD", width: 960, height: 540, background: "#f8f5ff", nodes: [
    ["image", 26, 28, 908, 463, "战斗场景", { fill: "#e8dff7", fontSize: 28 }],
    ["panel", 47, 47, 236, 44, "守望者    HP  80%", { fill: "#ffffff", fontSize: 18 }],
    ["panel", 677, 47, 236, 44, "深空巨像    HP  60%", { fill: "#ffffff", fontSize: 18 }],
    ["panel", 406, 46, 148, 45, "回合  03", { fontSize: 17 }],
    ["panel", 51, 404, 190, 57, "行动顺序", { fill: "#ffffff" }],
    ["button", 609, 406, 94, 55, "攻击", { fontSize: 19 }],
    ["button", 714, 406, 94, 55, "技能", { fontSize: 19 }],
    ["button", 819, 406, 94, 55, "防御", { fontSize: 19 }],
  ] },
};

export const DESIGN_TEMPLATES = {
  ...REFERENCE_DESIGN_TEMPLATES,
  lobby: { name: BASIC_PAGES.lobby.name, pages: [BASIC_PAGES.lobby] },
  character: { name: BASIC_PAGES.character.name, pages: [BASIC_PAGES.character] },
  battle: { name: BASIC_PAGES.battle.name, pages: [BASIC_PAGES.battle] },
};

const BLANK_TEMPLATE = { name: "未命名设计", pages: [{ ...BASIC_PAGES.blank, name: "页面 1" }] };

function getDesignTemplate(preset) {
  if (preset === "blank") return BLANK_TEMPLATE;
  if (!Object.hasOwn(DESIGN_TEMPLATES, preset)) throw new Error("此原型模板不可用。");
  return DESIGN_TEMPLATES[preset];
}

function createPage(definition, createId, name = definition.name) {
  const { width, height, background, nodes, prompt = "" } = definition;
  return { id: createId(), name, width, height, background, prompt, styleAsset: null,
    nodes: nodes.map(([type, x, y, w, h, label, overrides]) => ({ ...newDesignNode(type, { width, height }, createId),
      x, y, width: w, height: h, label, ...overrides })) };
}

export function newDesignPage(preset, createId, name) {
  const definition = preset === "blank" ? BASIC_PAGES.blank : getDesignTemplate(preset).pages[0];
  return createPage(definition, createId, name);
}

export function newDesignNode(type, page, createId, point = { x: page.width / 2, y: page.height / 2 }) {
  const { name, width, height, ...appearance } = DESIGN_COMPONENTS[type];
  return { id: createId(), type, ...fitDesignRect({ x: point.x - width / 2, y: point.y - height / 2, width, height }, page),
    label: type === "divider" ? "" : name, ...appearance, asset: null };
}

export function withDesignAssets(project) {
  const used = new Set(project.pages.flatMap((page) => [page.styleAsset, page.templateReference, ...page.nodes.map((node) => node.asset)]));
  project.referenceAssets?.forEach((id) => used.add(id));
  const assets = project.assets.filter((asset) => used.has(asset.id));
  return assets.length === project.assets.length ? project : { ...project, assets };
}

export function createDesignWorkflow({ repository, media, downloads, generation, createId }) {
  const newId = () => `design-${createId()}`;
  const add = async (document, templateId) => {
    const options = { expectedVersion: 0, mutationId: createId(), templateId };
    try { return { ...await repository.save(document, options), document }; }
    catch (error) {
      if (error.code) throw error;
      // Replaying the same mutation also confirms a lost creation response.
      return { ...await repository.save(document, options), document };
    }
  };
  const filename = (name) => name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_");
  return { repository, media, createId,
    async create(preset = "blank") {
      const template = getDesignTemplate(preset);
      const references = template.pages.flatMap(({ reference }) => reference ? [reference] : []);
      const assetsByURL = new Map(await Promise.all(references.map(async (reference) =>
        [reference.url, await media.readTemplateReference(reference, createId())])));
      const assets = [...assetsByURL.values()];
      const referenceAssets = assets.map(({ id }) => id);
      const pages = template.pages.map((definition) => {
        const page = createPage(definition, createId);
        const templateReference = assetsByURL.get(definition.reference?.url)?.id;
        return templateReference ? { ...page, templateReference, styleAsset: templateReference } : page;
      });
      return add({ format: DESIGN_FORMAT, version: 1, id: newId(), name: template.name,
        pages, assets, ...(referenceAssets.length ? { referenceAssets } : {}) }, preset === "blank" ? undefined : preset);
    },
    async importFile(file) {
      const project = validateDesignDocument(await media.readJSON(file));
      await media.loadImages(project.assets);
      return add({ ...project, id: newId() });
    },
    async readLayerPage(file, job, image) {
      const imported = validateDesignDocument(await media.readJSON(file));
      const page = imported.pages[0];
      if (imported.pages.length !== 1 || !page.nodes.length || !page.nodes.every((node) => node.type === "image" && node.transparent && node.asset))
        throw new Error("请选择包含独立 PNG 图层的单页 iDesign JSON。");
      if (page.width !== image.width || page.height !== image.height) throw new Error("分层页尺寸与选中的效果图不同。");
      const layerSource = { pageId: job.design.pageId, jobId: job.id, imageId: image.id };
      if (page.layerSource && Object.keys(layerSource).some((key) => layerSource[key] !== page.layerSource[key]))
        throw new Error("该分层页对应另一张效果图，请选择匹配的生成记录。");
      await media.loadImages(imported.assets);
      const ids = new Map(imported.assets.map(({ id }) => [id, createId()]));
      return { page: { ...page, id: createId(), prompt: "", styleAsset: null, templateReference: undefined, layerSource,
        nodes: page.nodes.map((node) => ({ ...node, asset: ids.get(node.asset) })) },
      assets: imported.assets.map((asset) => ({ ...asset, id: ids.get(asset.id) })) };
    },
    copy(project) {
      return add({ ...withDesignAssets(project), id: newId(), name: `${project.name.slice(0, 95)}（副本）` });
    },
    saveJSON(project) {
      const file = validateDesignDocument(withDesignAssets(project));
      downloads.save(new TextEncoder().encode(JSON.stringify(file, null, 2)), `${filename(file.name)}.idesign.json`, "application/json");
    },
    async saveImage(project, page, format) {
      downloads.save(await media.renderImage(page, project.assets, format), `${filename(page.name)}.${format === "image/jpeg" ? "jpg" : "png"}`, format);
    },
    async saveLayer(project, node) {
      const layer = { ...node, x: 0, y: 0, hidden: false };
      const page = { width: node.width, height: node.height, background: null, nodes: [layer] };
      downloads.save(await media.renderImage(page, project.assets, "image/png"), `${filename(node.label || DESIGN_COMPONENTS[node.type].name)}.png`, "image/png");
    },
    async generate(project, page, connectionStatus) {
      const references = [{ role: "layout", bytes: await media.renderImage(page, project.assets, "image/png") }];
      const style = project.assets.find((asset) => asset.id === page.styleAsset);
      if (style) references.push({ role: "style", bytes: imageDataBytes(style.source).bytes });
      const { provider: id, model, baseUrl, protocol } = connectionStatus;
      return generation.start({ version: 1, projectId: project.id, kind: "design", prompt: page.prompt.trim(),
        provider: { id, model, baseUrl, protocol }, references,
        design: { pageId: page.id, name: page.name, width: page.width, height: page.height } });
    },
    listJobs: generation.list, cancelJob: generation.cancel, retryJob: (id) => generation.retry(id, 1),
    async saveResult(job, image) { downloads.save(await generation.image(job.id, image.id), `${filename(job.design.name)}-效果图.png`, "image/png"); },
  };
}
