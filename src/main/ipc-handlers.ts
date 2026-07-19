/**
 * IPC 处理器注册模块
 * 所有 ipcMain.handle 在此集中注册，与 Preload 暴露的 window.api 一一对应
 */
import { ipcMain, dialog, app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { networkInterfaces } from 'os'
import { installMod } from './mod-installer'
import { checkModUpdate, downloadMod } from './mod-updater'
import { ensureDllPatch, probeDllPatch, restoreDllPatch } from './dll-patcher'
import { autoUpdater } from 'electron-updater'

interface LanScanNetwork {
    name: string
    address: string
    netmask: string
    prefixLength: number
    scanPrefix: number
    hosts: string[]
}

// Serialize every operation that can replace files in a selected game. This
// prevents a manual Mod download, startup repair, and restore from touching
// the same DLL/PCK concurrently.
let gameFileOperationTail: Promise<void> = Promise.resolve()

function withGameFileOperation<T>(operation: () => Promise<T>): Promise<T> {
    const previous = gameFileOperationTail
    let release!: () => void
    gameFileOperationTail = new Promise<void>(resolve => { release = resolve })
    return previous.then(operation).finally(release)
}

function ipv4ToInt(address: string): number {
    return address.split('.').reduce((acc, part) => ((acc << 8) + Number(part)) >>> 0, 0)
}

function intToIpv4(value: number): string {
    return [
        (value >>> 24) & 255,
        (value >>> 16) & 255,
        (value >>> 8) & 255,
        value & 255
    ].join('.')
}

function prefixToMask(prefixLength: number): number {
    if (prefixLength <= 0) return 0
    if (prefixLength >= 32) return 0xffffffff
    return (0xffffffff << (32 - prefixLength)) >>> 0
}

function netmaskToPrefix(netmask: string): number {
    const mask = ipv4ToInt(netmask)
    let prefix = 0
    for (let bit = 31; bit >= 0; bit--) {
        if ((mask & (1 << bit)) === 0) break
        prefix++
    }
    return prefix
}

function isPrivateIpv4(address: string): boolean {
    const [first, second] = address.split('.').map(part => Number(part))
    if (first === 10) return true
    if (first === 172 && second >= 16 && second <= 31) return true
    if (first === 192 && second === 168) return true
    if (first === 169 && second === 254) return true
    return false
}

function buildLanScanNetworks(): LanScanNetwork[] {
    const interfaces = networkInterfaces()
    const networks: LanScanNetwork[] = []
    const seenNetworks = new Set<string>()

    for (const [name, entries] of Object.entries(interfaces)) {
        for (const entry of entries ?? []) {
            if (entry.family !== 'IPv4' || entry.internal || !entry.address || !entry.netmask) continue
            if (!isPrivateIpv4(entry.address)) continue

            const prefixLength = entry.cidr ? Number(entry.cidr.split('/')[1]) : netmaskToPrefix(entry.netmask)
            if (!Number.isInteger(prefixLength) || prefixLength <= 0 || prefixLength > 32) continue

            // Keep scans bounded. Home networks are usually /24; larger networks scan only
            // the /24 around the current adapter, while smaller networks use their exact CIDR.
            const scanPrefix = Math.max(prefixLength, 24)
            const mask = prefixToMask(scanPrefix)
            const network = ipv4ToInt(entry.address) & mask
            const size = 2 ** (32 - scanPrefix)
            const firstHost = size > 2 ? network + 1 : network
            const lastHost = size > 2 ? network + size - 2 : network + size - 1
            const key = `${network}/${scanPrefix}`
            if (seenNetworks.has(key)) continue
            seenNetworks.add(key)

            const hosts: string[] = []
            for (let value = firstHost; value <= lastHost; value++) {
                hosts.push(intToIpv4(value >>> 0))
            }

            networks.push({
                name,
                address: entry.address,
                netmask: entry.netmask,
                prefixLength,
                scanPrefix,
                hosts
            })
        }
    }

    return networks
}

/**
 * 注册所有 IPC 通道
 * @param mainWindow 主窗口实例（用于需要 dialog parent 的场景）
 */
export function registerIpcHandlers(mainWindow: BrowserWindow): void {

    // ─── dialog:selectGameExe ─────────────────────────────────────────────────
    // 打开原生文件选择对话框，让用户选择游戏 EXE，返回路径或 null
    ipcMain.handle('dialog:selectGameExe', async () => {
        try {
            const result = await dialog.showOpenDialog(mainWindow, {
                title: '选择游戏 EXE 文件',
                properties: ['openFile'],
                filters: [{ name: '可执行文件', extensions: ['exe'] }],
                buttonLabel: '选择'
            })
            if (result.canceled || result.filePaths.length === 0) return null
            return result.filePaths[0]
        } catch (err) {
            console.error('[IPC dialog:selectGameExe]', err)
            return null
        }
    })

    // ─── game:launch ──────────────────────────────────────────────────────────
    // 启动游戏 EXE，可选指定渲染驱动（opengl3 / opengl3_angle / vulkan / d3d12）
    ipcMain.handle('game:launch', (_event, exePath: string, driver: string) => {
        if (!exePath || !existsSync(exePath)) {
            return { success: false, message: '未选择游戏 EXE 或文件不存在' }
        }
        const gameDir = join(exePath, '..')
        const args = driver ? ['--rendering-driver', driver] : []
        try {
            const child = spawn(exePath, args, { cwd: gameDir, detached: true, stdio: 'ignore' })
            child.unref()
            return { success: true, message: '游戏已启动' }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            return { success: false, message: `启动失败: ${msg}` }
        }
    })

    // ─── game:openSaveDir ─────────────────────────────────────────────────────
    // 用资源管理器打开 Godot 存档目录
    ipcMain.handle('game:openSaveDir', async () => {
        const savePath = join(
            app.getPath('appData'),
            'Godot', 'app_userdata', '植物大战僵尸杂交版'
        )
        if (existsSync(savePath)) {
            await shell.openPath(savePath)
            return { success: true, message: '' }
        }
        return { success: false, message: `存档目录不存在:\n${savePath}` }
    })

    // ─── lan:getScanTargets ──────────────────────────────────────────────────
    // 返回本机可扫描的私有 IPv4 网段，渲染进程再用 WebSocket 握手探测 19826。
    ipcMain.handle('lan:getScanTargets', () => {
        const networks = buildLanScanNetworks()
        const hosts = Array.from(new Set(networks.flatMap(network => network.hosts)))
        return { networks, hosts }
    })

    // ─── mod:install ──────────────────────────────────────────────────────────
    // 将内置的 WsCheat.pck 安装到游戏目录下的 Mods/ 文件夹
    ipcMain.handle('mod:install', async (_event, gameDir: string) => {
        try {
            return await withGameFileOperation(() => installMod(gameDir))
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            console.error('[IPC mod:install]', msg)
            return { success: false, message: msg }
        }
    })

    // ─── mod:checkUpdate ──────────────────────────────────────────────────────
    // 请求服务端检查是否有新版 Mod，对比本地版本后返回结果
    ipcMain.handle('mod:checkUpdate', async (_event, gameDir?: string) => {
        try {
            return await checkModUpdate(gameDir)
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            console.error('[IPC mod:checkUpdate]', msg)
            return { hasUpdate: false, latestVersion: '', downloadUrl: '', sha256: '', localVersion: '', error: msg }
        }
    })

    // ─── mod:download ─────────────────────────────────────────────────────────
    // 下载远端 .pck 并覆盖安装，期间实时推送进度给渲染进程
    ipcMain.handle('mod:download', async (_event, gameDir: string, downloadUrl: string, expectedSha256?: string) => {
        try {
            return await withGameFileOperation(() => downloadMod(gameDir, downloadUrl, mainWindow, expectedSha256))
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            console.error('[IPC mod:download]', msg)
            return { success: false, message: msg }
        }
    })

    // ─── dllPatch:probe ───────────────────────────────────────────────────────
    // 检查 PC C# 游戏 DLL 是否已安装 patch，不修改文件
    ipcMain.handle('dllPatch:probe', async (_event, gameDir: string) => {
        try {
            return await withGameFileOperation(() => probeDllPatch(gameDir))
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            console.error('[IPC dllPatch:probe]', msg)
            return { status: 'error', message: msg, canPatch: false, canRestore: false, gameDir }
        }
    })

    // ─── dllPatch:ensure ──────────────────────────────────────────────────────
    // 启动前自动安装/修复 DLL patch，并确保 payload 与 PCK 已安装
    ipcMain.handle('dllPatch:ensure', async (_event, gameDir: string) => {
        try {
            return await withGameFileOperation(() => ensureDllPatch(gameDir, mainWindow))
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            console.error('[IPC dllPatch:ensure]', msg)
            return {
                success: false,
                status: 'error',
                message: msg,
                patched: false,
                payloadInstalled: false,
                modInstalled: false
            }
        }
    })

    // ─── dllPatch:restore ─────────────────────────────────────────────────────
    // 恢复最近一次 DLL patch 前的原始逻辑 DLL
    ipcMain.handle('dllPatch:restore', async (_event, gameDir: string) => {
        try {
            return await withGameFileOperation(() => restoreDllPatch(gameDir))
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            console.error('[IPC dllPatch:restore]', msg)
            return { success: false, message: msg }
        }
    })

    // ─── app:getVersion ───────────────────────────────────────────────────────
    // 返回当前启动器版本号（来自 package.json）
    ipcMain.handle('app:getVersion', () => {
        return app.getVersion()
    })

    // ─── app:checkUpdate ──────────────────────────────────────────────────────
    // 触发 electron-updater 检查启动器自身的新版本
    ipcMain.handle('app:checkUpdate', async () => {
        try {
            await autoUpdater.checkForUpdates()
        } catch (err) {
            console.error('[IPC app:checkUpdate]', err)
        }
    })

    // ─── app:installUpdate ────────────────────────────────────────────────────
    // 退出应用并静默安装已下载好的新版本（isSilent=false 显示安装进度，isForceRunAfter=true 安装后重启）
    ipcMain.handle('app:installUpdate', () => {
        autoUpdater.quitAndInstall(false, true)
    })
}
