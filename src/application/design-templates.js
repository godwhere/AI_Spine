const PORTRAIT = [540, 960];
const LANDSCAPE = [960, 540];
const TALL_REFERENCE = [608, 1088];
const LARGE_REFERENCE = [768, 1360];
const SMALL_REFERENCE = [288, 512];
const NARROW_REFERENCE = [286, 512];
const WIDE_REFERENCE = [512, 286];

function layer(type, label, x, y, width, height, fill, ink, fontSize, radius = 8) {
  return [type, x, y, width, height, label, { fill, ink, fontSize, radius }];
}

function wireframe({ background, ink, paper, wash, dark, accent }) {
  return {
    panel: (label, x, y, w, h, size = 17, fill = paper) => layer("panel", label, x, y, w, h, fill, ink, size),
    dark: (label, x, y, w, h, size = 16) => layer("panel", label, x, y, w, h, dark, "#ffffff", size),
    text: (label, x, y, w, h, size = 19, color = ink) => layer("text", label, x, y, w, h, paper, color, size, 0),
    art: (label, x, y, w, h, size = 19, fill = wash) => layer("image", label, x, y, w, h, fill, ink, size, 4),
    scene: (label, width = 540) => layer("image", label, 0, 0, width, 960, background, ink, 20, 0),
    button: (label, x, y, w, h, size = 21, fill = accent) => layer("button", label, x, y, w, h, fill, ink, size, 11),
  };
}

const palettes = {
  town: { background: "#ebe5dc", paper: "#fcf5eb", wash: "#ddd4c9", dark: "#504652", ink: "#3d333c", accent: "#f6c47a" },
  equipment: { background: "#e6edf3", paper: "#fff9ec", wash: "#e2e8ee", dark: "#445573", ink: "#303f59", accent: "#f9d479" },
  coast: { background: "#dfefe9", paper: "#fffbec", wash: "#c7dfdf", dark: "#355c68", ink: "#2b494d", accent: "#f8d178" },
  story: { background: "#e8e6f4", paper: "#f9f6ff", wash: "#d7d5ed", dark: "#423d68", ink: "#342b52", accent: "#c9bef4" },
};
const town = wireframe(palettes.town);
const equipment = wireframe(palettes.equipment);
const coast = wireframe(palettes.coast);
const story = wireframe(palettes.story);

function board(number, name, sourceSize, prompt, nodes, layoutSize = PORTRAIT) {
  return { number, name, sourceSize, layoutSize, prompt, nodes };
}

function template(name, group, sourceName, theme, boards) {
  return { name, pages: boards.map(({ number, name, sourceSize, layoutSize, prompt, nodes }) => {
    const [sourceWidth, sourceHeight] = sourceSize;
    // Preserve the exact reference ratio while keeping small gallery images usable at editing resolution.
    const multiplier = Math.ceil(960 / Math.max(sourceWidth, sourceHeight));
    const width = sourceWidth * multiplier, height = sourceHeight * multiplier;
    const scaleX = width / layoutSize[0], scaleY = height / layoutSize[1];
    return {
      name, width, height, prompt, background: theme.background,
      reference: { name: `Tooliva · ${sourceName} ${number}`, url: `/design-references/${group}-${number}.png` },
      nodes: nodes.map(([type, x, y, w, h, label, style]) => {
        const left = Math.round(x * scaleX), top = Math.round(y * scaleY);
        return [type, left, top, Math.round((x + w) * scaleX) - left, Math.round((y + h) * scaleY) - top, label,
          { ...style, fontSize: Math.max(8, Math.round(style.fontSize * scaleY)), radius: Math.round(style.radius * scaleY) }];
      }),
    };
  }) };
}

function row(labels, x, y, width, height, gap, draw) {
  const cell = (width - (labels.length - 1) * gap) / labels.length;
  return labels.map((label, index) => draw(label, x + index * (cell + gap), y, cell, height, index));
}

function rail(labels, x, y, width, height, gap, draw) {
  return labels.map((label, index) => draw(label, x, y + index * (height + gap), width, height));
}

function nav(ui, labels, y, active) {
  return [layer("panel", "", 0, y, 540, 960 - y, "#332d38", "#ffffff", 16, 0),
    ...row(labels, 5, y + 5, 530, 950 - y, 4, (label, x, top, w, h, index) =>
      index === active ? ui.button(label, x, top, w, h, 16) : ui.dark(label, x, top, w, h, 16))];
}

function hud(ui, player, resources, { y = 8, width = 540, start = 226 } = {}) {
  return [ui.art("头像", 8, y, 70, 70, 12), ui.dark(player, 80, y + 7, start - 85, 43, 15),
    ...row(resources, start, y + 7, width - start - 10, 29, 6, (label, x, top, w, h) => ui.dark(label, x, top, w, h))];
}

function utilityBar(ui, values, x, y, width, height) {
  const iconWidth = height, gap = 5;
  const barWidth = width - 2 * (iconWidth + gap);
  return [...row(values, x, y, barWidth, height, gap, (label, left, top, w, h) => ui.panel(label, left, top, w, h, 13)),
    ui.panel("邮件", x + barWidth + gap, y, iconWidth, height, 12),
    ui.panel("设置", x + width - iconWidth, y, iconWidth, height, 12)];
}

