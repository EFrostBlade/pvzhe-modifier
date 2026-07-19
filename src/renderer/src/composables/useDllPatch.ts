/**
 * PC C# DLL patch 状态管理。
 * 负责启动前检查、安装/修复 DLL patch，以及恢复原始逻辑 DLL。
 */
import { computed, ref } from 'vue'
import type {
    DllPatchEnsureResult,
    DllPatchProbeResult,
    DllPatchProgress,
    DllPatchStatus
} from '../types/api'

const isProbing = ref(false)
const isEnsuring = ref(false)
const isRestoring = ref(false)
const progressPercent = ref(0)
const progressMessage = ref('')
const message = ref('')
const messageType = ref<'success' | 'error' | 'info'>('info')
const status = ref<DllPatchStatus | ''>('')
const lastProbe = ref<DllPatchProbeResult | null>(null)

const isBusy = computed(() => isProbing.value || isEnsuring.value || isRestoring.value)

function setMessage(text: string, type: 'success' | 'error' | 'info'): void {
    message.value = text
    messageType.value = type
}

function applyProgress(data: DllPatchProgress): void {
    progressMessage.value = data.message
    if (typeof data.percent === 'number') progressPercent.value = data.percent
}

function applyProbeState(result: DllPatchProbeResult): void {
    lastProbe.value = result
    status.value = result.status
}

async function refreshProbeState(gameDir: string): Promise<DllPatchProbeResult | null> {
    try {
        const result = await window.api.probeDllPatch(gameDir)
        if (result.status !== 'error') applyProbeState(result)
        return result
    } catch {
        // The file operation already returned its authoritative result. A
        // transient manifest refresh failure must not turn a successful patch
        // into a visible failure.
        return null
    }
}

export function useDllPatch() {
    function registerProgressListener(): () => void {
        return window.api.onDllPatchProgress(applyProgress)
    }

    async function probeDllPatch(gameDir: string): Promise<DllPatchProbeResult | null> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return null
        }
        isProbing.value = true
        progressPercent.value = 0
        progressMessage.value = ''
        try {
            const result = await window.api.probeDllPatch(gameDir)
            applyProbeState(result)
            setMessage(
                result.message,
                result.status === 'ready'
                    ? 'success'
                    : (result.canPatch ? 'info' : 'error')
            )
            return result
        } catch (err) {
            const text = `DLL patch 检查失败: ${err instanceof Error ? err.message : String(err)}`
            setMessage(text, 'error')
            status.value = 'error'
            return null
        } finally {
            isProbing.value = false
        }
    }

    async function ensureDllPatch(gameDir: string): Promise<DllPatchEnsureResult | null> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return null
        }
        isEnsuring.value = true
        progressPercent.value = 0
        progressMessage.value = '正在检查 DLL patch...'
        try {
            const result = await window.api.ensureDllPatch(gameDir)
            status.value = result.status
            setMessage(result.message, result.success ? 'success' : 'error')
            if (result.success) await refreshProbeState(gameDir)
            return result
        } catch (err) {
            const text = `DLL patch 安装失败: ${err instanceof Error ? err.message : String(err)}`
            setMessage(text, 'error')
            status.value = 'error'
            return null
        } finally {
            isEnsuring.value = false
        }
    }

    async function restoreDllPatch(gameDir: string): Promise<boolean> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return false
        }
        isRestoring.value = true
        try {
            const result = await window.api.restoreDllPatch(gameDir)
            setMessage(result.message, result.success ? 'success' : 'error')
            if (result.success) await refreshProbeState(gameDir)
            return result.success
        } catch (err) {
            setMessage(`恢复 DLL 失败: ${err instanceof Error ? err.message : String(err)}`, 'error')
            return false
        } finally {
            isRestoring.value = false
        }
    }

    return {
        isProbing,
        isEnsuring,
        isRestoring,
        isBusy,
        progressPercent,
        progressMessage,
        message,
        messageType,
        status,
        lastProbe,
        registerProgressListener,
        probeDllPatch,
        ensureDllPatch,
        restoreDllPatch
    }
}
