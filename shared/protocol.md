# LongNight WebSocket 协议 v4

本地服务默认监听 `127.0.0.1:8765`，浏览器连接 `ws://127.0.0.1:8765/ws`。每个 WebSocket 文本消息包含一个 UTF-8 JSON 对象，每条消息都有字符串 `type`。

房号 `roomCode` 是 6 位十进制**字符串**，由服务器分配，例如 `"580241"`。玩家 ID `playerId` 也是服务器分配的不透明字符串，例如 `"p1"`。每个连接最多加入一个房间。玩家 ID 在房间内保持稳定，重连沿用原 ID。

请求可带最长 64 UTF-8 字节的字符串 `requestId`。服务器只在该请求发起者收到的对应响应中回传它，其他玩家收到的广播没有该字段。移动、开火和交互成功通过状态快照体现，输入请求的 `requestId` 用于关联错误。

## 大厅

| 客户端消息 | 示例 | 成功时 |
| --- | --- | --- |
| `room.create` | `{"type":"room.create","requestId":"c1","name":"小明"}` | 创建房间，发起者成为房主，收到 `room.state`。 |
| `room.join` | `{"type":"room.join","requestId":"c2","roomCode":"580241","name":"小林"}` | 加入未开局且未满员的房间，所有成员收到 `room.state`。 |
| `player.selectClass` | `{"type":"player.selectClass","requestId":"c3","classId":"assault"}` | 更新自己的职业，所有成员收到 `room.state`。 |
| `match.start` | `{"type":"match.start","requestId":"c4"}` | 房主在房内有 2–4 人且所有人选好职业时开局，所有成员依次收到 `room.state` 和 `match.started`。 |
| `room.resume` | `{"type":"room.resume","requestId":"c6","roomCode":"580241","resumeToken":"00112233445566778899aabbccddeeff"}` | 恢复指定房间的原成员，先接收 `room.state`，然后收到当前对局快照。 |
| `room.leave` | `{"type":"room.leave","requestId":"c5"}` | 发起者收到 `room.left`，其余成员收到 `room.state`。 |

`name` 为 1–64 个 UTF-8 字节的字符串，至少包含一个 U+0020 空格之外的字符，且不能包含 ASCII 控制字符。职业从 `room.state.config.classes` 选择，可重复。默认目录中的职业 ID 为 `assault`、`sniper`、`gunner`、`medic`、`engineer`、`commander`。可选列表、展示名和技能取本房配置。玩家未选择职业时 `classId` 为 `null`。

`room.state` 摘录如下，完整配置目录字段见后文。每个连接收到的 `selfPlayerId` 是自己的 ID。`players` 按加入顺序排列，`phase` 为 `lobby`、`running` 或 `ended`。

```json
{
  "type": "room.state",
  "requestId": "c2",
  "roomCode": "580241",
  "selfPlayerId": "p2",
  "hostPlayerId": "p1",
  "phase": "lobby",
  "resumeToken": "00112233445566778899aabbccddeeff",
  "configVersion": "80c6fd9488bd41a6228e150900d27350dc407fd267565bf440442884ffaf4a13",
  "players": [
    {"playerId": "p1", "name": "小明", "classId": "assault", "connected": true},
    {"playerId": "p2", "name": "小林", "classId": null, "connected": true}
  ]
}
```

房主离开或断线时，房主权限转给最早加入的在线玩家。对局开局后只允许原成员通过 `room.resume` 重连。断线角色停止输入并留在原地，可受击或被救，服务器继续推进对局时间。60 秒内重连使用原角色。超时或主动离开会移出角色。全员断线时保留各自的窗口，房间成员全部移除后销毁。结束后玩家可用 `room.leave` 退出并创建或加入另一房间。退出响应示例为 `{"type":"room.left","requestId":"c5","roomCode":"580241"}`。

## 对局

服务器根据客户端输入推进状态。移动和瞄准的两个轴均取值 `[-1, 1]`。持续操作时每 100 ms 左右重发，最后一条输入在 500 ms 后失效。松开摇杆立即发送零向量，松开开火、观察或交互键立即发送 `held:false`。各路输入分别更新。

```json
{"type":"player.move","dx":1,"dy":0}
```