const townResources = ["金币 128,450", "晶石 2,360", "体力 84/110"];
const townTabs = ["首页", "战斗", "英雄", "养成", "商店"];
const townBrief = "制作原创国风冒险大厅。保持角色和场景的占比、两侧入口的数量与位置、左右两个主操作区和底部页签顺序。";

const springLobby = [
  town.scene("古镇街巷"),
  town.art("主角", 147, 237, 276, 524),
  town.art("灵宠", 369, 454, 106, 176, 15),
  ...hud(town, "旅人 Lv.24", townResources),
  town.button("赛季通行证", 415, 75, 112, 87, 16),
  ...rail(["活动", "邮件", "签到", "排行榜", "好友"], 465, 177, 65, 67, 11, town.panel),
  town.panel("春日庆典", 7, 325, 174, 107, 23),
  town.panel("每日任务\n2 / 3", 8, 442, 157, 82, 17),
  town.panel("训练之路\n可领取", 8, 535, 157, 84, 17),
  town.button("东方试炼", 10, 738, 198, 87, 21, palettes.town.paper),
  town.button("开始冒险", 291, 682, 236, 166, 32),
  ...nav(town, ["首页", "任务", "英雄", "背包", "地图"], 847, 0),
];

const trialLobby = [
  town.scene("日间武馆街道"),
  town.art("主角与队友", 146, 220, 298, 424),
  town.art("灵宠", 353, 499, 99, 144, 15),
  ...hud(town, "旅人 Lv.24", townResources),
  town.button("赛季通行证", 415, 73, 108, 92, 15),
  ...rail(["活动", "邮件", "签到", "排行榜", "好友"], 462, 183, 65, 67, 11, town.panel),
  town.panel("春日庆典", 9, 364, 173, 89, 22),
  town.panel("每日任务\n2 / 3", 10, 460, 149, 82, 17),
  town.panel("训练之路\n3 / 10", 10, 548, 150, 83, 17),
  town.panel("赛季进度　9/21", 15, 657, 265, 59, 17),
  town.button("试炼之塔", 16, 732, 189, 83, 22, palettes.town.paper),
  town.button("开始冒险", 288, 687, 240, 162, 32),
  ...nav(town, townTabs, 857, 0),
];

const stages = [
  town.scene("城镇远景"),
  town.panel("", 17, 175, 505, 579),
  town.panel("〈　　第 2 章　云岚山之战　　〉", 34, 193, 470, 48, 24),
  town.text("章节目标与通关进度", 115, 241, 332, 22, 15),
  town.art("章节地图", 35, 267, 272, 427),
  town.panel("普通难度", 42, 271, 95, 30, 14),
  town.panel("2-2　★★★", 64, 563, 80, 50, 15),
  town.panel("2-3　★★★", 100, 462, 80, 50, 15),
  town.button("2-4　★★★", 196, 495, 71, 72, 17),
  town.dark("2-5　锁定", 198, 389, 78, 51, 14),
  town.dark("2-6　锁定", 138, 330, 76, 50, 14),
  town.dark("2-7　锁定", 185, 275, 75, 48, 14),
  town.panel("", 318, 267, 181, 466, 17, "#f5e8d9"),
  town.text("2-4　林中哨所\n★★★", 333, 272, 157, 70, 20),
  town.text("推荐战力　18,000\n当前战力　20,345", 333, 346, 153, 92, 15),
  town.text("通关奖励", 333, 448, 149, 27, 16),
  ...row(["金币", "晶石", "道具"], 331, 482, 156, 66, 6, (label, x, y, w, h) => town.panel(label, x, y, w, h, 13)),
  town.text("关卡描述\n三回合内完成挑战", 329, 559, 166, 82, 15),
  town.panel("首通奖励　晶石 ×100", 329, 646, 162, 72, 15),
  town.panel("章节进度　9/21", 58, 699, 245, 39, 16),
  town.art("引导角色", 0, 635, 114, 218, 15),
  town.button("开始挑战　体力 10", 132, 768, 283, 60, 24),
  ...hud(town, "旅人 Lv.24", townResources),
  town.dark("关卡选择", 374, 93, 153, 67, 26),
  ...nav(town, townTabs, 856, 0),
];

const gear = ["长剑", "头盔", "护甲", "护腕", "长靴", "戒指", "项链", "盾牌"];
const qualities = ["#d8e8f6", "#e6dcf3", "#dcecd9", "#f5e6cc"];

