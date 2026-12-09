# LongNight 卡通美术第二版

## Demo 静态贴图

每个文件都是 512 × 768 透明 RGBA PNG。四张图共用脚底锚点 **(256, 700)**，单位为图片像素，原点在左上角。投影得到脚底位置 `(x, y)` 后，按缩放系数 `s` 将图像左上角放到 `(x - 256*s, y - 700*s)`。

| ID | PNG | 画面识别点 |
| --- | --- | --- |
| `assault` | [突击手](sprites/assault.png) | 青肩、短枪、琥珀标记模块 |
| `sniper` | [狙击手](sprites/sniper.png) | 蓝色三角披肩、长枪与镜筒 |
| `gunner` | [火力手](sprites/gunner.png) | 赭色方肩、宽体、方弹盒 |
| `zombie_common` | [普通丧尸](sprites/zombie_common.png) | 绿肤、破损紫衣、弓背、单手高举蓄势 |

1624 × 750 的设计画面可先用 `s = 0.20`，四张贴图的可见高度约为 43–47 px。在 Canvas 2D 中缩放绘制时，关闭 `imageSmoothingEnabled` 可保留像素边缘。前三张为持枪静态帧，第四张为挥抓前摇静态帧。设定图使用这四张交付原图排版，顺序与上表一致。

## 场景与坐标

- [1624 × 750 车库同屏样板](longnight-gameplay-1624x750-v2.png)采用录像参考的远镜头比例，人物可见高度约占画面高度的 4–7%。路面保持开阔，命中反馈集中在接触点。
- [45° 街区夜景](longnight-district-night-v2.png)用于对齐地标、材质简化和场景配色。
- [角色设定图](longnight-character-lineup-v2.png)用于比较四种剪影与装备。
- [服务端坐标平面图](../longnight-district-plan-v1.png)继续用作关卡定位依据。西侧暖色卷帘门初始关闭，位置为 `x=1400–1420, y=842–958`。东侧青色通道常开，位置为 `x=1780–1800, y=860–964`。街区夜景和同屏样板均为美术概念图，关卡遮挡与碰撞由服务端坐标决定。

## 生成提示词要点

使用内置 ImageGen 并输入两张用户提供的原图。参考一用于紧凑人物比例、深色像素轮廓和暗背景上的职业配色。参考二用于能同时看见屋顶与立面的 45° 投影、车辆与建筑比例、短投影及零散的旧金属和植被纹理。角色贴图沿用同屏样板里的原创造型，使用硬边像素簇。夜景以午夜深蓝为底，暖色标出关闭的西卷帘门，青色标出常开的东通道。街道保留大块净空，补给箱靠颜色和箱体标记辨识。

录像的 3 秒抽帧作为最终横屏样板的尺度参考，用于人物相对高度、敌人之间的留空和命中反馈范围。

## Canvas 场景组件

[素材总览](scene/preview.jpg) · [按服务端足迹拼装的关门与破门对照](scene/garage-composite.jpg)

独立 PNG 位于 `art/v2/scene/`。沿用 `scene.ts` 的投影、深度排序和挡视淡出。静态图缩放时采用最近邻采样。