坐标单位为逻辑像素，原点在世界左上，x 向右递增、y 向下递增。新版默认世界为 300 列 × 300 行，每格 96 逻辑像素，即 28800 × 28800。客户端以本房 `world.width/height` 为准。玩家和敌人的中心受各自半径限位。服务器将长度大于 1 的移动方向向量归一化，速度取房间职业配置，角色沿墙滑动。墙、关闭的门和世界边界阻挡角色与敌人。客户端用相机和投影把世界坐标映射到 1624 × 750 的设计视口。

`match.started`、`match.state`、`match.ended` 使用同一快照结构。新开局的 `match.started` 的 `tick` 为 0，房主的这条消息回传开局请求的 `requestId`。随后服务器以 20 Hz 发送 `match.state`。对局时钟由服务器的单调时钟推进，默认关卡 `garage_night` 局长为 480000 ms。运行中若服务端推迟发送快照，时钟仍依据实际经过时间，以 50 ms 模拟步追上。结算时依次发送最终 `match.ended` 快照和 `phase:"ended"` 的 `room.state`。

```json
{
  "type": "match.started",
  "requestId": "c4",
  "roomCode": "580241",
  "tick": 0,
  "elapsedMs": 0,
  "remainingMs": 480000,
  "world": {"width": 28800, "height": 28800},
  "players": [
    {"playerId": "p1", "x": 14404, "y": 14436, "facing":{"x":1,"y":0}, "visionRange":640},
    {"playerId": "p2", "x": 14524, "y": 14436, "facing":{"x":1,"y":0}, "visionRange":870}
  ]
}
```

客户端按 `playerId` 将 `room.state` 的姓名和职业与快照中的位置关联。快照包含当前所有在场玩家，包括保留在重连窗口内的离线玩家。后文给出完整玩法字段。

## 重连和房间配置

`room.state` 的会话及配置字段如下。单独保存收到的 `roomCode` 和 `resumeToken`，页面刷新后用它们发送 `room.resume`。收到 `room.left` 后清除原会话。

| 字段 | 结构 |
| --- | --- |
| `resumeToken` | 仅当前收件人可用的 32 个小写十六进制字符组成的会话令牌。断线恢复成功后沿用。 |
| `players[].connected` | 布尔值，当前成员是否在线。 |
| `configVersion` | 服务器按排序后的文件路径与内容生成的 SHA-256 十六进制版本字符串。 |
| `config` | `{version,classes,enemies,skills,levels}`，目录项取同版本策划 JSON，按 `id` 查找。预置坐标仅供服务端使用。 |

建房读取磁盘上当时的 `shared/config` 文件，直到结算使用同版属性、数值和展示字段。加入者和重连者从房间状态取得同一版本。配置失效时建房返回 `CONFIG_INVALID`，含相对配置目录的 `file`、配置 `field` 和说明 `message`，原房继续按已固定版本运行。

配置错误响应示例

```json
{"type":"error","requestId":"c1","code":"CONFIG_INVALID","file":"classes/sniper.json","field":"skillIds[0]","message":"Unknown skill ID 'missing_example'."}
```

重连运行中的对局会紧接 `room.state` 收到当前 `match.started`，含当前 `tick`、时钟和静态地图。已结算的房间紧接 `room.state` 返回 `match.ended` 与该局结果；未开局房间只返回 `room.state`。

## 战斗和交互输入

| 客户端消息 | 示例 | 含义 |
| --- | --- | --- |
| `player.fire` | `{"type":"player.fire","held":true,"dx":1,"dy":0}` | 开始或续发开火，服务器以配置的技能条件、消耗和间隔结算。方向以世界轴为准，持续刷新以拖动瞄准。 |
| `player.fire` | `{"type":"player.fire","held":false}` | 停止开火。 |
| `player.look` | `{"type":"player.look","held":true,"dx":1,"dy":0}` | 按住原地观察；松手发送 `held:false`。 |
| `player.interact` | `{"type":"player.interact","held":true}` | 按下或继续按住交互。优先救援倒地队友。再次按下可取消当前搜索。其余情况按下领取附近可领的支援箱，或开始搜索附近的可用地图点。 |
| `player.interact` | `{"type":"player.interact","held":false}` | 释放交互键，清除救援进度。已开始的搜点继续计时。 |

输入成功通过快照体现。普通搜点完成后由服务端发放补给并启动点位共享冷却。多人同时完成同一点时，服务器按加入顺序结算，只有一人领取。