function inventory(ui, { tabs, grid, detail, actionsY, colorful }) {
  const [x, y, w, h] = grid;
  const [detailX, detailY, detailWidth, detailBottom] = detail;
  const detailHeight = detailBottom - detailY;
  const items = Array.from({ length: 24 }, (_, index) => gear[index % gear.length]);
  const itemsByRow = Array.from({ length: 6 }, (_, index) => items.slice(index * 4, index * 4 + 4));
  const rowHeight = (h - 25) / itemsByRow.length;
  const artHeight = Math.round(detailHeight * 0.27);
  return [
    ...row(["装备", "道具", "材料", "消耗品"], x, tabs, w, 34, 4, (label, left, top, width, height, index) =>
      index === 0 ? ui.button(label, left, top, width, height, 15) : ui.panel(label, left, top, width, height, 14, "#eee3d6")),
    ui.text("格子 36/80", x + 3, tabs + 36, w * 0.56, 29, 14),
    ui.panel("品质 ▾", x + w - 80, tabs + 37, 77, 27, 14),
    ...itemsByRow.flatMap((labels, line) => row(labels, x, y + line * (rowHeight + 5), w, rowHeight, 5,
      (label, left, top, width, height, column) => {
        const fill = line === 0 && column === 0 ? "#f5cc86" : colorful ? qualities[(line + column) % qualities.length] : "#eee3d6";
        return ui.art(label, left, top, width, height, 12, fill);
      })),
    ...row(["批量出售", "整理背包"], x, actionsY, w, 40, 9, (label, left, top, width, height, index) =>
      ui.button(label, left, top, width, height, 15, index === 0 && colorful ? "#b6d9f4" : "#e7d9c8")),
    ui.panel("", detailX, detailY, detailWidth, detailHeight, 17, "#f7ecd9"),
    ui.art("选中物品", detailX + 10, detailY + 10, detailWidth - 20, artHeight, 17),
    ui.text("铁制长剑\n装备评分 128", detailX + 11, detailY + artHeight + 19, detailWidth - 22, Math.round(detailHeight * 0.16), 19),
    ui.text("基础属性\n攻击力 +28\n命中 +8", detailX + 11, detailY + Math.round(detailHeight * 0.45), detailWidth - 22, Math.round(detailHeight * 0.15), 15),
    ui.text("物品描述\n获取途径", detailX + 11, detailY + Math.round(detailHeight * 0.61), detailWidth - 22, Math.round(detailHeight * 0.14), 15),
    ui.button("使用", detailX + 9, detailBottom - 96, detailWidth - 18, 44, 19),
    ui.button("出售", detailX + 9, detailBottom - 46, detailWidth - 18, 38, 17, colorful ? "#b6d9f4" : "#e7d9c8"),
  ];
}

const inventoryBrief = "制作原创 RPG 背包。保持左侧四列六行、筛选与排序、右侧选中物品的图标与属性，以及使用、出售、整理和批量出售的位置。";
const rpgInventory = [
  town.scene("城镇远景"),
  town.panel("", 15, 154, 456, 621),
  town.art("玩家头像", 26, 165, 64, 63, 12),
  town.text("玩家信息\nLv.28", 92, 163, 91, 59, 15),
  ...utilityBar(town, ["体力 120/120", "铜币 12,345", "晶石 1,234"], 185, 177, 281, 30),
  ...inventory(town, { tabs: 236, grid: [26, 310, 282, 411], detail: [315, 230, 148, 767], actionsY: 727, colorful: false }),
  ...hud(town, "旅人 Lv.24", townResources),
  town.dark("背包", 10, 90, 146, 54, 27),
  ...rail(["活动", "邮件", "任务", "排行榜", "好友"], 476, 78, 58, 65, 10, town.panel),
  town.button("试炼之路", 10, 789, 182, 81, 19, palettes.town.paper),
  town.button("开始冒险", 348, 776, 184, 103, 24),
  ...nav(town, ["首页", "战斗", "英雄", "养成", "商店"], 878, 0),
];

const conceptLobby = [
  town.scene("云城街道"),
  town.art("冒险者与伙伴", 129, 222, 336, 431),
  ...hud(town, "旅人 Lv.24", townResources, { start: 215 }),
  ...utilityBar(town, ["体力 120/120", "铜币 12,345", "晶石 1,234"], 211, 84, 309, 31),
  town.button("赛季通行证", 425, 138, 105, 84, 16),
  ...rail(["活动", "任务", "成就", "好友", "排行榜"], 12, 164, 65, 68, 4, town.panel),
  ...rail(["公告", "背包", "商店", "召唤", "更多"], 465, 233, 65, 66, 4, town.panel),
  town.panel("春日庆典", 82, 449, 123, 77, 20),
  town.panel("每日任务\n2 / 3", 12, 535, 151, 82, 17),
  town.panel("训练之路\n7 / 10", 12, 621, 151, 85, 17),
  town.panel("", 174, 651, 351, 99),
  town.art("活动图", 184, 665, 83, 74, 15),
  town.text("限时活动\n剩余 6 天 12 小时", 275, 663, 149, 74, 17),
  town.button("前往", 435, 709, 77, 29, 16),
  town.button("擂台对决", 12, 754, 190, 105, 23, palettes.town.paper),
  town.button("开始冒险", 324, 741, 200, 131, 28),
  ...nav(town, townTabs, 873, 0),
];

