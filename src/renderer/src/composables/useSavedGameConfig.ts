import { computed, ref } from 'vue'
import { persistRef } from './usePersist'
import { useWebSocket } from './useWebSocket'

export interface SavedGameConfigCommand {
    id: string
    label: string
    command: Record<string, unknown>
    updatedAt: number
}

const savedCommands = persistRef<SavedGameConfigCommand[]>('savedGameConfig.commands', [])
const autoApplySavedConfig = persistRef('savedGameConfig.autoApply', true)
const savedConfigMessage = ref('')
const savedConfigMessageType = ref<'ok' | 'error' | ''>('')
let clearMessageTimer: ReturnType<typeof setTimeout> | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

function setSavedConfigMessage(text: string, type: 'ok' | 'error'): void {
    savedConfigMessage.value = text
    savedConfigMessageType.value = type
    if (clearMessageTimer) clearTimeout(clearMessageTimer)
    clearMessageTimer = setTimeout(() => {
        savedConfigMessage.value = ''
        savedConfigMessageType.value = ''
    }, type === 'ok' ? 2500 : 6000)
}

function mergeCommand(existing: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
    if (existing.cmd === incoming.cmd && isRecord(existing.props) && isRecord(incoming.props)) {
        return { ...incoming, props: { ...existing.props, ...incoming.props } }
    }
    return incoming
}

export function useSavedGameConfig() {
    const { isConnected, sendJSON } = useWebSocket()
    const savedConfigCount = computed(() => savedCommands.value.length)

    function saveGameConfigCommand(entry: Omit<SavedGameConfigCommand, 'updatedAt'>): void {
        const index = savedCommands.value.findIndex(item => item.id === entry.id)
        if (index >= 0) {
            const previous = savedCommands.value[index]
            savedCommands.value[index] = {
                ...entry,
                command: mergeCommand(previous.command, entry.command),
                updatedAt: Date.now(),
            }
        } else {
            savedCommands.value.push({ ...entry, updatedAt: Date.now() })
        }
        setSavedConfigMessage(`已保存配置：${entry.label}`, 'ok')
    }

    function removeSavedGameConfigCommands(predicate: (entry: SavedGameConfigCommand) => boolean): void {
        const before = savedCommands.value.length
        savedCommands.value = savedCommands.value.filter(entry => !predicate(entry))
        const removed = before - savedCommands.value.length
        if (removed > 0) setSavedConfigMessage(`已移除 ${removed} 条保存配置`, 'ok')
    }

    function clearSavedGameConfig(): void {
        savedCommands.value = []
        setSavedConfigMessage('已清空保存配置', 'ok')
    }

    function applySavedGameConfig(): number {
        if (!savedCommands.value.length) {
            setSavedConfigMessage('没有已保存的配置', 'error')
            return 0
        }
        if (!isConnected.value) {
            setSavedConfigMessage('游戏未连接，无法应用保存配置', 'error')
            return 0
        }
        let applied = 0
        for (const entry of savedCommands.value) {
            if (sendJSON(entry.command)) applied += 1
        }
        setSavedConfigMessage(`已应用 ${applied} 条保存配置`, applied > 0 ? 'ok' : 'error')
        return applied
    }

    return {
        savedCommands,
        savedConfigCount,
        autoApplySavedConfig,
        savedConfigMessage,
        savedConfigMessageType,
        saveGameConfigCommand,
        removeSavedGameConfigCommands,
        clearSavedGameConfig,
        applySavedGameConfig,
    }
}