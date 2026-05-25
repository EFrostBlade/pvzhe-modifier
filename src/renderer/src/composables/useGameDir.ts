/**
 * 游戏路径状态管理 Composable
 * 职责：读写 localStorage 持久化用户选择的游戏 EXE 路径
 *       gameDir 由 exePath 自动派生（dirname），无需单独存储
 */
import { ref, computed } from 'vue'

const STORAGE_KEY_EXE = 'godot_game_exe'

// 使用模块级变量实现全局单例状态（跨组件共享同一个 ref）
const exePath = ref<string>(localStorage.getItem(STORAGE_KEY_EXE) ?? '')
const isSelecting = ref(false)

/** 从 EXE 路径派生游戏目录（去掉最后一段文件名） */
const gameDir = computed(() => {
    if (!exePath.value) return ''
    return exePath.value.replace(/[/\\][^/\\]+$/, '')
})

/** EXE 文件名（不含路径，用于展示） */
const gameExeName = computed(() => {
    if (!exePath.value) return ''
    return exePath.value.replace(/.*[/\\]/, '')
})

export function useGameDir() {
    /**
     * 调用原生文件选择对话框，选择游戏 EXE
     * 选择成功后自动持久化到 localStorage
     */
    async function selectDir(): Promise<void> {
        if (isSelecting.value) return
        isSelecting.value = true
        try {
            const selected = await window.api.selectGameExe()
            if (selected) {
                exePath.value = selected
                localStorage.setItem(STORAGE_KEY_EXE, selected)
            }
        } catch (err) {
            console.error('[useGameDir] 选择 EXE 失败:', err)
        } finally {
            isSelecting.value = false
        }
    }

    /** 清除已选择的游戏路径 */
    function clearDir(): void {
        exePath.value = ''
        localStorage.removeItem(STORAGE_KEY_EXE)
    }

    return {
        exePath,      // EXE 完整路径（响应式）
        gameDir,      // 游戏目录（从 exePath 自动派生，只读）
        gameExeName,  // EXE 文件名（只用于 UI 展示）
        isSelecting,
        selectDir,
        clearDir
    }
}