const conceptAlternate = [
  town.scene("武馆街景"),
  town.art("冒险者与同伴", 109, 214, 346, 510),
  ...hud(town, "Adventurer Lv.24", townResources),
  town.button("SEASON PASS", 420, 73, 108, 92, 17),
  ...rail(["EVENT", "MAIL", "GIFTS", "RANK", "FRIENDS"], 465, 182, 65, 65, 12, town.panel),
  town.panel("SPRING FEST", 8, 369, 176, 80, 20),
  town.panel("DAILY QUESTS\n3 / 5", 10, 452, 152, 85, 15),
  town.panel("TRAINING ROAD\n3 / 10", 10, 542, 152, 84, 15),
  town.button("DOJO TRIALS", 15, 718, 185, 102, 21, palettes.town.paper),
  town.button("START\nADVENTURE", 333, 687, 197, 166, 25),
  ...nav(town, ["HOME", "QUESTS", "HEROES", "BAG", "MAP"], 850, 0),
];

const storyScreen = [
  story.scene("魔法城远景", 640),
  story.art("章节角色立绘", 10, 198, 345, 509, 25),
  ...hud(story, "冒险者 Lv.42", ["星尘 12,890", "金币 257.6万", "晶石 3,980"], { width: 640, start: 260 }),
  story.button("返回", 548, 51, 77, 31, 14, palettes.story.paper),
  story.text("故事模式", 44, 74, 305, 76, 39),
  story.text("剧情简介与任务进度", 43, 166, 251, 44, 17),
  story.dark("第 8 章\n光之回廊", 470, 119, 152, 78, 23),
  ...["8-1　　序章", "8-2　　追寻", "8-3　　回廊", "8-4　　尽头", "8-5　　未解锁"].flatMap((label, index) => {
    const y = 211 + index * 95;
    return [story.panel("", 359, y, 260, 79, 20, index === 4 ? "#cec8db" : palettes.story.paper),
      story.art("关卡图", 360, y + 4, 107, 71, 13),
      story.text(label, 477, y + 8, 131, 36, 18),
      story.text(index === 4 ? "锁定" : "★★★", 477, y + 46, 131, 24, 14)];
  }),
  ...row(["第 7 章", "第 8 章", "第 9 章 · 未解锁"], 16, 712, 607, 88, 8, (label, x, y, w, h, index) =>
    index === 1 ? story.button(label, x, y, w, h, 21) : story.dark(label, x, y, w, h, 17)),
  story.text("●　○　○　○", 268, 803, 146, 23, 15),
  story.button("普通", 18, 832, 112, 88, 19),
  story.dark("困难 · 锁定", 135, 832, 93, 88, 15),
  story.panel("章节通关奖励　6/15", 248, 841, 218, 77, 17),
  story.art("奖励", 472, 841, 148, 77, 16),
];

function componentGrid(ui, labels, columns, x, y, width, height, gap = 6) {
  const rows = Math.ceil(labels.length / columns);
  const cellWidth = (width - (columns - 1) * gap) / columns;
  return Array.from({ length: rows }, (_, index) => labels.slice(index * columns, (index + 1) * columns))
    .flatMap((line, index) => line.map((label, column) =>
      ui.panel(label, x + column * (cellWidth + gap), y + index * (height + gap), cellWidth, height, 15,
        qualities[(index + column) % qualities.length])));
}

const equipmentSheet = [
  equipment.dark("〈 角色", 12, 15, 148, 42, 20),
  ...row(["金币", "晶石", "体力"], 172, 20, 420, 28, 12, (label, x, y, w, h) => equipment.dark(label, x, y, w, h)),
  ...row(["头像", "装备", "队友", "护甲"], 607, 14, 281, 55, 6, (label, x, y, w, h) => equipment.art(label, x, y, w, h, 13)),
  equipment.button("称号", 910, 14, 38, 107, 16),
  equipment.dark("战力", 12, 77, 165, 37, 17),
  ...row(["装备", "宝石", "书籍", "材料"], 182, 72, 344, 46, 6, (label, x, y, w, h) => equipment.panel(label, x, y, w, h, 16)),
  ...row(["提醒", "添加", "锁定", "筛选", "选中", "未选"], 535, 76, 307, 31, 5, (label, x, y, w, h) => equipment.panel(label, x, y, w, h, 12)),
  ...row(["角色", "经验", "侠客", "皮肤"], 12, 135, 530, 56, 7, (label, x, y, w, h) => equipment.dark(label, x, y, w, h)),
  equipment.panel("生命进度", 562, 130, 320, 16, 12, "#f9d479"),
  equipment.panel("法力进度", 562, 150, 249, 16, 12, "#b6d9f4"),
  equipment.panel("经验进度", 562, 170, 154, 16, 12, "#d6e9cd"),
  equipment.panel("", 873, 132, 66, 60),
  equipment.panel("信息面板", 12, 215, 166, 209, 21),
  ...componentGrid(equipment, ["装备槽", "装备槽", "装备槽", "精良", "普通", "装备槽", "装备槽", "锁定", "装备槽", "装备槽"], 5, 192, 213, 342, 63),
  ...componentGrid(equipment, ["晶石", "晶石", "晶石", "武器", "饰品", "护腕", "晶石", "晶石", "晶石", "锁定", "鞋子", "护符", "护甲",
    "书籍", "书籍", "升级", "晶石", "晶石", "材料", "道具", "图鉴", "书籍", "书籍", "书籍", "锁定", "饰品", "晶石", "瓶", "瓶"], 7, 542, 213, 401, 57, 4),
  ...row(["主按钮", "次按钮"], 12, 436, 315, 41, 12, (label, x, y, w, h) => equipment.button(label, x, y, w, h)),
  ...row(["〈 角色", "〈 角色"], 12, 486, 315, 39, 12, (label, x, y, w, h) => equipment.dark(label, x, y, w, h)),
  ...row(["普通", "精良", "稀有", "史诗", "材料", "选中", "禁用"], 545, 494, 399, 38, 5, (label, x, y, w, h, index) =>
    equipment.panel(label, x, y, w, h, 11, qualities[index % qualities.length])),
];

