/**
 * Mod 更新状态管理 Composable
 * 职责：封装安装、检查更新、下载全流程的状态与操作
 */
import { ref, computed } from 'vue'
import type { ModDownloadProgress } from '../types/api'

// ─── 状态（模块级单例，跨组件共享） ─────────────────────────────────────────────
const isInstalling = ref(false)
const isChecking = ref(false)
const isDownloading = ref(false)

/** 下载进度 0~100 */
const downloadPercent = ref(0)
/** 已下载字节数 */
const downloadedBytes = ref(0)
/** 文件总字节数 */
const totalBytes = ref(0)

/** 操作结果消息（成功/失败/信息） */
const message = ref('')
/** 消息类型：控制 UI 颜色 */
const messageType = ref<'success' | 'error' | 'info'>('info')

/** 是否有 Mod 更新可用 */
const hasUpdate = ref(false)
/** 最新版本号 */
const latestVersion = ref('')
/** 下载地址 */
const downloadUrl = ref('')
/** 服务端声明的 PCK SHA256 */
const downloadSha256 = ref('')
/** 本地版本号 */
const localVersion = ref('')

/** 任意操作进行中时禁用相关按钮 */
const isBusy = computed(() => isInstalling.value || isChecking.value || isDownloading.value)

// 格式化字节数为可读字符串（如 "1.2 MB"）
function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** 已下载 / 总大小 的可读字符串 */
const downloadProgress = computed(() => {
    if (totalBytes.value === 0) return `${downloadedBytes.value} B`
    return `${formatBytes(downloadedBytes.value)} / ${formatBytes(totalBytes.value)}`
})

export function useModUpdate() {
    // ─── 注册 Mod 下载进度监听器 ──────────────────────────────────────────────
    // 在组件 onMounted 时调用，onUnmounted 时调用返回的清理函数
    function registerProgressListener(): () => void {
        return window.api.onModDownloadProgress((data: ModDownloadProgress) => {
            downloadPercent.value = data.percent
            downloadedBytes.value = data.transferred
            totalBytes.value = data.total
        })
    }

    // ─── 设置消息辅助函数 ──────────────────────────────────────────────────────
    function setMessage(text: string, type: 'success' | 'error' | 'info') {
        message.value = text
        messageType.value = type
    }

    // ─── 安装本地 Mod ──────────────────────────────────────────────────────────
    async function installMod(gameDir: string): Promise<void> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return
        }
        isInstalling.value = true
        setMessage('', 'info')
        try {
            const result = await window.api.installMod(gameDir)
            setMessage(result.message, result.success ? 'success' : 'error')
        } catch (err) {
            setMessage(`安装失败: ${err instanceof Error ? err.message : String(err)}`, 'error')
        } finally {
            isInstalling.value = false
        }
    }

    // ─── 检查 Mod 更新 ─────────────────────────────────────────────────────────
    async function checkUpdate(gameDir: string): Promise<void> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return
        }
        isChecking.value = true
        setMessage('', 'info')
        try {
            const result = await window.api.checkModUpdate(gameDir)
            hasUpdate.value = result.hasUpdate
            latestVersion.value = result.latestVersion
            downloadUrl.value = result.downloadUrl
            downloadSha256.value = result.sha256
            localVersion.value = result.localVersion

            if (result.hasUpdate) {
                setMessage(`发现新版本 v${result.latestVersion}（当前 v${result.localVersion}）`, 'info')
            } else {
                setMessage(`当前已是最新版本 v${result.localVersion}`, 'success')
            }
        } catch (err) {
            setMessage(`检查失败: ${err instanceof Error ? err.message : String(err)}`, 'error')
        } finally {
            isChecking.value = false
        }
    }

    // ─── 下载并安装 Mod 更新 ──────────────────────────────────────────────────
    async function downloadUpdate(gameDir: string): Promise<void> {
        if (!gameDir || !downloadUrl.value) return
        isDownloading.value = true
        downloadPercent.value = 0
        downloadedBytes.value = 0
        totalBytes.value = 0
        setMessage('正在下载...', 'info')
        try {
            const result = await window.api.downloadMod(gameDir, downloadUrl.value, downloadSha256.value)
            if (result.success) {
                hasUpdate.value = false
                setMessage(result.message, 'success')
            } else {
                setMessage(result.message, 'error')
            }
        } catch (err) {
            setMessage(`下载失败: ${err instanceof Error ? err.message : String(err)}`, 'error')
        } finally {
            isDownloading.value = false
        }
    }

    // ─── 启动前自动更新（检查 + 有更新则下载，静默完成后返回 true） ────────────
    async function autoUpdateMod(gameDir: string): Promise<boolean> {
        if (!gameDir) return true  // 没有游戏目录，跳过
        try {
            const result = await window.api.checkModUpdate(gameDir)
            if (!result.hasUpdate) return true  // 已是最新，直接通过
            // 有更新：下载
            downloadUrl.value = result.downloadUrl
            downloadSha256.value = result.sha256
            isDownloading.value = true
            downloadPercent.value = 0
            downloadedBytes.value = 0
            totalBytes.value = 0
            setMessage('正在更新 Mod…', 'info')
            const dl = await window.api.downloadMod(gameDir, result.downloadUrl, result.sha256)
            if (dl.success) {
                hasUpdate.value = false
                setMessage(dl.message, 'success')
                return true
            } else {
                setMessage(dl.message, 'error')
                return false
            }
        } catch (err) {
            setMessage(`自动更新失败: ${err instanceof Error ? err.message : String(err)}`, 'error')
            return false
        } finally {
            isDownloading.value = false
        }
    }

    return {
        // 状态
        isInstalling,
        isChecking,
        isDownloading,
        isBusy,
        downloadPercent,
        downloadProgress,
        message,
        messageType,
        hasUpdate,
        latestVersion,
        localVersion,
        // 方法
        registerProgressListener,
        installMod,
        checkUpdate,
        downloadUpdate,
        autoUpdateMod
    }
}
