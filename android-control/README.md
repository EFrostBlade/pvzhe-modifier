# WsCheat Android 控制端

当前定位：Android WebView 主 App 负责从服务器或本地文件安装/更新 `WsCheat.pck`、启动游戏和权限/诊断；前台 Service 承载可以覆盖在游戏上的紧凑控制窗和全功能工作台。默认连接 `ws://127.0.0.1:19826`，也支持编辑 WS 地址或扫描局域网中的 19826 端口；首个返回 `connected` 或成功 `compat_probe` 的端点会被自动采用。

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
`com.pvzher.wscontrol` 当前正式版本为 `0.1.2`（versionCode 3），沿用 `0.1.0`
的正式签名基线；旧 debug 签名版本需要先卸载。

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
2. 打开 App，点击主按钮，在系统目录选择器中选择内部存储的 `PVZHybridR/Mods` 目录；回到 App 后文件状态应显示“目录已授权”。
3. 若系统目录选择器无法授予该目录，可点击主按钮旁的“所有文件”作为兼容兜底，然后回到 App。
4. 点击“安装 Mod”。

本地已有 PCK 时，可点击主操作旁的“本地 PCK”，从系统文件管理器选择 `.pck` 文件。返回 App 后会显示文件名和大小；点击“安装本地”前不会改动游戏目录。仅接受文件名为 `.pck` 且首部为 Godot `GDPC` 的文件，安装仍会使用暂存、SHA256 和回滚替换；成功后会自动释放该来源文件的读取授权。若更新前已有 PCK，安装器会保留一份上一版本，并显示“按住恢复上一版”。

当前 PCK 通过头部校验后，主 App 还会显示“导出当前 PCK”。系统文件管理器选择目标位置后，控制端复制文件并再次校验 `GDPC` 和 SHA-256；导出结果会显示文件名和大小。该操作只读取游戏 Mod 文件，不修改当前 PCK 或服务器版本。
4. 确认文件写入：

```text
/sdcard/PVZHybridR/Mods/WsCheat.pck
```

5. 点击“启动游戏”，等待游戏加载到主界面或战斗。
   启动目标固定为发布 APK `WsCheat-PVZHybrid-Android-0.25.0.apk` 的包名 `fbwsgame.PlantsVsZombies`；找不到时会报错，不会回退启动原版 `xvwugame.PlantsVsZombies`。
6. 回到控制端点击“连接”；若控制端与游戏不在同一设备，可填写 `ws://设备IP:19826/`，或点击“扫描局域网”自动发现 WsCheat 服务。
7. 测试 `+500 阳光`、`无冷却`、`刷新状态`。

主 App 只会在目标文件存在且通过 Godot `GDPC` 头部校验后自动尝试连接。文件状态“PCK 异常”表示目标存在但损坏或不可读，此时可重新安装或按住恢复上一版；运行状态只有在收到连接事件的 `mod_build_id`，并且 `compat_probe` 成功后才显示“已生效”。

## 悬浮控制

1. 在主 App 的“悬浮控制”区域点击“去授权”。
2. 在系统设置中允许显示在其他应用上方。
3. 回到主 App 点击“开启”。
4. 悬浮面板支持拖动紧凑标题栏、折叠为 `W` 悬浮球、点击悬浮球展开、点击 `×` 关闭。
5. 点击原生标题栏的最大化按钮，在 `compact` 与 `workspace` 之间切换。
6. 紧凑模式固定提供常用、战斗、资源、卡槽、放置五页；工作台提供解锁/每日挑战、基础属性、FireComponent、场上只读查询、游戏控制台和诊断日志。
7. FireComponent 基础覆盖支持单项修改和原子 Profile；Profile 可组合射速、弹种、Fire 属性、发射规则与检测规则。
8. 工作台“悬浮窗设置”可编辑并应用 WS 地址，也可扫描局域网自动发现 `19826` 服务；主 App 与悬浮窗会保留同一个目标地址，不会在重启时强制改回本机。
9. Android 13 及以上先允许控制端发送通知，再可在主 App 请求添加“WsCheat 悬浮窗”系统快捷开关；磁贴可启动悬浮窗或在面板与 `W` 气泡之间切换。

