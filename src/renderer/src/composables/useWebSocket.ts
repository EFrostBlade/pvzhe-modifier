/**
 * WebSocket 中控台连接管理 Composable
 * 职责：封装连接/断开/发消息/自动重连逻辑，暴露响应式状态供组件使用
 */
import { ref, computed } from 'vue'
import { boundWsLogLine, formatIncomingWsLog } from './wsLogFormatter'

/** WebSocket 服务地址（游戏内置） */
const DEFAULT_WS_URL = 'ws://127.0.0.1:19826'
const WS_URL_STORAGE_KEY = 'pvzhe.wsUrl'
const WS_LOGS_STORAGE_KEY = 'pvzhe.wsLogs'
const MAX_LOG_LINES = 200
/** 重连间隔（毫秒） */
const RECONNECT_INTERVAL = 3000
/** 最大自动重连次数 */
const MAX_RETRY_COUNT = 5

// ─── 连接状态枚举 ─────────────────────────────────────────────────────────────
export type WsStatus = 'idle' | 'connecting' | 'open' | 'closing' | 'closed' | 'failed'

// ─── 模块级状态（全局单例） ───────────────────────────────────────────────────
const ws = ref<WebSocket | null>(null)
const status = ref<WsStatus>('idle')
const logs = ref<string[]>(loadSharedLogs())
const retryCount = ref(0)
const targetUrl = ref(loadTargetUrl())

/** 用户是否主动点击了断开（主动断开后不触发自动重连） */
let manualClose = false
/** 重连定时器 ID */
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
/** 当前连接尝试序号，用于忽略被取消的旧 socket 回调 */
let connectionSeq = 0

/** 外部消息订阅回调（用于 useGameState 等模块接收结构化消息） */
type MessageHandler = (data: unknown) => void
const messageHandlers = new Set<MessageHandler>()

// ─── 派生状态 ─────────────────────────────────────────────────────────────────
const isConnected = computed(() => status.value === 'open')
const canSend = computed(() => status.value === 'open')

/** 指示灯颜色：用于 TailwindCSS 的 bg-* 类 */
const statusColor = computed(() => {
    switch (status.value) {
        case 'open': return 'bg-green-500'
        case 'connecting': return 'bg-yellow-400'
        case 'closing': return 'bg-yellow-400'
        case 'closed': return 'bg-red-500'
        case 'failed': return 'bg-red-700'
        default: return 'bg-gray-500'
    }
})

/** 状态文字描述 */
const statusText = computed(() => {
    switch (status.value) {
        case 'idle': return '未连接'
        case 'connecting': return `连接中…${retryCount.value > 0 ? `（第 ${retryCount.value} 次重连）` : ''}`
        case 'open': return '已连接'
        case 'closing': return '断开中…'
        case 'closed': return retryCount.value > 0 ? `已断开，${(RECONNECT_INTERVAL / 1000).toFixed(0)}s 后重连` : '已断开'
        case 'failed': return `重连失败（已重试 ${MAX_RETRY_COUNT} 次）`
        default: return ''
    }
})

// ─── 内部：记录日志（限制最大行数，避免内存膨胀） ───────────────────────────────
function sanitizeLogText(text: string): string {
    return text
        .replace(/("control_url"\s*:\s*")[^"]*(")/gi, '$1***$2')
        .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, value => isPublicIpv4(value) ? '***.***.***.***' : value)
}

function isPublicIpv4(value: string): boolean {
    const parts = value.split('.').map(part => Number(part))
    if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false

    const [first, second] = parts
    if (first === 0 || first === 10 || first === 127 || first >= 224) return false
    if (first === 169 && second === 254) return false
    if (first === 172 && second >= 16 && second <= 31) return false
    if (first === 192 && second === 168) return false
    return true
}

function appendLog(line: string): void {
    const time = new Date().toLocaleTimeString('zh-CN')
    logs.value.push(boundWsLogLine(`[${time}] ${sanitizeLogText(line)}`))
    // 超出最大行数时移除最旧的记录
    if (logs.value.length > MAX_LOG_LINES) {
        logs.value.splice(0, logs.value.length - MAX_LOG_LINES)
    }
    persistSharedLogs()
}

function loadSharedLogs(): string[] {
    try {
        const parsed = JSON.parse(window.localStorage.getItem(WS_LOGS_STORAGE_KEY) || '[]')
        return Array.isArray(parsed)
            ? parsed.map(value => boundWsLogLine(String(value))).slice(-MAX_LOG_LINES)
            : []
    } catch {
        return []
    }
}

function persistSharedLogs(): void {
    try {
        window.localStorage.setItem(WS_LOGS_STORAGE_KEY, JSON.stringify(logs.value.slice(-MAX_LOG_LINES)))
    } catch { /* ignore storage failures */ }
}

// Rewrite legacy oversized entries once after loading so both WebViews share the compact form.
persistSharedLogs()

if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
        if (event.key === WS_LOGS_STORAGE_KEY) logs.value = loadSharedLogs()
    })
}