有弹药路线的关卡每房共享一个当前弹药点。只有该点成功完成普通或券搜索后，服务端才在发奖的同一模拟步将路线切到下一处。其他弹药点无法开启搜索或用券。当前点可以继续处于自然冷却。医疗独立结算和用券。

## 大地图与预置感染者

`match.started.map.grid` 为 `{columns:300,rows:300,tileSize:96,chunkSize:16}`，与本房 `world.width/height` 一致。旧版小地图没有 `grid`。地图发送车库、门、墙、通道、道路和增援入口等稀疏静态地标。所有地标坐标已经是世界坐标。`map.roads[]` 是用于地面渲染的稀疏路段矩形 `{id,x,y,width,height}`，碰撞仍以门和墙为准。`chunkSize` 以格计，块原点从世界 (0,0) 开始，边缘块裁到地图边界。地面网格由客户端按相机范围绘制。

服务端采用现有 1624 × 750 设计画幅和 45° 投影。令 `dx = enemy.x − player.x`，`dy = enemy.y − player.y`，预置怪的地面中心投影为 `x = 812 + (dx − dy) × √½`、`y = 375 + (dx + dy) × 0.5`。投影在闭区间 `[0,1624] × [0,750]` 内时视为可见。CSS 缩放、设备像素比、绘图预留边和屋顶淡出不参与服务器判断。巡游使用所有在线角色的画幅并集。身后的怪即使个人不可见，只要还在任一玩家画幅内便继续巡游。全员离屏时冻结坐标与巡游计时。在线倒地角色仍有自己的画幅。

`enemies[].source` 为 `preplaced`、`wandering`（定时游荡增援）或 `wave`。`enemies[].state` 为 `dormant` 或 `active`。预置怪与开局同时创建，保有独立 `enemyId`、生命和世界坐标。未激活怪在任一在线画幅内按服务器时间巡游，全员画幅外冻结，重新可见时从原位继续。警戒按世界欧氏距离检测，可见性不影响激活。有站立在线玩家进入警戒圈便激活并锁定目标，距离相同时按入场顺序。目标一旦锁定，追击跨越画幅和警戒圈，其他人靠近也不会转移。原目标倒地或正式移出房间时，才改追最近的有效玩家。断线保留中的站立目标仍有效。暂时没有有效目标时仍为 `active`，`targetPlayerId:null`。

每位玩家收到经过本人视野过滤的 `enemies`，两人都能看见的敌人在同一 `tick` 的世界坐标、身份、生命和激活状态一致。敌人从个人数组消失可能只是离开视野，再出现沿用原 ID。主波和波间增援入场即为 `active`，随后持续追击。预置怪独立于增援的入场上限 `maxAliveEnemies`，`reinforcementAlive` 是本房占用该上限的数量。

## 个人视野与朝向

新版首帧包含 `map.vision:{halfAngleDeg:60}`。角色的最大视距由本房职业目录 `room.state.config.classes[].visionRange` 给出，单位为世界逻辑像素。地面目标须同时位于本人画幅内、朝向两侧各 60° 以内、距离不超过职业视距且到目标的直线未被墙或闭门拦截。几个边界均包含端点。贴在可见一侧的墙面可见，门开启后允许通视。角色面向在世界坐标中计算，符合移动/瞄准已有的坐标约定。

```json
{"type":"player.look","held":true,"dx":1,"dy":0}
```

按住观察时每约 100 ms 续发，松手发 `{"type":"player.look","held":false}`。观察只转向，不开火或耗弹。输入保留 500 ms。朝向优先级为按住射击时的瞄准、按住观察时的方向、当前移动输入。没有方向输入时保留最后方向。新角色初始朝东。本人及可见队友的 `players[].facing` 为单位向量 `{x,y}`，本人还带 `visionRange`，重连返回保存的朝向。旧关卡快照没有个人迷雾。

新版 `players` 仅含本人与当前可见队友，`team` 包含全房的 `{playerId,classId,connected,hp,maxHp,downed,level}`，无位置。队伍姓名继续以大厅名单为准。

固定弹药点和医疗点只有在收件人本人当前可见时，服务器才在该收件人的对局快照 `supplies[]` 中下发该点及其 `x`、`y` 坐标。点位离开本人视野后，后续快照省略整条记录，客户端随之隐藏位置和提示。新版静态地图的 `map.supplies` 为空数组。

