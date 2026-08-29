# WsCheat Android 控制端

Android 控制端包含主 App、悬浮控制窗和 WsCheat WebSocket 工作台。Mod
安装使用游戏原生 `.pmod` 系统：控制端下载或选择 `WsCheat.pmod`，完成
ZIP/清单/SHA-256 校验，再通过一次性 FileProvider 读取授权冷启动游戏。
控制端不再写 `/sdcard/PVZHybridR/Mods`，也不需要共享存储权限。

## 构建

在 `editor` 根目录执行：

```powershell
npm run typecheck
npm run android:test
npm run android:lint
npm run android:debug
```

Debug APK：

```text
android-control/app/build/outputs/apk/debug/app-debug.apk
```

正式签名构建：

```powershell
$env:PVZHE_ANDROID_KEYSTORE = "<release-keystore>"
$env:PVZHE_ANDROID_KEY_ALIAS = "<alias>"
$env:PVZHE_ANDROID_STORE_PASSWORD = "<store-password>"
$env:PVZHE_ANDROID_KEY_PASSWORD = "<key-password>"
npm run android:release
```

构建无需联网下载 Mod 的测试修改器时，可额外指定内置包：

```powershell
$env:PVZHE_ANDROID_BUNDLED_PMOD = "F:\pvzHybridR\ws-cheat-mod\WsCheat.pmod"
npm run android:release
```

设置该变量后，安装操作优先校验并交付 APK 内置的 `WsCheat.pmod`；未设置时
继续使用服务端统一 `pmod` HTTP 下载流程。

Release 流程会执行 Gradle 构建、zipalign、apksigner 以及 v2/v3 签名验证。
凭据只从环境变量进入子进程。`0.2.0` 使用 `versionCode 4`，正式发布必须
沿用证书 SHA-256：

```text
91BD47174C8978F037777201A0FFDBABCDAC64E69C52F5AC1E486661B060F4E7
```

服务端 `[site.android_editor]` 只在正式签名 APK 生成并验收后升级。没有签名
凭据时可以构建 Debug 包，但不得用其哈希覆盖线上正式版本。

## pmod 交付

服务端 `/api/check-update` 是 PC 和 Android 共用的唯一 Mod 元数据，
包含 `mod_id`、文件名、版本、兼容游戏版本、运行时 API、桥接协议、下载地址
和 SHA-256。Android 控制端不回退到 PCK。远程包下载到应用私有
外部目录：

```text
Android/data/com.pvzher.wscontrol/files/ModHandoff/WsCheat.pmod
```

下载中断时，同 URL 和 SHA-256 的 `.part` 文件可以继续下载。提交交付前会
检查 ZIP 路径和大小预算、根 `mod.json`、schema、Mod ID
`frostblade.wscheat`、版本及服务端 SHA-256。

交付时控制端向正式游戏包 `xvwugame.PlantsVsZombies` 发送显式 Intent：

```text
action: xvwugame.PlantsVsZombies.action.INSTALL_PMOD
MIME:   application/vnd.pvzhybrid.pmod
data:   content://com.pvzher.wscontrol.fileprovider/...
extras: protocol_version, request_id, mod_id, mod_version, sha256, auto_enable
```

`data` URI 通过 ClipData 和 `FLAG_GRANT_READ_URI_PERMISSION` 临时授权。游戏侧
会再次核对 FileProvider 所属包、控制端签名证书、SHA-256、Mod ID 和完整包
结构，然后原子安装到自己的 `user://Mods`。控制端显示“已交付”只说明 Intent
已经成功发送；最终安装和加载状态以游戏日志、游戏内 Mod 管理器及 WsCheat
连接探针为准。

## 冷启动限制

首版交付协议只支持冷启动：

1. 玩家先完全关闭游戏，包括最近任务中的游戏进程。
2. 在控制端点击安装/更新，确认冷启动提示。
3. 控制端下载并校验 pmod，随后自动启动游戏。
4. 游戏在 `ModLoader.LoadAll()` 前导入并启用官方 WsCheat 包，因此本次启动
   即可加载新包。
5. 进入主菜单后返回控制端，通过 `mod_build_id` 和 `compat_probe` 确认运行态。

若游戏已经运行，本流程不保证当前进程重新消费 Intent；应关闭游戏后重试。

## 本地 pmod

主操作旁的“本地 pmod”使用 Android 系统文件选择器。控制端会立即把一次性
URI 内容复制到自己的缓存并验证，只有用户再次点击“安装本地”后才会向游戏
交付。手动选择的包仍限制为 `frostblade.wscheat`，但没有服务端摘要，不能把
本地计算出的哈希解释为官方发布认证。

## Android 修改器自更新

修改器 APK 自更新继续读取 `/api/check-update.android_editor`。只有远端
`version_code` 大于本地 `versionCode` 才提示升级。APK 下载后必须同时通过
SHA-256、包名、版本和当前正式签名证书检查，随后由 FileProvider 交给系统
安装器；最终覆盖安装仍需玩家在系统界面确认。

## 悬浮控制与连接

主 App 和悬浮窗只连接 `ws://127.0.0.1:19826`，不提供手工远程地址或局域网扫描。
悬浮窗由前台 Service 承载，包含紧凑控制页和完整工作台。运行状态只有在收到
`connected.data.mod_build_id` 且 `compat_probe` 成功后才显示为已生效，不能
使用控制端最后交付记录代替运行态探针。

Android 13 及以上需要通知权限才能稳定显示前台服务通知和快捷操作；悬浮窗
还需要“显示在其他应用上层”权限。这些权限与 pmod 安装无关。

## 真机验收

1. 使用正式签名候选 APK 覆盖安装，确认应用数据保留。
2. 完全关闭游戏，远程安装 pmod；确认控制端启动的包名为
   `xvwugame.PlantsVsZombies`。
3. 检查游戏日志中的证书、哈希、包结构和安装结果，确认原有有效 pmod 在失败
   路径下未被破坏。
4. 进入游戏主菜单后确认 WsCheat WebSocket 可连接，`compat_probe` 成功。
5. 重复一次相同请求，确认游戏 request receipt 防止重复安装。
6. 测试错误 SHA、错误 Mod ID、损坏 ZIP、路径穿越 ZIP、非正式签名控制端，
   游戏均应拒绝自动安装。
7. 从系统文件管理器选择本地 pmod，验证缓存、显式二次确认和冷启动交付。
8. 再回归悬浮窗、通知、本机 WebSocket、常用指令与 Android 修改器自更新。

本轮自动验证不等于真机交付验收；FileProvider 授权、Godot Activity 冷启动和
签名证书读取必须至少在正式 Android 设备上验证一次。