function loadTargetUrl(): string {
    try {
        const stored = window.localStorage.getItem(WS_URL_STORAGE_KEY)
        const normalized = stored ? normalizeWsUrl(stored) : DEFAULT_WS_URL
        if (stored !== normalized) window.localStorage.setItem(WS_URL_STORAGE_KEY, normalized)
        return normalized
    } catch {
        try { window.localStorage.setItem(WS_URL_STORAGE_KEY, DEFAULT_WS_URL) } catch { /* ignore */ }
        return DEFAULT_WS_URL
    }
}

function normalizeWsUrl(raw: string): string {
    let value = raw.trim()
    if (!value) return DEFAULT_WS_URL
    if (!/^[a-z][a-z\d+\-.]*:\/\//i.test(value)) value = `ws://${value}`

    const parsed = new URL(value)
    if (parsed.protocol !== 'ws:') throw new Error('仅支持本机 ws:// 连接')
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        throw new Error('只允许连接 127.0.0.1')
    }
    if (parsed.port && parsed.port !== '19826') throw new Error('只允许使用 19826 端口')
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
        throw new Error('本机 WS 地址不允许认证信息或查询参数')
    }
    if (parsed.pathname !== '/' && parsed.pathname !== '') throw new Error('本机 WS 地址不允许自定义路径')
    return DEFAULT_WS_URL
}

// ─── 内部：清除重连定时器 ─────────────────────────────────────────────────────
function clearReconnectTimer(): void {
    if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
    }
}

// ─── 内部：创建 WebSocket 连接 ────────────────────────────────────────────────
function createConnection(): void {
    // 防止重复创建
    if (ws.value && ws.value.readyState <= WebSocket.OPEN) return

    const seq = ++connectionSeq
    status.value = 'connecting'
    appendLog(`正在连接 ${targetUrl.value}…`)

    let socket: WebSocket
    try {
        socket = new WebSocket(targetUrl.value)
    } catch (err) {
        appendLog(`创建连接失败: ${err instanceof Error ? err.message : String(err)}`)
        scheduleReconnect()
        return
    }

    ws.value = socket

    socket.onopen = () => {
        if (seq !== connectionSeq || ws.value !== socket) return
        status.value = 'open'
        retryCount.value = 0
        clearReconnectTimer()
        appendLog('连接成功 ✓')
    }

    socket.onmessage = async (event: MessageEvent) => {
        if (seq !== connectionSeq || ws.value !== socket) return
        const raw = await normalizeMessageData(event.data)
        // 尝试解析 JSON 并通知所有外部订阅者
        try {
            const parsed = JSON.parse(raw) as Record<string, unknown>
            const logLine = formatIncomingWsLog(raw, parsed)
            if (logLine) appendLog(logLine)
            messageHandlers.forEach(fn => fn(parsed))
        } catch {
            // 非 JSON 消息，直接记录
            appendLog(`← ${raw}`)
        }
    }

    socket.onerror = () => {
        if (seq !== connectionSeq || ws.value !== socket) return
        // onerror 后通常会紧接 onclose，逻辑在 onclose 中处理
        appendLog(`连接出错（目标: ${targetUrl.value}）`)
    }

    socket.onclose = (event: CloseEvent) => {
        if (seq !== connectionSeq || ws.value !== socket) return
        ws.value = null
        if (manualClose) {
            // 用户主动关闭，不重连
            status.value = 'idle'
            appendLog('已主动断开连接')
            return
        }
        status.value = 'closed'
        appendLog(`连接断开（code: ${event.code}）`)
        scheduleReconnect()
    }
}

async function normalizeMessageData(data: unknown): Promise<string> {
    if (typeof data === 'string') return data
    if (data instanceof Blob) return await data.text()
    if (data instanceof ArrayBuffer) return new TextDecoder().decode(data)
    if (ArrayBuffer.isView(data)) {
        return new TextDecoder().decode(data as ArrayBufferView)
    }
    return String(data)
}

