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

## 第一轮真机测试

1. 安装 `app-debug.apk`。
2. 打开 App，点击主按钮进入“所有文件访问权限”设置并授权。
3. 回到 App，点击“安装 Mod”。
4. 确认文件写入：

```text
/sdcard/PVZHybridR/Mods/WsCheat.pck
```

5. 点击“启动游戏”，等待游戏加载到主界面或战斗。
6. 回到控制端点击“连接”，或在连接中切回游戏一次完成握手。
7. 测试 `+500 阳光`、`无冷却`、`刷新状态`。

## 当前边界

- 使用服务端 `/api/check-update`，优先读取 `bootstrap.files.ws_cheat_pck.url/sha256/version`。
- 需要 `MANAGE_EXTERNAL_STORAGE`，暂未实现 SAF 目录选择降权方案。
- 未实现 APK 自更新。
- 未实现悬浮窗，战斗中即时控制仍建议用桌面端 LAN 直连手机 IP。
- 未实现复杂卡槽搜索；第一版只放常用按钮和手动 JSON。
