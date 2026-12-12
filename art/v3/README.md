# LongNight v3  ·  停电街区

[1624 × 750 同屏](longnight-gameplay-1624x750-v3.png) · [812 × 375 横屏](proof/half-scale.png) · [九人阵容](longnight-character-lineup-v3.png) · [动作动图](proof/motion.gif) · [街区](longnight-district-night-v3.png) · [场景和图标](proof/scene-and-ui.png) · [四张贴地装饰明暗对照](proof/decorations.png)

![指挥官从车库东南侧看向装卸仓库](longnight-gameplay-1624x750-v3.png)

同屏样张由本机 Chrome 加载仓库的 CityScene、角色播放器、深度遮挡、个人视域、HUD 样式和本目录中的实际 PNG 生成。站位、波次和 HUD 数值来自固定美术测试数据，方便重现。移动端显示比例见[半尺寸预览](proof/half-scale.png)。标题和大厅图由客户端同事在 [menu](menu/) 单独维护。

## 接入入口

**75 张游戏资源 PNG**，其中 9 张静态、34 张动作图集、24 张场景、4 张特效、4 张 UI。预览、验收图片和 menu 另计。原有 68 个游戏 PNG 路径均保留相对文件名和尺寸。新增疾行与重击静态图、四张贴地装饰和技能索引图。详见[版本差异与验收](CHANGES.md)。

| 文件 | 用法 |
| --- | --- |
| [art-index.json](art-index.json) | 完整清单。classes、enemies、objects、scene、fx、hud 包含所有 75 张图。skillVisuals 按 18 个配置 ID 关联动作和图标。 |
| [support-classes-art.json](support-classes-art.json) | 客户端运行时读取。保留解析器需要的 version 1，类、状态列、锚点、效果和技能映射可直接读取。 |
| [wave-survival-art.json](wave-survival-art.json) | 三类感染者动作及搜索、成长图标。现有播放器也可按文件名直接取图。 |
| [proof/checks.json](proof/checks.json) | 校验结果、身高、视域、差分、资源散列。浏览器实际读取 75 张游戏 PNG，加载清单见 [Chrome 记录](proof/chrome-audit.json)。 |

PNG 路径均相对本目录。运行时 URL 前缀为 `./art/v3/`。客户端显式提供总索引和支援索引的 JSON 路由，感染者独立索引可从文件系统或构建步骤读取。PNG 全部使用 RGBA，按最近邻采样。程序按实体脚点渲染，角色贴图不含姓名、地面投影或血条。

## 角色与动作

[基础职业与游荡者逐帧](demo-action-preview.png) · [新增职业逐帧](support-classes-preview.png) · [疾行和重击逐帧](wave-survival-preview.png)

动作路径为 `sprites/anim/{id}-{action}.png`，单格 **128 × 80**，格内脚点 **(64,64)**。第 0 行 FL、第 1 行 BL，FR、BR 绕脚点水平镜像。玩家职业倒地为单行单格，头朝左，右向可镜像。静态图 `sprites/{id}.png` 为 512 × 768，脚点 (256,700)，缩放 0.20。职业面向前左，感染者静态面向前右，普通丧尸取高臂姿，另外两种取移动首帧。

| ID | 识别点 | 移动首帧高 | 射击首帧 FL / BL | 回缩和回正 ms |
| --- | --- | ---: | --- | --- |
| [assault](sprites/assault.png) | 青绿骑行盔、橙黄护目镜、后掠鳍 | 46 | (38,39) / (38,35) | 50 + 50 |
| [sniper](sprites/sniper.png) | 蓝色尖兜帽、单眼镜、两片飘带 | 47 | (20,39) / (20,34) | 60 + 80 |
| [gunner](sprites/gunner.png) | 金色方肩、护面格栅、三列背箱 | 46 | (28,42) / (28,36) | 40 + 60 |
| [medic](sprites/medic.png) | 奶白帽、薄荷发束、十字药包 | 46 | (39,38) / (39,35) | 48 + 58 |
| [engineer](sprites/engineer.png) | 橙色凸脊帽、头灯、工具袋 | 47 | (43,40) / (43,37) | 40 + 52 |
| [commander](sprites/commander.png) | 白色大檐帽、紫披肩、无线电 | 46 | (33,37) / (33,34) | 53 + 58 |
| [zombie_common](sprites/zombie_common.png) | 绿肤、破紫衣、单爪高举 | 45 | 低臂 → 抬臂 → 挥下 | |
| [zombie_runner](sprites/zombie_runner.png) | 红色后掠鬃刺、细长前臂 | 45 | 压低重心 → 冲锋 | |
| [zombie_brute](sprites/zombie_brute.png) | 灰紫宽背、骨刺、两只重拳 | 46 | 双拳上举 → 同时砸落 | |

- 六职共用 walk 4 列、fire 2 列、downed 1 格。medic、engineer、commander 另有 support 3 列，分别递药、下放装置、抬手按无线电。两种指挥支援共用施放姿势。站立取 walk 第 0 列。镜像时格内横坐标为 128 − x。
- 普通丧尸 walk / windup / swipe 为 4 / 2 / 2 列。疾行 walk / windup / charge / hit / downed 为 4 / 2 / 4 / 2 / 1 列。重击用 slam 替换 charge。疾行与重击图集的倒下保留 FL 和 BL 两行。
- 时序服从 [animation.ts](../../client/src/animation.ts) 的实际选择。步行单帧依次为职业 100、普通 150、疾行 100、重击 245 ms。蓄势按进度 35% 换列。支援每列 105 ms，重击每列 80 ms。冲锋按服务端进度分四格。GIF 为便于检查放慢播放。

