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

export interface DllPatchProgress {
    phase: string
    percent?: number
    message: string
}

export type DllPatchStatus =
    | 'ready'
    | 'needs_patch'
    | 'repairable'
    | 'unsupported'
    | 'missing'
    | 'error'

export interface DllPatchProbeResult {
    status: DllPatchStatus
    message: string
    canPatch: boolean
    canRestore: boolean
    gameDir: string
    dllPath?: string
    modPath?: string
    payloadPath?: string
    currentHash?: string
    targetHash?: string
    patchedHash?: string
    patchVersion?: string
    gameVersion?: string
    modVersion?: string
    backupPath?: string
    toolAvailable?: boolean
    payloadReady?: boolean
    modReady?: boolean
}

export interface DllPatchEnsureResult {
    success: boolean
    status: DllPatchStatus
    message: string
    patched: boolean
    payloadInstalled: boolean
    modInstalled: boolean
    dllPath?: string
    modPath?: string
    payloadPath?: string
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
        sha256: string
        localVersion: string
    }>
    downloadMod: (gameDir: string, downloadUrl: string, expectedSha256?: string) => Promise<IpcResult>

    // ── PC C# DLL patch ────────────────────────────────────────────────────────
    probeDllPatch: (gameDir: string) => Promise<DllPatchProbeResult>
    ensureDllPatch: (gameDir: string) => Promise<DllPatchEnsureResult>
    restoreDllPatch: (gameDir: string) => Promise<IpcResult>

    // ── 应用信息与自更新 ─────────────────────────────────────────────────────────
    getAppVersion: () => Promise<string>
    checkAppUpdate: () => Promise<void>
    installAppUpdate: () => Promise<void>

    // ── 事件监听（返回清理函数） ───────────────────────────────────────────────────
    onModDownloadProgress: (callback: (data: ModDownloadProgress) => void) => () => void
    onDllPatchProgress: (callback: (data: DllPatchProgress) => void) => () => void
    onUpdaterEvent: (callback: (data: UpdaterEvent) => void) => () => void
}

// 将 ElectronAPI 挂载到全局 Window 类型
declare global {
    interface Window {
        api: ElectronAPI
    }
}
