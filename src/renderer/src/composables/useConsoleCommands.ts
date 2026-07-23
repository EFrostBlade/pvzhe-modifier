import { ref } from 'vue'
import { useWebSocket } from './useWebSocket'

export type ConsoleArgType = 'string' | 'int' | 'float' | 'bool' | string
export type ConsoleDanger = 'safe' | 'notice' | 'danger' | 'critical'
export type ConsoleCategory = 'resource' | 'battle' | 'debug' | 'system' | 'other' | string
export type ConsoleOutputLevel = 'success' | 'error' | 'warning' | 'info' | 'muted' | 'normal'
export type ConsoleDebugEffectStatus = 'runtime' | 'refresh' | 'new_session' | 'partial' | 'invalid' | string

export interface ConsoleArgInfo {
    name: string
    type: ConsoleArgType
    required: boolean
    default: unknown
    description: string
}

export interface ConsoleCommandInfo {
    name: string
    description: string
    usage: string
    args: ConsoleArgInfo[]
    danger: ConsoleDanger
    category: ConsoleCategory
}

export interface ConsoleDebugOption {
    key: string
    label: string
    var: string
    enabled: boolean
    requires_debug?: boolean
    effective?: boolean
    effect_status?: ConsoleDebugEffectStatus
    note?: string
}

export interface ConsoleOutputEntry {
    id: number
    time: string
    level: ConsoleOutputLevel
    text: string
    raw?: string
}

/**
 * The 0.23/0.24 compatibility path reports low/medium/high while newer
 * proxy responses use safe/notice/danger/critical. Normalize both forms at
 * the boundary so dangerous commands cannot bypass the hold confirmation.
 */
export function normalizeConsoleDanger(value: unknown): ConsoleDanger {
    switch (String(value ?? '').trim().toLowerCase()) {
        case 'safe':
        case 'low':
            return 'safe'
        case 'notice':
            return 'notice'
        case 'danger':
        case 'medium':
            return 'danger'
        case 'critical':
        case 'high':
            return 'critical'
        default:
            return 'critical'
    }
}

const commands = ref<ConsoleCommandInfo[]>([])
const debugOptions = ref<ConsoleDebugOption[]>([])
const debugMasterEnabled = ref(false)
const outputs = ref<ConsoleOutputEntry[]>([])
const lastConsoleMessage = ref('')
const lastConsoleMessageType = ref<'ok' | 'error' | ''>('')

let initialized = false
let nextOutputId = 1
let lastOutputText = ''
let lastOutputAt = 0

function appendOutput(level: ConsoleOutputLevel, text: string, raw?: string): void {
    const trimmed = text.trim()
    if (!trimmed) return

    const now = Date.now()
    if (lastOutputText === trimmed && now - lastOutputAt < 800) return
    lastOutputText = trimmed
    lastOutputAt = now

    outputs.value.push({
        id: nextOutputId++,
        time: new Date().toLocaleTimeString('zh-CN'),
        level,
        text: trimmed,
        raw,
    })
    if (outputs.value.length > 300) {
        outputs.value.splice(0, outputs.value.length - 300)
    }
}

function outputLevelFromStatus(status: unknown): ConsoleOutputLevel {
    return status === 'error' ? 'error' : 'muted'
}

function updateMeta(meta: unknown): void {
    const payload = meta as Record<string, unknown> | undefined
    if (typeof payload?.debug_enabled === 'boolean') debugMasterEnabled.value = payload.debug_enabled
    const options = payload?.debug_options
    if (Array.isArray(options)) debugOptions.value = options as ConsoleDebugOption[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeConsoleCommand(command: Record<string, unknown>): ConsoleCommandInfo | null {
    const name = String(command.name ?? '').trim()
    if (!name) return null
    return {
        name,
        description: String(command.description ?? ''),
        usage: String(command.usage ?? `/${name}`),
        args: (Array.isArray(command.args) ? command.args : []) as ConsoleArgInfo[],
        danger: normalizeConsoleDanger(command.danger),
        category: String(command.category ?? 'other'),
    }
}

function extractCommandList(payload: unknown): ConsoleCommandInfo[] {
    let rawCommands: unknown[]
    if (Array.isArray(payload)) rawCommands = payload
    else {
        if (!isRecord(payload)) return []
        const nested = ['commands', 'data', 'items', 'list']
            .map(key => payload[key])
            .find(value => Array.isArray(value))
        rawCommands = Array.isArray(nested) ? nested : []
    }

    return rawCommands
        .filter(isRecord)
        .map(normalizeConsoleCommand)
        .filter((command): command is ConsoleCommandInfo => command !== null)
}

function extractOutputLines(msg: Record<string, unknown>): unknown[] {
    if (Array.isArray(msg.output)) return msg.output
    if (isRecord(msg.data) && Array.isArray(msg.data.output)) return msg.data.output
    if (isRecord(msg.data) && Array.isArray(msg.data.outputs)) return msg.data.outputs
    return []
}

export function useConsoleCommands() {
    const { sendJSON, onMessage } = useWebSocket()

    if (!initialized) {
        initialized = true
        onMessage((data: unknown) => {
            const msg = data as Record<string, unknown>

            if (msg.event === 'console_cleared') {
                outputs.value = []
                return
            }

            if (msg.event === 'console_output') {
                const payload = (msg.data ?? {}) as Record<string, unknown>
                appendOutput(
                    (payload.level as ConsoleOutputLevel) || 'normal',
                    String(payload.text ?? ''),
                    payload.raw === undefined ? undefined : String(payload.raw),
                )
                return
            }

            if (msg.cmd === 'console_list_commands' && msg.status === 'ok') {
                commands.value = extractCommandList(msg.data)
                updateMeta(msg.meta ?? msg.data)
                lastConsoleMessage.value = String(msg.message ?? '')
                lastConsoleMessageType.value = 'ok'
                return
            }

            if (msg.cmd === 'console_execute' && (msg.status === 'ok' || msg.status === 'error')) {
                updateMeta(msg.meta ?? msg.data)
                const level = outputLevelFromStatus(msg.status)
                const output = extractOutputLines(msg)
                if (output.length > 0) {
                    for (const line of output) appendOutput(level, String(line))
                } else if (msg.message) {
                    appendOutput(level, String(msg.message))
                }
                lastConsoleMessage.value = String(msg.message ?? '')
                lastConsoleMessageType.value = msg.status as 'ok' | 'error'
            }
        })
    }

    function refreshCommands(): boolean {
        return sendJSON({ cmd: 'console_list_commands' })
    }

    function executeConsoleInput(input: string): boolean {
        return sendJSON({ cmd: 'console_execute', input })
    }

    function executeConsoleCommand(name: string, args: unknown[]): boolean {
        return sendJSON({ cmd: 'console_execute', name, args })
    }

    function clearOutputs(): void {
        outputs.value = []
    }

    return {
        commands,
        debugOptions,
        debugMasterEnabled,
        outputs,
        lastConsoleMessage,
        lastConsoleMessageType,
        refreshCommands,
        executeConsoleInput,
        executeConsoleCommand,
        clearOutputs,
    }
}