悬浮窗由前台 Service 承载，因此会显示常驻通知。通知提供一个在工作台“通知快捷操作”中选择的安全游戏操作，以及展开/收起和关闭；已保存的正向自定义资源预设也可选择，设定值或负增量不会出现在通知中。游戏操作仍由悬浮窗 WebSocket 发出，只有收到真实回包才会将结果写回通知。危险操作（例如直接胜利）不会出现在通知中。窗口位置会保存，横竖屏切换后会重新约束到屏幕范围；连接连续失败后会继续循环重连。

主 App 可设置小/中/大三档悬浮窗尺寸和 55%-100% 透明度。常用按钮最多选择 12 项，主 App 与悬浮窗共享；卡槽替换及植物/僵尸放置会记录最近使用卡牌，并在两个界面同步显示。

工作台“悬浮窗设置”页可以调整紧凑尺寸、透明度、自动收起、通知快捷操作、常用按钮、已保存配置和最多 8 条自定义资源预设。资源预设只允许当前稳定的阳光、金币和水晶命令，保存后会直接出现在紧凑资源页。指令等待超过 8 秒会单独解除 pending；持久存档、全部属性、原子 Profile 和高风险控制台命令需要长按。断线时写操作禁用；基础属性或 Profile 尚未提交时，切页、还原或关闭会先确认是否放弃。

## 最终真机验收 Runbook

本清单只在发布候选包前执行一次。日常前端改动使用 `/?overlay=1` 和 Playwright 检查，不启动游戏、真机或 MuMu。MuMu 不能证明一个应用能正确覆盖到另一个应用上，因此触摸穿透、游戏前台响应和厂商悬浮窗行为必须由真机完成。

开始前记录设备型号、Android 版本、屏幕分辨率/密度、控制端 `versionName/versionCode`、游戏版本和 PCK 的版本/sha256。每个失败项保留控制端共享日志、游戏日志和截图或录屏；不要只记录前端的“已发送”。

### 1. 安装与 Mod 生效

1. 手动从最近任务划掉游戏，确保旧 PCK 不再被已经启动的游戏进程占用。
2. 安装候选控制端 APK，确认它覆盖安装而不丢失已有应用数据；在主 App 选择内部存储 `PVZHybridR/Mods` 目录并授予悬浮窗权限。仅在 SAF 目录授权不可用时，才使用“所有文件”兼容兜底。
3. 在主 App 安装候选 `WsCheat.pck`，确认目标为 `/sdcard/PVZHybridR/Mods/WsCheat.pck`，且安装流程完成校验和替换。
4. 从主 App 启动 `fbwsgame.PlantsVsZombies`，确认没有回退启动 `xvwugame.PlantsVsZombies`。
5. 游戏进入主界面或战斗后，控制端必须同时拿到 `connected.data.mod_build_id` 和成功的 `compat_probe`，才记录为“Mod 已生效”。只有文件存在、WebSocket 已连接或前端显示“已安装”均不能作为通过证据。
6. 更新 PCK 后重复第 1、4、5 步。PCK 只在游戏启动时加载，运行中的文件替换不能算更新已生效。

### 2. 悬浮窗与输入

