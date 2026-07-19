# WsCheat Android 控制端

第一版定位：Android WebView 主 App，负责安装/更新 `WsCheat.pck`、启动游戏、连接 `ws://127.0.0.1:19826` 并发送常用 WS 指令。它不是悬浮窗实时控制面板；游戏在后台时指令会排队，切回游戏后生效。

## 构建

在 `editor` 目录执行：

```powershell
npm run android:debug
```

脚本会先构建移动端 Vue 页面到 `android-control/app/src/main/assets/web`，再调用本机 Gradle 构建 APK。

产物：

```text
android-control/app/build/outputs/apk/debug/app-debug.apk
```

如果没有设置 `ANDROID_HOME`，脚本会尝试使用 `%LOCALAPPDATA%/Android/Sdk`。

正式签名构建：

```powershell
$env:PVZHE_ANDROID_KEYSTORE = "<release-keystore>"
$env:PVZHE_ANDROID_KEY_ALIAS = "<alias>"
$env:PVZHE_ANDROID_STORE_PASSWORD = "<store-password>"
$env:PVZHE_ANDROID_KEY_PASSWORD = "<key-password>"
npm run android:release
```

release流程执行 `assembleRelease`、zipalign、apksigner和v2/v3签名验证，产物为：

```text
android-control/app/build/outputs/apk/release/app-release.apk
```

签名密码只通过子进程环境变量传递，不写入仓库或构建日志。当前
`com.pvzher.wscontrol` 当前正式版本为 `0.1.1`（versionCode 2），沿用 `0.1.0`
的正式签名基线；旧 debug 签名版本需要先卸载。

## 第一轮真机测试

1. 安装 `app-debug.apk`。
2. 打开 App，点击主按钮进入“所有文件访问权限”设置并授权。
3. 回到 App，点击“安装 Mod”。
4. 确认文件写入：

```text
/sdcard/PVZHybridR/Mods/WsCheat.pck
```

5. 点击“启动游戏”，等待游戏加载到主界面或战斗。
   启动目标固定为发布 APK `WsCheat-PVZHybrid-Android-0.25.0.apk` 的包名 `fbwsgame.PlantsVsZombies`；找不到时会报错，不会回退启动原版 `xvwugame.PlantsVsZombies`。
6. 回到控制端点击“连接”，或在连接中切回游戏一次完成握手。
7. 测试 `+500 阳光`、`无冷却`、`刷新状态`。

## 悬浮控制原型

1. 在主 App 的“悬浮控制”区域点击“去授权”。
2. 在系统设置中允许显示在其他应用上方。
3. 回到主 App 点击“开启”。
4. 悬浮面板支持拖动标题栏、折叠为 `W` 悬浮球、点击悬浮球展开、点击 `×` 关闭。
5. 面板会独立连接 `ws://127.0.0.1:19826`，当前提供常用、战斗、资源、卡槽、放置五个紧凑页面。

悬浮窗由前台 Service 承载，因此会显示常驻通知。窗口位置会保存，横竖屏切换后会重新约束到屏幕范围；连接连续失败后会继续循环重连。

主 App 可设置小/中/大三档悬浮窗尺寸和 55%-100% 透明度。常用按钮最多选择 12 项，主 App 与悬浮窗共享；卡槽替换及植物/僵尸放置会记录最近使用卡牌，并在两个界面同步显示。

悬浮窗“设置”页也可以直接调整尺寸、透明度、收起或关闭窗口，并可开启“执行成功后自动收起”。常用按钮支持在主 App 中上下排序；悬浮窗指令等待超过 8 秒会自动解除按钮锁定，允许重新发送。

## 当前边界

- 使用服务端 `/api/check-update` 的 `mod.download_url`、`mod.sha256` 和 `mod.version` 安装 PCK。
- 需要 `MANAGE_EXTERNAL_STORAGE`，暂未实现 SAF 目录选择降权方案。
- 未实现 APK 自更新。
- 悬浮窗已实现第一轮原型；全功能卡槽、放置和属性编辑仍保留在主 WebView。
- 未实现复杂卡槽搜索；第一版只放常用按钮和手动 JSON。
