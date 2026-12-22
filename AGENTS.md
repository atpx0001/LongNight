# LongNight

## 团队协作

- 接到任务先读 [Team.md](Team.md)，按当前会话确定自己的角色。成员名单、会话链接、职责、负责的目录和专项验收约定以该文件为准。人员或分工变更统一更新 `Team.md`。
- 项目经理只负责管理、沟通、协调和验收。负责明确目标、拆分任务、安排先后顺序、跟进进度、协调阻塞并向用户汇报。设计、素材制作、代码实现、测试和录屏交给相应成员执行。发现问题由原负责人修正，项目经理跟进复验。
- 派工使用 `Team.md` 中对应成员的已有会话。说明用户要求、参考资料、工作范围、上下游依赖、交付位置和验收标准。可以独立推进的任务并行安排，同一文件同一时间指定一位负责人。
- 成员开工前核对已有改动，保留他人的工作。跨职责改动先交项目经理协调。上游产出可用后及时提供文件路径和接入说明，由项目经理转交下游，跟进到实际接入。
- 成员交付时列出改动、验证结果、可查看的证据及未解决的问题。项目经理按用户要求、[LongNight.md](LongNight.md) 和 [Team.md](Team.md) 核对实际成果，明确区分已派工、已交付和已验收。

## 项目结构

- `client/` 是 TypeScript + Canvas 2D 浏览器客户端。`client/src/` 包含场景、输入、HUD 和联机代码，`client/dist/` 是构建产物。
- `server/` 是 CMake 构建的 C++17 WebSocket 服务端，负责房间、关卡和战斗的权威模拟。源码在 `server/src/`，规则与联机测试在 `server/tests/`。
- `shared/config/` 存放服务端读取的玩法配置，[shared/protocol.md](shared/protocol.md) 记录 WebSocket 协议。`shared/bots/` 和 `tools/run-bots.mjs` 提供机器人决策和联机入口。
- [LongNight.md](LongNight.md) 记录玩法与验收，`design/` 存放职业和美术设计，`art/` 存放美术资源。[客户端文档](client/README.md) 保留试玩步骤和历史实测。

改动联机消息或规则时，一起核对服务端实现、`client/src/protocol.ts`、`shared/protocol.md` 和受影响的共享配置，运行对应的回归。

## 本地启动

命令从仓库根目录运行。需要 Node.js、npm、CMake 和 C++17 编译器。联机脚本使用 Node.js 内置的 `WebSocket`。非 macOS 构建还会查找 OpenSSL Crypto。

首次安装客户端依赖并构建服务端。

```sh
npm --prefix client install
cmake -S server -B /tmp/longnight-demo-build -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=ON
cmake --build /tmp/longnight-demo-build --parallel
```

在一个终端启动 WebSocket 服务。

```sh
/tmp/longnight-demo-build/longnight-server --bind 127.0.0.1 --port 8769
```

在另一个终端编译并启动客户端，然后打开 [本地试玩页](http://127.0.0.1:8084/)。

```sh
HOST=127.0.0.1 PORT=8084 LONGNIGHT_WS_PORT=8769 npm --prefix client start
```

## 测试入口

构建后运行客户端视野测试、机器人决策测试和服务端规则测试。

```sh
npm --prefix client run build
node --test client/tests/scene-vision.test.mjs shared/bots/tests/*.test.mjs
(cd /tmp/longnight-demo-build && ctest --output-on-failure)
```

大地图联机和配置热加载回归会用已构建的服务端二进制各自启动测试实例。

```sh
node server/tests/district.mjs /tmp/longnight-demo-build/longnight-server
node server/tests/hot-reload.mjs /tmp/longnight-demo-build/longnight-server
```

联机试玩和机器人组队见[客户端文档](client/README.md)和[机器人文档](shared/bots/README.md)。
