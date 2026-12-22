# 雨夜车库东口 · 实机与接入表

[维修车车位与接地](VAN.md) · [光色与世界灯位](LIGHTING.md) · [贴图索引](ember/index.json) · [校验数据](proof/ember/checks.json) · [参考原稿](../../../design/visual-lab/scenes/ember.png)

Ember 底图共 **28 张 PNG**，15 张 RGB 和 13 张 RGBA，共 3,125,879 字节。客户端按名称载入。母图、索引、制作脚本和验收截图不参与绘制。默认 WebGL2 环境资产另见[32 组光照材质](lighting-lab/README.md)，24 张 Ember 实体表面接收光照，三张碎反光与一张轮影保持独立。Canvas 回退继续使用原图。

## 维修车与工位

- 地图实体 `garage-repair-van` 从 (14344,14316) 起，沿北墙横停，足迹 144 × 64，车头朝世界 +X。车位中心 (14416,14348) 分别对应 [车身](ember/repair-van.png)和[接触影](ember/repair-van-shadow.png)的 (96,140)。二者均为 192 × 208 透明图，按屏幕比例直接绘制。先画影子，车身用自身 alpha 遮挡。不要再生成同位置的通用墙体、灯池或屋顶。见[遮挡与轮胎坐标](VAN.md)。
- [北墙](ember/garage-north.png)为 600 × 126，保留旧钢板、风管、轮胎架和挂灯工作台。[地坪](ember/garage-floor.png)为 400 × 300，保留错落湿痕与嵌地水槽，去掉了旧车影、原停车线和大块固定橙光。动态灯池按[灯位表](LIGHTING.md)接续。全车独立，车身像素不在墙面或地坪内。

## 加载与投影

运行时根目录为 `./art/v4/environment/ember/`。以下文件名均省略 `.png`。保留 v4 旧图作为加载期间回退。以 `garage-district.json` 取实时足迹，按 client/src/model.ts 的 (.70710678, .5) 投影，以下长度均为原始设计像素或世界单位，画布整体缩放另计。

## 五处街沿

贴图 `ember/curbs.png` 一列五格，整图 RGBA 704 × 1920。单格 704 × 384，脚点 (352,244)，落在对应矩形**右下角 g2** 的屏幕点。已投影。在 `drawGroundDetails` 开头、所有路面标线和基底光池之后、`wet-*` 与角色前，按原像素依次画。内沿约两个世界单位延伸至墙脚下，按原顺序画建筑和遮罩可盖住接缝。墙根是静态地表，不加碰撞、深度或新光源。未加载时直接跳过。

| 行 | 取图源矩形 x, y, w, h | 投影所用矩形 |
| --- | --- | --- |
| 0 | 0, 0, 704, 384 | map.garage 整个 400 × 300，只画一次 |
| 1 | 0, 384, 704, 384 | pharmacy-block |
| 2 | 0, 768, 704, 384 | store-block |
| 3 | 0, 1152, 704, 384 | warehouse |
| 4 | 0, 1536, 704, 384 | north-block |

```ts
const tip = this.project(rect.x + rect.width, rect.y + rect.height, camera);
ctx.drawImage(curbs, 0, row * 384, 704, 384, tip.x - 352, tip.y - 244, 704, 384);
```

原来三张 `wet-*` 的规格、位置和透明度不动。街沿层已包括门缝外侧的排水沟、少量临墙环境杂物、门面洇开的薄荷与橙暖碎光。保留车库东口 y=14396…14500 的平坦门槛。

## 三个独立面

沿用 `prism` 原来的三张 surface 与 depth 顶点。墙图均是平面源图，调用 `facade(name, start, end, height, length, false, ctx)` 整面一次，不能平铺。底边即地脚。南墙从 g3 到 g2，东墙从 g1 到 g2（源图左侧落在画面右侧）；下表已经适配方向。高 118。

| wall.id | 南墙 x 递增 | 东墙 y 递增 | 屋顶，已投影 |
| --- | --- | --- | --- |
| pharmacy-block | pharmacy-south | pharmacy-east（十字、店门面向街口） | pharmacy-roof |
| warehouse | warehouse-south（双橙灯卷帘） | warehouse-east | warehouse-roof |
| store-block | store-south（红白棚） | store-east | store-roof |
| north-block | north-south | north-east | north-roof |

屋顶 PNG 为紧贴顶面菱形外接框的透明图，设备、女儿墙和管线均在面内。先铺深蓝底色，再在屏幕坐标 `drawImage(roof, top[3].x, top[0].y, top[1].x-top[3].x, top[2].y-top[0].y)`。不要再调 projectFloor、rooftop 或描边。不另外抬高遮挡。其余远端地标可沿用现有材质。

## 车库可通行

短墙与门沿用原机能，墙和门同高 84。只替换下表指定的大面，其余 20 宽端面和窄压顶用原图。

