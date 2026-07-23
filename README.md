# 杂交重制版修改器

一个面向《植物大战僵尸杂交重制版》的 Electron 桌面修改器客户端。项目使用 Vue 3、TypeScript、Tailwind CSS 与 electron-vite 构建，通过游戏内 WsCheat Mod 暴露的本地 WebSocket API 与游戏通信。

> 本项目仅包含客户端代码。服务端、构建产物、依赖目录和发布包不属于公开仓库内容。

## 功能概览

- 游戏路径选择、启动与 Mod 安装/更新管理
- WebSocket 中控台：连接本机游戏、查看日志、发送 JSON 指令
- 常用战斗修改：阳光、金币、无冷却、免费种植、清除弹坑、透视、解锁等
- 场地编辑：放置植物/僵尸、卡槽内容和费用/冷却修改
- 场上实体监控：植物、僵尸的运行时只读查询与筛选
- 基础配置修改：植物、僵尸、射弹的配置字段编辑，影响后续生成的同类对象
- FireComponent 编辑：0.25 当前实例的白名单射速/弹种代理，以及未来实例的 Definition 基础覆盖
- Experimental 固定内容花瓶预览；只显示游戏运行时已经确定内容的花瓶

PC C# 版本启动时，编辑器会按服务端 manifest 校验并 patch 匹配的
`data_PlantsVsZombies_windows_x86_64/PlantsVsZombies.dll`，同时安装
`Mods/WsCheat.Patches.dll` 和 `Mods/WsCheat.pck`。未知 DLL 版本会拒绝修改，
游戏主 PCK 不会被重写；Android 控制端继续只使用 PCK。

## 技术栈

- Electron 31
- Vue 3
- TypeScript
- Vite / electron-vite
- Tailwind CSS
- electron-builder / electron-updater

## 环境要求

- Node.js 20 或更高版本
- npm
- Windows x64
- 已安装并可运行的游戏本体
- 游戏内已加载兼容版本的 WsCheat Mod

## 本地开发

安装依赖：

```powershell
npm install
```

启动开发环境：

```powershell
npm run dev
```

类型检查：

```powershell
npm run typecheck
```

构建渲染进程和主进程产物：

```powershell
npm run build
```

打包 Windows 安装程序：

```powershell
npm run electron:build
```

当前正式 PC 版本为 `1.0.9`。安装包内置自包含 DLL patcher，正式 0.25
游戏 DLL 只在输入 SHA256 匹配服务端 manifest 时才会生成补丁并原子替换。

当前工作树已经支持下载并校验 `WsCheat.GameplayPatchProfile.json`，始终从 hash 匹配的
原始 DLL 备份生成 native patch。正式战斗验证已通过，但该能力尚未包含在已发布的
Editor 1.0.9 中；部署 native manifest 前必须构建并发布新的 Editor 版本。

常用验证命令：

```powershell
npm run typecheck
npm run test:unit
npm run test:android-tools
```

同步自动更新文件到本地服务端目录：

```powershell
npm run publish:server-update
```

自动更新的差分下载依赖版本化安装包文件名和 `.blockmap` 文件。发布时应保持
`release/latest.yml` 中的安装包原文件名，例如 `杂交重制版修改器 Setup 1.0.7.exe`，
不要改成固定的 `launcher-setup.exe`；服务端也需要保留旧版本的 `.blockmap` 文件，
否则 electron-updater 会回退到全量下载。`publish:server-update` 会读取
`server/config.toml` 中的 `[download].public_base_url`，将服务端 `latest.yml`
里的安装包地址改写为 Caddy 下载地址。

`WsCheat.pck` 和 DLL payload 的本地发布目标由各自在 `config.toml` 中的
下载 URL 推导，因此正式 0.25 产物会进入 `server/public/mod/0.25.0/`。

## 项目结构

```text
buildResources/                 应用图标等打包资源
src/main/                       Electron 主进程
src/preload/                    预加载脚本与安全桥接 API
src/renderer/                   Vue 前端界面
src/renderer/src/components/    修改器功能组件
src/renderer/src/composables/   WebSocket、游戏状态和功能状态封装
```

## WebSocket 连接

客户端默认连接本机 WsCheat WebSocket：

```text
ws://127.0.0.1:19826
```

请先启动游戏并确认 Mod 已加载，再在客户端中连接。当前 C# 适配不提供 relay 联机入口。

自动更新、Mod 更新和 relay 后端地址默认使用公开占位配置。自行部署服务时，可参考 `.env.example` 创建本地 `.env.local`，通过 `PVZHE_UPDATE_SERVER` 和 `PVZHE_RELAY_CONTROL_URL` 在开发或打包时内置自己的服务地址。

## Mod 相关声明

本仓库不包含 WsCheat Mod 文件、服务端实现或 Mod 逆向资料。Mod 内可能包含对游戏结构、协议或运行时行为的逆向信息，不适宜作为公开仓库内容发布。

如需研究 Mod 与游戏之间的兼容接口，请基于你本地合法取得并安装的游戏与 Mod 文件自行分析；相关文件通常位于游戏目录的 `Mods` 文件夹中。

## 安全与隐私

- 请不要提交私有文档、服务器配置、密钥、令牌或包含个人信息的日志。
- 推送公开仓库前建议运行 `git status --ignored=matching --short docs server release out node_modules`，确认敏感目录仍处于忽略状态。
- 联机相关日志会尽量隐藏 token、payload 和完整公网 IP，但仍建议避免公开原始调试日志。

## 许可证

本项目使用 MIT License 开源，详见 [LICENSE](LICENSE)。