| 图像 | 尺寸 | 定位和绘制 |
| --- | --- | --- |
| [柏油](scene/asphalt.png)、[人行铺地](scene/pavement.png)、[车库地坪](scene/garage-floor.png) | 48 × 48 | 地面 XY 纹理。每张对应 96 × 96 世界单位，从世界原点按 96 对齐平铺。使用现有地面变换和区域裁剪，车库地坪裁到 `map.garage`。路面标线可继续由客户端绘制。 |
| [西卷帘门关闭](scene/west-shutter-closed.png)、[西卷帘门破开](scene/west-shutter-open.png) | 64 × 32 | 同一门面 UV 矩形。沿固定 X 的墙面映射，图片左右对应世界 Y 的起点和终点，底边贴地，推荐高度 60 设计像素。按 `door.closed` 选择，破开帧中央透明，只保留顶灯、横梁和侧轨。 |
| [东通道标志](scene/east-passage.png) | 64 × 32 | 与西门使用相同的墙面映射。沿地图东侧两段墙之间的开口绘制，门洞中央透明。底边贴地。 |
| [暖色地灯](scene/warm-threshold.png)、[青色地灯](scene/cyan-threshold.png) | 32 × 32 | 半透明地表贴图。原图顶边中点 `(16, 0)` 接门槛中心，图片纵轴指向门外。门槛处先按 104 × 64 世界单位铺在地层，西门朝负 X，东门朝正 X。 |
| [弹药箱](scene/ammo-crate.png)、[医疗箱](scene/medical-crate.png) | 32 × 32 | 已带视角，直接在屏幕空间绘制。源图脚点 `(16, 26)` 对齐服务端补给中心的投影。可从 1× 绘制起步，冷却、选中和剩余时间沿用现有状态与 UI。 |
| [混凝土](scene/concrete.png)、[金属屋顶](scene/metal-roof.png)、[金属墙](scene/metal-wall.png) | 48 × 32 | 映射到现有矩形挤出的屋顶或立面。建议屋顶 96 × 64 世界单位平铺，立面每 96 世界单位重复一次，纵向贴合立面高度。车库只给现有墙段贴材质，保留内部可见。 |
| [商店](scene/store-front.png)、[药店](scene/pharmacy-front.png)、[仓库](scene/warehouse-front.png)、[北侧建筑](scene/north-front.png) | 64 × 32 | 每个世界矩形可见的南面各映射一次。底边贴原足迹，立面高度沿用客户端；另一面可用通用墙纹理。对应 ID 为 `store-block`、`pharmacy-block`、`warehouse`、`north-block`。 |

立面贴图可用 `ctx.transform((B.x-A.x)/w, (B.y-A.y)/w, 0, H/h, A.x, A.y-H)` 后在局部坐标 `(0, 0)` 绘制原图。这里 `A`、`B` 是投影后的地面端点，`w`、`h` 是图片尺寸，`H` 是屏幕立面高度。西门门面与东门框随建筑入深度队列，地灯先于实体绘制。门是否阻挡由服务端门状态决定。

拼装图中的医疗图标示范被屋体遮挡时仍可读的屏幕空间标记。补给箱随地物排序，补给标记可在立面绘制完成后依照现有可见范围叠画，仍使用服务端补给坐标。

## 首批动作、特效与 HUD

[1× 动作预览](demo-action-preview.jpg) · [策划派单](../../design/美术需求.md)

| 角色 | 动作图集 |
| --- | --- |
| `assault` | [步行](sprites/anim/assault-walk.png) · [射击](sprites/anim/assault-fire.png) · [倒地](sprites/anim/assault-downed.png) |
| `sniper` | [步行](sprites/anim/sniper-walk.png) · [射击](sprites/anim/sniper-fire.png) · [倒地](sprites/anim/sniper-downed.png) |
| `gunner` | [步行](sprites/anim/gunner-walk.png) · [射击](sprites/anim/gunner-fire.png) · [倒地](sprites/anim/gunner-downed.png) |
| `zombie_common` | [低臂追击](sprites/anim/zombie_common-walk.png) · [抬臂蓄势](sprites/anim/zombie_common-windup.png) · [挥抓](sprites/anim/zombie_common-swipe.png) |

每格 128 × 80，脚点 `(64,64)`，1× 绘制。双行图集第 1 行前左 FL，第 2 行背左 BL。步行按支撑、过渡、换脚支撑、回中排列，待机用该行第 1 帧。射击按后坐、回正排列。倒地单格头朝屏幕左。右朝向用脚点镜像，枪口须随角色同变换。