启用了弹药路线的关卡会向全队同步当前路标 `ammoWaypoint`。路标独立于个人视野，指向点位附近的地标。精确补给和预置敌人仍由个人视野决定。大厅目录省略 `ammoRoute`，重连取本房当前路标。

静态地面、道路、墙、建筑和街区界标可在整个画幅内绘制。个人视野外叠一层 50% 半透明纯黑（`rgba(0,0,0,0.5)`），道路和建筑轮廓仍可辨认。箱子、装置、敌人和队友的精确动态位置按本人当前视野下发。动态事件也按收件人的通视过滤。可见的箱子或装置的施放者超出视野时，`ownerPlayerId:null`，箱子的领取者不可见时用 `claimedByPlayerId:null`。越出视野的射击只发可见的枪口反馈，落点归到枪口且省去命中对象。敌人的锁定对象或动作终点在视野外时，对应标识或精确坐标不会发给该收件人。队伍击杀、波次、共享券和最终结算仍使用同一份权威数值。

结算 `result.pressure` 按权威模拟步累计 `nearbyEmptyMs`、`longestNearbyEmptyMs` 和 `noActiveEnemiesMs`，另有 `firstNearbyAtMs`（未遇敌为 `null`）与 `uniqueNearbyEnemies`。近敌口径为距任一站立在线队友不超过 600 世界单位的存活已激活敌人，与个人迷雾和收件人有关的数组无关。结算只发送聚合结果。

## 街区和实体快照

`match.started` 包含 `map`，包含地图 ID、车库范围、墙、正门、`passages` 通道、道路和增援入口参照。该字段也会随重连时的对局首帧发送。矩形以左上角、宽、高表示，坐标与角色一致。

```json
{
  "id": "garage-district",
  "grid":{"columns":300,"rows":300,"tileSize":96,"chunkSize":16},
  "vision":{"halfAngleDeg":60},
  "garage":{"id":"garage","x":14264,"y":14296,"width":400,"height":300},
  "door":{"id":"garage-door","x":14264,"y":14378,"width":20,"height":116},
  "walls":[{"id":"garage-north","x":14264,"y":14296,"width":400,"height":20}],
  "passages":[{"id":"garage-east-passage","x":14644,"y":14396,"width":20,"height":104}],
  "roads":[{"id":"supply-street","x":13824,"y":14688,"width":2208,"height":96}],
  "supplies":[],
  "entries":[{"side":"west","x":13504,"y":14436},{"side":"east","x":15808,"y":14526}],
  "playerRadius": 18,
  "enemyRadius": 16
}
```

除前文位置和时钟外，`match.started`、`match.state` 和 `match.ended` 的完整状态包含以下字段。

| 字段 | 结构 |
| --- | --- |
| `configVersion` | 与房间状态相同的配置版本。 |
| `players[]` | `{playerId,classId,x,y,hp,maxHp,ammo,downed,connected,rescue,interaction}`。救援中 `rescue` 为 `{targetPlayerId,elapsedMs,requiredMs}`，其余为 `null`。`interaction` 为当前附近可用对象 `{kind,targetId}` 或 `null`，`kind` 为 `rescue`、`ammo`、`medical` 或 `support`。 |
| `enemies[]` | `{enemyId,kindId,x,y,hp,maxHp,targetPlayerId,swing,markedByPlayerId,markedUntilMs,slowedUntilMs,slowMultiplier}`。`enemyId` 标识本局实例，`kindId` 对应配置敌人 ID。蓄势时 `swing` 为 `{skillId,targetPlayerId,doorId,startedAtMs,resolvesAtMs}`，两个目标字段中只有一个有值。追踪、蓄势或标记结束后相关引用为 `null`。状态时间用本局 `elapsedMs` 判断。 |
| `door` | `{id,closed,hitsRemaining}`。耐久扣至 0 后 `closed:false` 且 `hitsRemaining:0`。 |
| `supplies[]` | `{supplyId,kind,x,y,availableAtMs,remainingMs}`。加 `searchMs` 表示搜索用时，冷却结束时 `remainingMs:0`。新版仅含本人当前可见的固定补给点。启用路线时可见弹药点带 `active`，`false` 表示等待队伍轮换。 |
| `ammoWaypoint` | 启用路线时为 `{supplyId,side,x,y}`。方向 `side` 为 `east` 或 `west`，坐标为当前粗路标。 |
| `startingPlayers` | 开局锁定的人数 N。 |
| `waves[]` | `{number,side,startsAtMs,planned,spawned}`。每波总数取开局 N，掉线和离场不改变总数。 |
| `warning` | `{wave,side,spawnsAtMs}` 或 `null`。预警开始时刻来自关卡配置，持续到该波开始。 |
| `wanderingPlanned`、`wanderingSpawned` | 波间增援计划与实际入场数量。 |
| `reinforcementAlive`、`activeEnemies` | 当前占用增援配额的存活数，以及包含已激活预置怪的全房存活数。 |
| `events[]` | 从上次广播起的短时效果，字段按事件类型变化。 |
| `result` | 运行时为 `null`，结算时为 `{outcome,reason}`。`outcome` 为 `win` 或 `loss`，`reason` 为 `dawn`、`team_down` 或 `team_left`。 |

