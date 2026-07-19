/**
 * Preload 预加载脚本
 * 职责：通过 contextBridge 将 Main 进程能力安全地暴露给渲染进程
 *
 * 安全约束：
 *   - 只暴露明确白名单内的功能，绝不暴露整个 ipcRenderer 对象
 *   - 所有推送事件的监听器注册后返回清理函数（防内存泄漏）
 */
import { contextBridge, ipcRenderer } from 'electron'

// ─── 类型定义（同时供 Main 进程的 app-updater.ts 引用） ───────────────────────
export interface ModDownloadProgress {
    percent: number
    transferred: number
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

// ─── 暴露给渲染进程的 API 对象 ─────────────────────────────────────────────────
const api = {

    // ── 文件系统：选择游戏 EXE ────────────────────────────────────────────
    /**
     * 打开原生文件选择对话框，选择游戏 EXE
     * @returns 选中的 EXE 绝对路径，取消则返回 null
     */
    selectGameExe: (): Promise<string | null> => {
        return ipcRenderer.invoke('dialog:selectGameExe')
    },

    // ── 游戏启动 ─────────────────────────────────────────────────────────────
    /**
     * 启动游戏 EXE，可选指定渲染驱动
     * @param exePath EXE 绝对路径
     * @param driver  渲染驱动（空字符串 = 默认; 'opengl3'|'opengl3_angle'|'vulkan'|'d3d12'）
     */
    launchGame: (exePath: string, driver: string): Promise<IpcResult> => {
        return ipcRenderer.invoke('game:launch', exePath, driver)
    },

    /**
     * 用资源管理器打开 Godot 存档目录
     */
    openSaveDir: (): Promise<IpcResult> => {
        return ipcRenderer.invoke('game:openSaveDir')
    },

    /**
     * 获取可扫描的局域网 IPv4 主机列表，用于探测 ws://IP:19826。
     */
    getLanScanTargets: (): Promise<LanScanTargets> => {
        return ipcRenderer.invoke('lan:getScanTargets')
    },

    // ── Mod 管理 ──────────────────────────────────────────────────────────────
    /**
     * 将内置 WsCheat.pck 安装到游戏目录的 Mods/ 文件夹
     * @param gameDir 游戏安装目录绝对路径
     */
    installMod: (gameDir: string): Promise<IpcResult> => {
        return ipcRenderer.invoke('mod:install', gameDir)
    },

    /**
     * 检查是否有新版 Mod 可用
     * @param gameDir 可选，传入则对比本地版本
     */
    checkModUpdate: (gameDir?: string): Promise<{
        hasUpdate: boolean
        latestVersion: string
        downloadUrl: string
        sha256: string
        localVersion: string
    }> => {
        return ipcRenderer.invoke('mod:checkUpdate', gameDir)
    },

    /**
     * 下载并安装新版 Mod（期间会触发 onModDownloadProgress 回调）
     * @param gameDir 游戏安装目录
     * @param downloadUrl 下载地址
     */
    downloadMod: (gameDir: string, downloadUrl: string, expectedSha256?: string): Promise<IpcResult> => {
        return ipcRenderer.invoke('mod:download', gameDir, downloadUrl, expectedSha256)
    },

    // ── PC C# DLL patch ────────────────────────────────────────────────────────
    /**
     * 检查游戏逻辑 DLL 是否已安装 patch
     */
    probeDllPatch: (gameDir: string): Promise<DllPatchProbeResult> => {
        return ipcRenderer.invoke('dllPatch:probe', gameDir)
    },

    /**
     * 启动前确保 DLL patch、payload 和 WsCheat.pck 已安装
     */
    ensureDllPatch: (gameDir: string): Promise<DllPatchEnsureResult> => {
        return ipcRenderer.invoke('dllPatch:ensure', gameDir)
    },

    /**
     * 恢复最近一次 DLL patch 前的原始逻辑 DLL
     */
    restoreDllPatch: (gameDir: string): Promise<IpcResult> => {
        return ipcRenderer.invoke('dllPatch:restore', gameDir)
    },

    // ── 应用信息与自更新 ──────────────────────────────────────────────────────
    /**
     * 获取当前启动器版本号
     */
    getAppVersion: (): Promise<string> => {
        return ipcRenderer.invoke('app:getVersion')
    },

    /**
     * 触发启动器自身更新检查
     * 结果通过 onUpdaterEvent 回调推送
     */
    checkAppUpdate: (): Promise<void> => {
        return ipcRenderer.invoke('app:checkUpdate')
    },

    /**
     * 退出应用并安装已下载的新版本
     */
    installAppUpdate: (): Promise<void> => {
        return ipcRenderer.invoke('app:installUpdate')
    },

    // ── 事件监听（Main → Renderer 单向推送） ──────────────────────────────────
    /**
     * 监听 Mod 下载进度
     * @param callback 进度数据回调
     * @returns 清理函数（组件卸载时调用，防止内存泄漏）
     */
    onModDownloadProgress: (callback: (data: ModDownloadProgress) => void): (() => void) => {
        const listener = (_event: Electron.IpcRendererEvent, data: ModDownloadProgress) => {
            callback(data)
        }
        ipcRenderer.on('mod:downloadProgress', listener)
        // 返回清理函数
        return () => {
            ipcRenderer.removeListener('mod:downloadProgress', listener)
        }
    },

    /**
     * 监听 DLL patch 下载/替换进度
     */
    onDllPatchProgress: (callback: (data: DllPatchProgress) => void): (() => void) => {
        const listener = (_event: Electron.IpcRendererEvent, data: DllPatchProgress) => {
            callback(data)
        }
        ipcRenderer.on('dllPatch:progress', listener)
        return () => {
            ipcRenderer.removeListener('dllPatch:progress', listener)
        }
    },

    /**
     * 监听启动器更新器事件（checking/available/notAvailable/progress/downloaded/error）
     * @param callback 事件数据回调
     * @returns 清理函数
     */
    onUpdaterEvent: (callback: (data: UpdaterEvent) => void): (() => void) => {
        const listener = (_event: Electron.IpcRendererEvent, data: UpdaterEvent) => {
            callback(data)
        }
        ipcRenderer.on('updater:event', listener)
        return () => {
            ipcRenderer.removeListener('updater:event', listener)
        }
    }
}

// 将 api 对象挂载到 window.api（渲染进程通过 window.api.xxx 调用）
contextBridge.exposeInMainWorld('api', api)