const adventureSheet = [
  town.art("头像", 9, 10, 80, 80, 15),
  town.panel("等级进度", 97, 49, 93, 29, 14),
  ...row(["金币 ＋", "晶石 ＋", "体力 ＋"], 204, 28, 322, 39, 8, (label, x, y, w, h) => town.dark(label, x, y, w, h)),
  town.art("货币袋", 11, 111, 66, 64, 12),
  town.button("主标题卷轴", 87, 90, 342, 102, 25),
  town.dark("菜单", 444, 94, 65, 54),
  ...row(["空白横幅", "空白横幅", "金币"], 12, 210, 491, 55, 9, (label, x, y, w, h) => town.button(label, x, y, w, h, 17)),
  ...row(["★★☆", "☆☆☆", "☆☆☆"], 13, 281, 421, 49, 8, (label, x, y, w, h) => town.dark(label, x, y, w, h, 18)),
  ...row(["锁定", "锁定", "锁定"], 21, 338, 342, 96, 9, (label, x, y, w, h) => town.dark(label, x, y, w, h)),
  town.art("地图路径标记", 386, 294, 138, 139, 15),
  town.dark("宝箱进度　　›", 14, 454, 280, 79, 23),
  town.button("战斗", 317, 455, 83, 75, 19),
  town.button("战斗 · 选中", 410, 455, 104, 88, 17),
  ...row(["首页", "英雄", "战斗", "徽章", "宝箱"], 10, 555, 512, 80, 7, (label, x, y, w, h) => town.dark(label, x, y, w, h)),
  ...row(["首页", "英雄", "战斗 · 选中", "徽章", "宝箱"], 10, 646, 512, 88, 7, (label, x, y, w, h, index) =>
    index === 2 ? town.button(label, x, y, w, h, 16) : town.dark(label, x, y, w, h)),
  ...componentGrid(town, ["底框", "底框"], 2, 11, 754, 169, 89),
  town.panel("空白标签", 192, 755, 112, 36, 15),
  town.button("空白卷轴", 192, 803, 112, 34, 15),
  ...rail(["进度槽", "部分进度", "已满进度", "资源槽"], 329, 753, 187, 20, 7, town.dark),
  ...row(["头像框", "金币", "晶石", "体力", "＋", "提醒", "锁", "星级"], 10, 874, 512, 57, 4,
    (label, x, y, w, h) => town.panel(label, x, y, w, h, 13)),
];

const storySheet = [
  story.art("头像", 11, 16, 80, 80, 15),
  story.dark("玩家等级与进度", 93, 31, 223, 48, 18),
  ...row(["星尘", "金币", "晶石"], 335, 26, 430, 42, 10, (label, x, y, w, h) => story.dark(label, x, y, w, h)),
  story.dark("主页", 773, 24, 55, 46),
  story.dark("〈 返回", 835, 23, 109, 46),
  story.art("剧情标题装饰", 11, 98, 303, 81, 20),
  story.dark("当前章节", 322, 99, 174, 80, 20),
  ...row(["第 7 章", "第 8 章", "第 9 章 · 锁定"], 11, 195, 485, 68, 6, (label, x, y, w, h, index) =>
    index === 1 ? story.button(label, x, y, w, h, 18) : story.dark(label, x, y, w, h)),
  story.text("●　○　○　○", 180, 264, 167, 25, 15),
  story.button("普通", 10, 298, 116, 90, 21),
  story.dark("困难 · 锁定", 133, 299, 105, 90, 17),
  story.dark("通关奖励　6/15", 246, 300, 250, 90, 19),
  ...rail(["序章　★★★　›", "追寻　★★★　›", "回廊　★★☆　›", "尽头　☆☆☆　›", "未解锁"], 515, 89, 260, 57, 4, story.panel),
  ...rail(["章节徽记", "★★★", "★★☆", "☆☆☆", "道具", "导航箭头"], 799, 90, 143, 44, 5, story.panel),
  ...row(["底框", "选中", "描边", "短标签", "空槽"], 10, 399, 557, 36, 5, (label, x, y, w, h) => story.dark(label, x, y, w, h, 14)),
  ...row(["头像框", "圆角框", "角饰", "边框", "横线"], 10, 448, 556, 74, 5, (label, x, y, w, h) => story.panel(label, x, y, w, h, 15)),
  ...rail(["按钮状态", "进度条", "经验条", "分割线"], 578, 398, 198, 27, 6, story.dark),
  ...componentGrid(story, ["宝箱", "晶石", "奖励", "角标", "锁定", "星级"], 3, 788, 398, 156, 50),
];