事件示例（`from`、`to` 为世界坐标点）

```json
[
  {"type":"shot","playerId":"p1","skillId":"assault_rifle","enemyId":"e8","damage":48,"bonusDamage":18,"blocked":false,"from":{"x":1580,"y":900},"to":{"x":1450,"y":900}},
  {"type":"emptyAmmo","playerId":"p1","skillId":"assault_rifle"},
  {"type":"enemyAttack","enemyId":"e8","skillId":"zombie_swipe","playerId":"p2","damage":24},
  {"type":"enemySwingMiss","enemyId":"e8","skillId":"zombie_swipe"},
  {"type":"enemyInterrupted","enemyId":"e8","skillId":"sniper_interrupt","playerId":"p2","untilMs":1700},
  {"type":"doorHit","enemyId":"e9","doorId":"garage-door","hitsRemaining":2},
  {"type":"supplyUsed","playerId":"p1","supplyId":"store-ammo"},
  {"type":"revived","playerId":"p1","targetPlayerId":"p2"}
]
```

射击未命中时事件的 `enemyId:null` 和 `damage:0`，`to` 是墙面或最大射程。`blocked` 表示墙或门截断，`bonusDamage` 是本发兑现标记的额外伤害。客户端按事件做反馈，生命、子弹、减速、标记、门和冷却以快照为准。


## 480 秒街区、六波与成长

默认关卡 ID 为 `garage_night`。`room.state.levelId` 和 `config.levels` 给出本房版本。主波 `waves[].batches[]` 和波间 `wandering.batches[]` 共用批次结构，`groups[]` 的数量为 `baseCount + (N - 2) * extraPerPlayer`，N 固定为开局人数。正式主波每批 N 只。当前默认波间排程共 60 批，2 / 3 / 4 人房分别计划 60 / 76 / 92 只增援。四人主波计划 112 只，近区预置 40 只。队头整批有配额及合法落点才入场，同一步主波优先，480 秒停止补位。

`maxAliveEnemies` 为主波和波间共用的增援上限，正式配置 6N。预置怪另计。附近已有的激活怪和待入场批次还受 1200 半径内 8N 的局部入场限制。落点距最近的站立在线成员为 640–1152，避开在线画幅、墙、闭门和补给范围。地图入口指示来向；队伍离开车库街区时按当前位置选择落点。

`waves[].planned` 开局锁定，`spawned`、`batches`、`spawnedBatches`、`alive` 和 `queued` 分别反映实际入场及积压。预警同时带 `sides`，`side` 是首个入口。全部批次入场且该波存活为零时算清完。没有新地图文件的旧配置仍可使用 3200 × 1800 小图、固定入口及原 `wandering` 时间表。

| 状态 | 新字段 |
| --- | --- |
| `players[]` | `progression:{level,xp,nextLevelXp,unspentPoints,kills,stats:{firepower,vitality,mobility}}`，另有生效后的 `damage`、`moveSpeed` 和原 `maxHp`。 |
| `players[].search` | `null` 或 `{supplyId,startedAtMs,elapsedMs,requiredMs}`。 |
| `result` | 原胜负字段加 `teamKills`、`wavesCleared`、`searchesCompleted`、`players`。结果中的玩家记录为 `{playerId,progression}`。 |

