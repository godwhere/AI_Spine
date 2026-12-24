# Unity 导出与 Spine 编辑

## 选择导出格式

| 格式 | 用途 | 内容 |
| --- | --- | --- |
| Spine 运行时资源包 | 接入对应版本的 Spine 运行库 | 原骨架、Atlas、烘焙后的 PNG |
| iSpine 可编辑工程 | 在 iSpine 继续修改和备份 | 原始资源、替换原图、校准参数、形象参考和描述 |
| Unity 资源包 | 导入安装了 spine-unity 的 Unity 工程 | JSON / `.skel.bytes`、`.atlas.txt`、PNG、导入说明 |

在编辑器中点击「导出」，选择「Unity 资源包」。导出会烘焙当前部件校准后的贴图，保持原骨架的网格、权重、皮肤和全部动画数据。PNG 文件名、Atlas 页面引用、旋转和 PMA 设置保持一致；检测到文件名冲突会明确报错。

## 在 Unity 中使用

1. 为 Unity 工程安装与骨架版本匹配的官方 spine-unity 运行库。目前内置模板的骨架版本为 4.3.x。
2. 解压导出的 ZIP，将骨架、`.atlas.txt` 和全部 PNG 一起放入 Unity 的 Assets 文件夹，保留子目录结构。
3. 按包内 `README-Unity.md` 配置贴图透明度和材质。直通透明度与预乘透明度需要和实际 Atlas、材质及项目颜色空间一致。
4. 让 spine-unity 创建 Atlas、材质和 SkeletonDataAsset，再拖入场景并选择动画。

JSON 骨架保持 `.json`；二进制骨架使用 `.skel.bytes`；Atlas 使用 `.atlas.txt`。导出 ZIP 不包含 Unity 工程生成的 `.meta` 或序列化资产，因此不是 `.unitypackage`。

