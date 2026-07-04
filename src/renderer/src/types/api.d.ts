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

export interface BootstrapProgress {
    phase: string
    percent?: number
    message: string
}

export type BootstrapStatus =
    | 'ready'
    | 'needs_patch'
    | 'repairable'
    | 'unsupported'
    | 'missing'
    | 'error'

export interface BootstrapProbeResult {
    status: BootstrapStatus
    message: string
    canPatch: boolean
    gameDir: string
    pckPath?: string
    currentHash?: string
    targetHash?: string
    patchedHash?: string
    bootstrapVersion?: string
    gameVersion?: string
    modVersion?: string
    backupPath?: string
}

export interface BootstrapEnsureResult {
    success: boolean
    status: BootstrapStatus
    message: string
    patched: boolean
    modInstalled: boolean
    pckPath?: string
    backupPath?: string
    currentHash?: string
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

export interface LanScanNetwork {
    name: string
    address: string
    netmask: string
    prefixLength: number
    scanPrefix: number
    hosts: string[]
}

export interface LanScanTargets {
    networks: LanScanNetwork[]
    hosts: string[]
}

export interface ElectronAPI {
    // ── 文件系统 ────────────────────────────────────────────────────────────────
    selectGameExe: () => Promise<string | null>
    launchGame: (exePath: string, driver: string) => Promise<IpcResult>
    openSaveDir: () => Promise<IpcResult>
    getLanScanTargets: () => Promise<LanScanTargets>

    // ── Mod 管理 ────────────────────────────────────────────────────────────────
    installMod: (gameDir: string) => Promise<IpcResult>
    checkModUpdate: (gameDir?: string) => Promise<{
        hasUpdate: boolean
        latestVersion: string
        downloadUrl: string
        localVersion: string
    }>
    downloadMod: (gameDir: string, downloadUrl: string) => Promise<IpcResult>

    // ── C# 版本启动补丁 ───────────────────────────────────────────────────────
    probeBootstrap: (gameDir: string) => Promise<BootstrapProbeResult>
    ensureBootstrap: (gameDir: string) => Promise<BootstrapEnsureResult>
    restoreBootstrap: (gameDir: string) => Promise<IpcResult>

    // ── 应用信息与自更新 ─────────────────────────────────────────────────────────
    getAppVersion: () => Promise<string>
    checkAppUpdate: () => Promise<void>
    installAppUpdate: () => Promise<void>

    // ── 事件监听（返回清理函数） ───────────────────────────────────────────────────
    onModDownloadProgress: (callback: (data: ModDownloadProgress) => void) => () => void
    onBootstrapProgress: (callback: (data: BootstrapProgress) => void) => () => void
    onUpdaterEvent: (callback: (data: UpdaterEvent) => void) => () => void
}

// 将 ElectronAPI 挂载到全局 Window 类型
declare global {
    interface Window {
        api: ElectronAPI
    }
}