## 街区与贴地装饰

按[当前地图](../../shared/config/maps/garage-district.json)的 300 × 300 格、每格 96、分块 16 读取。车库、道路、地标和补给坐标从地图及快照取得。世界地面用正交纹理，立面底边贴地，屏幕装饰已经投影。

| 贴图组 | 尺寸、锚点与绘制 |
| --- | --- |
| asphalt、pavement、garage-floor | 48 × 48，各平铺 96 × 96 世界单位。车库地坪裁入 garage。 |
| concrete、metal-wall、metal-roof | 48 × 32，墙沿可见面每 96 重复，屋顶平铺 96 × 64。 |
| store-front、pharmacy-front、warehouse-front、north-front | 64 × 32，分别映射 store-block、pharmacy-block、warehouse、north-block 整个南立面。 |
| west-shutter-closed / open、east-passage | 64 × 32，立面投影高 60。西门在 x 14264–14284、y 14378–14494，按 door.closed 切换。东通道在 x 14644–14664、y 14396–14500。通道和破门中央透明。 |
| warm-threshold、cyan-threshold | 32 × 32，(16,0) 对门槛中点。沿门外方向铺 104 × 64 世界单位。 |
| ammo-crate、medical-crate | 32 × 32，屏幕脚点 (16,26)。商店、装卸区共用弹药图。药店使用医疗图。点位状态由快照控制。 |

**新增四张装饰**放在 [scene](scene/) 中，均为 192 × 96 透明 PNG，已投影，中心锚点 (96,48)，旋转 0。先投影世界锚点，再在屏幕设计坐标中绘制。建议固定世界位置，地面之后、墙和人物之前绘制，统一参与静态层的单次 50% 黑雾。无交互、无碰撞、无需二次倾斜。倒影沿店面疏放，草缝靠人行道，油渍沿车道。避免密铺。

| PNG | 内容 |
| --- | --- |
| [wet-amber.png](scene/wet-amber.png) | 橘黄灯带和不连续的暖色水纹 |
| [wet-mint.png](scene/wet-mint.png) | 偏蓝积水与薄荷色店招碎光 |
| [weeds.png](scene/weeds.png) | 砖缝、低草、碎石、旧纸 |
| [oil-spill.png](scene/oil-spill.png) | 蓝紫油膜和两条断续斜车辙 |

```js
// sx、sy 是地面锚点投影后的屏幕设计坐标
ctx.imageSmoothingEnabled = false
ctx.drawImage(decal, Math.round(sx) - 96, Math.round(sy) - 48)
```

## 交互与图标

- [弹药箱](scene/commander-ammo.png)、[物资箱](scene/commander-supplies.png)、[工程装置](scene/engineer-device.png) 均横排三格，各 40 × 40，脚点 (20,32)。第 0 列时钟等待，第 1 列亮箱菱形或运行波纹，第 2 列开盖对勾或熄灭。宽橙箱三枚弹头，窄蓝箱票券缺口。等待券位与落地倒数由程序文字区分。
- [医疗](fx/medic-heal.png) 三格 48 × 48，(24,42)，每格 120 ms。[装置范围](fx/engineer-range.png) 64 × 64，世界 XY 中心 (32,32)，缩放用实际半径除以 30。 [枪火](fx/muzzle-flash.png) 两格 32 × 24，(4,12)。[挥抓](fx/claw-swipe.png) 两格 64 × 48，(12,24)。两者原图朝右。
- UI 每格 32 × 32。 [HUD](ui/demo-hud-icons.png) 依次为钟、心、弹药、准星、手。[搜索与成长](ui/wave-survival-icons.png) 依次为放大镜、沙漏、完成、火力、体魄、机动。[支援](ui/support-class-icons.png) 依次为治疗、装置、弹药箱、物资箱、券、可用、等待、已领。
- [技能索引图](ui/skill-icons.png) 另含 18 格，按 `art-index.json → hud → skill-icons → icons` 的技能 ID 取列。四个主动支援图形在两套索引中一致。职业详情与感染者预警可通过总索引取用本图，基础 HUD 继续使用前三张。

## 程序绘制与校验

地面道路及边线、井盖和局部反光、细雨、门槛及窗光、楼顶设备、阴影、分面排序、人物局部遮挡、视野和雾遮罩由场景代码负责。姓名、血条、技能提示、弹道、被击闪白、门耐久、搜索与救援进度、冲锋锁线、收拢环、标记、打断、减速、浮字、职业头像裁切、按钮、名单、加点及结算由 Canvas 或 DOM/CSS 绘制。贴图不决定碰撞、数值、遮雾、补给发放和技能结算。

从仓库根目录运行以下检查。需要 Python 3、Pillow、本机 Chrome 及 client 已安装的 TypeScript。绘图源在 [tools](tools/)，actors、district、items、decals 各自重建对应 PNG，gallery 重建图版。Chrome 检查只读取现有 TS、HTML、CSS 和配置，在回环地址使用独立固定场景，不连接正式房间。渲染器继续迭代时应复查采样点。

```sh
python3 -B art/v3/tools/verify.py --index-only
node art/v3/tools/chrome.mjs
python3 -B art/v3/tools/verify.py
python3 -B art/v3/tools/gallery.py
```
