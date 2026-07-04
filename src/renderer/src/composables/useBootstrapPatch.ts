/**
 * Bootstrap patch 状态管理
 * 负责启动前安装/修复 C# 版本游戏需要的 WsCheat bootstrap。
 */
import { computed, ref } from 'vue'
import type { BootstrapEnsureResult, BootstrapProbeResult, BootstrapProgress, BootstrapStatus } from '../types/api'

const isProbing = ref(false)
const isEnsuring = ref(false)
const isRestoring = ref(false)
const progressPercent = ref(0)
const progressMessage = ref('')
const message = ref('')
const messageType = ref<'success' | 'error' | 'info'>('info')
const status = ref<BootstrapStatus | ''>('')
const lastProbe = ref<BootstrapProbeResult | null>(null)

const isBusy = computed(() => isProbing.value || isEnsuring.value || isRestoring.value)

function setMessage(text: string, type: 'success' | 'error' | 'info') {
    message.value = text
    messageType.value = type
}

function applyProgress(data: BootstrapProgress) {
    progressMessage.value = data.message
    if (typeof data.percent === 'number') progressPercent.value = data.percent
}

export function useBootstrapPatch() {
    function registerProgressListener(): () => void {
        return window.api.onBootstrapProgress(applyProgress)
    }

    async function probeBootstrap(gameDir: string): Promise<BootstrapProbeResult | null> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return null
        }
        isProbing.value = true
        progressPercent.value = 0
        progressMessage.value = ''
        try {
            const result = await window.api.probeBootstrap(gameDir)
            lastProbe.value = result
            status.value = result.status
            setMessage(result.message, result.status === 'ready' ? 'success' : (result.canPatch ? 'info' : 'error'))
            return result
        } catch (err) {
            const text = `启动补丁检查失败: ${err instanceof Error ? err.message : String(err)}`
            setMessage(text, 'error')
            status.value = 'error'
            return null
        } finally {
            isProbing.value = false
        }
    }

    async function ensureBootstrap(gameDir: string): Promise<BootstrapEnsureResult | null> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return null
        }
        isEnsuring.value = true
        progressPercent.value = 0
        progressMessage.value = '正在检查启动补丁...'
        try {
            const result = await window.api.ensureBootstrap(gameDir)
            status.value = result.status
            setMessage(result.message, result.success ? 'success' : 'error')
            return result
        } catch (err) {
            const text = `启动补丁安装失败: ${err instanceof Error ? err.message : String(err)}`
            setMessage(text, 'error')
            status.value = 'error'
            return null
        } finally {
            isEnsuring.value = false
        }
    }

    async function restoreBootstrap(gameDir: string): Promise<boolean> {
        if (!gameDir) {
            setMessage('请先选择游戏目录', 'error')
            return false
        }
        isRestoring.value = true
        try {
            const result = await window.api.restoreBootstrap(gameDir)
            setMessage(result.message, result.success ? 'success' : 'error')
            if (result.success) await probeBootstrap(gameDir)
            return result.success
        } catch (err) {
            setMessage(`恢复失败: ${err instanceof Error ? err.message : String(err)}`, 'error')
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
        probeBootstrap,
        ensureBootstrap,
        restoreBootstrap
    }
}
