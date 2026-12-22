# 全量街区光照 · 美术复核

2026-12-15，桌面 Chrome 159，Apple M2，ANGLE Metal。当前默认入口为 [18104 本地试玩](http://127.0.0.1:18104/?demo=1)，按 L 同站位切换。未修改玩法、可见性、Spine 动作或原底图。下述加载和渲染结果对应这次本机实测。客户端负责发布与回退。

## 修订结论

**街沿与主楼通过。** 首批实机中，仓库两个灯下的亮色在中间连成条，药房门前亮度接近十字招牌。原因是湿台阶已有绘制灯色，平面常亮灯又照满石板。材质端保留原图，按实际灯距把平板上的强反光缩到湿斑和边角，五行合计从 9,465 个降为 1,672 个，排水沟、门槽和外侧水纹不移位。客户端只让街沿的常亮灯乘 0.32，并疏化压暗程序生成的小格栅。短闪、普通地面和角色亮度保持独立。

![上排仓库下排药房，左为 stage-b，右为 stage-c](proof/full/curbs-before-after.png)

| 实机取样 | 首版 | 调整后 |
| --- | ---: | ---: |
| 仓库左灯 / 双灯间 / 右灯地面亮度均值 | 179.8 / 118.3 / 168.2 | 134.8 / 71.8 / 128.9 |
| 仓库左灯区 R 或 G 超过 235 | 42.3% | 1.0% |
| 药店门前 R 或 G 超过 235 | 66.2% | 8.3% |

[读数、采样位置与原图](proof/full/curbs.json)取自客户端 stage-b 和 stage-c，按门前同一小块地面取样，药房以绿十字中心校准位置。数字是两个版本的联合结果。室外阴影内的钢板和窗框还看得清，仓库两束灯之间保留接地暗色，药房薄荷光未盖住靴底和地砖缝。

**图鉴修订通过。** 客户端只将图鉴暖灯和冷灯的权重从 0.87、0.78 改为 0.76、0.68。用客户端同姿势的三组原图复核，重击者肩甲仍有冷边，手臂的暗侧和手指分区更清楚。三张 sprite 的 alpha 逐像素相同。alpha ≥ 128 的像素中按 Rec.709 权重计算的 8 位亮度 ≥ 210 的数量合计从 2,783 降到 2,078，减少 25.33%。战斗、封面和地面不使用这对图鉴灯。

![重击者图鉴实机，144、768、1440 毫秒。左为原光，右为交付亮度](proof/full/studio.png)

[量化记录](proof/full/stage-check.json) · [客户端修订整帧](../../../../client/evidence/district-light-20261215/guide/after-144.png) · [修订前整帧](../../../../client/evidence/district-light-20261215/guide/before-144.png)

## 实际游戏与远区

[11 组同机位操作记录](proof/full/desktop.json) · [封面与图鉴首次走查](proof/full/menu.json)。用正常键鼠访问本地试玩和图鉴，默认 WebGL2、L 切到 Canvas 后再恢复，两个入口都加载了 71 张环境 PNG 和 20 张角色及封面 PNG，未记录请求错误或脚本异常。以下左右图保留源像素，左 Canvas、右 WebGL2。切换时游戏继续运行，人物和雨滴相位有变化。姿势精确对齐的图鉴复验以上面的三组为准。

| 范围 | 证据与结论 |
| --- | --- |
| 工位、车与西门 | [车头和工具墙](proof/full/bay.png)、[卷帘门内侧](proof/full/shutter.png)。轮影贴地，闭门透视、条灯与地坪反射位置一致 |
| 仓库与路口 | [开局](proof/full/street.png)、[灯下](proof/full/docks.png)。屋面风机、卷帘肋条和格栅分面清楚。双灯与角色边光同向 |
| 药房 | [门前](proof/full/pharmacy.png)、[从街口回望](proof/full/pharmacy-front.png)、[844 桌面视口](proof/full/pharmacy-844.png)。玻璃、门槛和积水亮度有别 |
| 商店、北楼 | [橱窗](proof/full/shop.png)、[844 桌面视口](proof/full/shop-844.png)、[北楼](proof/full/north.png)。雨棚比玻璃粗糙，窗灯在立面内，风帽与侧梯有独立反光 |
| 外围地标 | [东侧外围](proof/full/outer-east.png)。键鼠实际步行到东侧地标，重复墙、蓝色天光、风机、地面和角色在同一画面。八个地标共用同组材质，其余七个另用客户端定点检查与地图逐条验算 |
| 大厅、封面 | [三人与修理铺](proof/full/cover.png)、[四人房选职](../../../../client/evidence/district-light-20261215/room-741233/lobby.png)。背景按独立画面灯处理，角色卡与文字清晰 |
| 图鉴历史走查 | [突击手](proof/full/guide.png)、[重击者](proof/full/guide-infected.png)为**降光前的入口检查**，画面展示不同动作相位，仅用于核对动作入口与 UI 隔离。最终亮度以本页上方 studio.png 右列为准 |
| 六职与三类感染者 | 客户端[同站位试玩记录](../../../../client/evidence/district-light-20261215/coverage/players.json)与[九种图鉴动作](../../../../client/evidence/district-light-20261215/coverage/gallery.json)。已目视核对同站位六职配色与敌我轮廓 |

## 联机与战争迷雾

[741233 房客户端录像](../../../../client/evidence/district-light-20261215/room-741233/741233-commander-10s.mp4) · [回放时间与裁框](proof/full/room.json)。用桌面 Chrome 解码原视频，按行取 0.32、1.84、2.31、4.17、6.37、8.28 秒。可以看见转身、战斗短闪与熄灭、仓库光和装卸区弹药搜索，角色投影跟随脚底。四人队伍的[指挥官运行记录](../../../../client/evidence/district-light-20261215/room-741233/commander.json)中可核实两种地图补给、工程装置及指挥官双箱材质实际进入渲染。

![联机六帧，按行从左至右](proof/full/room-741233.png)

客户端[向东](../../../../client/evidence/district-light-20261215/comparison/webgl2-844-east.png)与[原地转向](../../../../client/evidence/district-light-20261215/comparison/webgl2-844-turn.png)对照，出视野的队友、敌人和名字隐藏。两种画幅各取仓库门、灯、道路、冷光路面、西侧铺面、药店屋面六处静态区域，雾外 / 雾内 RGB 总和为 0.4901–0.4982，符合单次半黑的表现。动态物体与扇形边界不计入窗口。客户端[遮挡、短闪和降级检查](../../../../client/evidence/district-light-20261215/qa/qa.json)中，维修车、东墙和卷帘门的挡光样本均未见穿透。

[客户端 42 个定点检查](../../../../client/evidence/district-light-20261215/coverage/map.json)采用独立测试镜头。逐项核对 19 个墙体与实体、15 段道路、地图四角、两种门状态以及道具可见和背向，32 组材质均有实际绘制记录，71 张环境图的 SHA-256 与本目录完全一致。对照[西门关闭](../../../../client/evidence/district-light-20261215/coverage/probe-shutter-closed.png)、[西门破开](../../../../client/evidence/district-light-20261215/coverage/probe-shutter-open.png)，门框和条灯保留，门外路面随开口可见。对照[面向道具](../../../../client/evidence/district-light-20261215/coverage/probe-props.png)、[背向道具](../../../../client/evidence/district-light-20261215/coverage/probe-prop-back.png)，背向时箱子、装置及其标签消失。

**验证边界。** 联机为客户端提供的 10 秒片段和运行记录，未独立重打一整局。开门态、东通道净空和道具三态已逐像素核对，未实拍全部状态组合。复核地图按实际 19 条墙体和实体、15 段道路、8 个外围地标、3 个搜索点执行，未逐格走遍 90,000 格。此页不将小范围采样当作整局性能结论。

复核脚本为 [review.mjs](src/review.mjs) 和 [stage-check.mjs](src/stage-check.mjs)。后者需要客户端保留对应的 comparison、guide 截图与 coverage/map.json，从仓库根目录运行 `node art/v4/environment/lighting-lab/src/stage-check.mjs --check`。