1. 开启悬浮服务，检查紧凑窗、`W` 气泡收起/展开、最大化工作台和还原紧凑窗均可用。
2. 在游戏战斗画面点击悬浮窗外的格子和游戏按钮，确认窗口外触摸继续传给游戏。
3. 分别在竖屏与横屏拖动紧凑窗、切换工作台、收起和恢复，确认窗口始终留在屏幕内，紧凑位置可恢复。
4. 在卡片搜索、属性搜索、控制台参数和数字输入中打开/关闭输入法；随后切换紧凑/工作台，确认键盘不遮住提交控件，关闭后窗口高度恢复，游戏不会持续失去触摸。
5. 依次验证小/中/大尺寸和 55%、100% 透明度，确认标题栏、固定反馈栏和底部按钮没有重叠或被裁切。
6. Android 13 及以上先确认控制端通知权限已允许，再从主 App 添加“WsCheat 悬浮窗”快捷开关；分别通过系统磁贴和前台通知展开/收起、关闭，再确认磁贴状态随悬浮服务更新。
7. 在工作台“通知快捷操作”中选择一个资源或基础开关，收起面板后从前台通知执行它；以游戏实际变化和通知中的真实回包结果为准。确认“直接胜利”等危险操作不出现在通知操作中。

### 3. 连接与高频操作

1. 先在游戏未启动时进入连接中状态，点击取消连接，确认立即回到未连接且可以重新连接。
2. 游戏前台时执行 `+500 阳光`、`无冷却`、`免费种植`、`自由放置`和“刷新状态与能力”。每项以游戏实际变化和 WebSocket 真实回包为准。
3. 切换一次战斗流程或重新进入战斗后刷新能力，确认旧 probe 回包不会重新解锁不适用功能；断线后所有写按钮必须释放 pending 并禁用。
4. 关闭/重新打开悬浮窗后确认最近卡牌、常用按钮和最近日志仍存在，且不会因为旧状态把无效功能当作可用。

### 4. 条件战斗能力

在对应关卡分别验证下列能力；不在对应流程时，按钮应保持可见但禁用，并显示 Mod probe 返回的原因：

| 流程 | 操作与通过判据 |
| --- | --- |
| 普通战斗 | `不会失败`、`暂停刷怪`、`直接胜利`；直接胜利必须先通过 probe 且完整按住执行。 |
| 传送带 | `传送带填满` 仅在 native conveyor 正在运行且有 spawn 时启用。 |
| 种子雨 | `种子雨极速` 仅在种子雨控制器存在时启用。 |
| 炮类关卡 | `炮类无冷却` 仅在炮管理器存在时启用。 |
| 自由选卡流程 | `自由选卡` 的真实结果与卡池界面一致。 |
| 花瓶流程 | 仅验证固定内容花瓶预览；旧 `set_vase_vision` 不应出现在 UI。 |

同时核对浓雾和雷电等可预启用功能的真实回包与关卡效果，不把前端开关状态当作功能已生效。

### 5. 卡槽、目录与放置

1. 在紧凑窗和工作台分别打开植物/僵尸选择器，搜索中文名、内部名和目录末端目标；确认完整目录可搜索、最近使用跨窗口同步、列表分批加载不丢失后段条目。
2. 读取当前卡槽的名称、费用、冷却和就绪状态，替换一个已有卡槽，然后修改该槽费用和冷却，确认游戏 UI 与真实回包一致。
3. 在支持的战斗预设中从 7 槽扩展到 10 槽。确认新增槽出现、铲子位置仍可用，再替换新增槽中的卡片。扩槽失败时应保留已存在卡槽并显示 probe 的真实原因。
4. 验证植物网格和僵尸行号从 `1` 开始；放置单格、多格植物和多行僵尸，检查实际坐标及 `x_offset`。
5. 核对 UI 不提供缩槽、删除已有卡片或隔槽空卡入口。

### 6. 存档、解锁与高级工作台

1. 在可回滚的测试存档上验证卡片、装扮和关卡解锁；重启游戏后确认状态持久化。
2. 每日挑战先加载一个月份，再完成单月和范围。对于未加载月份，前端必须列出 `missing_months` 并提供逐月加载入口，不能声称全部历史月份已经完成。
3. 用单目标、可恢复的字段验证基础属性和 FireComponent 的当前场上/基础覆盖；检查脏表单切页、还原和关闭均会要求放弃确认。
4. 控制台只验证游戏原生命令的真实输出，不以控制台命令替代 Mod 功能的验收。危险命令必须长按。
5. 从诊断页复制和系统分享一段共享日志，确认输出包含真实回包摘要而不是数百项目录原文。

