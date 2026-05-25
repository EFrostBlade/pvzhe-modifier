/**
 * Electron 主进程入口
 * 职责：创建窗口、注册 IPC 处理器、触发更新检查
 */
import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { registerIpcHandlers } from './ipc-handlers'
import { initAutoUpdater } from './app-updater'

// ─── 创建主窗口 ────────────────────────────────────────────────────────────────
function createWindow(): BrowserWindow {
    const mainWindow = new BrowserWindow({
        width: 1280,
        height: 820,
        minWidth: 960,
        minHeight: 700,
        show: false,              // 先隐藏，ready-to-show 后再展示（避免白屏闪烁）
        autoHideMenuBar: true,    // 隐藏菜单栏（Alt 键可临时显示）
        webPreferences: {
            /**
             * 安全配置：
             * - nodeIntegration: false → 渲染进程无法直接调用 Node API
             * - contextIsolation: true → preload 与 renderer 沙盒隔离
             * - sandbox: false         → preload 脚本可使用 contextBridge（electron-vite 默认）
             */
            preload: join(__dirname, '../preload/index.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: false
        }
    })

    // 窗口渲染完毕后显示，避免视觉抖动
    mainWindow.on('ready-to-show', () => {
        mainWindow.show()
    })

    // 所有在渲染进程中试图打开新窗口的链接，统一转向系统默认浏览器
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (url.startsWith('https://') || url.startsWith('http://')) {
            shell.openExternal(url)
        }
        return { action: 'deny' }
    })

    // 加载页面：开发模式走 Vite dev server，生产模式走打包后的 HTML
    if (process.env['ELECTRON_RENDERER_URL']) {
        mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
        mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
    }

    return mainWindow
}

// ─── 应用生命周期 ──────────────────────────────────────────────────────────────
app.whenReady().then(() => {
    const mainWindow = createWindow()

    // 注册所有 IPC 通道处理器
    registerIpcHandlers(mainWindow)

    /**
     * 延迟 3 秒后启动更新检查
     * 原因：需要等待渲染进程加载完毕并注册好事件监听，否则推送事件会丢失
     */
    setTimeout(() => {
        initAutoUpdater(mainWindow)
    }, 3000)

    // macOS：Dock 图标被点击时若无窗口则重新创建
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow()
        }
    })
})

// Windows / Linux：所有窗口关闭后退出应用
app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit()
    }
})
