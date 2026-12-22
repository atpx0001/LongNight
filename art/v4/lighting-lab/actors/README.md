# LongNight 雨夜角色光照 · 全量交付

2026-12-16 · [默认入口](http://127.0.0.1:18104/) · [本地试玩](http://127.0.0.1:18104/?demo=1) · [Canvas 2D 回退](http://127.0.0.1:18104/?demo=1&lighting=canvas) · [资源索引](index.json) · [两角色样板归档](PILOT.md)

**12 月 16 日车库东口复核**　[同机位实机](proof/garage-depth-20261216/client-final-1624.png) · [844 宽桌面窗口](proof/garage-depth-20261216/client-final-844.png) · [材质与受光分开对照](proof/garage-depth-20261216/factors.png) · [穿门抽帧](proof/garage-depth-20261216/video-frames.png) · [脚影、朝向和复现步骤](proof/garage-depth-20261216/README.md)

本次只更新突击手背向的法线和材质，保留原路径、Spine、本色、透明轮廓与脚点。[背带、双袋和裤褶分区](src/assault.mjs)跟随原附件。鞋底到腰部的常亮灯衰减、墙端裁切、定位标记与接触影由客户端处理。以下全量预览和运行数据保留 12 月 15 日的记录，接入清单为当前文件。

六职业、三类感染者和一张动态封面共 **20 张 RGBA8 PNG**。在桌面 Chrome 159.0.8154.59、1624 × 750、DPR 1 中复验。默认进入 WebGL2，按 L 可切换画面。首版样板的端口、默认模式和图鉴亮度不用于本轮验收。

[九套动作试光](proof/all-motion.webp) · [原色、法线和材质分区](proof/all-swatches.png) · [实战入口](proof/field-webgl.png) · [警灯与人物](proof/cover-pair.png) · [最终图鉴](proof/guide-final.png)

![实际客户端着色器在战斗尺寸的对照](proof/field-nine.png)

上图调用 12 月 15 日客户端的 SpineActor、ActorLighting 和 SurfaceLight，固定相位重绘角色层。每行依次为东门、药房、仓库和短闪。画面底线标出脚点。街面、阴影和视野的合成结果见下方实机证据。

## 接入清单

| 角色 ID | 复用本色 | 动作 | 附件名 / 独立矩形 | 法线，字节 | 材质，字节 |
| --- | --- | ---: | ---: | ---: | ---: |
| 突击手 `assault` | [332 × 523](../../spine/assault.png) | 7 | 89 / 88 | [58,672](assault-normal.png) | [23,618](assault-material.png) |
| 狙击手 `sniper` | [1016 × 269](../../spine/sniper.png) | 7 | 82 / 82 | [96,216](sniper-normal.png) | [33,672](sniper-material.png) |
| 火力手 `gunner` | [427 × 523](../../spine/gunner.png) | 7 | 85 / 83 | [71,851](gunner-normal.png) | [29,987](gunner-material.png) |
| 医疗兵 `medic` | [300 × 1030](../../spine/medic.png) | 9 | 129 / 124 | [107,203](medic-normal.png) | [44,384](medic-material.png) |
| 工程兵 `engineer` | [332 × 1033](../../spine/engineer.png) | 9 | 141 / 137 | [128,914](engineer-normal.png) | [52,321](engineer-material.png) |
| 指挥官 `commander` | [665 × 524](../../spine/commander.png) | 9 | 136 / 130 | [115,290](commander-normal.png) | [49,493](commander-material.png) |
| 普通丧尸 `zombie_common` | [284 × 1033](../../spine/zombie_common.png) | 8 | 108 / 107 | [112,046](zombie_common-normal.png) | [35,258](zombie_common-material.png) |
| 疾行感染者 `zombie_runner` | [491 × 1032](../../spine/zombie_runner.png) | 12 | 196 / 196 | [191,165](zombie_runner-normal.png) | [61,568](zombie_runner-material.png) |
| 重击感染者 `zombie_brute` | [2033 × 332](../../spine/zombie_brute.png) | 12 | 203 / 201 | [255,992](zombie_brute-normal.png) | [85,310](zombie_brute-material.png) |
| 封面 `garage-night` | [1846 × 852](../../../v3/menu/garage-night.png) | 25 个活动裁片 | 66 个分区 | [102,464](garage-night-normal.png) | [102,160](garage-night-material.png) |

- 九套角色合计 1,552,960 字节。封面 204,624 字节。总计 **1,757,584 字节**，约 1.68 MiB，较之前两人样板净增 1,251,499 字节。原四张角色样板图与验收时的 SHA-256 相同。无需另拉底色图、索引、源文件或证据。
- 全部解码为 RGBA8 的理论数据量为 37,748,072 字节，约 36.0 MiB，其中九套角色约 24.0 MiB。这是新贴图各一份的占用，不含底图、驱动复制、缓存和画布。客户端烘焙封面明暗两帧后释放封面 WebGL 纹理。
- 同名的 `-normal.png`、`-material.png` 逐像素对齐原单页 Spine 图集或整张封面。保留直通 alpha 和最近邻采样。法线 RGB 分别是未旋转附件的右、上、朝镜头。平面是 (128,128,255)，客户端用 `normalize(rgb * 255 - 128)` 解码，按附件变换旋转并只做一次水平镜像。材质 R 为粗糙度，G 为高光强度，B 为自发光遮罩。两图的 A 同本色，合成只应用一次覆盖率。
- [索引](index.json)记录原文件、校验值、每种材质颜色、动作到附件的映射 `clipAttachments`、附件到插槽和原矩形的映射 `attachments`。共享矩形另标 `aliasOf`。默认配置中的正面步行会使用 Spine 初始姿势的附件。工程兵支援装置的后两格映射到 `placed-kit`。普通丧尸前后侧各有一只鞋复用同一矩形。
- 继续使用原 Spine 4.2.43、256 × 200 帧、脚点 (128,168) 和 0.5 倍显示。战斗画布为 256 × 224，脚点 (128,176)。图鉴缓冲为 256 × 208。原动作、骨骼、图集、本色、场景、界面和玩法文件均未改动。

## 可编辑分区

[头部和躯干地标](src/landmarks.mjs) · [七套角色分区](src/crew.mjs) · [公用法线与两套原样板](src/surfaces.mjs) · [封面轮廓](src/cover-shapes.mjs) · [封面表面模型](src/cover.mjs)

- 突击手分开短发、脸颊、肩章和双袋。狙击手银马尾按发束走向分面，披肩从肩头向破边展开。火力手裸臂以肌群建面，胸前带扣和背部箱包回应不同宽度的高光。
- 医疗兵区分棉布、帆布包、十字织标和瓶身。工程兵区分镜片、翻领油布、手套、工具和装置外壳。指挥官保留两条分开的围巾飘带、发束和腰扣。
- 普通丧尸为秃顶、眼眶、格衬衫和外露筋腱。疾行者把破兜帽和衣摆按织物处理。重击者沿用头盔、肩甲卷边、手臂和背带。三类感染者分别保留 18、30、30 个正面眼部发光像素。背向、倒下和人类附件均无自发光。
- 封面按原画的 25 个活动裁片和 41 个静态区域划分。医疗背包、橙工具服、护目镜、围巾、前臂、手台、裤腿和靴子采用局部体积，另画车身、挡风玻璃、灯芯、轮胎、卷棚、墙面、湿街和工具箱。游戏界面与肖像使用原有图层。

## 12 月 15 日实机与测量

### 战斗与短闪

[WebGL2 实机](proof/field-webgl.png) · [同机位 L 回退](proof/field-canvas.png) · [160 组定相位测试](proof/field-nine.json) · [5,152 个姿态的着色器扫描](proof/field-sweep.json) · [高亮局部对照](proof/field-flash.png)

1. 按原图集和初始姿势检查 80 条动作，1,169 个附件名对应 1,148 个独立矩形。有覆盖的 1,107,769 个源像素中有 4,745 个半透明像素，两种贴图的覆盖率和本色逐字节一致。法线编码后最大长度误差 0.005227。
2. [独立试光台](proof/all-measurements.json)复用客户端 SpineActor，在正背和镜像下对每个动作取 25 个相位，另测六职业移动时瞄准与非瞄准步态，共 5,152 个姿态。三图经骨骼变换后，alpha 差异、空帧、触边均为 0。暖、绿、短闪三色共 480 组移灯试验，增亮重心全部跟随光源向右移动，幅度 3.577–13.464 个设计像素。独立试光台用于检查方向和分区，亮度以正式着色器为准。
3. 正式客户端模块在同样的 5,152 个姿态上各绘一次街面、东门、药房与近身短闪，共 20,608 张角色层。每种条件统计 8,537,320 个 alpha ≥ 240 的像素样本。与街面比较，各条件 alpha 变化均为 0。三通道同时 ≥ 250 的像素在东门和药房均为 0。短闪峰值为 12,819 个，约 0.15%，三个通道同时达到 255 的像素为 0。短闪有 4,308 个样本的红通道达到 255。
4. 亮部限制集中在医疗兵白布。定相位检查的背向待机镜像为 36 / 1,542 个近白像素，独立把材质 G 清零后仍为 27 个。18 组医疗兵样本总数从 226 降至 177，主因是近距离直射白布。扩展到所有相位后，背向瞄准步行镜像第 0 相位达到 38 / 1,284 个，约 2.96%，最大连片 29 个。红十字仍可读，保留已确认的战斗光感。初次把任一近白像素都判为失效，复核改为同时记录近白、单通道饱和、全白和连续区域，未通过调暗底色抵消短闪。
5. 160 组定相位测试中，开火姿态用本职业挂点。其余动作和感染者使用相距 48 个世界单位的队员短闪。65 ms 取衰减，115 ms 取结束，结束时全部恢复到闪前读数。此处只测角色受光，不含伤害白闪。实时开关时动作会继续，定量对照使用客户端模块另画同一相位。

### 封面、图鉴和大厅

[封面实机](proof/entry-webgl.png) · [警灯同姿态](proof/cover-pair.png) · [图鉴终版九人](proof/guide-nine-final.png) · [终版加载和边缘记录](proof/entry-final.json) · [图鉴前后读数](proof/guide-compare.json)

- 客户端根据封面原画和两张数据图在 GPU 上生成警灯明暗两帧，人物裁片共用动作时刻并按警灯权重混合。0.05 s 和 2.48 s 两个时刻比较，指挥官围巾平均增加 26.95 和 26.26 级，臂侧增加 10.62 和 9.72 级，工程兵外套约 4.4–4.7 级，医疗兵袖口约 0.1 级。六个时刻另测单独的人物层，明暗端点各约 10 万个有覆盖像素，至多 4 个像素的 alpha 值不同。半亮帧与两端均值的最大偏差为 1 级，没有重叠加厚的轮廓。封面使用原画两端插值，手臂旋转时沿用裁片上的局部受光。
- 终版图鉴两灯强度由客户端从 0.87、0.78 降到 0.76、0.68。九个角色实测连续两次截图均有动作变化，20 张贴图下载内容与索引 SHA-256 相符。重击者 144、768、1440 ms 同相位对照按 Rec.709 亮度 ≥ 235、alpha ≥ 240 统计，高亮像素从 247、241、241 降为 165、174、162。图鉴人物层 alpha 和右半屏名单肖像像素差异均为 0。仅图鉴灯光调整，战斗灯光保持一致。
- [客户端 144 ms 调整前](../../../../client/evidence/district-light-20261215/guide/before-144.png) · [调整后](../../../../client/evidence/district-light-20261215/guide/after-144.png)。[首轮图鉴](proof/guide-webgl.png)、[首轮九人](proof/guide-nine.png)和[首轮入口](proof/field-entry.json)保留作过程对照，最终亮度见[终版截图](proof/guide-final.png)。
- 另目视复核客户端提供的[四人大厅](../../../../client/evidence/district-light-20261215/room-741233/lobby.png)、[联机场景](../../../../client/evidence/district-light-20261215/room-741233/battle-180500.png)、[街面](../../../../client/evidence/district-light-20261215/stage-b/street.png)、[车前短闪](../../../../client/evidence/district-light-20261215/comparison/webgl2-1624-hood-peak.png)和[药房转身](../../../../client/evidence/district-light-20261215/comparison/webgl2-1624-pharmacy-turn.png)。人物脚影贴地，药房转身后灯位留在招牌侧，车前短闪集中在迎光手臂。四人联机、整图物件、遮挡与视野、性能和硬件降级的系统验收由客户端负责。

## 复现

在仓库根目录使用 Node 24、pngjs、sharp、Playwright 和桌面 Chrome。离线依赖路径见[角色发布说明](../../ember-actors.md#发布与复验)。客户端已构建且从本机端口提供完整素材。命令只写本目录。重建贴图时另运行 `node src/bake.mjs --write`，下面第一条 Node 命令默认只读校验。图鉴前后对照使用上述客户端留存的同帧截图。

```sh
cd art/v4/lighting-lab/actors
export LONGNIGHT_URL=http://127.0.0.1:18104/
node src/bake.mjs
node src/garage-depth.mjs
node src/garage-frames.mjs final 1624
node src/garage-frames.mjs final 844
node src/garage-video.mjs
```

以下是 12 月 15 日归档用的命令。旧截图和统计保留当时的客户端版本。

```sh
node src/study.mjs
node src/field.mjs
node src/field.mjs --sweep
node src/entry.mjs
node src/guide.mjs
```

[构建和映射](src/bake.mjs) · [独立试光](src/study.mjs) · [正式着色器](src/field.mjs) · [入口、警灯与图鉴](src/entry.mjs) · [同相位图鉴核验](src/guide.mjs) · [主美灯位与材质标准](../../environment/lighting-lab/STYLE.md)
