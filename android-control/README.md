# WsCheat Android 控制端

当前定位：Android WebView 主 App 负责安装/更新 `WsCheat.pck`、启动游戏和权限/诊断；前台 Service 承载可以覆盖在游戏上的紧凑控制窗和全功能工作台。两者都连接 `ws://127.0.0.1:19826`。

## 构建

在 `editor` 目录执行：

```powershell
npm run android:debug
```

移动端浏览器冒烟测试（假 WS，不需要连接 Android 设备）：

```powershell
npm run test:mobile
```

Android 原生 JVM 测试和 lint：

```powershell
npm run android:test
npm run android:lint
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

签名密码只通过子进程环境变量传递，不写入仓库或构建日志。
`com.pvzher.wscontrol` 当前开发版本为 `0.1.2`（versionCode 3），沿用 `0.1.0`
的正式签名基线；服务端正式版仍为 `0.1.1`（versionCode 2），旧 debug 签名版本需要先卸载。

## 自更新验收夹具

构建脚本允许通过环境变量临时覆盖版本和更新服务，但源码默认值保持不变：

```text
PVZHE_ANDROID_VERSION_CODE
PVZHE_ANDROID_VERSION_NAME
PVZHE_ANDROID_UPDATE_SERVER
```

这些值会同时经过 Node 构建入口和 Gradle 校验，构建开始时会打印所有生效覆盖。更新地址必须是无凭据、查询参数和片段的 HTTP(S) 地址。

以下流程生成同一 debug 证书签名的 `3 -> 4` 更新测试对。MuMu/常规 Android 模拟器通常使用 `10.0.2.2` 访问宿主机；真机需改为开发机局域网 IP。

```powershell
$fixtureUrl = "http://10.0.2.2:13670"
$fixtureDir = Join-Path $PWD "tools/android-update-fixture"
New-Item -ItemType Directory -Force $fixtureDir | Out-Null

$env:PVZHE_ANDROID_UPDATE_SERVER = $fixtureUrl
$env:PVZHE_ANDROID_VERSION_CODE = "4"
$env:PVZHE_ANDROID_VERSION_NAME = "0.2.0"
npm run android:debug
Copy-Item "android-control/app/build/outputs/apk/debug/app-debug.apk" "$fixtureDir/candidate-0.2.0.apk" -Force

$env:PVZHE_ANDROID_VERSION_CODE = "3"
$env:PVZHE_ANDROID_VERSION_NAME = "0.1.2"
npm run android:debug
Copy-Item "android-control/app/build/outputs/apk/debug/app-debug.apk" "$fixtureDir/base-0.1.2.apk" -Force

Remove-Item Env:PVZHE_ANDROID_VERSION_CODE
Remove-Item Env:PVZHE_ANDROID_VERSION_NAME
Remove-Item Env:PVZHE_ANDROID_UPDATE_SERVER
```

另开终端启动只读夹具服务：

```powershell
node scripts/serve-android-update-fixture.cjs `
  "tools/android-update-fixture/candidate-0.2.0.apk" `
  --version 0.2.0 `
  --version-code 4 `
  --public-url "http://10.0.2.2:13670" `
  --bind 0.0.0.0 `
  --port 13670