### 7. PCK 回滚与 APK 更新

1. 在测试环境保留旧 PCK 副本，验证服务器下载失败、sha256 不匹配、本地导入格式错误或替换失败时，原有 PCK 仍可恢复；模拟目标 PCK 缺失但有效 `.bak` 留存时，重新打开控制端应自动恢复上一版本。成功更新后确认安装器显示“按住恢复上一版”，长按会交换当前 PCK 与上一版本，并保留被替换版本以便再次恢复。不得在唯一生产存档上故意制造失败。
2. 选择一个可写入的测试目录执行“导出当前 PCK”，确认系统文件管理器创建目标、控制端显示导出文件名和大小，且目标文件的 SHA-256 与当前 PCK 一致。
3. 使用本地更新夹具执行同签名 `0.1.2 / 3 -> 0.2.0 / 4`：检查更新提示、未知来源授权返回自动续装、下载/校验进度和系统安装器。
4. 完成安装后确认 `versionCode` 已递增、应用数据和 PCK 状态仍保留；不同签名、错误包名或降级 APK 必须被拒绝。

### 8. 结果判定

候选包仅在以上必测项全部通过时进入发布：没有跨应用悬浮窗阻塞、游戏前台命令即时生效、条件能力不会误解锁、7->10 扩槽可恢复、PCK/APK 安装路径可回滚。任一项失败时保留版本号和主 App 回退页，不收缩业务入口，也不更新生产服务端元数据。

## 当前边界

