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

PC 和 Android 使用同一份游戏原生 `WsCheat.pmod`。桌面编辑器将包安装到
Godot `user://Mods` 并写入启用清单；Android 控制端通过
FileProvider 临时授权将包交给正式游戏导入到 `user://Mods`；不再写共享目录
中的 PCK，不修改游戏 DLL，也不申请共享存储权限。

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

当前 PC 版本为 `1.1.0`。安装包内置 `WsCheat.pmod`，只支持已经提供原生
XWMod 加载器的游戏版本。安装和更新要求游戏已完全关闭。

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

`WsCheat.pmod` 的发布目标由 `config.toml` 中 `[pmod].download_url` 推导。
PC 与 Android 共用同一版本、URL 和 SHA-256；发布脚本不再复制 PCK 或 DLL payload。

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

请先启动游戏并确认 Mod 已加载，再在客户端中连接。客户端只允许本机 loopback
连接，不提供手工远程地址或局域网扫描。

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