玩家从 1 级开始。每次击杀只给完成最后一击的玩家累计个人击杀，同时给本局在场队员分别加经验。断线保留窗口中的角色和倒地队员仍在本局名单中。`xp` 是本局累计经验，`nextLevelXp` 是下一级的累计阈值，达到最高级后为 `null`。升级发给本人分配点，三项属性值是该项已分配点数，可用点从 `unspentPoints` 读取。

```json
{"type":"player.allocate","requestId":"stat-12","stat":"firepower"}
```

每次申请分配 1 点，`stat` 为 `firepower`（火力）、`vitality`（体魄）或 `mobility`（机动）。请求需提供非空 `requestId`，成功后同角色在同一局不能再次使用该 ID。重连保留分配、经验、击杀和请求记录。分配后以服务端计算的伤害、最大生命和移动速度为准。火力影响的基础枪伤四舍五入，再叠加标记附伤。体魄增加最大生命，站立玩家同时得到等量当前生命。

```json
{
  "type":"player.allocated",
  "requestId":"stat-12",
  "roomCode":"580241",
  "playerId":"p1",
  "stat":"firepower",
  "progression":{"level":2,"xp":30,"nextLevelXp":80,"unspentPoints":0,"kills":2,"stats":{"firepower":1,"vitality":0,"mobility":0}},
  "damage":34,"maxHp":110,"moveSpeed":240
}
```

### 搜点与反馈

交互按下后按距离选择可搜点。同一点允许同时搜索，服务端只有一次发奖和共享冷却。商店和装卸区补给的弹药按开局人数放大后发给搜索者，药品为搜索者恢复生命。受击、离开点位范围、停止在线、主动取消或点位被其他队员领走都会结束进度。客户端用本局 `elapsedMs` 和 `search` 渲染进度。有效按下是 `held:false` 到 `held:true` 的变化，持续发送 `held:true` 仅续期按住状态。

新增事件为 `enemyKilled {enemyId,kindId,killerPlayerId,xpPerPlayer}`、`levelUp {playerId,level,unspentPoints}`、`searchStarted {playerId,supplyId}`、`searchCancelled {playerId,supplyId,reason}`。取消原因取 `cancelled`、`out_of_range`、`damaged`、`offline`、`taken`、`rescue`、`no_voucher`。搜完继续使用 `supplyUsed`，`amount` 表示实际奖励量。

### 感染者预警

敌人定义仍按 `kindId` 对应配置。默认关卡包含 `zombie_common`、`zombie_runner`、`zombie_brute`。`enemies[].action` 为 `null` 或以下动作对象。

```json
{
  "kind":"charge","phase":"windup","skillId":"zombie_runner_charge",
  "startedAtMs":92000,"endsAtMs":92650,
  "targetPlayerId":"p2","doorId":null,
  "from":{"x":1900,"y":930},"to":{"x":2200,"y":930},"radius":28
}
```

`kind` 为 `melee`、`charge` 或 `heavy`。`phase` 为 `windup` 或冲锋中的 `active`。冲锋预警携带世界坐标 `from`、`to` 及受击半宽 `radius`，路径锁定后可以侧闪，墙和关闭的门阻断冲锋。近战和重击保留原 `swing` 快照和挥击、门受击事件。命中、空挥和门受击事件带 `attackKind`，值为 `melee`、`charge` 或 `heavy`。普通挥抓扣一档门耐久，重击扣两档，耐久为 0 时破门。

## 主动技能、支援箱与共享补给券

使用本房角色获配的主动战术技能。射击仍由 `player.fire` 驱动，命中被动由服务端触发。主动技能的可选项以 `players[].activeSkills` 和 `room.state.config.skills` 为准。

```json
{"type":"player.useSkill","requestId":"skill-d43-1","skillId":"commander_supply_crate"}
```

`requestId` 必填，非空且最长 64 UTF-8 字节。同一个角色本局成功过的主动技能请求 ID 保存在服务端，重连后也无法重复施放。服务器用施放者脚下坐标部署装置或箱子。治疗自动选定范围内、无遮挡、在线站立且受伤的队友，按生命比例、距离、入场顺序决定。没有合格队友时可治疗受伤的自己。请求只携带技能 ID，携带 `target` 返回 `INVALID_SKILL_TARGET`。服务器校验在线、站立、技能归属、冷却、额度和施放条件。失败保留原冷却、额度和资源。