射击首帧枪口为**格内**坐标。与脚点相减得到朝左时的屏幕偏移。绘制右朝向时，将该偏移的 X 取反。

| 职业 | 前左 FL | 背左 BL |
| --- | --- | --- |
| `assault` | (38, 39) | (38, 35) |
| `sniper` | (20, 39) | (20, 34) |
| `gunner` | (28, 42) | (28, 36) |

| 资源 | 排列与锚点 |
| --- | --- |
| [枪口火光](fx/muzzle-flash.png) | 64 × 24，2 格 32 × 24，亮帧、尾帧。每格锚点 (4, 12)，原图向右。 |
| [挥抓轨迹](fx/claw-swipe.png) | 128 × 48，2 格 64 × 48，起弧、尾弧。每格锚点 (12, 24)，原图向右。 |
| [HUD 图集](ui/demo-hud-icons.png) | 160 × 32，5 格 32 × 32。顺序为时间、生命、弹药、射击、交互，居中绘制。 |

已逐格核验 15 张 RGBA PNG：55 个角色动作帧、4 个特效帧、5 枚 HUD 图标均有内容，四边各至少 2 px 透明。六个枪口坐标已核对后坐帧上的最左侧枪口像素。

## 六波生存关新增素材

[帧索引 JSON](wave-survival-art.json) · [1× 动作及 24 px UI 预览](wave-survival-preview.jpg)

以 `enemies[].kindId` 选择 `enemies[kindId]`，路径相对于 `art/v2/`。图集每格 128 × 80，格内脚点 (64,64)，默认 1× 绘制。JSON 中的 `frames` 是列号，从 0 开始。第 0 行为前左 FL，第 1 行为背左 BL。前右和背右分别绕脚点镜像对应行。两种新感染者的受击和倒下同样分别有前、背两行。普通游荡者直接加载索引中的已有图集。

| 敌人 ID | 图集及列数 | 1× 识别点 |
| --- | --- | --- |
| `zombie_runner` | [移动 4](sprites/anim/zombie_runner-walk.png) · [预警 2](sprites/anim/zombie_runner-windup.png) · [冲锋 4](sprites/anim/zombie_runner-charge.png) · [受击 2](sprites/anim/zombie_runner-hit.png) · [倒下 1](sprites/anim/zombie_runner-downed.png) | 珊瑚肩带、青色窄背；预警收臂，冲锋压低上身并拉开步幅。 |
| `zombie_brute` | [移动 4](sprites/anim/zombie_brute-walk.png) · [预警 2](sprites/anim/zombie_brute-windup.png) · [重击 4](sprites/anim/zombie_brute-slam.png) · [受击 2](sprites/anim/zombie_brute-hit.png) · [倒下 1](sprites/anim/zombie_brute-downed.png) | 灰紫宽肩、锈色腰带和巨大前臂；蓄势举拳，重击向前砸落后收臂。 |

- 移动循环从第 0 列支撑姿开始，静止时定格在该列。预警两帧依照 `startedAtMs → endsAtMs` 推进。冲锋在 `action.kind === "charge"` 且 `phase === "active"` 时使用 `charge`。重击的协议名是 `heavy`，命中、空挥或抓门结算用 `slam`，从首列落拳过渡到末列回收。
- 快行者的可侧闪预警沿服务端锁定的 `from → to` 和 `radius` 用 Canvas 描边，地面可透，方向沿预警路径保持。重击轨迹可以继续复用 [挥抓像素弧](fx/claw-swipe.png)。姿势切换按服务端状态推进，击中和击杀时可在最近位置播 `hit` 或 `downed`。
- [搜点与加点图集](ui/wave-survival-icons.png)是 192 × 32 的横排透明图，单格 32 × 32，中心 (16,16)。第 0–2 列分别是 `search_available` 放大镜、`search_active` 沙漏和 `search_complete` 对勾。可搜用 18–20 px 图标放在交互标记处。进行中用沙漏和 Canvas 细环，按服务端 `search` 及 `elapsedMs` 显示进度。中断时清除进度并根据点位状态恢复放大镜。仅收到对应的 `supplyUsed` 后短显对勾。
- 第 3–5 列依次为 `firepower` 火力、`vitality` 体魄、`mobility` 机动，建议在加点按钮内以 20–24 px 配合文本显示。图标位置由加点面板控制，场中仍用原有角色和地面标记。