```

先安装 `base-0.1.2.apk`，再在 App 中执行更新。预期依次看到更新提示、未知来源授权、下载/校验进度和系统安装器；完成后版本变为 `0.2.0 / 4`。夹具自身可用 `npm run test:android-tools` 检查，不得把测试地址或 debug APK 发布到正式服务器。验收结束后重新执行无覆盖参数的 `npm run android:debug`，恢复默认开发产物。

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

主 App 检查到 PCK 已安装后会自动尝试连接。文件状态“已安装”只表示目标路径存在且可校验；运行状态只有在收到连接事件的 `mod_build_id`，并且 `compat_probe` 成功后才显示“已生效”。

## 悬浮控制

1. 在主 App 的“悬浮控制”区域点击“去授权”。
2. 在系统设置中允许显示在其他应用上方。
3. 回到主 App 点击“开启”。
4. 悬浮面板支持拖动紧凑标题栏、折叠为 `W` 悬浮球、点击悬浮球展开、点击 `×` 关闭。
5. 点击原生标题栏的最大化按钮，在 `compact` 与 `workspace` 之间切换。
6. 紧凑模式固定提供常用、战斗、资源、卡槽、放置五页；工作台提供解锁/每日挑战、基础属性、FireComponent、场上只读查询、游戏控制台和诊断日志。
7. FireComponent 基础覆盖支持单项修改和原子 Profile；Profile 可组合射速、弹种、Fire 属性、发射规则与检测规则。

悬浮窗由前台 Service 承载，因此会显示常驻通知。窗口位置会保存，横竖屏切换后会重新约束到屏幕范围；连接连续失败后会继续循环重连。

主 App 可设置小/中/大三档悬浮窗尺寸和 55%-100% 透明度。常用按钮最多选择 12 项，主 App 与悬浮窗共享；卡槽替换及植物/僵尸放置会记录最近使用卡牌，并在两个界面同步显示。

工作台“悬浮窗设置”页可以调整紧凑尺寸、透明度、自动收起、常用按钮和已保存配置。指令等待超过 8 秒会单独解除 pending；持久存档、全部属性、原子 Profile 和高风险控制台命令需要长按。断线时写操作禁用；基础属性或 Profile 尚未提交时，切页、还原或关闭会先确认是否放弃。

## 当前边界

- 使用服务端 `/api/check-update` 的 `mod.download_url`、`mod.sha256` 和 `mod.version` 安装 PCK。
- 需要 `MANAGE_EXTERNAL_STORAGE`，暂未实现 SAF 目录选择降权方案。
- Android 6-10 通过运行时存储权限兼容固定 Mod 目录；Android 10 声明 legacy 外部存储模式，写权限保留到 API 29。
- 下载完成并通过 SHA256 后先备份旧 PCK，再替换新文件；替换失败时尝试恢复旧文件。启动时若发现目标缺失但 `.bak` 仍在，会先恢复遗留备份；目标路径异常时保留备份并停止覆盖。
- PCK 状态查询、下载和 SHA256 校验通过单线程原生队列异步执行；安装流程按准备、下载、校验、替换和完成阶段上报真实字节进度，WebView 保持可操作。同步 Bridge 入口仅作为兼容回退。
- Android 修改器使用 `/api/check-update` 的可选 `android_editor` 元数据检查更新。只有远端 `version_code` 大于本地 `versionCode` 时才显示更新入口；缺少该字段或更新服务不可用不会影响 PCK 状态与控制功能。
- APK 更新会引导授予“安装未知应用”权限，返回 App 后自动继续。APK 下载到应用私有外部目录；SHA256、包名、`versionCode`、`versionName` 和当前应用签名证书全部匹配后，才通过 FileProvider 打开系统安装器。最终安装确认仍由 Android 系统完成。
- Android 修改器发布必须递增 `versionCode` 并沿用现有正式签名，否则系统会拒绝覆盖安装。当前服务端 `0.1.1` / `versionCode 2` 低于开发构建，不会触发降级提示；候选 `0.2.0` 使用 `versionCode 4`。
- 悬浮工作台已通过类型检查、19 项前端单元测试、22 项 Android JVM 测试、38 个 Playwright 移动端用例、Android Debug 构建和 lint。
- 卡片、属性、场上实体、植物名称和射弹目录每批渲染 80 项；搜索始终覆盖完整缓存，不会静默丢弃后段条目。
- 数百项目录响应在日志中只保留数量摘要，单条共享日志限制为 2048 字符；旧超长日志会在下次加载时自动收缩。
- 主 App 和悬浮窗的写操作均有独立 8 秒超时；同名命令按发送顺序逐条结算，断线后按钮立即释放。
- 悬浮服务销毁时会取消待执行的输入法恢复回调并使其 generation 失效，避免已移除的窗口再次执行布局更新。
- 原生窗口切换、输入法关闭后的尺寸恢复、旋转、窗口外触摸、系统 APK 安装器和游戏内命令仍需最终真机逐项验收；普通改动不重复启动设备，只在这些 UI 门槛或发布候选验收时检查。
- 工作台不暴露 0.25 明确停用的时停、旧花瓶透视、场上批量修改、relay 和缩槽/删卡/隔槽空卡。
