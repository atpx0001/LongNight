# LongNight v4 · 车库街口

**默认 WebGL2 光照**　[32 组全量材质](lighting-lab/README.md) · [灯位与接入](lighting-lab/FULL.md) · [同机位实机](lighting-lab/REVIEW.md)

**当前雨夜像素版**　[场景接入说明](EMBER.md) · [28 张贴图索引](ember/index.json) · [维修车与车影](VAN.md) · [灯位与光色](LIGHTING.md)

[原工位与独立车对照](proof/van/bay-comparison.png) · [实际东口](proof/van/threshold.png) · [车影三稿](proof/van/shadow-comparison.png) · [车侧与车尾](proof/van/depth.png) · [转身走出车库](proof/van/motion.png)

## 首轮 v4 环境与回退资源

[调整前后](proof/compare.png) · [桌面原图](proof/junction.png) · [812 × 375](proof/junction-phone.png) · [原地转向](proof/junction-west.png) · [六职业同站位](proof/junction-roles.png) · [风格标准与核对记录](STYLE.md)

![同一机位两次 Chrome 试玩的 1× 局部](proof/compare.png)

## 首轮回退资源

客户端使用 `./art/v4/environment/<名称>.png`。本目录根下共 **12 张**，其中十张 RGB、两张带透明度的 RGBA。均为每通道 8 位 sRGB。原图、脚本、预览与文档不参与加载。地图及碰撞沿用[正式街区](../../../shared/config/maps/garage-district.json)。

| 文件 | 像素 | 定位与用途 |
| --- | --- | --- |
| [store-front.png](store-front.png) | 264 × 120 | store-block，宽 250。暗红棚、暖窗货架、右侧卷帘 |
| [pharmacy-front.png](pharmacy-front.png) | 264 × 120 | pharmacy-block，宽 240。薄荷十字、双门和药架 |
| [warehouse-front.png](warehouse-front.png) | 264 × 120 | warehouse，宽 270。橙灯、旧蓝钢门和警示柱 |
| [north-front.png](north-front.png) | 264 × 120 | north-block，宽 370。暖窗盆栽、窗帘、封板、外机和垂线 |
| [metal-wall.png](metal-wall.png) | 128 × 128 | 侧墙。每 96 世界单位水平重复 |
| [concrete.png](concrete.png) | 144 × 126 | 通用南墙，含车库短墙。左端为接缝立柱，每 96 世界单位重复 |
| [pavement.png](pavement.png) | 96 × 96 | 潮湿的蓝灰石板，按 96 × 96 世界网格平铺 |
| [asphalt.png](asphalt.png) | 96 × 96 | 暗色细骨料沥青，按 96 × 96 平铺，标线另绘 |
| [garage-floor.png](garage-floor.png) | 96 × 96 | 水泥地坪，按 96 × 96 平铺并裁入车库 |
| [metal-roof.png](metal-roof.png) | 96 × 64 | 带雨痕的折边钢板，按 96 × 64 平铺并裁入屋顶 |
| [wet-amber.png](wet-amber.png) | 192 × 96 | 透明暖色积水倒影，用在西门、商店与装卸区 |
| [wet-mint.png](wet-mint.png) | 192 × 96 | 透明薄荷色倒影，用在东通道、药房等冷色灯池 |

- [scene.ts](../../../client/src/scene.ts) 的 `facade()` 直接将四栋正立面铺在 `ground[3] → ground[2]`，高 118 像素。侧墙从 `ground[1]` 铺向 `ground[2]`。平铺末段按余长 / 96 截取源图左侧。v4 车库门、短墙同高 84。当前立面使用中等平滑采样。
- 地表和屋顶为正交源图，先在世界空间平铺，再统一投影。两张倒影已在屏幕空间画好，锚点均为 (96,48)，只投影中心、按原有比例缩放，不旋转。底层标线不写入贴图。所有静态材料统一接受一次视域黑雾。
- 门开闭、通道、门槛、油迹、杂草与补给箱仍用现有资源。空调风机、灯池、路标、脚部阴影、选中弧、人物光色和深度遮挡由客户端绘制。

## 制作源文件与核对入口

使用内置 ImageGen 绘制 [正墙母图](source/fronts.png)、[金属侧墙](source/side.png)、[车库短墙](source/service-bay.png) 和 [地表及屋顶母图](source/rain-stock.png)。[完整提示词及参考图路径](source/prompts.json) 随附。构建使用本目录母图，不依赖临时参考图。

[墙面取样矩形](source/rects.json) 和 [地材参数](source/rain.json) 采用左上角 x、y、宽、高。原画按覆盖面积取样到目标格，地表使用冷色阶和有限的接缝过渡。两张积水由 [weather.mjs](tools/weather.mjs) 单独绘制，按固定随机种子生成断续反光。

[四栋建筑投影](proof/projection.png) 使用客户端场景函数离线绘制，固定机位和人物位置方便核对尺度。[正视明暗对照](proof/facades.png) 检查四正墙和重复侧墙。[墙面校验](proof/checks.json) 与 [地材校验](proof/weather-checks.json) 含尺寸、散列、接缝和亮度数据。实际试玩见 [Chrome 运行记录](proof/junction.json)。

## 重建与复测

在仓库根目录运行。前两条命令只校验，无需服务或浏览器。去掉 `--check` 可从母图重建 12 张 PNG。使用 Node 24。预览需要本机 Chrome、client 下已安装的 TypeScript、当前的 v3 和 v4 资源，可设置 `CHROME_PATH` 指定 Chrome。

```sh
node art/v4/environment/tools/slice.mjs --check
node art/v4/environment/tools/weather.mjs --check
```

复测前确保 [本地试玩](http://127.0.0.1:8084/?demo=1) 已运行。脚本使用独立的 Chrome 配置，仅读取现有页面，通过 E 键和鼠标右键操作，覆盖本目录对应的验收图。`demo-before.png` 是调整前存档，不参与重建。

```sh
node art/v4/environment/tools/street.mjs
node art/v4/environment/tools/measure.mjs
node art/v4/environment/tools/preview.mjs
```