const chibiResources = ["金币 125,680", "晶石 2,350", "体力 120/120"];
const chibiTabs = ["首页", "战斗", "英雄", "养成", "商店"];
const chibiLoadout = [
  equipment.scene("城镇远景"),
  equipment.art("角色展示", 41, 113, 265, 350, 23),
  equipment.dark("称\n号", 277, 83, 31, 118, 15),
  equipment.panel("战力　128,560", 61, 454, 211, 33, 19),
  ...hud(equipment, "学徒 Lv.28", chibiResources, { start: 186 }),
  equipment.dark("菜单", 485, 61, 42, 42, 14),
  equipment.panel("", 325, 108, 196, 354, 17, "#f7ecd9"),
  ...componentGrid(equipment, ["主武器", "头盔", "护甲", "护腕", "长靴", "饰品"], 2, 338, 123, 170, 87, 6),
  equipment.button("一键装备", 338, 407, 169, 45, 19),
  ...row(["生命 25,680", "攻击 6,320", "防御 4,980", "速度 1,260"], 15, 498, 509, 47, 4,
    (label, x, y, w, h) => equipment.panel(label, x, y, w, h, 14)),
  equipment.panel("", 15, 592, 510, 260),
  ...row(["装备", "宝石", "秘籍", "材料"], 15, 551, 510, 46, 6, (label, x, y, w, h, index) =>
    index === 0 ? equipment.button(label, x, y, w, h, 17) : equipment.dark(label, x, y, w, h)),
  ...componentGrid(equipment, ["长剑", "法杖", "权杖", "短剑", "战甲", "轻甲", "重甲", "护腕", "长靴", "指环"], 5, 26, 613, 488, 80, 6),
  equipment.text("装备数量 32/200", 28, 801, 263, 38, 15),
  equipment.button("分解", 307, 801, 98, 37, 17, "#b6d9f4"),
  equipment.button("强化", 413, 801, 101, 37, 17),
  ...nav(equipment, ["主城", "角色", "战斗", "江湖", "商店"], 859, 1),
];

const chibiInventoryLeft = [
  equipment.scene("林地远景"),
  ...hud(equipment, "学徒 Lv.28", chibiResources, { start: 185 }),
  equipment.dark("邮件", 452, 58, 35, 31, 11),
  equipment.dark("设置", 491, 58, 36, 31, 11),
  equipment.dark("背包", 33, 99, 210, 65, 34),
  equipment.button("关闭", 480, 113, 45, 46, 14),
  equipment.panel("", 11, 160, 519, 665),
  ...inventory(equipment, { tabs: 186, grid: [26, 270, 311, 471], detail: [341, 182, 174, 801], actionsY: 749, colorful: true }),
  ...nav(equipment, chibiTabs, 855, 4),
];

const chibiInventoryCenter = [
  equipment.scene("林地远景"),
  ...hud(equipment, "冒险者 Lv.28", chibiResources, { start: 181 }),
  equipment.dark("背包", 147, 66, 248, 62, 32),
  equipment.panel("", 17, 124, 505, 711),
  equipment.art("玩家头像", 32, 145, 58, 58, 11),
  equipment.text("冒险者\nLv.28", 108, 148, 83, 50, 14),
  ...row(chibiResources, 203, 153, 299, 37, 4, (label, x, y, w, h) => equipment.panel(label, x, y, w, h, 12, "#eee3d6")),
  ...inventory(equipment, { tabs: 218, grid: [34, 295, 294, 456], detail: [338, 215, 165, 815], actionsY: 759, colorful: false }),
  ...nav(equipment, chibiTabs, 861, 4),
];

const chibiInventoryStatus = [
  equipment.scene("林地远景"),
  equipment.dark("背包", 172, 18, 184, 60, 32),
  equipment.art("头像", 10, 79, 75, 75, 13),
  equipment.dark("冒险者 Lv.28", 85, 94, 97, 42, 14),
  ...utilityBar(equipment, ["体力 120/120", "金币 12,345", "晶石 1,234"], 186, 98, 344, 29),
  equipment.panel("", 12, 164, 518, 691),
  ...inventory(equipment, { tabs: 183, grid: [25, 277, 310, 483], detail: [349, 239, 165, 825], actionsY: 780, colorful: true }),
  ...nav(equipment, chibiTabs, 863, 4),
];

