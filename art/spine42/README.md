# LongNight · Spine 4.2 原生工程

6 个职业、3 种感染者和三人动态封面各有一份独立的 `.spine` 工程，已用 Spine 4.2.43 Professional 保存并重新打开验证。全套 81 段动画。战斗部分核对了 128 个原画姿势，单独拆出 815 个头部、手臂及随身物件部件。

## 美术从这里开始

1. 保留整个目录结构，直接在 Spine 4.2 打开 [指挥官工程](commander/commander.spine)。同目录的 `images/` 必须跟着工程移动，路径设置为 `./images/`。
2. 在动画模式选择 `walk_FL`，拖动时间轴检查近腿、远腿和摆臂。再选择 `support_FL` 查看抬手使用对讲机、呼叫补给和收手。放大检查肩、肘和颈部边缘。
3. 修改后保存 `.spine` 和有变化的贴图。要保留原版，可先复制整个角色目录。工程中的 JSON 是此次导入时的快照，编辑后如需同步，请从新工程重新导出。
4. 战斗和角色图鉴使用由这九份工程发布的 Spine 动画。美术修改后，在仓库根目录运行 `node tools/spine42/pack-runtime.mjs commander` 可单独更新指挥官，省略 ID 可更新全部九个角色。刷新游戏检查效果。封面沿用独立绘制逻辑，战斗判定、补给发放、光照和界面仍由游戏处理。

## 骨架与动作

| 对象 | 文件 | 动画数 | 动作 |
| --- | --- | ---: | --- |
| 突击手 | [assault.spine](assault/assault.spine) | 7 | 待机、行走、射击、倒地 |
| 狙击手 | [sniper.spine](sniper/sniper.spine) | 7 | 待机、行走、射击、倒地 |
| 火力手 | [gunner.spine](gunner/gunner.spine) | 7 | 待机、行走、射击、倒地 |
| 医疗兵 | [medic.spine](medic/medic.spine) | 9 | 含支援和前臂动作 |
| 工程兵 | [engineer.spine](engineer/engineer.spine) | 9 | 含布设动作 |
| 指挥官 | [commander.spine](commander/commander.spine) | 9 | 含补给动作 |
| 普通丧尸 | [zombie_common.spine](zombie_common/zombie_common.spine) | 8 | 待机、行走、蓄力、挥击 |
| 疾行感染者 | [zombie_runner.spine](zombie_runner/zombie_runner.spine) | 12 | 待机、行走、蓄力、冲锋、受击、倒地 |
| 重击感染者 | [zombie_brute.spine](zombie_brute/zombie_brute.spine) | 12 | 待机、行走、蓄力、重击、受击、倒地 |
| 三人动态封面 | [cover.spine](cover/cover.spine) | 1 | `lobby`，10 秒循环 |

## 骨骼与插槽

| 名称 | 编辑要点 |
| --- | --- |
| `root`、`pelvis`、`torso` | 战斗角色的原点是脚点。用骨盆调整重心，躯干控制上身，绑定姿势展示行走首帧。 |
| `head` | 以颈部为轴，控制注视、步行时稳定视线、受击回摆。头部骨骼为黄色。 |
| `near-upper → near-lower`、`far-upper → far-lower` | 分别从肩到肘、肘到手。近侧用青绿，远侧用紫色。完全被身体遮住的部件按原图隐藏，手部与小臂在同一张切片。 |
| `gear`、`pack` | 随身装备、背包、围巾、工具包、护肩和衣摆等分层，具体内容随姿态变化。持握时检查掌心与道具是否对齐。 |
| `radio`、`placed-kit`、`belt` | 指挥官前左姿态的对讲机随远侧手臂抬起。工程兵放下的装置直接挂根骨骼，松手后固定在地面。部分倒地姿势的腰挂装备跟随躯干。 |
| `thigh → shin → boot` | 行走时独立调整大腿、小腿和鞋，近腿整组始终覆盖远腿。其余站姿动作保留 `stance` 下身贴图，避免换脚滑动。 |

- `FL` 为前左，`BL` 为背左。游戏用水平镜像生成右向。检查右向时可临时将根骨骼 X 缩放设为 -1，完成后恢复为 1。
- 肩、肘、颈部切片留有少量重叠。每个姿势保留原图可见的部分。旋转和位移可以直接调关键帧，大幅改变姿势或让被遮住的肢体完全露出时可能需要补画。没有添加网格权重或实时 IK 约束。
- 原图姿势切换通过插槽换图和绘制顺序关键帧实现。调整出招时机时请同步移动相应的插槽和绘制顺序关键帧。
- 封面可以分别调整三人的头、身体和手臂，以及头发、围巾、对讲机、眨眼和指示灯。原画中静止的腿部与背景合并保留。为便于循环，最后半秒逐渐回到首帧。

## 备份与重建

若工程丢失，使用 Spine 4.2 的「导入数据」，选择相应目录里的 JSON，勾选「新项目」，缩放填 1。Mac 也可运行 [Create-Spine-4.2.command](Create-Spine-4.2.command) 从 JSON 批量重建缺失的工程，已有工程会跳过。这个脚本不会恢复导入后仅保存在工程文件中的修改。

[官方导入说明](https://esotericsoftware.com/spine-import) · [Spine 命令行](https://esotericsoftware.com/spine-command-line-interface)
