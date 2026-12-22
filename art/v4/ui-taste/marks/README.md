# 车库长夜 · 职业徽记与战斗标识

[844 × 390 实尺寸样张](proof/marks-844.png) · [1624 × 750 全部图形](proof/atlas-1624.png) · [索引](index.json) · [试稿样式](marks.css)

供桌面 Chrome 横屏试稿使用。7 张透明 PNG 共 10,709 字节，64 个有效帧。CSS 和索引另计。运行时只需 PNG 与对应样式，制图脚本、索引和验收图均不必随游戏加载。未改默认入口、职业规则、世界绘制或正式资源。

![234592 房的原尺寸界面裁片与独立图集补样](proof/marks-844.png)

## 读图与接入

按 [雨夜值班台](../direction/DIRECTION.md) 与本地 `design-taste-frontend` 的 gaming 参考分配视觉层次。保留原人物和职业名。蓝黑底 #071423 上，暖白 #FFF1D2 承载文字，橙 #FFB44B 强调主操作，青 #6FE8CB 表示可用，红 #FF806E 指示生命。徽记不单靠色相区分，选中时加一对亮角，沿用主界面的描边和勾选。战斗图形不独立位移、闪烁或截获输入。焦点、禁用、减动效和点击区域由预览界面维护。

在原样式和主美样式后加载 `/art/v4/ui-taste/marks/marks.css`。规则限于 `html[data-ui="taste"]`。图集按左上角为原点，32 × 32 一格，无格距，中心 (16,16)，RGBA8 直通透明，使用最近邻采样。程序取 `index.json` 内的 `sheets[图集名].path` 与 `frames[帧名]`，矩形按 `[sx, sy, sw, sh]` 排列。索引供离线查用，预览服务直接引用静态文件。

| 图集 | 尺寸 | 有效帧 | 内容 |
|---|---:|---:|---|
| [roles](roles.png) | 192 × 64 | 12 | 上排身份，下排对应的 `.selected` |
| [demo-hud-icons](demo-hud-icons.png) | 160 × 32 | 5 | 时间、生命、弹药、射击、交互 |
| [wave-survival-icons](wave-survival-icons.png) | 192 × 32 | 6 | 搜索可用、进行、完成，火力、体魄、机动 |
| [support-class-icons](support-class-icons.png) | 256 × 32 | 8 | 治疗、装置、弹药箱、物资箱、券、可用、等待、已领取 |
| [skill-icons](skill-icons.png) | 576 × 32 | 18 | 13 个职业技能与 5 个感染者技能，沿用原列序 |
| [crate-states](crate-states.png) | 128 × 64 | 7 | 上排弹药箱，下排物资箱。第一行末格保留且不索引 |
| [action-icons](action-icons.png) | 256 × 32 | 8 | 观察、救援、取消、请求中、冷却、受限、用尽、离线 |

四张同名条带沿用 [v3 索引](../../../v3/art-index.json) 的列序。职业图集按突击、狙击、火力、医疗、工程、指挥排，分别用双折线、瞄镜、带槽盾、十字、扳手、飘旗。实机由 `.portrait[data-actor]` 的职业 ID 选帧，左上角替换原色点。界面排布可随房间顺序变化。独立标识可用 `.ln-role-mark[data-role]` 和 `data-selected="true"`。

### 支援按实际对象切换

技能按各职业 JSON 的 `skillIds` 和本人的 `activeSkills` 对应。医疗 Q 为 `medic_heal`，工程 Q 为 `engineer_slow_device`，指挥 Q 为 `commander_ammo_crate`，R 为 `commander_supply_crate`。基础射击不占支援键。弹药箱有三条弹药纹，物资箱有缺口券纹。队伍券数量采用 `teamSupplyVouchers / teamSupplyVoucherCap`。

| 箱子显示 | 形状 | 实际字段 | 列 |
|---|---|---|---:|
| 等待落地 | 小表盘 | `waiting` | 0 |
| 可领取 | 亮盖与下箭头 | `available` | 1 |
| 已领取 | 开盖对勾 | `claimed` | 2 |
| 等待券位 | 双竖杠 | 仅物资箱 `waiting` 且 `waitingReason = voucher_capacity` | 3 |