官方流程：[spine-unity 资源导入](https://esotericsoftware.com/spine-unity-assets)。

## Echo 的首页与详情立绘

Echo 的格蕾丝使用两份 **Spine 运行时资源包** 和游戏内的 UGUI 播放器。iSpine 保留可编辑骨架，游戏构建时只需要烘焙后的图集、材质和动作数据。上面的 Unity ZIP 是给安装了 spine-unity 的项目用的。以下路径均相对 Echo 游戏仓库。

### 烘焙与更新

1. 先按[待机与点击动作的衔接](idle-transition.md)核对实包和肩线分工。格蕾丝取 `002-grace-idle-v1-aligned` 的 `idle` 和 `002-grace-goggles-v6` 的 `adjust`。旧 V1 留作垂手对照。重导时一起检查脸、肩峰、腋下、衣领和镜框的拆件，按实际像素确认版本。
2. 在游戏根目录运行 `node Tools/bake_grace_portrait.mjs /path/to/AI_Spine`。脚本需要 `pngjs` 和 iSpine 已安装的依赖。它会写入 `Assets/EchoGenesis/Content/Art/Characters/002_Grace/Portraits/Live/`。更新同名资源保留 `.meta` 和 Prefab 引用。此脚本针对格蕾丝的单页、方形画布和静态图集区域。换角色先适配输入、画布和图集限制。
3. 拆件按尺寸和解码像素去重，再映射 UV。两段共用 `Grace.png`。每套网格保存一次拓扑与 UV，按 60 Hz 采样最终蒙皮顶点、显隐、透明度、附件和绘制顺序。包含结束点的 `PhaseV1.bytes` 有 577 帧，`AdjustV6.bytes` 有 265 帧。检查 Y 轴、图集边距和越界，避免外伸手指被截断。采样频率和设备实际帧率分别记录。

### 页面与点击

- 在源 Prefab 的原立绘节点下绑定 `LivePortrait`，保留父级缩放、裁切和页面转场。切换时关闭旧图，处理未完成的异步加载。不要在运行时重复创建角色或改生成后的页面副本。
- `HomePanel → CharacterPortrait → Grace` 固定展示 002，队长变化只影响队伍相关数据。首页绑定待机、单次动作和 `Silhouette.bytes`。点击时从当前待机相位收回起手，用非缩放时间推进。刷新资料不重新起播，离页停动作，再进恢复待机。
- `CharacterDetailPanel → hero-figure → Grace` 仅在查看 002 时显示，绑定同一份待机和图集，关闭点击和交互资源。切到其他角色恢复原有加载流程。展示哪个角色、用哪段动画、接受哪些输入分别由页面决定。
- `Assets/EchoGenesis/Presentation/LivePortrait.cs` 先检查 UI 遮罩，再用当前可见三角形反算点击点的 UV，查询图集的 256 × 256 透明度占用表。忽略加色光效，透明区留给下层按钮。占用表是近似值，细发丝、腋下空隙和按钮边缘要在目标尺寸点测。
- `Assets/EchoGenesis/Content/UI/LivePortrait.shader` 接收直通透明度图集，在输出时预乘，单独处理镜片加色。核对模板遮罩、矩形裁切、整页淡入淡出和首帧。曾遇到编辑器第一次显示遮罩材质时闪青色，现有着色器使用 `editor_sync_compilation`。保留冷启动第一帧和预热后的截图作对照。

### 在实际页面复查

在匹配游戏工程版本的 Unity 竖屏 GameView 中，从待机中段点到动作结束，录像覆盖起手和回落前后。以 1170 × 2532 为例，检查全身、脚底和跨语言的姓名排版。把切入与回落各自前后几帧按同一机位拼排，对齐肩峰、袖章斜带和领口，再放大眼睛、腕指检查。对照游戏仓库的 `Docs/UI_PANEL_AUTHORING.md` 和以下 PlayMode 用例，另外手测不同相位、连点、离页与冷启动。

| 用例 | 复查内容 |
| --- | --- |
| `GraceRespondsOnceOnHomeThenResumesIdle` | 点人物只播一次，回到待机，透明区和相邻按钮可用 |
| `HomeViewShowsGraceRealStoryProgressAndBilingualTextWithoutWrites`、`TeamEditorFiltersCancelConfirmAndRestart` | 换队长后首页仍是格蕾丝，中英文显示与真实账户数据一致 |
| `CharacterPortraitStageKeepsAuthoredLayoutAndNavigationInBothLanguagesWithoutWrites` | 详情切换角色，确认裁切、位置、只播待机和旧立绘释放 |

格蕾丝这条路径在 Unity Editor 的 GameView 验证过。移动端材质、帧耗、显存、安装包与触控体验仍需目标设备验收。

## 需要 `.spine` 源工程时

iSpine 的可编辑 ZIP 是本软件的工程备份。需要调整骨骼、权重或动画关键帧时，在匹配版本的官方 Spine 编辑器执行：

1. 使用 Texture Unpacker 将 Atlas 和 PNG 解包为独立图片。
2. 使用 Import Data 导入 JSON 或二进制骨架。
3. 将 Images 路径指向解包图片，检查动画和网格。
4. 保存为真正的 `.spine` 工程。

运行时数据没有包含的编辑器信息无法完整恢复，例如未导出的非必要网格信息。iSpine 不直接写出专有 `.spine` 文件。

官方说明：[Import Data](https://esotericsoftware.com/spine-import)、[骨架数据重新导入与图集解包](https://esotericsoftware.com/blog/Importing-skeleton-data)。

## 当前验证范围

悟空的 Unity ZIP 已实际下载，在独立的工作台窗口重新导入，并再次导出；两次 ZIP 逐字节一致，保留 49 个区域、7 个动作和 2 个皮肤。二进制、嵌套多页面、旋转、PMA、命名冲突及 worker 导出有自动检查。悟空这条 spine-unity 导入及场景播放路径仍待 Unity 编辑器验收。
