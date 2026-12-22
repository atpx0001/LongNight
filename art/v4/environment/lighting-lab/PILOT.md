# 历史存档 · 10 组局部光照

此页保留 18102 阶段的素材数据和图片。当前运行时以 [32 组资产清单](README.md) 和[全量接口](FULL.md)为准。`src/` 下的编译脚本、索引、像素验证报告与桌面复拍脚本已随全量版本更新。页面中的旧入口与数量只用于追溯。

## 车库东口 · 环境材质样板

[桌面试玩](http://127.0.0.1:18102/?demo=1&lighting=webgl2) · [原 Canvas 入口](http://127.0.0.1:18102/?demo=1) · [灯位与画风](STYLE.md) · [机器可读清单](index.json) · [原始环境索引](../ember/index.json)

使用桌面 Chrome，在样板页按 **L** 切换。下图左侧为 Canvas 2D，右侧为 WebGL2。相机位置、角色和朝向相同，保留原像素。按键期间游戏继续运行，雨丝、待机动作和怪物位置会有变化。

![同机位看车库与维修车](proof/van.png)
![同机位看药店玻璃和门前反射](proof/pharmacy.png)

[东口与街面](proof/east.png) · [844 × 390 窗口看车库](proof/van-844.png) · [844 × 390 窗口看药店](proof/pharmacy-844.png) · [浏览器记录](proof/desktop.json)

## 交付与成本

10 组表面，新增 10 张法线、10 张材质和 4 张局部去光底图。运行时新增 **24 张 PNG，共 834,021 字节**。按 RGBA8 完整解码为 6,162,756 字节，约 5.88 MiB。这个数只含新增环境纹素，不包含角色、原底图、缓存帧、驱动开销或文档。首轮地面数据占比较高，调整为分组的干区小面与集中在水迹处的密集纹理后，较首轮 1,267,710 字节减少 34.2%。

| 对象 | 原像素 | 本色 | 数据图 | 新增字节 |
| --- | ---: | --- | --- | ---: |
| `repair-van` | 192 × 208 | [沿用](../ember/repair-van.png) | [法线](repair-van-normal.png) · [材质](repair-van-material.png) | 29,222 |
| `garage-north` | 600 × 126 | [去光](garage-north-albedo.png) | [法线](garage-north-normal.png) · [材质](garage-north-material.png) | 217,872 |
| `garage-floor` | 400 × 300 | [沿用](../ember/garage-floor.png) | [法线](garage-floor-normal.png) · [材质](garage-floor-material.png) | 67,752 |
| `garage-east-north` | 120 × 126 | [去光](garage-east-north-albedo.png) | [法线](garage-east-north-normal.png) · [材质](garage-east-north-material.png) | 45,195 |
| `garage-east-south` | 114 × 126 | [去光](garage-east-south-albedo.png) | [法线](garage-east-south-normal.png) · [材质](garage-east-south-material.png) | 41,155 |
| `east-passage` | 208 × 168 | [沿用](../ember/east-passage.png) | [法线](east-passage-normal.png) · [材质](east-passage-material.png) | 3,442 |
| `pharmacy-east` | 263 × 177 | [去光](pharmacy-east-albedo.png) | [法线](pharmacy-east-normal.png) · [材质](pharmacy-east-material.png) | 165,183 |
| `pharmacy-south` | 300 × 177 | [沿用](../ember/pharmacy-south.png) | [法线](pharmacy-south-normal.png) · [材质](pharmacy-south-material.png) | 42,568 |
| `asphalt` | 384 × 384 | [沿用](../ember/asphalt.png) | [法线](asphalt-normal.png) · [材质](asphalt-material.png) | 138,021 |
| `pavement` | 384 × 384 | [沿用](../ember/pavement.png) | [法线](pavement-normal.png) · [材质](pavement-material.png) | 83,611 |

## 接入

- 资源根目录 `./art/v4/environment/lighting-lab/`。只在样板页加载。沿用 [ember](../EMBER.md) 的原始几何、UV、层次与墙面方向。去光图保留旧图的夜色、磨损与缝隙阴影，压低原有的固定光晕。接管表面时避免再叠一层旧着色。
- PNG 为 RGBA8 直通透明。法线与材质是数据图，上传关闭颜色变换与预乘，零透明像素不能参与遮挡。RGB 法线朝右、上、外，平面为 (128,128,255)。可按 `normalize((rgb*255.0-128.0)/127.0)` 解码。车用屏幕右、屏幕上、朝镜头。墙用源图右、上、墙外，东墙贴图右沿世界 +Y，南墙贴图右沿世界 +X。地面用世界 +X、−Y、向天。不要再手动镜像东墙法线。
- 材质 R 是粗糙度，G 是镜面强度，B 是本色发光区域的遮罩。车身、车灯、积水的 B 全为 0。玻璃后的货架保留弱亮色，灯芯保持原色。车头、车顶、两轴、行李架分别构面。车身与 [轮影](../ember/repair-van-shadow.png) 共用 192 × 208、锚点 (96,140)，贴合 `garage-repair-van`。车影不进法线、材质和遮挡。
- 门洞完全沿用原 alpha。工位挂灯、条灯、扇叶、油桶、工具板、抽屉和地沟各自分区。药房檐板单独倾斜，窗框、柜台、绿十字、玻璃门和砖缝分别响应。橱窗中部亮度有意收窄，让指挥官的青色围巾有清晰暗边。
- 地坪为整张 400 × 300。沥青与铺面按世界原点 (0,0) 对齐 384 × 384 周期。积水以低粗糙度、高镜面值表示，地沟和两处出口反光破碎，车底与中央交战区保持低反射。街沿、远景楼面、非样板屋顶、卷帘和其他地物仍使用基线资源。

## 短闪和明暗复核

![客户端提供的修订版车前实机，依次为之前、峰值、熄灭](proof/socket-hood-time.png)

[东口短闪](proof/socket-east.png) · [车前短闪](proof/socket-hood.png) · [测量区域与读数](proof/flash.json)

前两张四格图来自客户端的首稿峰值、修订峰值、衰减与熄灭。修订后迎光侧手臂变亮，靴和裤腿保留暗部。车前地沟的反光恢复暖色，灯下地面仍看得清格栅。下表来自上方三格原图，同一区域取 8 位 RGB 平均并四舍五入。

| 区域 | 之前 | 峰值 | 熄灭 |
| --- | --- | --- | --- |
| 地沟前地坪 | 118,96,90 | 174,142,123 | 118,96,90 |
| 工具墙 | 144,100,70 | 167,120,81 | 144,100,70 |
| 橙车 | 178,92,63 | 193,104,69 | 178,92,63 |
| 远端卷帘前地面 | 80,75,79 | 80,75,79 | 80,75,79 |

短闪原帧取自客户端 `client/evidence/webgl2-light-20261215/socket-*.png`，在本目录原样留存。此后只修正了三张车库墙图极亮白灯芯的自发光识别及对应本色。上方按 L 的同机位实拍使用最后一次导出。帧组支持这几个角度下的材质、光色和接地检查。性能、完整镜像动作、联机可见性和持续录屏由客户端核验。

## 可复现源文件与验证

[车身分面](src/van.mjs) · [维修铺与门](src/garage.mjs) · [药房](src/pharmacy.mjs) · [湿地](src/ground.mjs) · [编码与材质基值](src/surface.mjs) · [编译器](src/build.mjs)

原始输入均为项目内的 [雨夜像素资源](../ember/)。分区采用本地逐像素多边形、圆柱、凹槽、斜面和周期水纹函数，颜色只在指定的材料区域内参与判定。没有外部图片或新依赖。Node 24 可从仓库根目录运行。去掉前三条中的 `--check` 可以重新写入样板及验证结果。最后一条使用已启动的本地桌面试玩页，`LN_QA_PORT` 默认 18102，`CHROME_PATH` 可指定 Chrome。

```sh
node art/v4/environment/lighting-lab/src/build.mjs --check
node art/v4/environment/lighting-lab/src/check.mjs --check
node art/v4/environment/lighting-lab/src/flash.mjs --check
node art/v4/environment/lighting-lab/src/desktop.mjs
```

[文件哈希与分区计数](proof/checks.json) · [法线、透明度、材质与关键像素](proof/validation.json) · [验收脚本](src/check.mjs) · [短闪测量](src/flash.mjs) · [桌面截图脚本](src/desktop.mjs)

共检查 694,527 个原图位置，643,344 个有覆盖率的像素。两张数据图与原图逐像素 alpha 一致，去光底图使用相同覆盖。法线解码后归一化前的最大长度误差 0.01214。两个地面周期均验证 x、y 跨界。实机为 Apple M2 Metal、桌面 Chrome，切换时成功载入 24 张环境 PNG 和 4 张角色数据图，未出现材质回退或资源请求错误。
