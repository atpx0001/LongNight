# 车库东口 · 雨夜角色交接

[东口桌面 Chrome 原屏](proof/ember-east.png) · [原版与雨夜正背面](proof/ember-sheet.png) · [动作与接地](proof/ember-motion.png) · [48 帧循环](proof/ember-cycle.webp)

[光色联验与遮挡诊断](ember-light.md) · [同姿态材质修正](proof/ember-light-comparison.png) · [四处灯光](proof/ember-light-swatches.png) · [东门至药店实机](proof/ember-light-route.webp)

战斗与图鉴已共用 [9 张雨夜 Spine 图集](spine/)。原生工程、骨架和 80 条动作时间轴保留。贴图在头、上下臂、衣摆、躯干、装备、手套、腿和靴子的局部坐标中加工，缝线与小块高光随各自部件运动。站稳与跨度最大的几帧都保留深色鞋底。待机上身和步行腿脚混合时，共用相同的服装配色和材质。

## 东口辨识点

| 角色 | 正面、背面与动作要点 |
| --- | --- |
| [指挥官](spine/commander.png) | 青绿长围巾上沿断针，肩标与腕表呼应。背向呼叫支援时围巾与深灰衣背分开。 |
| [医疗兵](spine/medic.png) | 暖白背包、深色束带和砖红十字。肩章与伸手递出的医疗包同色，青灰长裤压低明度。 |
| [工程兵](spine/engineer.png) | 橙黄翻领和断续反光袖带，冷色护目镜、红褐工具包与浅钢工具。背向下蹲仍读得到外套和袋口。 |
| [突击手](spine/assault.png) | 栗发、橄榄衣、橙红臂章和斜挎带。双臂抬起时保留臂章亮线。 |
| [狙击手](spine/sniper.png) | 银灰马尾、靛蓝披肩、破边浅线和袖部小星纹。背面长发与披风各占一个明度层。 |
| [火力手](spine/gunner.png) | 深肤色裸臂、肩部旧纹、沙色交叉带与后腰带扣。褐色小块高光落在手套和腕部。 |
| [游荡者](spine/zombie_common.png) | 褪色酒红格衫、裸露头皮和小暖眼光。抬臂时用指骨亮点勾出挥抓方向。 |
| [疾行者](spine/zombie_runner.png) | 深红兜帽、窄亮条、长臂和冷灰皮肤。冲锋时保留向后扬起的布条。 |
| [重击者](spine/zombie_brute.png) | 暗铁灰工装、锈红交叉背带、磨损安全帽与划伤的肩甲。抬手时分离双臂，暖灯下与工程兵区分。 |

## 接入与运行时光照

- 游戏沿用 `art/v4/spine/{id}.png` 九张单页图集。保持文件名和尺寸、区域坐标、透明度、骨架 JSON、动作、手脚轴点及镜像规则。不增加加载项。原生 Spine 工程在 `art/spine42`，本轮只读。图鉴走同一资源，静态头像不走这套光照。
- 保留人物基准 `actorLayout.v4.scale = 0.5`，角色锚点 (128,168)。绘制缓冲区 256 × 224，含上 8 下 16 留白，锚点 (128,176)。人物站高约 71–75，普通、疾行、重击约 69、64、80 设计像素。按原骨架脚点接地。Spine 附件用最近邻，仅最终缩放时采样一次。不可独立放大衣服、鞋或某一个骨骼。
- 按 1624 × 750 桌面比较，[选图](../../design/visual-lab/scenes/ember.png) 中三位队员高度约 130–142，约为[旧实机](../../design/visual-lab/scenes/current.png) 的 1.8 倍。两者取景不同。东口同机位验收先保持场景尺度和足点。若决定拉近镜头，请由客户端统一处理世界投影、拾取、标签和可见性，不要单改人物放大倍率。
- 贴图保留色块和缝线，收弱旧稿自带的高亮彩边，手、鞋、肩甲及发梢保留小范围材质对比。光向、投影与湿路反光由客户端处理。灯位、衰减和叠色遵循[统一光色规范](environment/LIGHTING.md)。多盏灯按同一脚点在世界里取样，水平镜像时光源仍在原位。
- 只在本人视野与墙门裁剪后，为可见角色产生投影、反射和边光，离开视野后同步停止绘制。保留原 120° 扇区和一次 50% 黑雾。禁止把雾层烘进角色或给角色投影再盖一次黑雾。

桌面客户端已有 [ActorLighting](../../client/src/actor-light.ts) 和 [SpineActor](../../client/src/spine-actor.ts)。复核重点是朝向反转时的受光侧、门后遮挡、视野边缘倒影随本体消失，以及脚底接触。无须新增着色器、逐帧贴图、3D 模型或运行时依赖。

## 发布与复验

**每次从原生工程重新导出后，重新运行下列第一条命令。** 常规 Spine 打包会写回母稿配色。[部件绘制](tools/ember-paint.mjs)、[材质校准](tools/ember-neutral.mjs) 和 [发布脚本](tools/ember-build.mjs) 从 `art/spine42/{id}/images` 读取原切片，按当前 ATLAS 放回原区域。可重复执行，颜色不会叠加。更改切片轮廓、图名或朝向后，复核 `poseKeys`、肩标、表带、包标与眼点的局部坐标。单独调整现有时间轴不需要重画标记。

在仓库根目录使用 Node.js 24.19。离线绘制需要 `pngjs@7.0.0`，[桌面验收](tools/ember-proof.mjs)和[灯光复测](tools/ember-light-study.mjs)另需 `playwright@1.62.1`、`sharp@0.35.6` 和本机桌面 Google Chrome。依赖可以存放在独立目录，令 `NODE_PATH` 指向相应的 `node_modules`。若只检查现有发布图，从第二条命令开始。

```sh
node art/v4/tools/ember-build.mjs --write
node art/v4/tools/ember-build.mjs
node tools/spine42/pack-runtime.mjs --check
node --test tools/spine42/runtime.test.mjs client/tests/actor*.test.mjs client/tests/scene-vision.test.mjs
```

启动已构建的本地客户端后，按实际端口刷新验收图。

```sh
LONGNIGHT_URL=http://127.0.0.1:8084/ node art/v4/tools/ember-proof.mjs
```

- [图集核验](proof/ember-checks.json) 覆盖 1,169 个区域，其中 1,148 块独立。透明通道改动为 0。九张 PNG 合计由 3,156,006 降到 2,897,156 字节，解码后与绘制稿 RGBA 逐像素一致。含骨架和索引共 3,864,227 字节。验收图和工具不计入游戏加载。
- [桌面 Chrome 核验](proof/ember-chrome.json) 记录 27 个资源，未出现加载或页面错误。80 段各采 25 个时点，另加六职业前后向、瞄准与自由步行共 576 个时点，总计 2,576 个姿态。旧版与雨夜版逐像素比较，透明轮廓差异和缓冲区触边均为 0。Spine、角色及视野回归 41 项通过。
- 东口原屏来自 `?demo=1` 的 1624 × 750 游戏画布。对照页和动图调用客户端现有骨骼、步态与灯光模块，动图左侧药店薄荷光行进，右侧暖光支援、开火及感染者蓄势攻击。动图固定世界脚点，按动作归一进度慢放，便于看手脚。对局时长、联机视野及门后目标隐藏仍以客户端联机验收为准。
