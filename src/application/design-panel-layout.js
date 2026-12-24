import { DESIGN_COMPONENTS } from "./design-project.js";

const gold = "#f6d590", white = "#f2f6ff", muted = "#b6c6df";
const dark = "#101b32", surface = "#1c2e49", accent = "#8adbd8";
const node = (type, label, x, y, width, height, fontSize, fill = surface, ink = white, radius = 12) =>
  ({ type, ...DESIGN_COMPONENTS[type], label, asset: null, x, y, width, height, fontSize, fill, ink, radius });
const text = (label, x, y, w, h, size, ink) => node("text", label, x, y, w, h, size, dark, ink);
const tile = (label, x, y, w, h, size, fill, ink) => node("panel", label, x, y, w, h, size, fill, ink);
const action = (label, x, y, w, primary) => node("button", label, x, y, w, 90, 31,
  primary ? gold : "#2a405f", primary ? dark : white);
const homeIcon = (x, y, size) => tile("⌂", x, y, size, size, size - 4, dark, white);

// Only reflow the legacy five-slot drafts. Keep the illustrations and selected-state icon colors.
function updateDock(page) {
  const start = page.nodes.findIndex((n) => n.label === "底栏渐变");
  if (start < 0) return;
  const footer = page.nodes.slice(start + 2);
  if (footer.length !== 10 || footer[1].label !== "会客室" || footer.at(-1).label !== "菜单") return;
  const stride = page.width * (1040 / 1170) / 6;
  const center = (index) => page.width / 2 + (index - 2.5) * stride;
  footer.forEach((n, i) => {
    if (n.type === "text") n.width = Math.min(Math.floor(stride), n.fontSize * Array.from(n.label).length);
    n.x = Math.round(center(Math.floor(i / 2) + 1) - n.width / 2);
  });
  const icon = footer[0], label = footer[1], w = Math.floor(stride);
  page.nodes.splice(start + 2, 0, homeIcon(Math.round(center(0) - icon.width / 2), icon.y, icon.width),
    tile("主页", Math.round(center(0) - w / 2), label.y, w, label.height, label.fontSize, dark, muted));
}

function hub(page, menu) {
  const asset = (name) => page.nodes.find((n) => n.type === "image" && n.label === name);
  const footer = page.nodes.slice(page.nodes.findIndex((n) => n.label === "底部 · 暗角"));
  if (!asset("天穹宫殿 · 工程背景") || !asset("底部导航 · IdleDispatch") || footer.length < 14) return;
  const nodes = page.nodes.slice(0, 2);
  page.name = menu ? "菜单" : "玩法目录";
  nodes.push(text(page.name, 44, 97, 580, 78, 47));
  if (menu) {
    nodes.push(tile("", 42, 211, 696, 208, 20), text("指挥官   Lv. 36", 212, 238, 448, 57, 35, gold),
      text("综合战力   78,370", 212, 300, 430, 43, 26), text("主线进度   12 / 12", 212, 346, 428, 38, 24, muted),
      text("常用功能", 44, 486, 480, 48, 29, gold));
    if (asset("指挥官")) nodes.push({ ...asset("指挥官"), x: 72, y: 254, width: 120, height: 120 });
    ["邮箱", "剧情归档", "设置", "图鉴", "成就", "任务"].forEach((name, i) => {
      const x = 42 + (i % 3) * 236, y = 568 + Math.floor(i / 3) * 198;
      const image = asset(["邮箱", "主线", "设置", "回声演算", "占星", "任务 · 徽记"][i]);
      nodes.push(tile("", x, y, 216, 178, 22), tile(name, x, y + 102, 216, 56, 28));
      if (image) nodes.push({ ...image, label: name, x: x + 76, y: y + 25, width: 64, height: 64 });
    });
    nodes.push(text("服务与支持", 44, 1045, 600, 44, 28, muted));
    ["兑换码", "帮助中心", "问题反馈"].forEach((name, i) =>
      nodes.push(tile(name + "\n尚未开放", 42 + i * 236, 1120, 216, 120, 24, dark, muted)));
  } else {
    ["主线章节", "无尽之战", "回声演算", "训练场"].forEach((name, i) => {
      const x = 42 + (i % 2) * 358, y = 237 + Math.floor(i / 2) * 347;
      const image = asset(["章节插画", "无尽", "回声演算", "主线"][i]);
      nodes.push(tile("", x, y, 338, 324, 20), tile(name, x + 6, y + 223, 326, 75, 34, surface, gold));
      if (image) nodes.push({ ...image, label: name, x: x + 89, y: y + 45, width: 160, height: 160 });
    });
    nodes.push(text("尚未开放", 44, 1016, 680, 50, 28, muted), tile("更多玩法", 42, 1096, 696, 150, 27, dark, muted));
  }
  for (const n of footer) {
    if (n.label === "挂机") n.label = "主页";
    if (n.type === "text") n.ink = n.label === page.name ? gold : muted;
    nodes.push(n.label === "底部导航 · IdleDispatch" ? homeIcon(n.x, n.y, n.width) : n);
  }
  page.nodes = nodes;
}