// ─── 内部：安排重连 ───────────────────────────────────────────────────────────
function scheduleReconnect(): void {
    if (retryCount.value >= MAX_RETRY_COUNT) {
        status.value = 'failed'
        appendLog(`已达最大重连次数（${MAX_RETRY_COUNT}），停止重连`)
        return
    }
    retryCount.value++
    appendLog(`${RECONNECT_INTERVAL / 1000}s 后进行第 ${retryCount.value} 次重连…`)
    reconnectTimer = setTimeout(() => {
        createConnection()
    }, RECONNECT_INTERVAL)
}

// ─────────────────────────────────────────────────────────────────────────────
// 公开 API
// ─────────────────────────────────────────────────────────────────────────────
export function useWebSocket() {
    function setTargetUrl(raw: string): boolean {
        let normalized: string
        try {
            normalized = normalizeWsUrl(raw)
        } catch (err) {
            appendLog(`WS 地址无效: ${err instanceof Error ? err.message : String(err)}`)
            return false
        }

        if (normalized !== targetUrl.value) {
            targetUrl.value = normalized
            try {
                window.localStorage.setItem(WS_URL_STORAGE_KEY, normalized)
            } catch { /* ignore storage failures */ }
            appendLog(`WS 地址已固定为 ${normalized}`)
            if (ws.value && ws.value.readyState <= WebSocket.OPEN) {
                appendLog('WS 地址已修改，请断开后重新连接')
            }
        }
        return true
    }

    function resetTargetUrl(): void {
        setTargetUrl(DEFAULT_WS_URL)
    }

    /** 主动发起连接（重置重连计数） */
    function connect(): void {
        manualClose = false
        retryCount.value = 0
        clearReconnectTimer()
        createConnection()
    }

    /** 主动断开连接 */
    function disconnect(): void {
        manualClose = true
        clearReconnectTimer()
        retryCount.value = 0
        connectionSeq++

        const socket = ws.value
        ws.value = null
        if (socket) {
            const wasConnecting = status.value === 'connecting'
            socket.onopen = null
            socket.onmessage = null
            socket.onerror = null
            socket.onclose = null
            try {
                if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
                    socket.close()
                }
            } catch { /* ignore abort failures */ }
            status.value = 'idle'
            appendLog(wasConnecting ? '已取消连接' : '已主动断开连接')
            return
        }
        status.value = 'idle'
    }

    /**
     * 通过 WebSocket 发送指令
     * @param msg 消息文本
     * @returns 是否发送成功
     */
    function sendMessage(msg: string): boolean {
        const trimmed = msg.trim()
        if (!trimmed) return false
        if (!ws.value || ws.value.readyState !== WebSocket.OPEN) {
            appendLog('✗ 发送失败：连接未建立')
            return false
        }
        ws.value.send(trimmed)
        appendLog(`→ ${trimmed}`)
        return true
    }

    /**
     * 发送 JSON 命令（自动序列化并记录日志）
     * @returns 是否发送成功
     */
    function sendJSON(obj: Record<string, unknown>): boolean {
        const text = JSON.stringify(obj)
        if (!ws.value || ws.value.readyState !== WebSocket.OPEN) {
            appendLog('✗ 发送失败：连接未建立')
            return false
        }
        ws.value.send(text)
        // 过滤 get_status 心跳，不写入日志
        if (obj.cmd !== 'get_status') {
            appendLog(`→ ${text}`)
        }
        return true
    }

    /**
     * 注册外部消息处理器（接收解析后的 JSON 对象）
     * @returns 取消注册的清理函数
     */
    function onMessage(handler: MessageHandler): () => void {
        messageHandlers.add(handler)
        return () => { messageHandlers.delete(handler) }
    }

    /** 清空日志 */
    function clearLogs(): void {
        logs.value = []
        persistSharedLogs()
    }

    return {
        // 状态
        status,
        statusColor,
        statusText,
        isConnected,
        canSend,
        retryCount,
        logs,
        targetUrl,
        defaultTargetUrl: DEFAULT_WS_URL,
        // 方法
        setTargetUrl,
        resetTargetUrl,
        connect,
        disconnect,
        sendMessage,
        sendJSON,
        onMessage,
        clearLogs
    }
}
