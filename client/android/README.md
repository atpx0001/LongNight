# LongNight Android 真机测试包

调试包 `com.longnight.playtest` 使用设备的 Android System WebView。大厅、街区预览、角色动作和机器人脚本都在 APK 里。联机时仍需电脑运行 C++ 服务端。此包开启 WebView 调试，使用临时测试签名，限本地验收。

## 打包

在仓库根目录执行。构建机需安装 Node.js、npm、JDK 17 或 21、Android SDK Platform 34、Build Tools 35.0.0、Bash 和 zip。SDK 默认路径为 `$HOME/Library/Android/sdk`，也可设置 `ANDROID_SDK_ROOT`。首次拉取项目后先用 `npm --prefix client ci` 安装锁定依赖。

```sh
npm --prefix client run package:android
```

默认输出 `client/evidence/android/LongNight-playtest.apk`。脚本用 [package-android.mjs](../package-android.mjs) 整理公开资源、写入联机端口，并调用 [build.sh](build.sh) 离线编译、对齐、签名和验证。已有独立 Web 包时也可运行 `bash client/android/build.sh <webroot> <output.apk>`，输出文件应在 Web 根目录之外。

测试签名保存在 `${TMPDIR:-/tmp}/longnight-playtest-$UID/debug.jks`，同一用户和临时目录下可复用。系统清理签名或更换构建机后，新签名无法覆盖已经安装的旧包。密钥保留在构建机上。

## 联机试玩

先按 [客户端说明](../README.md) 在电脑启动监听 `127.0.0.1:8769` 的服务器。以下示例针对单台已连接的调试设备。

```sh
adb install -r client/evidence/android/LongNight-playtest.apk
adb reverse --no-rebind tcp:18769 tcp:8769
adb shell am start -n com.longnight.playtest/.MainActivity
```

WebView 在本地拦截 `http://127.0.0.1:18084/` 并读取 APK 内的文件，无需启动电脑的网页服务。联机地址固定为 `ws://127.0.0.1:18769/ws`。如果端口已映射，先用 `adb reverse --list` 确认现有映射。只在不再联调时移除本次建立的映射。

```sh
adb reverse --remove tcp:18769
```

重新启动测试包时可增加 `--es query 'demo=1'` 进入街区预览、`--es query 'guide=commander'` 打开图鉴，或 `--es query 'bot=1'` 加载机器人脚本。机器人模式仍需进入房间并开始对局。ADB 参数无法改写联机地址。
