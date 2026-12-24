import { DESIGN_FORMAT } from "../../shared/domain/design.mjs";
import { newDesignPage, withDesignAssets } from "./design-project.js";
import { PANEL_GUIDES, PANEL_SOURCES } from "./design-panels.js";
import { preparePanelLayout } from "./design-panel-layout.js";

export const PANEL_PRINCIPLES = [
  ["信息层级", "图标识别对象，数字表达进度，文字说明条件与后果。只给关键动作最高对比，状态读数和次级入口各用合适的形状。相邻信息用对齐与留白分组。"],
  ["构图与适配", "原型决定功能分组、阅读顺序和明确指定的位置。场景铺到屏幕边缘，人物焦点与可点控件留在安全区。统一同级页头、导航与底栏高度，短屏先压装饰再滚正文。"],
  ["操作与返回", "高频动作放在拇指可达处。返回一次只退一层，并恢复原选择和列表位置。弹窗独占输入，手势结束时不再触发点击。"],
  ["动效", "固定导航，移动变化的内容。常用时长为主页面 220 ms、页签 140 ms、大面板上浮 240 ms、确认 190 ms、获得 280 ms。快速切换、暂停与重开后应复位。"],
  ["组件复用", "父页面管理入口与层级，弹窗保留独立子 Prefab。共用导航、物品格、选择卡和回执。源画布 1170 × 2532，保留可手调的锚点、图层与样例。"],
  ["验收", "同时检查中英文、短屏与长屏、安全区、空态、满级、锁定、保存失败与重试。真实数据决定可见项和数值。资源按页持有，退出时释放，旧回调不能覆盖新页面。"],
];

export const PANEL_GROUPS = [...new Set(PANEL_GUIDES.map(({ group }) => group))];
export const PANEL_COUNT = Object.keys(PANEL_SOURCES).length;
const normalize = (value) => value.normalize("NFKC").toLowerCase().replace(/\.prefab\b/g, "").replace(/[\s·\-_/]/g, "");
const aliases = {
  sheet: "纯净立绘 清屏立绘 切页 角色详情", gear: "换装 一键穿脱 装备详情", dock: "底部栏 底栏 导航条",
  units: "战斗详情 敌人详情 角色战斗详情 buff debuff 状态", battle: "战斗界面 能量条 满能 呼吸",
  meeting: "茶室 喝茶 来客", skins: "皮肤商店 换肤", chapter: "战役 关卡选择", bag: "选装 装备选择",
  "skill-cue": "棋盘变动 技能提示", menu: "系统菜单", missions: "日常 周常 成长任务 活跃度",
  recovery: "读档失败 存档恢复", tutorial: "教学", festival: "签到 星愿巡礼 兑换", story: "剧情回顾",
  "equipment-detail": "锁定 解锁 单件装备", keystone: "基石升级", imprint: "词条 卡牌", route: "选关 大门",
};
const keywords = new Map(PANEL_GUIDES.map((item) => {
  const { source, parts = [], children = [] } = PANEL_SOURCES[item.panel];
  return [item.id, normalize([item.title, item.group, item.panel, item.goal, item.layout, item.interaction, item.check,
    ...item.pages, source, ...parts, ...children, aliases[item.id], item.group === "回声演算" ? "肉鸽 回响演算" : ""].join(" "))];
}));

export function findPanels(query, group = "") {
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  return PANEL_GUIDES.filter((item) => (!group || item.group === group) &&
    terms.every((word) => keywords.get(item.id).includes(word)))
    .sort((a, b) => Number(terms.every((term) => normalize(b.title).includes(term))) -
      Number(terms.every((term) => normalize(a.title).includes(term))));
}

export function suggestedPanel(project, page) {
  if (!project || !page) return PANEL_GUIDES[0];
  return PANEL_GUIDES.find((item) => project.name === item.project && item.pages.includes(page.name)) ||
    PANEL_GUIDES.find((item) => page.prompt.includes(guideTitle(item))) ||
    PANEL_GUIDES.find((item) => page.name === item.title) || PANEL_GUIDES[0];
}

const guideTitle = (item) => "【面板经验 · " + item.title + "】";
const briefStyle = "以图形为主，保留必要的名称、数值、限制和操作后果。按功能区分控件的比例、轮廓与材质。深蓝星空、浅色正文、金色强调主操作。背景满屏，阅读和触控避开安全区。";
export function panelBrief(item, state) {
  return [guideTitle(item), briefStyle, item.goal, item.layout, item.interaction, item.check,
    "只画" + (state ? "「" + state + "」" : "当前原型") + "这一帧。交互说明用于判断控件与可见状态，不把多步流程、开发说明或标注画进界面。"].join("\n");
}

export function addPanelBrief(prompt, item) {
  if (prompt.includes(guideTitle(item))) return prompt;
  const brief = panelBrief(item);
  return prompt.trim() ? prompt + "\n\n" + (prompt.includes(briefStyle) ? brief.replace(briefStyle + "\n", "") : brief) : brief;
}

export function panelNotes(item) {
  return [item.title, item.goal, "", item.layout, item.interaction, item.check, "",
    ...PANEL_PRINCIPLES.map(([label, value]) => label + "　" + value),
    "", "编辑源　" + PANEL_SOURCES[item.panel].source + ".prefab"].join("\n");
}

// Prepare one independent page, never saving or retaining unrelated artwork from a reference project.
export function panelExample(item, state, source, createId) {
  const original = source?.name === item.project && source.pages.find((page) => page.name === state && !page.layerSource);
  const page = original ?
    preparePanelLayout({ ...original, nodes: original.nodes.map((node) => ({ ...node })) }, item.id) :
    { ...newDesignPage("blank", createId, item.title), width: 780, height: 1688, background: "#111d35" };
  const referenceAssets = page.templateReference ? [page.templateReference] : [];
  return withDesignAssets({ format: DESIGN_FORMAT, version: 1, name: item.title,
    pages: [{ ...page, id: createId(), prompt: panelBrief(item, original ? page.name : ""), layerSource: undefined,
      nodes: page.nodes.map((node) => ({ ...node, id: createId() })) }],
    ...(referenceAssets.length ? { referenceAssets } : {}), assets: original ? source.assets : [] });
}