const islandRestaurant = [
  coast.scene("海湾与码头"),
  coast.art("海岛餐厅", 224, 226, 262, 315, 22),
  coast.art("伙伴", 314, 454, 108, 169, 16),
  ...hud(coast, "店主 Lv.23", ["贝币 12,450", "食材 1,385", "体力 120/120"], { start: 242 }),
  coast.panel("海岛开业季\n活动剩余时间", 135, 111, 258, 107, 21),
  ...rail(["任务", "活动", "商店"], 14, 135, 72, 78, 13, coast.panel),
  ...rail(["限时活动", "伙伴助手", "每日签到"], 450, 135, 73, 78, 13, coast.panel),
  ...row(["烹饪", "建造", "探索", "订单"], 32, 632, 475, 108, 17, (label, x, y, w, h) => coast.button(label, x, y, w, h, 20, "#f4e3bd")),
  coast.button("开始营业", 126, 753, 292, 88, 32),
  ...nav(coast, ["餐厅", "地图", "伙伴", "收藏"], 856, 0),
];

const islandBuild = [
  coast.scene("山海风景"),
  coast.art("等距岛屿与营地", 93, 185, 366, 486, 24),
  coast.art("头像", 8, 8, 78, 78, 13),
  coast.dark("Lv.28", 19, 66, 56, 25, 14),
  ...row(["金币 89.3万", "木材 43.6万", "晶石 2,680"], 101, 23, 393, 30, 8, (label, x, y, w, h) => coast.dark(label, x, y, w, h)),
  coast.button("＋", 499, 23, 30, 30, 15),
  ...rail(["任务", "成就", "图鉴"], 14, 204, 56, 62, 10, coast.panel),
  ...rail(["活动", "商城", "福利"], 469, 171, 58, 74, 11, coast.panel),
  coast.button("开始建造", 141, 690, 258, 67, 29, "#b6d9f4"),
  ...nav(coast, ["建造", "岛民", "探险", "仓库", "设置"], 824, 0),
];

const forestAdventure = [
  coast.scene("森林小径与远处城堡"),
  coast.art("冒险者", 171, 331, 187, 326, 22),
  coast.art("灵宠", 374, 554, 74, 99, 15),
  ...hud(coast, "冒险者 Lv.31", ["金币 125.6万", "晶石 2,560", "体力 120/120"], { start: 198 }),
  ...rail(["任务", "邮件", "背包", "好友"], 16, 173, 60, 65, 18, coast.panel),
  ...rail(["活动", "商城", "充值礼包", "首充"], 465, 173, 62, 65, 19, coast.panel),
  coast.button("开始冒险", 137, 680, 274, 74, 30),
  ...nav(coast, ["主城", "角色", "战斗", "宠物", "公会"], 815, 0),
];

const martialScenery = [
  town.scene("武馆街巷与远景"),
  town.art("前景石板路", 95, 680, 385, 280, 22, "#e2d8ca"),
  town.art("主角与队友", 138, 222, 301, 423, 24),
  town.art("灵宠", 354, 493, 95, 155, 17),
];

const martialSheet = [
  town.art("头像", 10, 22, 84, 84, 15),
  town.panel("等级进度", 108, 62, 126, 23, 13, "#d6e9cd"),
  ...row(["金币", "晶石", "体力"], 246, 47, 348, 34, 9, (label, x, y, w, h) => town.dark(label, x, y, w, h)),
  town.button("赛季通行证", 601, 18, 101, 90, 17),
  town.panel("活动", 724, 24, 76, 85),
  town.panel("春日庆典", 13, 125, 179, 75, 21),
  town.panel("每日任务　2/3", 227, 124, 219, 91, 21),
  town.panel("训练之路　3/10", 470, 124, 216, 91, 21),
  town.panel("赛季进度　9/21", 14, 236, 245, 80, 19),
  town.button("试炼之塔", 294, 233, 230, 89, 24, palettes.town.paper),
  town.button("开始冒险", 615, 214, 194, 132, 29),
  ...rail(["邮件", "签到", "排行榜", "好友"], 854, 20, 77, 78, 8, town.panel),
  ...row(["新品", "提醒", "锁", "选中", "徽章"], 13, 332, 282, 55, 6, (label, x, y, w, h) => town.dark(label, x, y, w, h, 13)),
  ...row(["圆头像框", "方形底框", "选中框", "空白框"], 317, 335, 270, 65, 6, (label, x, y, w, h) => town.panel(label, x, y, w, h, 13)),
  ...row(["战斗", "战斗 · 按下"], 710, 367, 222, 42, 6, (label, x, y, w, h) => town.button(label, x, y, w, h, 15)),
  ...row(["领取", "领取 · 按下"], 710, 421, 222, 42, 6, (label, x, y, w, h) => town.button(label, x, y, w, h, 15)),
  ...row(townTabs, 10, 426, 370, 83, 4, (label, x, y, w, h, index) =>
    index === 0 ? town.button(label, x, y, w, h, 16) : town.dark(label, x, y, w, h)),
  ...row(["进度条", "星级条"], 395, 430, 279, 25, 7, (label, x, y, w, h) => town.dark(label, x, y, w, h, 12)),
  ...row(["主色", "次色", "默认", "提醒", "选中"], 396, 473, 280, 28, 5, (label, x, y, w, h, index) => town.panel(label, x, y, w, h, 12,
    ["#f5cc86", "#b6d9f4", "#e7d9c8", "#f1b6b6", "#e6dcf3"][index])),
  ...row(["声音", "设置", "关闭", "清除"], 737, 478, 195, 31, 5, (label, x, y, w, h) => town.dark(label, x, y, w, h, 12)),
];