- 使用服务端 `/api/check-update` 的 `mod.download_url`、`mod.sha256` 和 `mod.version` 安装 PCK；也可通过系统文件选择器导入用户显式选择的本地 `.pck`。本地导入会校验 `.pck` 文件名和 Godot `GDPC` 头部，并在暂存后计算 SHA256，但没有服务端摘要时不能将其视为官方发布校验。
- 系统文件管理器可通过“打开方式”或分享将 `.pck` 交给修改器。带持久读取授权的内容 URI 会直接保存；仅一次性授权的来源在校验 `.pck` 与 `GDPC` 头后复制到应用缓存供立即安装。导入完成会自动刷新主 App，不会直接替换游戏 Mod。
- Android 11+ 默认通过 SAF 选择并持久保存内部存储 `PVZHybridR/Mods` 目录的读写授权；安装器只接受该精确目录，避免把 PCK 写到游戏不会加载的位置。`MANAGE_EXTERNAL_STORAGE` 保留为系统目录选择不可用时的显式兼容兜底。
- Android 6-10 继续通过运行时存储权限兼容固定 Mod 目录；Android 10 声明 legacy 外部存储模式，写权限保留到 API 29。
- 下载完成并通过 SHA256 后先备份旧 PCK，再替换新文件；直接文件路径和 SAF 路径均使用 `.tmp`/`.bak` 回滚，并在成功后保留紧邻的上一版本。安装器的“按住恢复上一版”以交换方式恢复，恢复前的当前版本仍作为新的 `.bak` 留存。状态刷新发现目标缺失但有效 `.bak` 仍在时会自动恢复遗留备份；目标路径或备份类型异常时保留备份并停止覆盖。
- 每次状态刷新会校验当前 PCK 的 Godot `GDPC` 头部。仅路径存在但头部错误或不可读的文件显示为“PCK 异常”，不会自动连接游戏；用户可重新安装服务端/本地 PCK，或恢复有效的上一版本。
- “导出当前 PCK”通过系统 `ACTION_CREATE_DOCUMENT` 让用户选择单个目标文件。导出在原生串行队列执行，读取源、写入目标后再次验证 Godot 头部和 SHA-256；不保存目标 URI 的持久权限，也不修改当前 Mod 文件。
- PCK 状态查询、服务器下载、本地读取和 SHA256 校验通过单线程原生队列异步执行；安装流程按准备、下载/读取、校验、替换和完成阶段上报真实字节进度，WebView 保持可操作。同步 Bridge 入口仅作为兼容回退。
- Android 修改器使用 `/api/check-update` 的可选 `android_editor` 元数据检查更新。只有远端 `version_code` 大于本地 `versionCode` 时才显示更新入口；缺少该字段或更新服务不可用不会影响 PCK 状态与控制功能。
- APK 更新会引导授予“安装未知应用”权限，返回 App 后自动继续。APK 下载到应用私有外部目录；同一 SHA-256 发布包保留独立暂存并支持 HTTP Range 续传，旧 SHA 暂存会在该私有目录中清理。SHA256、包名、`versionCode`、`versionName` 和当前应用签名证书全部匹配后，才通过 FileProvider 打开系统安装器。最终安装确认仍由 Android 系统完成。
- Android 修改器发布必须递增 `versionCode` 并沿用现有正式签名，否则系统会拒绝覆盖安装。当前服务端 `0.1.1` / `versionCode 2` 低于开发构建，不会触发降级提示；候选 `0.2.0` 使用 `versionCode 4`。
- 悬浮工作台已通过类型检查、25 项前端单元测试、48 项 Android JVM 测试、68 个 Playwright 移动端用例、Android Debug 构建和 lint。
- Android 13 及以上会在主 App 显示通知授权入口；通知允许后，系统快捷开关通过 `requestAddTileService` 添加。Android 7-12 保留系统手动添加路径，Android 6 不提供该入口。前台通知可执行已选的安全快捷操作、展开/收起或关闭悬浮服务；结果来自悬浮窗 WS 的真实回包或超时，不直接伪造成功。
- 卡片、属性、场上实体、植物名称和射弹目录每批渲染 80 项；搜索始终覆盖完整缓存，不会静默丢弃后段条目。
- 数百项目录响应在日志中只保留数量摘要，单条共享日志限制为 2048 字符；旧超长日志会在下次加载时自动收缩。
- 主 App 和悬浮窗的写操作均有独立 8 秒超时；同名命令按发送顺序逐条结算，断线后按钮立即释放。
- 悬浮服务销毁时会取消待执行的输入法恢复回调并使其 generation 失效，避免已移除的窗口再次执行布局更新。
- 紧凑窗和工作台战斗页的“刷新状态与能力”会同时刷新 `get_status` 与条件 probe；同一 probe 等待回包时不会并发重复发送，旧回包也不会重新解锁当前控件。
- 远程 `WsCheat.pck` 更新会保留带下载 URL 与 SHA-256 身份的暂存片段。网络中断后，服务端返回正确的 HTTP `206 Content-Range` 时从断点续传；服务器忽略 Range、返回错误起点或 `416` 时自动清空暂存并重下，绝不拼接不同发布包。下载阶段可取消，已接收片段会保留供下次续传；校验失败、本地 PCK 导入和成功替换都会清理续传身份。
- 主 App 会显示同版本可续传 PCK 的已下载大小与版本，并把主操作改为“继续下载 Mod”或“继续更新 Mod”。续传状态只是暂存文件身份校验结果，不代表 PCK 已安装或游戏内 Mod 已生效。
- 卡槽能力 probe 会按 `requested.slot/name` 串行处理；切换目标时旧请求完成前写操作保持禁用，离开页面或断线后的旧回包不会恢复控件；超时或失败后可在当前目标就地重新探测。
- 主 App 回退页沿用同一份真实 Mod probe 解析：条件战斗开关、直接胜利、卡槽替换和运行时扩槽在 probe 未确认时均不能发送写命令；已启用的条件开关仍可关闭。
- 原生窗口切换、输入法关闭后的尺寸恢复、旋转、窗口外触摸、系统 APK 安装器和游戏内命令仍需最终真机逐项验收；普通改动不重复启动设备，只在这些 UI 门槛或发布候选验收时检查。
- 工作台不暴露 0.25 明确停用的时停、旧花瓶透视、场上批量修改、relay 和缩槽/删卡/隔槽空卡。
