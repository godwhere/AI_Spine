export const DESIGN_FORMAT = "ispine-design";
export const DESIGN_IMAGE_LIMIT = 8 * 1024 * 1024;
export const DESIGN_ASSET_TOTAL = 24 * 1024 * 1024;
export const DESIGN_DOCUMENT_LIMIT = 28 * 1024 * 1024;
export const DESIGN_MAX_PAGES = 16;
export const DESIGN_MAX_NODES = 100;
export const DESIGN_MIN_SIZE = 160;
export const DESIGN_MAX_SIZE = 2560;
export const DESIGN_NODE_TYPES = ["text", "button", "panel", "image", "divider"];
export const isDesignProjectId = (value) => typeof value === "string" && /^design-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);
const TEMPLATE_IDS = ["rpg-prototype", "game-concept", "chibi-ui", "game-home", "martial-lobby", "lobby", "character", "battle"];
export const isDesignTemplateId = (value) => TEMPLATE_IDS.includes(value);
export const isDesignItemId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
export const isDesignSize = (value) => Number.isInteger(value) && value >= DESIGN_MIN_SIZE && value <= DESIGN_MAX_SIZE;

const clamp = (value, min, max) => Math.min(max, Math.max(min, Math.round(value)));
export function fitDesignRect(rect, page) {
  const width = clamp(rect.width, 8, page.width), height = clamp(rect.height, 8, page.height);
  return { x: clamp(rect.x, 0, page.width - width), y: clamp(rect.y, 0, page.height - height), width, height };
}

const fail = (message) => { throw new Error(message); };
const string = (value, limit, message, required = false) => {
  if (typeof value !== "string" || value.length > limit || (required && !value.trim())) fail(message);
  return required ? value.trim() : value;
};
const color = (value) => {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) fail("原型颜色格式无效。");
  return value.toLowerCase();
};
const uniqueId = (value, used) => {
  if (!isDesignItemId(value) || used.has(value)) fail("原型对象标识缺失或重复。");
  used.add(value);
  return value;
};

export function validateDesignDocument(input) {
  if (input?.format !== DESIGN_FORMAT || input.version !== 1 || !isDesignProjectId(input.id)) fail("请选择 iDesign 导出的可编辑 JSON。");
  if (!Array.isArray(input.pages) || !input.pages.length || input.pages.length > DESIGN_MAX_PAGES || !Array.isArray(input.assets)) fail("原型页或图片数据无效。");
  const assetIds = new Set(), pageIds = new Set(), referenced = new Set();
  let assetSize = 0;
  const assets = input.assets.map((asset) => {
    const source = asset?.source;
    if (typeof source !== "string" || source.length > DESIGN_IMAGE_LIMIT || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(source))
      fail("原型图片无效或过大，请重新导入 PNG、JPEG 或 WebP 图片。");
    assetSize += source.length;
    if (assetSize > DESIGN_ASSET_TOTAL) fail("设计内嵌图片过多，请删除不再使用的图片或缩小图片后重试。");
    return { id: uniqueId(asset.id, assetIds), name: string(asset.name, 200, "图片名称无效。", true), source };
  });
  const assetReference = (id) => {
    if (id == null) return null;
    if (!assetIds.has(id)) fail("原型引用的图片缺失。");
    referenced.add(id);
    return id;
  };
  const referenceAssets = input.referenceAssets ?? [];
  if (!Array.isArray(referenceAssets) || new Set(referenceAssets).size !== referenceAssets.length || referenceAssets.some((id) => !assetIds.has(id)))
    fail("模板参考图列表无效。");
  referenceAssets.forEach(assetReference);
  const pages = input.pages.map((page) => {
    if (!isDesignSize(page?.width) || !isDesignSize(page.height) || !Array.isArray(page.nodes) || page.nodes.length > DESIGN_MAX_NODES)
      fail(`原型页边长须在 ${DESIGN_MIN_SIZE}–${DESIGN_MAX_SIZE} px 之间，每页最多 ${DESIGN_MAX_NODES} 个图层。`);
    const nodeIds = new Set();
    const layerSource = page.layerSource;
    if (layerSource != null && ![layerSource.pageId, layerSource.jobId, layerSource.imageId].every(isDesignItemId)) fail("分层页的效果图来源无效。");
    const templateReference = page.templateReference;
    if (templateReference != null && !referenceAssets.includes(templateReference)) fail("原型页对应的模板成品图缺失。");
    return { id: uniqueId(page.id, pageIds), name: string(page.name, 80, "请填写有效的页面名称。", true), width: page.width, height: page.height,
      background: page.background === null ? null : color(page.background), prompt: string(page.prompt, 4000, "生成要求最多 4000 字。"),
      ...(layerSource ? { layerSource: { pageId: layerSource.pageId, jobId: layerSource.jobId, imageId: layerSource.imageId } } : {}),
      ...(templateReference != null ? { templateReference } : {}),
      styleAsset: assetReference(page.styleAsset), nodes: page.nodes.map((node) => {
        if (!DESIGN_NODE_TYPES.includes(node?.type) || ![node.x, node.y, node.width, node.height, node.fontSize, node.radius].every(Number.isSafeInteger)) fail("原型图层属性无效。");
        return { id: uniqueId(node.id, nodeIds), type: node.type, ...fitDesignRect(node, page), label: string(node.label, 240, "图层内容最多 240 字。"),
          fill: color(node.fill), ink: color(node.ink), fontSize: clamp(node.fontSize, 8, 192), radius: clamp(node.radius, 0, 160),
          ...(node.hidden === true ? { hidden: true } : {}),
          ...(node.type === "image" && node.transparent === true ? { transparent: true } : {}),
          asset: node.type === "image" ? assetReference(node.asset) : null };
      }) };
  });
  return { format: DESIGN_FORMAT, version: 1, id: input.id, name: string(input.name, 100, "请填写有效的设计名称。", true), pages,
    assets: assets.filter((asset) => referenced.has(asset.id)), ...(referenceAssets.length ? { referenceAssets } : {}) };
}
