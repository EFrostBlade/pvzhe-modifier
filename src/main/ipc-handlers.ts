/**
 * IPC 处理器注册模块
 * 所有 ipcMain.handle 在此集中注册，与 Preload 暴露的 window.api 一一对应
 */
import { ipcMain, dialog, app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { installMod } from './mod-installer'
import { checkModUpdate, downloadMod } from './mod-updater'
import { autoUpdater } from 'electron-updater'

// Serialize every operation that can replace files in a selected game. This
// prevents a manual install and an update from replacing the same pmod concurrently.
let gameFileOperationTail: Promise<void> = Promise.resolve()

function withGameFileOperation<T>(operation: () => Promise<T>): Promise<T> {
    const previous = gameFileOperationTail
    let release!: () => void
    gameFileOperationTail = new Promise<void>(resolve => { release = resolve })
    return previous.then(operation).finally(release)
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

    // ─── mod:install ──────────────────────────────────────────────────────────
    // 将内置 WsCheat.pmod 安装到 Godot user://Mods 并启用。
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
    // 下载远端 .pmod 并原子安装，期间实时推送进度给渲染进程。
    ipcMain.handle('mod:download', async (_event, gameDir: string) => {
        try {
            return await withGameFileOperation(() => downloadMod(gameDir, mainWindow))
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            console.error('[IPC mod:download]', msg)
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