`.support-action` 提供 `data-box-state` 及可选的 `data-waiting-reason`，子图标保留 `data-support-icon="ammo_crate"` 或 `"supply_crate"`。独立标识用 `.ln-crate-mark[data-kind]` 搭配相同状态字段。无本人箱子时移除箱子状态属性，恢复支援身份图标。技能余次、冷却、阻塞和箱子状态可以同时出现，冷却不推断领取。当前 [试稿适配](../../../../design/ui-taste/preview.mjs) 读取现有按钮状态与中文提示，若改文案须同步核对。观察、救援、取消由 [预览样式](../../../../design/ui-taste/preview.css) 取帧，其余操作备图按需使用。

## 实机验收

正式证据取自桌面 Chrome [234592 房记录](../../../../design/ui-taste/live/234592/check.json)。844 样张的上部和中部为原尺寸实机裁片，底行标明图集补样。1624 总览中间为实机裁片，两侧为图集排版。单张裁片不代表一个完整游戏屏幕。

- [选职详情](../../../../design/ui-taste/live/234592/details.png) 的 6 枚徽记均为 16 px，指挥官有亮角和右上勾，职业名与头像均保留。详情滚到物资箱能看全 24 px 技能图及文字。[满房提示](../../../../design/ui-taste/live/234592/full.png) 保持原封面和按钮，不引入战斗徽记。
- [领前](../../../../design/ui-taste/live/234592/voucher-cap.png) 个人弹药 42，Q 可领，交互为箱子。[领后](../../../../design/ui-taste/live/234592/claimed.png) 弹药 60，Q 改为开盖对勾，交互恢复手掌。两图队伍券均为 2/2，R 显示双竖杠与等待券位。双箱 16 px，生命、弹药、券和钟为 14 px，观察 20 px。[大横屏](../../../../design/ui-taste/live/234592/claimed-1624.png) 双箱实测 18 px。两档画面都保留操作字样。
- [截图对位](proof/readability.json) 共 34 处。按原图不透明像素逐点比对，普通通道允许 2 级色差，禁用箱子按 0.96 透明度允许 13 级。31 处在容差内完全对应。三处观察图形各有 4 个边缘像素与离线采样有差异，眼形、瞳心和标签完整。未额外叠图修补。
- [图集自检](proof/atlas-check.json) 校验原始格式、像素范围、透明边、尺寸、索引和逐字节重建。按 12、14、16、18、20、22、32 px 检查明暗轮廓。以钢板底色为基准取亮度对比至少 3 倍的像素做二值比较。16 px 时，六职业身份两两最少差 64 个像素，身份与选中最少差 55 个，两箱同状态最少差 16 个，同类箱状态之间最少差 33 个。这是轮廓检查，不能代替玩家辨识测试。
- [桌面 Chrome 回拍](proof/chrome-844.png) 与原尺寸样张的 329,160 个像素相同。回拍仅验证样张没有被缩放。房间截图未逐一覆盖所有职业选中态和箱子组合，其他帧以总览和离线校验为准。未做手机测试或整站评测。

## 复验

从本目录运行。制图源在 [src](src/)，使用 Node 24、`pngjs` 7.0.0、`@napi-rs/canvas` 0.1.100。下列路径为本机已有工具链。重排样张需要 234592 房的原始 PNG 和桌面字体。

```sh
export NODE_PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"
node src/build.mjs
node src/check.mjs --chrome
```

编辑图形后重出，只在本目录写美术资产。技能的截图工具临时打开桌面 Chrome 查看 PNG。

```sh
node src/build.mjs --write
node src/proof.mjs
node "$HOME/.codex/skills/design-taste-frontend/scripts/shoot.mjs" --url proof/marks-844.png --w 844 --h 390 --out proof/chrome-844.png --root proof --no-tiles --port 5370
node src/check.mjs --chrome --write
```