const overlays = {
  "equipment-detail": ["装备详情", ["主属性     最大生命   +1650", "暴击伤害    +3.2%       防御     +3", "防御           +3.4%       攻击     +5", "套装效果      破晓航标      〉"], ["返回", "强化", "分解"]],
  "set": ["套装效果", ["破晓航标    已穿戴 4 件", "已激活    2 件套", "攻击力提高 10%", "已激活    4 件套", "对生命高于 60% 的敌人造成的伤害提高 40%。"], ["返回"]],
  "item-detail": ["物品详情", ["持有   × 99", "提供大量角色经验。"], ["返回"]],
  "enhance": ["装备强化", ["Lv.  3      →      Lv.  4", "经验进度      1,500  /  2,000", "强化材料     −       3       ＋", "所需新星币             7,500"], ["取消", "确认强化"]],
  "dismantle": ["确认分解", ["已选中    1 件装备", "返还强化材料     × 2      × 1", "分解后无法恢复"], ["取消", "确认分解"]],
  "route-exit": ["离开演算", ["本轮已完成的进度将保留。", "下次可从演算主页继续。"], ["继续演算", "返回主页"]],
};

function overlay(page, id) {
  const [title, lines, actions] = overlays[id];
  const icon = page.nodes.find((n) => n.type === "image" && n.label === (id === "item-detail" ? "高级经验药剂" : "晨线印"));
  const showIcon = icon && id !== "set";
  const h = 320 + lines.length * 82 + (showIcon ? 140 : 0);
  const x = 54, w = page.width - 2 * x, y = Math.floor((page.height - h) / 2);
  // Preserve the underlying inventory and drop only layers completely occluded by this card.
  page.nodes = page.nodes.filter((n) => n.x < x || n.y < y || n.x + n.width > x + w || n.y + n.height > y + h);
  page.nodes.push(tile("", x, y, w, h, 20, dark), text(title, x + 44, y + 48, w - 88, 63, 40, gold));
  if (showIcon) {
    page.nodes.push({ ...icon, x: x + 50, y: y + 144, width: 116, height: 116 },
      text(icon.label, x + 202, y + 150, 298, 53, 35),
      text(id === "item-detail" ? "消耗品" : id === "dismantle" ? "★★★★★   ·   未穿戴" : "★★★★★   ·   格蕾丝穿戴中",
        x + 202, y + 213, w - 250, 40, 25, muted));
    if (id === "equipment-detail") page.nodes.push(node("button", "🔓", x + 346, y + 144, 66, 66, 28));
  }
  lines.forEach((line, i) => page.nodes.push(text(line, x + 48, y + (showIcon ? 296 : 148) + i * 82,
    w - 96, 62, 32, i === 0 ? accent : white)));
  const dw = Math.floor((w - 72) / actions.length);
  actions.forEach((a, i) => page.nodes.push(action(a, x + 42 + i * dw, y + h - 132, dw - 12,
    id === "equipment-detail" ? i === 1 : i === actions.length - 1)));
  page.name = title;
}

export function preparePanelLayout(page, id) {
  if (["menu", "modes"].includes(id)) hub(page, id === "menu");
  if (["home", "dock"].includes(id)) page.nodes = page.nodes.filter((n) => !["邮箱", "设置"].includes(n.label));
  if (["roster", "roster-filter", "equipment", "items"].includes(id) || Object.hasOwn(overlays, id)) {
    page.nodes = page.nodes.filter((n) => !(n.y < 260 && n.label.startsWith("返回")));
    updateDock(page);
  }
  if (Object.hasOwn(overlays, id)) overlay(page, id);
  return page;
}

