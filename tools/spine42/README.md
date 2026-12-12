# LongNight 动画导出

## 从原生工程发布到游戏

在仓库根目录运行。发布使用 Node.js 和正式版 Spine 4.2.43，本次验证使用 Node.js 24。macOS 默认使用已安装的启动器，其他路径可设置 `SPINE_BIN`。已发布的游戏资源位于 [art/v4/spine](../../art/v4/spine/)，开发者启动客户端无需安装编辑器。

```sh
node tools/spine42/pack-runtime.mjs
node tools/spine42/pack-runtime.mjs --check
node --test tools/spine42/runtime.test.mjs
```

只更新个别角色可运行 `node tools/spine42/pack-runtime.mjs medic zombie_runner`。工具从 [原生工程及配套 images](../../art/spine42/README.md) 重新导出 JSON 和图集。每个角色使用单页 PNG，保留原始像素尺寸与直通透明通道，关闭旋转和裁边。输出先在临时目录校验，通过后才写入游戏资源。当前客户端使用区域附件，改用网格或新增动作前需同步更新绘制逻辑或动作表。`--check` 只检查现有发布文件，无需启动编辑器。首次运行测试前先执行 `npm --prefix client install`。测试使用和客户端相同的 Spine 运行库，逐帧检查行走时的腿部层级、待机与步行动画的首尾衔接和部件引用。

每次修改后请同步提交原生工程、改动的切片与发布资源。打开[图鉴](http://127.0.0.1:8084/?guide=commander)测试正背面、支援及手臂与装备的重叠。

## 从旧绘制代码重建初始导入包

在仓库根目录操作。需要客户端依赖、Node.js、Playwright 和 Chrome 或 Chromium。Playwright 可安装在独立目录，Node 通过 `NODE_PATH` 加载。macOS 默认使用已安装的 Google Chrome，其他环境可设置 `CHROME_PATH`，或使用 Playwright 自带的 Chromium。

```sh
npm --prefix client run build
node tools/spine42/export.cjs /tmp/longnight-spine42
SPINE_DIR=/tmp/longnight-spine42 node --test tools/spine42/verify.test.mjs
cp art/spine42/Create-Spine-4.2.command /tmp/longnight-spine42/
/tmp/longnight-spine42/Create-Spine-4.2.command
```

导出命令可以在路径后追加一个或多个角色 ID，只导出对应的骨架。输出路径默认是 `art/spine42`，**同名 JSON 和 PNG 会重写**。有美术修改时先导出到新目录做差异对照。工具遇到同目录同名的 `.spine` 工程会停止。测试默认检查仓库里的导入包，可指定环境变量 `SPINE_DIR` 校验其他目录。

- `export.cjs` 拦截浏览器请求，只读取本地文件。私有的关节坐标和时间表仅在浏览器内存中暴露。无须启动游戏服务器。
- `actors.mjs` 和 `cover.mjs` 复用编译后的 Canvas 绘制代码。部件从原始局部坐标裁出，保留关节位置和前后顺序。调整角色切分、封面裁片或动作时长时同步核对适配器。
- `crew-parts.mjs` 和 `infected-parts.mjs` 存放 256 × 200 原画坐标的关节与轮廓。每个姿态由后往前排列，重叠像素归列表中更晚出现的部件。更新原图时核对相应的动作名、行号与列号。
- `separate.mjs` 按像素中心拆件，在肘、肩和颈部生成有限的内侧补边。`articulate.mjs` 定义头、手臂、装备的跟随和回摆，`actors.mjs` 负责骨骼关系、手掌触地和落地装置。
- `compile.mjs` 转换到 Spine 的 Y 向上坐标系，把世界变换分解成父骨骼空间的位移和旋转，合并冗余关键帧，输出 4.2 JSON 和独立 PNG。待机使用一轮呼吸，行走取标准速度，冲锋使用满距离时长，静态倒地在时间轴上保持 0.6 秒。

全套工程已用本机 Spine 4.2.43 Professional 从 JSON 导入，再从保存好的原生工程使用 `-i 工程路径 -o 输出目录 -e json` 导出，配合临时安装的官方 `@esotericsoftware/spine-core@4.2.120` 加载 JSON，检查关键帧及其前后姿势，并与原游戏绘制对照。客户端通过 npm 使用同版本的运行库。原生工程的生成和回读需要本地正式版编辑器。