```json
{"type":"player.skillUsed","requestId":"skill-d43-1","roomCode":"580241","playerId":"p1","skillId":"commander_supply_crate","readyAtMs":107000,"usesRemaining":2,"supportId":"s1"}
```

`player.skillUsed` 只发给施放者，其他队员从快照与事件看到结果。治疗回执含 `targetPlayerId` 和实际回复 `amount`，减速装置回执含 `fieldId`，箱子回执含 `supportId`。两种指挥技能各自计冷却和额度。

| 快照字段 | 用途 |
| --- | --- |
| `players[].activeSkills[]` | `{skillId,readyAtMs,remainingMs,usesRemaining,state,blockedReason}`，按技能槽顺序。状态为 `ready`、`cooldown` 或 `exhausted`。不限次数时 `usesRemaining:null`。时间按本局 `elapsedMs` 计算。 |
| `slowFields[]` | `{fieldId,ownerPlayerId,skillId,x,y,radius,speedMultiplier,expiresAtMs}`。仍在场的临时减速装置。 |
| `supportObjects[]` | `{supportId,ownerPlayerId,skillId,kind,state,x,y,pickupRange,availableAtMs,expiresAtMs,claimedAtMs,claimedByPlayerId,amount,waitingReason}`。 |
| `teamSupplyVouchers` | 全队共享的可用补给券数量。另有 `teamSupplyVoucherCap` 表示本房上限。新局从零开始，重连取当前服务器值。 |
| `supplies[].voucherAvailable` | 点位允许搜索、尚处自然冷却、本周期尚未加搜且团队有券时为 `true`。 |
| `players[].search.useVoucher` | 该次搜索在冷却中的地图点开始时为 `true`。搜索结束时是否扣券由服务端再次检查。 |

冷却结束且还有次数时，技能 `state` 为 `ready`。此时 `blockedReason` 可为 `no_heal_target`（没有有效伤员）、`voucher_capacity`（队伍券位不足）、`max_active`（装置或未领箱达到上限）、`downed`、`offline` 或 `invalid_position`。可直接施放及处在冷却或用尽状态时该字段为 `null`。剩余次数耗尽显示 `exhausted`。

支援物的 `kind` 为 `ammo_crate` 或 `supply_crate`。`state` 为 `waiting`、`available` 或 `claimed`。`availableAtMs` 为呼叫时刻加配置 `delayMs`，`expiresAtMs` 由该落地时刻加 `durationMs`。默认弹药箱 600 ms、物资箱 1000 ms 落地，期间为 `waiting` 且 `waitingReason:null`。落地前按下不会预约领取。落地后券位不足的物资箱仍为 `waiting`，`waitingReason:"voucher_capacity"`，出现足够空位即为 `available`。其他状态的 `waitingReason` 为 `null`。已领取附领取人和领取时刻，其他状态两项为 `null`。默认弹药箱从落地起存续 20 秒，物资箱 25 秒。箱子到期后从快照移除。墙和闭门阻挡领取。任何站立在线成员都可领取，弹药只给领取者，券进入团队库存。

以下是从 2000 ms 呼叫、仍在等待落地的默认物资箱。

```json
{
  "supportId": "s1", "ownerPlayerId": "p1", "skillId": "commander_supply_crate",
  "kind": "supply_crate", "state": "waiting", "x": 1540, "y": 900, "pickupRange": 100,
  "availableAtMs": 3000, "expiresAtMs": 28000, "amount": 1,
  "claimedAtMs": null, "claimedByPlayerId": null, "waitingReason": null
}
```

交互按顺序处理救援、取消自己的搜索、领取附近可领箱子和搜索地图点。箱子取最近，同距弹药箱优先，再按创建顺序。单次按下只尝试一个目标，同一步被抢先领取时可在快照看到箱子已领取。地图搜索优先选正常可用点，同层按距离排序。

券搜索沿用点位时长和奖励，开始不预扣。完成时点位若已自然恢复，则走普通搜索，扣券 0 并开始新的自然冷却。若仍冷却且本周期未加搜，原子扣一张券、发放奖励并记为本周期已加搜，原冷却截止继续有效。取消、受伤、断线、超距或竞争失败时清进度且不扣券，券不足时原因是 `no_voucher`。同一点只结算一份。不同点同一步争最后一张券时按加入顺序。

