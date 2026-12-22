# LongNight · V4 雨夜全街区光照

[桌面试玩](http://127.0.0.1:18104/?demo=1) · [Canvas 2D 回退](http://127.0.0.1:18104/?demo=1&lighting=canvas) · [接入与灯位](FULL.md) · [风格标准](STYLE.md) · [材质索引](index.json) · [地图覆盖报告](proof/district.json) · [实机复核](REVIEW.md)

全量版保留原 2D 投影、底图、碰撞和深度层。场景使用默认 WebGL2 入口，L 切换 Canvas。选定的[雨夜像素原画](../../../../design/visual-lab/scenes/ember.png)里，工位的灯、车头、药房的十字和仓库的灯是视觉中心。楼顶与街面保持蓝黑，反光止于湿润区域，保留战斗区的暗面。

![仓库与药房街沿修订，左为首轮接入，右为收束灯光后的实机](proof/full/curbs-before-after.png)

## 运行时成本

含局部样板原 10 组。共 **32 组，71 张 PNG，1,949,891 字节**，约 1.86 MiB。32 张法线、32 张材质和 7 张局部去灯色底图。相对原 24 张增加 47 张、1,115,870 字节。全量新增图按 RGBA8 解码共 26,813,232 字节，约 25.57 MiB。此数只计算本目录新增的运行时像素。原画、角色、封面、渲染缓存、驱动、验证截图、索引和脚本分开计。分辨率随资源固定，世界有 90,000 格也不复制这些贴图。

| 原画 | 组数 | PNG 数 | 字节 | 作用 |
| --- | ---: | ---: | ---: | --- |
| [Ember](../ember/index.json) | 24 | 55 | 1,939,123 | 车库、车辆、门、四栋主楼、街沿与地面 |
| [V4 通用表面](../README.md) | 3 | 6 | 5,850 | 八处地标及车库短墙复用 |
| [V3 物件](../../../v3/scene/) | 5 | 10 | 4,918 | 地图补给、指挥官双箱与工程装置 |
 
32 组均来自游戏实际底图，路径相对本目录。材质 R 为粗糙度、G 为高光强度、B 为发光保色权重。两图的 A 都和底图逐像素相同。原 28 张 Ember 中，三张 `wet-*` 为碎反光，`repair-van-shadow` 为接触影，单独合成一次。程序生成的标线、钢板顶构件、车辙与街面碎物跟随所在平面的光照。封面、角色与感染者对应[角色美术的图集](../../lighting-lab/actors/)。

## 全量文件表

| 图名 | 原像素 | 法线基准 | 采色 | 数据图 | 新增字节 |
| --- | --- | --- | --- | --- | ---: |
| `repair-van` | 192 × 208 | 屏幕 | [原图](../ember/repair-van.png) | [法线](repair-van-normal.png) · [材质](repair-van-material.png) | 29,222 |
| `garage-north` | 600 × 126 | 立面 | [去灯色](garage-north-albedo.png) | [法线](garage-north-normal.png) · [材质](garage-north-material.png) | 217,872 |
| `garage-floor` | 400 × 300 | 世界 | [原图](../ember/garage-floor.png) | [法线](garage-floor-normal.png) · [材质](garage-floor-material.png) | 67,752 |
| `garage-east-north` | 120 × 126 | 立面 | [去灯色](garage-east-north-albedo.png) | [法线](garage-east-north-normal.png) · [材质](garage-east-north-material.png) | 45,195 |
| `garage-east-south` | 114 × 126 | 立面 | [去灯色](garage-east-south-albedo.png) | [法线](garage-east-south-normal.png) · [材质](garage-east-south-material.png) | 41,155 |
| `east-passage` | 208 × 168 | 立面 | [原图](../ember/east-passage.png) | [法线](east-passage-normal.png) · [材质](east-passage-material.png) | 3,442 |
| `pharmacy-east` | 263 × 177 | 立面 | [去灯色](pharmacy-east-albedo.png) | [法线](pharmacy-east-normal.png) · [材质](pharmacy-east-material.png) | 165,183 |
| `pharmacy-south` | 300 × 177 | 立面 | [原图](../ember/pharmacy-south.png) | [法线](pharmacy-south-normal.png) · [材质](pharmacy-south-material.png) | 42,568 |
| `asphalt` | 384 × 384 | 世界 | [原图](../ember/asphalt.png) | [法线](asphalt-normal.png) · [材质](asphalt-material.png) | 138,021 |
| `pavement` | 384 × 384 | 世界 | [原图](../ember/pavement.png) | [法线](pavement-normal.png) · [材质](pavement-material.png) | 83,611 |
| `garage-south` | 600 × 126 | 立面 | [原图](../ember/garage-south.png) | [法线](garage-south-normal.png) · [材质](garage-south-material.png) | 28,731 |
| `west-shutter-closed` | 232 × 168 | 立面 | [去灯色](west-shutter-closed-albedo.png) | [法线](west-shutter-closed-normal.png) · [材质](west-shutter-closed-material.png) | 94,413 |
| `west-shutter-open` | 232 × 168 | 立面 | [原图](../ember/west-shutter-open.png) | [法线](west-shutter-open-normal.png) · [材质](west-shutter-open-material.png) | 4,138 |
| `metal-wall` | 128 × 128 | 立面 | [原图](../metal-wall.png) | [法线](metal-wall-normal.png) · [材质](metal-wall-material.png) | 2,149 |
| `concrete` | 144 × 126 | 立面 | [原图](../concrete.png) | [法线](concrete-normal.png) · [材质](concrete-material.png) | 2,054 |
| `metal-roof` | 96 × 64 | 世界 | [原图](../metal-roof.png) | [法线](metal-roof-normal.png) · [材质](metal-roof-material.png) | 1,647 |
| `ammo-crate` | 32 × 32 | 屏幕 | [原图](../../../v3/scene/ammo-crate.png) | [法线](ammo-crate-normal.png) · [材质](ammo-crate-material.png) | 616 |
| `medical-crate` | 32 × 32 | 屏幕 | [原图](../../../v3/scene/medical-crate.png) | [法线](medical-crate-normal.png) · [材质](medical-crate-material.png) | 569 |
| `commander-ammo` | 120 × 40 | 屏幕 | [原图](../../../v3/scene/commander-ammo.png) | [法线](commander-ammo-normal.png) · [材质](commander-ammo-material.png) | 1,213 |
| `commander-supplies` | 120 × 40 | 屏幕 | [原图](../../../v3/scene/commander-supplies.png) | [法线](commander-supplies-normal.png) · [材质](commander-supplies-material.png) | 1,229 |
| `engineer-device` | 120 × 40 | 屏幕 | [原图](../../../v3/scene/engineer-device.png) | [法线](engineer-device-normal.png) · [材质](engineer-device-material.png) | 1,291 |
| `store-south` | 313 × 177 | 立面 | [去灯色](store-south-albedo.png) | [法线](store-south-normal.png) · [材质](store-south-material.png) | 165,763 |
| `store-east` | 319 × 177 | 立面 | [原图](../ember/store-east.png) | [法线](store-east-normal.png) · [材质](store-east-material.png) | 32,424 |
| `north-south` | 463 × 177 | 立面 | [原图](../ember/north-south.png) | [法线](north-south-normal.png) · [材质](north-south-material.png) | 17,423 |
| `north-east` | 294 × 177 | 立面 | [原图](../ember/north-east.png) | [法线](north-east-normal.png) · [材质](north-east-material.png) | 11,480 |
| `warehouse-south` | 338 × 177 | 立面 | [去灯色](warehouse-south-albedo.png) | [法线](warehouse-south-normal.png) · [材质](warehouse-south-material.png) | 157,126 |
| `warehouse-east` | 275 × 177 | 立面 | [原图](../ember/warehouse-east.png) | [法线](warehouse-east-normal.png) · [材质](warehouse-east-material.png) | 8,432 |
| `store-roof` | 446 × 316 | 屏幕 | [原图](../ember/store-roof.png) | [法线](store-roof-normal.png) · [材质](store-roof-material.png) | 50,740 |
| `warehouse-roof` | 433 × 306 | 屏幕 | [原图](../ember/warehouse-roof.png) | [法线](warehouse-roof-normal.png) · [材质](warehouse-roof-material.png) | 48,785 |
| `north-roof` | 535 × 378 | 屏幕 | [原图](../ember/north-roof.png) | [法线](north-roof-normal.png) · [材质](north-roof-material.png) | 74,823 |
| `pharmacy-roof` | 398 × 281 | 屏幕 | [原图](../ember/pharmacy-roof.png) | [法线](pharmacy-roof-normal.png) · [材质](pharmacy-roof-material.png) | 54,590 |
| `curbs` | 704 × 1920 | 屏幕 | [原图](../ember/curbs.png) | [法线](curbs-normal.png) · [材质](curbs-material.png) | 356,234 |

## 可编辑源与核验

[材质、编码和外部底图](src/surface.mjs) · [车辆](src/van.mjs) · [维修工位](src/garage.mjs) · [药房](src/pharmacy.mjs) · [地坪与街面](src/ground.mjs) · [商店、北楼和仓库立面](src/elevations.mjs) · [五段街沿与四栋屋顶](src/projected.mjs) · [南墙、西门、远区和支援物](src/auxiliary.mjs)

每层按构件划分斜面、卷边、管线、凹槽、砖缝、叶片、风机和玻璃，按源图坐标重算局部法线、镜面范围与保色遮罩。所有输入来自现有贴图与地图。用 Node 24 从仓库根目录运行，前五条只读。去掉 `--check` 可以重新落盘。

```sh
node art/v4/environment/lighting-lab/src/build.mjs --check
node art/v4/environment/lighting-lab/src/check.mjs --check
node art/v4/environment/lighting-lab/src/district.mjs --check
node art/v4/environment/lighting-lab/src/review.mjs --check
node art/v4/environment/lighting-lab/src/flash.mjs --check
```

重新实拍会写入 `proof/full/`，使用独立桌面 Google Chrome，浏览器目录在退出后清理。默认端口 18104，可设 `LN_QA_PORT`、`CHROME_PATH`。第一条只使用鼠标、方向键和 L 键切换，需走约 6,000 世界单位去外围，受帧率影响终点有小幅变化。第二条通过页面的图鉴按钮打开动作展示。第三条只回放已有联机录像并抽样。

```sh
node art/v4/environment/lighting-lab/src/desktop.mjs
node art/v4/environment/lighting-lab/src/desktop.mjs --menu
node art/v4/environment/lighting-lab/src/desktop.mjs --room
```

[每张文件的 SHA-256 与材质计数](proof/checks.json) · [像素验证](proof/validation.json) · [正式地图与加载清单核查](proof/district.json) · [街沿测量](proof/full/curbs.json) · [早期样板记录](PILOT.md)

验证覆盖 3,198,735 个原图位置，其中有覆盖率的 1,601,482 个。所有法线长度误差上限 0.01214，方向向外。开门和通道内的空白矩形逐像素核对。源图、索引和客户端的 32 个 ID、7 个本色替代名一致。全图覆盖按共享表面、地图足迹和世界周期验证，实际进入的区域与未实拍的状态见[实机复核](REVIEW.md)。
