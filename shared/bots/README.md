# LongNight 职业机器人

## 桌面客户端与录像

按 [客户端启动说明](../../client/README.md#启动) 启动游戏服务和网页服务。每个录制窗口打开同一预览地址并加 `?bot=1`。已有 `ws` 参数时追加 `&bot=1`。通过大厅建房、加入和选职。四人录像选指挥官、医疗兵、工程兵、火力手，由房主点击开局。每个窗口保留自己的连接、个人视野与渲染，指挥官窗口可以从大厅一直录到结算。

网页服务启动于本次更新之前时，用新版 `client/serve.mjs` 重新启动，以提供共享模块。带参数的大厅会显示「开局后由职业机器人操作」。

## 决策接口

浏览器从 `/shared/bots/index.mjs` 导入，Node 可直接导入仓库中的同一文件。每位玩家每局创建一个实例。传入本连接在开局时最新的 `room.state`（含本人的 ID、已选职业和房间配置），然后按接收顺序传入本连接的每个对局快照。首帧或重连帧携带静态地图。换房、换角色或重连时用新的房间状态重建实例。

```js
import { createBot } from '/shared/bots/index.mjs';

const bot = createBot(roomState);
function onMatchSnapshot(personalSnapshot) {
  for (const input of bot.step(personalSnapshot)) {
    socket.send(JSON.stringify(input));
  }
}
```

返回值可直接通过当前玩家的游戏 WebSocket 发送。决策按对局时钟约每 100 ms 更新，搜索使用按键边沿，救援持续按住。每个职业的策略位于 `roles/<classId>.mjs`。

## Node 联机入口

在仓库根目录用支持全局 WebSocket 的 Node 22.4 或更高版本运行。默认建立指挥官、医疗兵、工程兵和火力手的四人房，持续到服务端结算。

```sh
node tools/run-bots.mjs ws://127.0.0.1:8765/ws
node tools/run-bots.mjs ws://127.0.0.1:8765/ws assault sniper
node tools/run-bots.mjs --smoke-seconds 40 ws://127.0.0.1:8765/ws medic engineer
node --test shared/bots/tests/*.test.mjs
```

桌面四窗与 Node 命令各自占用实际玩家席位。录制桌面四人房时只需使用四个带 `bot=1` 的窗口。

`--smoke-seconds` 运行到指定对局秒数后退房。末行报告含各自的移动距离、射击命中、服务端确认的技能、拾取、搜索、救援和加点。完整对局还会输出服务端的胜负与结算原因。