| 事件 | 字段 |
| --- | --- |
| `skillCast` | `{playerId,skillId,x,y}`。 |
| `skillHealed` | `{playerId,skillId,targetPlayerId,amount}`，实际回复量。 |
| `supportClaimed` | `{playerId,supportId,kind,amount,teamSupplyVouchers}`，`amount` 是实际发放的弹药或券。 |
| `supplyUsed` | 额外提供 `usedVoucher` 与结算后的 `teamSupplyVouchers`。 |

## 错误

```json
{"type":"error","requestId":"c2","code":"ROOM_NOT_FOUND","message":"Room does not exist."}
```

业务错误只发给请求者。客户端使用稳定的 `code` 做分支，`message` 用于调试。WebSocket 层用关闭码 1003 拒绝二进制消息、1007 拒绝无效 UTF-8、1009 拒绝超过 8 KiB 的消息。

| `code` | 条件 |
| --- | --- |
| `INVALID_JSON` | 消息无法解析为 JSON。 |
| `INVALID_MESSAGE` | 消息不是对象、必填字段缺失或类型/取值不合法。 |
| `UNKNOWN_TYPE` | `type` 不属于支持的客户端消息。 |
| `ALREADY_IN_ROOM` | 当前连接已在一个房间中。 |
| `NOT_IN_ROOM` | 操作要求当前连接已在房间内。 |
| `ROOM_NOT_FOUND` | 房号不存在。 |
| `ROOM_FULL` | 房间已有 4 人。 |
| `WRONG_PHASE` | 当前房间阶段无法执行该操作。 |
| `NOT_HOST` | 开局请求来自非房主。 |
| `NOT_ENOUGH_PLAYERS` | 开局时房内少于 2 人。 |
| `CLASSES_REQUIRED` | 开局时有人尚未选择职业。 |
| `ROOM_LIMIT` | 服务器已有 64 个房间。 |
| `RESUME_EXPIRED` | 房间或原会话已不存在，含超过 60 秒或主动离开。 |
| `SESSION_ACTIVE` | 原连接仍在房间中，可在它断开后重试。 |
| `CONFIG_INVALID` | 当前策划配置校验失败，禁止创建新房。 |
| `DUPLICATE_ALLOCATION` | 该角色本局已用此请求 ID 成功分配。 |
| `NO_STAT_POINTS` | 当前角色没有剩余分配点。 |
| `STAT_MAXED` | 本房配置中的该项属性已达到上限。 |
| `DUPLICATE_SKILL_REQUEST` | 此角色本局已经成功应用过该主动技能请求 ID。 |
| `SKILL_NOT_AVAILABLE` | 技能不属于当前角色的主动技能列表。 |
| `SKILL_COOLDOWN` | 技能还在冷却。 |
| `PLAYER_DOWNED` | 角色倒地，无法施放主动技能。 |
| `INVALID_SKILL_TARGET` | 请求携带 `target`，或施放者脚下无法部署。 |
| `SKILL_EXHAUSTED` | 此角色本局的该技能额度已用尽。 |
| `SKILL_DEPLOY_LIMIT` | 此角色的该技能已达到同时存在的部署物上限。 |
| `TEAM_VOUCHER_FULL` | 全队券位不足，本次物资箱呼叫未生效。 |
| `NO_HEAL_TARGET` | 目标区域没有可回复的站立角色。 |

## 局域网联调

程序默认监听本机 8765。新版大图联调实例监听 `ws://127.0.0.1:8769/ws`。手机与电脑处在同一局域网时，以 `--bind 0.0.0.0` 启动服务，手机 Web 客户端连接 `ws://<电脑局域网 IPv4>:8765/ws`。客户端 HTTP 预览也需监听局域网地址，例如在客户端目录运行 `HOST=0.0.0.0 npm start`，再从手机打开 `http://<电脑局域网 IPv4>:8080/`。用 `--port PORT` 可覆盖默认端口。用 `--config-dir PATH` 可指定配置副本，适用于 A09。

```sh
cmake -S server -B /tmp/longnight-build -DCMAKE_BUILD_TYPE=Release
cmake --build /tmp/longnight-build --parallel
/tmp/longnight-build/longnight-server --bind 0.0.0.0
```
