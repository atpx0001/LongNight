# LongNight · 桌面横屏试稿核验

2026-12-16，LN美术2。客户端于 14:27 更新了同帧对照。两种尺寸记录的 [ui.css](ui.css) 与 [skyline.svg](skyline.svg) 都已匹配 14:22:32 定稿的完整 SHA-256。[服务校验](proof/version.json) 确认 18106 载入本稿，18104 保留原样。

[四屏总览](proof/overview.png) · [可点选的四屏](index.html) · [试稿](http://127.0.0.1:18106/) · [原图对照](http://127.0.0.1:18106/compare?view=growth&w=844) · [设计和接入](DIRECTION.md)

## 先看「再按取消」

| 证据 | 可核对的内容 |
|---|---|
| [287224 搜索旧图](../../../../design/ui-taste/live/287224/search.png) | 844×390 的搜索框为 203×51，末字「消」独占第二行。 |
| [726929 搜索](../../../../design/ui-taste/live/726929/search.png) · [取消后重试](../../../../design/ui-taste/live/726929/retry.png) | 客户端已装载搜索修正。普通搜索单行显示，框为 207×35，左上在 (620,254)，左边距 Q 槽 8 px，底边仍在 y=289，离射击键 10 px。 |
| [726929 实际救援](../../../../design/ui-taste/live/726929/rescue.png) | 白露的救援框仍是 (675,254,151,35)，进度与交互键分离。此房早于最后一条仅针对救援长词的折行规则。 |
| [定稿 844 复核](proof/stress-844.png) · [定稿 1624 复核](proof/stress-1624.png) | 普通搜索与消券搜索均保留「再按取消」。救援使用 21 个汉字和 64 个连续 W，姓名均完整，最后一行保留时间和单位，五个键的坐标及尺寸固定。英文极端值在 844 下占五行。 |
| [昵称试排](proof/names-844.png) | 定稿前单独试排本次救援规则。涵盖短名、中英混合和两类长名。混合长名可在单词内部换行，不省略。 |

[stress.html](stress.html) 读取现有 `.actions`、编译后的 `fitStage` 和 `SupportHud`，每格按完整桌面视口排版，只显示其右下角。名字和进度是本地测试输入，背景取客户端无 UI 帧，不连服。检查真实文字行、读条位置和所有五个按钮的矩形，不代替真人联机输入。加入 `#names` 可复测昵称组合。

## 游戏核验

客户端用 914225 房的个人消息回放，暂停桌面 Chrome 时钟后切换新旧样式。[844 数据](../../../../design/ui-taste/qa/paired-844.json) 和 [1624 数据](../../../../design/ui-taste/qa/paired-1624.json) 各 15 个状态。本人复查 [audit.mjs](audit.mjs) 的 [汇总](proof/acceptance.json)，两档共 30 组画面底图匹配，970 个客户端取样命中，未记录溢出、控件阻挡或重叠。每档 8 个双支援战斗状态的 Q、R、观察、交互、射击矩形一致。另核对客户端提供的联机跟踪文件，各房的历史截图按当时版本读取。

| 内容 | 844 × 390 | 1624 × 750 |
|---|---|---|
| 大厅 | [玩家名和房号均高 44，创建 46](proof/lobby-844.png) | [左侧控制区与封面](proof/lobby-1624.png) |
| 选职 | [完整首项技能和配置入口](../../../../design/ui-taste/final/844/squad.png) · [详情滚动到底](../../../../design/ui-taste/live/726929/details.png) | [四人和六职业](../../../../design/ui-taste/final/1624/squad.png) |
| 指挥官 | [Q (454,260)，R (454,318)，各 158×54](../../../../design/ui-taste/final/844/growth.png) | [Q (1054,580)，R (1054,645)，各 206×60](../../../../design/ui-taste/final/1624/growth.png) |
| 预警 | [倒地与西街口预警](../../../../design/ui-taste/final/844/warning.png) | [敌群与提示](../../../../design/ui-taste/final/1624/warning.png) |
| 结算 | [四人记录与右上返回](../../../../design/ui-taste/final/844/settlement.png) | [战斗控件不残留](../../../../design/ui-taste/final/1624/settlement.png) |

[234592 领取与等待券位](../../../../design/ui-taste/live/234592/claimed.png) 作为前期真实局的补充证据。原版到试稿，成长画面的支援区域在 844 下从 240×54 调为 158×112，1624 下从 357×73 调为 206×125。竖排换来中央通道的横向空间，右下占用高度增加。小窗成长区宽从 260 减到 250，三项按钮同排。小窗设置、暂停与大厅主输入均至少 44 px，局内属性展开 30 px、加点 32 px、返回 34 px，房间配置入口 24 px，仅按桌面鼠标和键盘校验。

## design-taste-frontend 的应用和边界

以 software / gaming 读取构图、文案语气、字级、动效与检查。布局抽到 film，保留现有可暂停的车库夜景与人物动作。以 candy-on-black 的深底亮色为起点，改用街景靛蓝、药房青和工位橙。Sora 的标题层级用项目字标、系统中文和等宽数字实现。letters-assemble 转为字标和关卡行的短距离入场。客户端 [preview.css](../../../../design/ui-taste/preview.css) 将可点的表单覆盖为原位淡入，F8 原位比较时禁用入场，尊重减少动效。文案沿用实际规则和动作，先给动词、再给对象或代价。没有新品牌、外部照片、假按钮或虚构数据用于真实试玩。

### 客户端最终记录

**GATE: OPEN 10 (rounds used up)**，见 [gate-final.log](../../../../design/ui-taste/qa/skill/gate-final.log)。最终门禁对象是 18106 的游戏界面。日志中的 1440 与 390 是工具的检查宽度。没有实体手机验收。保留原游戏舞台及控件，未为网页结构检查重写 Canvas 或增加营销区块。

| 未过项 | 数量 | 游戏界面中的实际情况 |
|---|---|---|
| cta、copy-headline、copy-fact | 3 | 脚本未从舞台识别主键、标题与首屏信息。实际固定菜单有创建房间、带 alt 的 LongNight 字标和 2–4 人合作生存说明。 |
| moment-none | 1 | 游戏沿用动态封面、像素雨景和菜单入场，没有技能内置的独立网页动效区。 |
| hero-screen、section-height | 2 | 固定 1624∶750 画幅在 1440×900 窗口纵向居中，保留上下空间。 |
| container-edges ×3、container | 4 | 舞台没有普通网页的 .wrap 流式容器。场景 Canvas 和固定菜单保留游戏所需的层级与定位。 |

另有 5 个 WARN，涉及标题字阶、场景画布、跳过导航、页面描述和分享标签。美术侧未填豁免。

[perf-final.log](../../../../design/ui-taste/qa/skill/perf-final.log) 的两档汇总为 **8 FAIL、5 WARN**。每档 4 项超出网页预算，全游戏传输 12,983.8 KiB、221 请求、图片 12,193.8 KiB、最大图 2,303.5 KiB。两档均有主机负载和 JS 解析警告，1624 另有字标放大警告。两档 CLS 均为 0，坏请求为 0。CPU 环境下的加载计时不能证明硬件 GPU 战斗帧率。

[客户端脚本输入校验值](../../../../design/ui-taste/qa/skill/sources.sha256) 记录该轮输入。主稿 ui.css 为 `12b646552361`。该轮 preview.css 为 `88b10715efab`，已包含可点表单原位淡入。之后客户端补充了横屏图鉴网格约束，门禁日志不作为该新增图鉴样式的验证。

### 美术侧独立复核

技能初始化、排版、配色和桌面 Chrome 检查保存在本目录。以下是美术侧单独执行的脚本记录，项目最终结果以上方两份日志为准。

- [copy-lint](proof/copy.txt) 读取原客户端静态 HTML，0 FAIL，0 WARN。动态中文由实机与复核页另查。
- [layout/check](proof/layout.json) 两档均无水平溢出，各报一项缺少网页 `.wrap`。游戏使用固定比例舞台。
- [consistency](proof/check.json) 共 10 FAIL、7 WARN。FAIL 包括两个尺寸均未把固定菜单识别为首屏主键、每档三个分区容器条件，以及 1624 的图片字标和关卡说明未被识别为网页标题与事实。WARN 包括两档标题字阶、游戏画布绘制、技能内置动效标志、跳过导航、页面介绍和分享标签。实际有带 alt 的字标、2–4 人合作生存文字及创建房间按钮。文字碰撞、裁切、悬停、焦点检查通过。未跑手机、长页分块、全宽扫描和慢速网络。
- [perf](proof/perf.log) 1624 宽三轮，4 FAIL、2 WARN。首载游戏整体 12,983.8 KiB、221 请求、图片 12,193.8 KiB、最大图 garage-night.png 2,303.5 KiB 超网页预算。警告为 JS 解析 567.3 KiB 和矢量字标显示尺寸。CLS 0，坏请求 0。数据涵盖既有战斗图集和场景。无实机 GPU 帧率结论。
- 未实测获胜结算、所有昵称字符组合、移动端或其它浏览器。当前结算证据为四人失败。仅交预览，无正式资源切换。

## 复跑

在本目录，先确保客户端的 18106 试稿与同帧记录已存在。下列命令按顺序执行，复核页需要现有 `client/dist`。截图工具开启隔离的桌面 Chrome。

```sh
node audit.mjs > proof/acceptance.json
skill=/Users/zk/.codex/skills/design-taste-frontend
node "$skill/scripts/shoot.mjs" --url index.html --root ../../../.. --w 1688 --h 780 --no-tiles --out proof/overview.png
node "$skill/scripts/shoot.mjs" --url stress.html --root ../../../.. --w 844 --h 390 --wait 760 --no-tiles --out proof/stress-844.png
node "$skill/scripts/shoot.mjs" --url stress.html --root ../../../.. --w 1624 --h 750 --wait 760 --no-tiles --out proof/stress-1624.png
node "$skill/scripts/shoot.mjs" --url http://127.0.0.1:18106/ --w 844 --h 390 --wait 1200 --no-tiles --out proof/lobby-844.png
node "$skill/scripts/shoot.mjs" --url http://127.0.0.1:18106/ --w 1624 --h 750 --wait 1200 --no-tiles --out proof/lobby-1624.png
node "$skill"/scripts/copy-lint.mjs ../../../../client/index.html --kind gaming > proof/copy.txt 2>&1
node "$skill"/assets/layout/check.mjs --url http://127.0.0.1:18106/ --sizes 1624x750,844x390 --json > proof/layout.json 2> proof/layout.log
node "$skill"/scripts/consistency.mjs http://127.0.0.1:18106/ --widths 1624x750,844x390 --rhythm-widths 1624,844 --page gaming --primary "创建房间" --category "2–4 人合作生存" --known-brand --no-sweep --no-slow --no-narrow --no-tiles --json > proof/check.json 2> proof/check.log
node "$skill"/scripts/perf.mjs http://127.0.0.1:18106/ --w 1624 --runs 3 --json proof/perf.json > proof/perf.log 2>&1
```