| 名称 | 文件 | 画法 |
| --- | --- | --- |
| garage-north | garage-north | 南墙 400，一整张内墙工位 |
| garage-south | garage-south | 南墙 400，朝街外墙与暖窗 |
| garage-east-north | garage-east-north | 东墙 80，门洞画面右侧工位 |
| garage-east-south | garage-east-south | 东墙 76，门洞画面左侧陈设 |
| garage-east-passage | east-passage | gate() 中线 x=14654，长 104，橙灯顶框，RGBA 中央镂空 |
| garage-door | west-shutter-closed / west-shutter-open | gate() 中线 x=14274，长 116，破门仅余边框 |

门的绘制与遮罩共用 PNG 的 alpha，保留当前 gate 的 decoration 规则和 x 深度。东口从 y=14396 到 14500 走地，门洞不要加静态底、车或假门。闭门/破门逻辑、视野和碰撞不改。

## 地面与反光

- `pavement`、`asphalt` 为无标线、无底雾的正交 384 × 384 世界平铺图，共用世界原点。前者铺连续街面，后者铺 road 矩形。可按每格截四分之一宽高，取 (i%4,j%4)，或整面 clip 后按 384 铺。取消每 96 格的不透明接缝和旧杂物，标线、斑马线仍由程序破损化。
- `garage-floor` 正交图，一次铺满 garage 矩形 400 × 300。不要再重复贴地格。
- `wet-amber`、`wet-mint`、`wet-sky` RGBA 均为 192 × 144，基准点 (96,32)，投影灯下地面点后直接按屏幕方向绘制，向屏幕下方拖尾。置于路面和标线之后，建筑与角色之前。不做二次投影。天空冷光可弱化至 0.45。
- 车库东门暖光参考 (14664,14448)，移除旧青色入口辉光与蓝色门槛。药房水面碎光可沿用东墙 (14774,14941)。实际十字和仓库双灯以[灯位表](LIGHTING.md)为准。光池在地面绘制，角色由客户端受光。烟雨、灯光、静态贴图随场景只叠一次 50% 黑雾，敌我、交互点和提示另按各自视域显隐。

## 独立维修车 · 桌面 Chrome

[墙内旧车与新车对照](proof/van/bay-comparison.png) · [东口看北墙 1624 × 750](proof/van/threshold.png) · [同角度窄窗 844 × 390](proof/van/threshold-844.png) · [车侧与车尾](proof/van/depth.png) · [出门连续采样](proof/van/motion.png) · [车影对照](proof/van/shadow-comparison.png) · [车头下缘复验](proof/van/joint-comparison.png) · [运行记录](proof/van/desktop.json)

使用本地已编译的 `/?demo=1` 客户端、实体车位和 Spine。复核脚本在独立 Chrome 临时配置中发送键盘与鼠标输入，保留原帧和 1× 裁切。图像配准只用于估计相机位移。详见[车位复核](VAN.md)和[灯光复核](LIGHTING.md)。

## 历史实机资料 · 仅供对照

下列截图记录拆车前的旧版，不能代表独立车辆和新版灯光。[第一轮车影](proof/van/history/shadow-01.png)和[第二轮车影](proof/van/history/shadow-02.png)分别记录独立车的初始接入、单改影层后的画面。

[旧东口全景](proof/ember/east.png) · [旧同位置转身](proof/ember/west.png) · [旧药房](proof/ember/dispensary.png) · [旧门槛](proof/ember/threshold.png) · [旧北墙工位](proof/ember/workshop.png) · [早期两稿](proof/ember/garage-compare.png) · [旧测试数据](proof/ember/desktop.json)

## 原稿与复现

[商铺母图](source/ember/shops.png) · [维修铺](source/ember/service.png) · [独立维修车](source/ember/repair-van.png) · [门](source/ember/gate.png) · [湿路](source/ember/road.png) · [地坪](source/ember/floor.png) · [ImageGen 提示词](source/ember/prompts.json)

[贴图制作](tools/ember.mjs)按[正式地图](../../../shared/config/maps/garage-district.json)尺寸分离三面、裁出门洞、拼接周期纹理并生成反光。[维修车](tools/ember-van.mjs)分别输出车身与阴影。[工位](tools/ember-bay.mjs)只处理空墙与地坪。[街沿](tools/ember-curbs.mjs)在屏幕像素上绘制五套独立墙脚。[校验数据](proof/ember/checks.json)记录非空范围、亮度分位、字节数和 SHA-256。

在仓库根目录使用 Node 24。第一条只读核验，第二条从六张本地母图重建。生产脚本会保留内容相同的文件。旧车母图 `source/ember/van.png` 单独保留在历史素材中，重建时不读取。

```sh
node art/v4/environment/tools/ember.mjs --check
node art/v4/environment/tools/ember.mjs
```

使用已编译且已接入独立车的客户端，在仓库根目录执行下列命令可重拍桌面试玩。需要本机 Chrome，可通过 `CHROME_PATH` 指定浏览器，`LN_QA_PORT` 指定临时服务端口。结果写入 `proof/van/`，保留 `history/` 的原始对照。

```sh
node art/v4/environment/tools/ember-preview.mjs --van
```