## 医疗兵、工程兵与指挥官

客户端入口为 `art/v2/support-classes-art.json`，路径相对于 `art/v2/`。职业 ID 为 `medic`、`engineer`、`commander`。动作图集位于 `sprites/anim/{id}-{walk,fire,downed,support}.png`。动作沿用 128 × 80 格、(64,64) 脚点、1× 绘制。双行图集先前左 FL、后背左 BL，右朝向绕脚点镜像。静态回退图位于 `sprites/{id}.png`，沿用 512 × 768 与 (256,700)。

指挥官支援箱用 `scene/commander-ammo.png` 和 `scene/commander-supplies.png`，工程装置用 `scene/engineer-device.png`。状态列、脚点、技能图标和治疗帧由入口 JSON 给出。

- [素材索引 JSON](support-classes-art.json) · [1× 动作、物件和 24 px 图标预览](support-classes-preview.jpg)。各动作的文件尺寸、行列、锚点和射击首帧枪口都在索引中。客户端可在构建时读入索引，或为其增加独立 JSON 路由以供浏览器读取。
- 步行每行四格，射击为后坐、回正两格。支援每行三格，依次为准备、施放、回正。医疗兵递出药包，工程兵下放装置，指挥官用无线电呼叫两种支援。支援动作以确认的 `skillCast` 为触发点。倒地单格直接沿用原播放器的镜像规则。
- 射击首帧枪口前左／背左坐标依次为医疗兵 (39,38)／(39,35)，工程兵 (43,40)／(43,37)，指挥官 (33,37)／(33,34)。右向绕脚点镜像。
- [弹药箱](scene/commander-ammo.png)是赭金宽箱，箱面三枚弹头。 [物资箱](scene/commander-supplies.png)是青蓝窄箱，箱面有票券。两张图都是 120 × 40，单格 40 × 40，格底锚点 (20,32)。按 `supportObjects[].state` 取列，`waiting` 为 0（灰箱、时钟），`available` 为 1（亮箱、菱形），`claimed` 为 2（开盖、对勾）。各箱的可领取状态及实际发放数量取服务端。点位库存使用 `teamSupplyVouchers`，扣券成功反馈用 `supplyUsed.usedVoucher`。
- [工程装置](scene/engineer-device.png)同为 120 × 40，锚点 (20,32)，三列为等待、运行、熄灭。当前 `slowFields[]` 里的装置绘制运行列。范围可用 [青色虚线环](fx/engineer-range.png)，它是地表世界 XY 贴图，锚点 (32,32)、原图半径 30 px。令 `s = field.radius / 30`，在现有地表变换下把纹理缩放到 `64*s` 且锚点对准装置坐标。依据快照移除，过场可用熄灭列。
- [治疗反馈](fx/medic-heal.png)是 144 × 48 的三格上浮十字，(24,42) 对齐被治疗队员脚点，在 `skillHealed` 后播放，可配实际回复量。 [主动技能与券图标](ui/support-class-icons.png)是 256 × 32 的八格图集，顺序为治疗、减速装置、弹药箱、物资箱、补给券、可用、等待、已领取。单格 32 × 32，控件内可从 24 px 开始。

`skillVisuals[skillId]` 已对齐职业技能 JSON 的实际 ID。`medic_heal`、`engineer_slow_device`、`commander_ammo_crate`、`commander_supply_crate` 各有独立图标。三枪沿用通用枪口火光。