export const REFERENCE_DESIGN_TEMPLATES = {
  "rpg-prototype": template("RPG UI 原型", "rpg", "UI原型", palettes.town, [
    board(1, "春日庆典大厅", TALL_REFERENCE, townBrief, springLobby),
    board(4, "关卡选择", TALL_REFERENCE, "制作竖屏章节选择界面。保持左侧地图路线、右侧关卡详情与奖励，以及地图下方的章节进度和挑战按钮。", stages),
    board(6, "背包原型", LARGE_REFERENCE, `${inventoryBrief} 保留背包外侧的快捷入口和底部试炼入口。`, rpgInventory),
    board(2, "试炼大厅", TALL_REFERENCE, townBrief, trialLobby),
  ]),
  "game-concept": template("游戏概念设计", "concept", "游戏概念设计", palettes.town, [
    board(5, "幻想城镇大厅", LARGE_REFERENCE, "制作原创幻想城镇大厅。保留双侧快捷入口、左侧任务栈、右下活动播报、底部双入口与中间角色的位置。", conceptLobby),
    board(6, "概念 UI 组件板", WIDE_REFERENCE, "制作横版装备 UI 组件板。保留顶部资源条和分类状态、左侧底框、右侧彩色物品格与独立进度条的分区。", equipmentSheet, LANDSCAPE),
    board(1, "冒险大厅方案", NARROW_REFERENCE, "制作原创新题材的冒险大厅。保留角色区、左侧任务和试炼、右侧快捷入口及右下主按钮。", conceptAlternate),
    board(2, "冒险大厅组件板", NARROW_REFERENCE, "制作竖版大厅组件板。依次排列资源、卷轴、关卡地图锁定状态、宝箱进度、两组导航及底部图标。", adventureSheet),
    board(3, "幻想剧情关卡", [341, 512], "制作幻想剧情界面。保持左侧章节立绘与简介、右侧五个关卡、底部章节预览及通关奖励的位置。", storyScreen, [640, 960]),
    board(4, "剧情关卡组件板", WIDE_REFERENCE, "制作横版剧情 UI 组件板。保留左侧剧情和难度奖励、右侧关卡条和图标、底部边框、进度条与奖励状态的分区。", storySheet, LANDSCAPE),
  ]),
  "chibi-ui": template("Q版游戏 UI", "chibi", "Q版游戏UI", palettes.equipment, [
    board(1, "Q版装备", SMALL_REFERENCE, "制作原创 Q 版装备界面。保持左侧角色、右侧两列装备和一键装备、下方战力属性、四个标签和五列物品格，保留分解和强化按钮。", chibiLoadout),
    board(2, "Q版背包", SMALL_REFERENCE, `${inventoryBrief} 使用左置标题、物品品质色格和右上角关闭入口。`, chibiInventoryLeft),
    board(3, "Q版背包 · 居中标题", SMALL_REFERENCE, `${inventoryBrief} 标题居中，玩家信息放在背包面板顶部，使用浅底物品格。`, chibiInventoryCenter),
    board(4, "Q版背包 · 横向状态栏", SMALL_REFERENCE, `${inventoryBrief} 标题和横排状态栏置于背包面板上方，保留多色品质格。`, chibiInventoryStatus),
  ]),
  "game-home": template("游戏主画面", "main", "游戏主画面", palettes.coast, [
    board(1, "海岛经营大厅", SMALL_REFERENCE, "制作原创海岛餐厅主画面。保留顶部活动横幅、左右各三项入口、中央海滨餐厅、底部四个经营入口和开始营业按钮。", islandRestaurant),
    board(2, "岛屿建设主页", NARROW_REFERENCE, "制作等距海岛建设主画面。让岛屿占据中央，保留两侧各三个入口、底部居中的开始建造及五个导航页签。", islandBuild),
    board(3, "森林冒险主页", [289, 512], "制作原创森林冒险主画面。保留城堡远景、中下部主角与伙伴、两侧各四个功能入口和底部开始冒险与五个页签。", forestAdventure),
  ]),
  "martial-lobby": template("热血武侠大厅", "martial", "热血qq", palettes.town, [
    board(2, "热血武侠大厅", TALL_REFERENCE, townBrief, trialLobby),
    board(1, "武侠角色与场景", TALL_REFERENCE, "制作原创国风 Q 版大厅场景与角色。保持同一竖屏构图，远处是街巷，角色群在中央，前景留出石板路。", martialScenery),
    board(3, "武侠装饰与组件板", [1088, 608], "制作横版武侠 UI 组件板。按参考摆放资源、任务卡、试炼和冒险、快捷入口、导航、底框与状态色条，各组件独立清晰。", martialSheet, LANDSCAPE),
  ]),
};
