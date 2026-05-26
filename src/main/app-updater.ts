/**
 * 启动器自更新模块（基于 electron-updater）
 * 职责：配置 autoUpdater 指向自托管服务端，注册所有更新事件并通过 IPC 推送给渲染进程
 */
import { autoUpdater } from 'electron-updater'
import type { BrowserWindow } from 'electron'
import type { UpdaterEvent } from '../preload/index'

declare const __PVZHE_UPDATE_SERVER__: string

const DEFAULT_UPDATE_SERVER = typeof __PVZHE_UPDATE_SERVER__ === 'string'
    ? __PVZHE_UPDATE_SERVER__
    : 'http://127.0.0.1:13669'

function getUpdateFeedUrl(): string {
    const server = process.env['PVZHE_UPDATE_SERVER'] || DEFAULT_UPDATE_SERVER
    return `${server.replace(/\/$/, '')}/public`
}

/**
 * 初始化自动更新器
 * 在 app.whenReady() 之后、等待窗口加载完成后调用
 * @param mainWindow 主窗口实例（用于推送更新事件）
 */
export function initAutoUpdater(mainWindow: BrowserWindow): void {

    // ── 配置更新源：指向自托管的 Express 服务端 ────────────────────────────────
    autoUpdater.setFeedURL({
        provider: 'generic',
        url: getUpdateFeedUrl(),
        channel: 'latest'
    })

    // 开发模式下关闭代码签名验证（生产打包时必须开启）
    autoUpdater.forceDevUpdateConfig = process.env['ELECTRON_RENDERER_URL'] !== undefined

    // 不自动下载，等用户确认后再下载（更好的 UX）
    autoUpdater.autoDownload = false

    // ── 事件：正在检查更新 ────────────────────────────────────────────────────
    autoUpdater.on('checking-for-update', () => {
        console.log('[AutoUpdater] 正在检查更新...')
        sendUpdaterEvent(mainWindow, { event: 'checking' })
    })

    // ── 事件：发现新版本 ──────────────────────────────────────────────────────
    autoUpdater.on('update-available', (info) => {
        console.log(`[AutoUpdater] 发现新版本: ${info.version}`)
        sendUpdaterEvent(mainWindow, {
            event: 'available',
            version: info.version,
            releaseDate: info.releaseDate ? String(info.releaseDate) : ''
        })
        // 发现新版本后自动开始下载（因为 autoDownload = false，需手动触发）
        autoUpdater.downloadUpdate()
    })

    // ── 事件：当前已是最新版本 ────────────────────────────────────────────────
    autoUpdater.on('update-not-available', (info) => {
        console.log(`[AutoUpdater] 当前已是最新版本: ${info.version}`)
        sendUpdaterEvent(mainWindow, {
            event: 'notAvailable',
            version: info.version
        })
    })

    // ── 事件：下载进度 ────────────────────────────────────────────────────────
    autoUpdater.on('download-progress', (progress) => {
        const percent = Math.round(progress.percent)
        console.log(`[AutoUpdater] 下载进度: ${percent}%`)
        sendUpdaterEvent(mainWindow, {
            event: 'progress',
            percent,
            bytesPerSecond: Math.round(progress.bytesPerSecond),
            transferred: progress.transferred,
            total: progress.total
        })
    })

    // ── 事件：下载完成，等待安装 ──────────────────────────────────────────────
    autoUpdater.on('update-downloaded', (info) => {
        console.log(`[AutoUpdater] 更新包已下载完成: v${info.version}，等待用户确认重启`)
        sendUpdaterEvent(mainWindow, {
            event: 'downloaded',
            version: info.version
        })
    })

    // ── 事件：更新出错 ────────────────────────────────────────────────────────
    autoUpdater.on('error', (err) => {
        console.error('[AutoUpdater] 更新出错:', err.message)
        sendUpdaterEvent(mainWindow, {
            event: 'error',
            message: err.message
        })
    })

    // ── 触发检查 ──────────────────────────────────────────────────────────────
    autoUpdater.checkForUpdates().catch((err) => {
        // 服务端不可达时静默失败，不影响应用正常使用
        console.warn('[AutoUpdater] 检查更新失败（服务端可能未启动）:', err.message)
    })
}

/**
 * 安全地向渲染进程推送更新事件
 * 在推送前检查窗口是否已销毁，避免发送到已关闭的窗口
 */
function sendUpdaterEvent(mainWindow: BrowserWindow, data: UpdaterEvent): void {
    if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('updater:event', data)
    }
}
