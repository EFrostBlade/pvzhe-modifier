/**
 * window.api 全局类型声明
 * 让 Vue 组件中使用 window.api.xxx 时有完整的 TypeScript 类型提示
 */

export interface ModDownloadProgress {
    /** 下载百分比 0~100 */
    percent: number
    /** 已下载字节数 */
    transferred: number
    /** 文件总字节数（服务端未提供时为 0） */
    total: number
}

export type UpdaterEvent =
    | { event: 'checking' }
    | { event: 'available'; version: string; releaseDate: string }
    | { event: 'notAvailable'; version: string }
    | { event: 'progress'; percent: number; bytesPerSecond: number; transferred: number; total: number }
    | { event: 'downloaded'; version: string }
    | { event: 'error'; message: string }

export interface IpcResult {
    success: boolean
    message: string
}

export interface ElectronAPI {
    // ── 文件系统 ────────────────────────────────────────────────────────────────
    selectGameExe: () => Promise<string | null>
    launchGame: (exePath: string, driver: string) => Promise<IpcResult>
    openSaveDir: () => Promise<IpcResult>

    // ── Mod 管理 ────────────────────────────────────────────────────────────────
    installMod: (gameDir: string) => Promise<IpcResult>
    checkModUpdate: (gameDir?: string) => Promise<{
        hasUpdate: boolean
        latestVersion: string
        downloadUrl: string
        sha256: string
        localVersion: string
    }>
    downloadMod: (gameDir: string) => Promise<IpcResult>

    // ── 应用信息与自更新 ─────────────────────────────────────────────────────────
    getAppVersion: () => Promise<string>
    checkAppUpdate: () => Promise<void>
    installAppUpdate: () => Promise<void>

    // ── 事件监听（返回清理函数） ───────────────────────────────────────────────────
    onModDownloadProgress: (callback: (data: ModDownloadProgress) => void) => () => void
    onUpdaterEvent: (callback: (data: UpdaterEvent) => void) => () => void
}

// 将 ElectronAPI 挂载到全局 Window 类型
declare global {
    interface Window {
        api: ElectronAPI
    }
}
