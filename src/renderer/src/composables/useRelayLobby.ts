import { computed, reactive, ref } from 'vue'
import { useWebSocket } from './useWebSocket'

type RelayLevel = 'info' | 'success' | 'warning' | 'error'

export interface RelayMember {
    player_id: string
    name: string
    virtual_peer_id: number | string
    is_host: boolean
}

export interface RelayStatus {
    state: string
    control_connected: boolean
    relay_active: boolean
    room_id: string
    room_name: string
    is_host: boolean
    player_name: string
    player_id: string
    virtual_peer_id: number
    members: RelayMember[]
    game_version: string
    mod_version: string
    relay_api_version: number
    relay_protocol_version: number
    native_match_id: string
    native_host_port: number
    local_proxy_port: number
    control_url: string
    last_error_code: string
    last_error: string
}

export interface RelayRoom {
    room_id: string
    room_name: string
    host_name: string
    player_count: number
    max_players: number
    state: string
    visibility: string
    game_version: string
    mod_version: string
    relay_protocol_version: number
    region: string
    compatible: boolean
    incompatible_reason: string
    created_at_unix_ms: number
}

export interface RelayEventLog {
    id: number
    time: string
    level: RelayLevel
    source: string
    message: string
}

export interface RelayError {
    code: string
    message: string
}

declare const __PVZHE_RELAY_CONTROL_URL__: string

const DEFAULT_CONTROL_URL = typeof __PVZHE_RELAY_CONTROL_URL__ === 'string'
    ? __PVZHE_RELAY_CONTROL_URL__
    : 'wss://relay.example.com/v1/control'
const MAX_EVENT_LOGS = 160

function createDefaultRelayStatus(): RelayStatus {
    return {
        state: 'idle',
        control_connected: false,
        relay_active: false,
        room_id: '',
        room_name: '',
        is_host: false,
        player_name: 'Player',
        player_id: '',
        virtual_peer_id: 0,
        members: [],
        game_version: '',
        mod_version: '',
        relay_api_version: 0,
        relay_protocol_version: 0,
        native_match_id: '',
        native_host_port: 0,
        local_proxy_port: 0,
        control_url: DEFAULT_CONTROL_URL,
        last_error_code: '',
        last_error: ''
    }
}

const relayState = reactive<RelayStatus>(createDefaultRelayStatus())
const rooms = ref<RelayRoom[]>([])
const eventLogs = ref<RelayEventLog[]>([])
const lastError = ref<RelayError | null>(null)
const pendingCommand = ref('')
const roomListLoading = ref(false)

const configForm = reactive({
    relayRegion: 'auto',
    playerName: 'Player',
    autoReconnect: true
})

const createForm = reactive({
    roomName: '',
    visibility: 'public',
    maxPlayers: 4
})

const roomFilter = reactive({
    compatibleOnly: true,
    state: 'waiting',
    search: ''
})

let initialized = false
let nextLogId = 1
let connectAfterConfig = false

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asBool(value: unknown, fallback = false): boolean {
    return typeof value === 'boolean' ? value : fallback
}

function cleanText(value: string): string {
    return value
        .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, ip => isPublicIpv4(ip) ? '***.***.***.***' : ip)
        .replace(/(host_token|client_token|token)\s*[:=]\s*[^\s,;}]+/gi, '$1=***')
        .replace(/payload\s*[:=]\s*[^\s,;}]+/gi, 'payload=***')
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

function nowText(): string {
    return new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

function pushLog(source: string, message: string, level: RelayLevel = 'info'): void {
    eventLogs.value.unshift({
        id: nextLogId++,
        time: nowText(),
        source,
        message: cleanText(message),
        level
    })
    if (eventLogs.value.length > MAX_EVENT_LOGS) {
        eventLogs.value.splice(MAX_EVENT_LOGS)
    }
}

function normalizeMember(value: unknown, index: number): RelayMember {
    if (!isRecord(value)) {
        const id = String(value ?? index + 1)
        return {
            player_id: id,
            name: `玩家 ${index + 1}`,
            virtual_peer_id: id,
            is_host: index === 0
        }
    }

    const virtualPeerId = value.virtual_peer_id
    const fallbackId = String(virtualPeerId ?? value.player_id ?? index + 1)
    return {
        player_id: asString(value.player_id, fallbackId),
        name: asString(value.name, asString(value.player_name, `玩家 ${index + 1}`)),
        virtual_peer_id: typeof virtualPeerId === 'number' || typeof virtualPeerId === 'string' ? virtualPeerId : fallbackId,
        is_host: asBool(value.is_host, asString(value.role).toLowerCase() === 'host' || index === 0)
    }
}

function normalizeRoom(value: unknown): RelayRoom | null {
    if (!isRecord(value)) return null
    return {
        room_id: asString(value.room_id),
        room_name: asString(value.room_name, '未命名房间'),
        host_name: asString(value.host_name, 'Host'),
        player_count: asNumber(value.player_count, 0),
        max_players: asNumber(value.max_players, 4),
        state: asString(value.state, 'waiting'),
        visibility: asString(value.visibility, 'public'),
        game_version: asString(value.game_version),
        mod_version: asString(value.mod_version),
        relay_protocol_version: asNumber(value.relay_protocol_version, 0),
        region: asString(value.region, 'auto'),
        compatible: asBool(value.compatible, true),
        incompatible_reason: asString(value.incompatible_reason),
        created_at_unix_ms: asNumber(value.created_at_unix_ms, 0)
    }
}

function syncConfig(data: Record<string, unknown>): void {
    if (typeof data.relay_region === 'string') configForm.relayRegion = data.relay_region
    if (typeof data.player_name === 'string') configForm.playerName = data.player_name
    if (typeof data.auto_reconnect === 'boolean') configForm.autoReconnect = data.auto_reconnect
}

function clearRoomState(): void {
    relayState.relay_active = false
    relayState.room_id = ''
    relayState.room_name = ''
    relayState.is_host = false
    relayState.members = []
    relayState.native_match_id = ''
    relayState.native_host_port = 0
    relayState.local_proxy_port = 0
}

function updateRelayState(data: unknown): void {
    if (!isRecord(data)) return

    relayState.state = asString(data.state, relayState.state)
    relayState.control_connected = asBool(data.control_connected, relayState.control_connected)
    relayState.relay_active = asBool(data.relay_active, relayState.relay_active)
    relayState.room_id = asString(data.room_id, relayState.room_id)
    relayState.room_name = asString(data.room_name, relayState.room_name)
    relayState.is_host = asBool(data.is_host, relayState.is_host)
    relayState.player_name = asString(data.player_name, relayState.player_name)
    relayState.player_id = asString(data.player_id, relayState.player_id)
    relayState.virtual_peer_id = asNumber(data.virtual_peer_id, relayState.virtual_peer_id)
    relayState.game_version = asString(data.game_version, relayState.game_version)
    relayState.mod_version = asString(data.mod_version, relayState.mod_version)
    relayState.relay_api_version = asNumber(data.relay_api_version, relayState.relay_api_version)
    relayState.relay_protocol_version = asNumber(data.relay_protocol_version, relayState.relay_protocol_version)
    relayState.native_match_id = asString(data.native_match_id, relayState.native_match_id)
    relayState.native_host_port = asNumber(data.native_host_port, relayState.native_host_port)
    relayState.local_proxy_port = asNumber(data.local_proxy_port, relayState.local_proxy_port)
    relayState.control_url = asString(data.control_url, relayState.control_url)
    relayState.last_error_code = asString(data.last_error_code, relayState.last_error_code)
    relayState.last_error = asString(data.last_error, relayState.last_error)

    if (Array.isArray(data.members)) {
        relayState.members = data.members.map((member, index) => normalizeMember(member, index))
    }

    syncConfig(data)

    if (typeof data.state === 'string') {
        if (data.state === 'idle') {
            relayState.control_connected = asBool(data.control_connected, false)
            clearRoomState()
        } else if (data.state === 'control_connected') {
            relayState.control_connected = asBool(data.control_connected, true)
            clearRoomState()
        } else if (['creating_room', 'hosting', 'joining', 'in_room', 'leaving'].includes(data.state)) {
            relayState.control_connected = asBool(data.control_connected, true)
        } else if (data.state === 'control_connecting') {
            relayState.control_connected = asBool(data.control_connected, false)
        }
    }

    if (!relayState.last_error_code && !relayState.last_error) {
        lastError.value = null
    }
}

function setRelayError(code: string, message: string): void {
    const safeCode = code || 'backend_error'
    const safeMessage = cleanText(message || '联机系统返回错误')
    lastError.value = { code: safeCode, message: safeMessage }
    relayState.last_error_code = safeCode
    relayState.last_error = safeMessage
}

function describeRoomEvent(data: Record<string, unknown>): string {
    const eventName = asString(data.event, 'room_event')
    const player = isRecord(data.player) ? data.player : null
    const playerName = player ? asString(player.name, asString(player.player_id, '玩家')) : '玩家'

    switch (eventName) {
        case 'player_joined': return `${playerName} 加入房间`
        case 'player_left': return `${playerName} 离开房间`
        case 'host_udp_ready': return '房主 UDP relay 已就绪'
        case 'client_udp_ready': return '客户端 UDP relay 已就绪'
        case 'room_closed': return '房间已关闭'
        case 'room_state_changed': return `房间状态变为 ${asString(data.state, '未知')}`
        case 'relay_warning': return asString(data.message, 'relay 返回警告')
        default: return `房间事件：${eventName}`
    }
}

function describeNativeEvent(data: Record<string, unknown>): string {
    const type = asString(data.type, 'native_event')
    const peerId = asString(data.peer_id, '')

    switch (type) {
        case 'match_created': return '原生联机房间已创建'
        case 'match_joined': return '已加入原生联机房间'
        case 'match_left': return '已离开原生联机房间'
        case 'peer_joined': return `玩家 ${peerId || '未知'} 加入原生联机`
        case 'peer_left': return `玩家 ${peerId || '未知'} 离开原生联机`
        case 'ping_updated': return '原生联机延迟已更新'
        default: return `原生联机事件：${type}`
    }
}

export function useRelayLobby() {
    const {
        status: wsStatus,
        statusColor,
        statusText,
        isConnected,
        canSend,
        connect,
        disconnect,
        sendJSON,
        onMessage
    } = useWebSocket()

    const isTransitioning = computed(() => ['control_connecting', 'creating_room', 'joining', 'leaving'].includes(relayState.state))
    const hasRoom = computed(() => relayState.room_id.length > 0 || relayState.state === 'hosting' || relayState.state === 'in_room')
    const canUseRelay = computed(() => isConnected.value && canSend.value)
    const canSaveConfig = computed(() => canUseRelay.value && !isTransitioning.value)
    const canConnectBackend = computed(() => canUseRelay.value && relayState.state === 'idle' && !isTransitioning.value)
    const canRefreshRooms = computed(() => canUseRelay.value && relayState.control_connected && !hasRoom.value && !isTransitioning.value)
    const canCreateRoom = computed(() => canUseRelay.value && relayState.control_connected && !hasRoom.value && !isTransitioning.value)
    const canJoinRooms = computed(() => canUseRelay.value && relayState.control_connected && !hasRoom.value && !isTransitioning.value)
    const canLeaveRoom = computed(() => canUseRelay.value && (hasRoom.value || relayState.state === 'relay_error'))
    const canDisconnectBackend = computed(() => canUseRelay.value && relayState.state !== 'idle')

    function sendRelayCommand(cmd: string, payload: Record<string, unknown> = {}): boolean {
        if (!canSend.value) {
            pushLog('本机', '请启动游戏并确认 WsCheat mod 已加载', 'warning')
            return false
        }

        pendingCommand.value = cmd
        const sent = sendJSON({ cmd, ...payload })
        if (!sent) {
            pendingCommand.value = ''
        }
        return sent
    }

    function refreshStatus(): boolean {
        return sendRelayCommand('relay_status')
    }

    function saveConfig(): boolean {
        return sendRelayCommand('relay_config', {
            control_url: DEFAULT_CONTROL_URL,
            relay_region: configForm.relayRegion.trim() || 'auto',
            player_name: configForm.playerName.trim() || 'Player',
            auto_reconnect: configForm.autoReconnect
        })
    }

    function connectBackend(): boolean {
        connectAfterConfig = true
        const sent = saveConfig()
        if (!sent) connectAfterConfig = false
        return sent
    }

    function disconnectBackend(): boolean {
        return sendRelayCommand('relay_disconnect')
    }

    function refreshRooms(): boolean {
        roomListLoading.value = true
        const sent = sendRelayCommand('relay_list_rooms', {
            filter: {
                compatible_only: roomFilter.compatibleOnly,
                state: roomFilter.state,
                search: roomFilter.search.trim()
            }
        })
        if (!sent) roomListLoading.value = false
        return sent
    }

    function createRoom(): boolean {
        const maxPlayers = Math.min(4, Math.max(1, Number(createForm.maxPlayers) || 4))
        createForm.maxPlayers = maxPlayers
        return sendRelayCommand('relay_create_room', {
            room_name: createForm.roomName.trim() || `${configForm.playerName || 'Player'}的房间`,
            visibility: createForm.visibility || 'public',
            max_players: maxPlayers
        })
    }

    function joinRoom(roomId: string): boolean {
        if (!roomId) return false
        return sendRelayCommand('relay_join_room', { room_id: roomId })
    }

    function leaveRoom(): boolean {
        return sendRelayCommand('relay_leave_room')
    }

    function clearEventLogs(): void {
        eventLogs.value = []
    }

    function ensureLocalConnection(): void {
        if (!isConnected.value && wsStatus.value !== 'connecting') {
            connect()
        }
    }

    if (!initialized) {
        initialized = true

        onMessage((data: unknown) => {
            if (!isRecord(data)) return

            const eventName = asString(data.event)
            if (eventName) {
                const eventData = isRecord(data.data) ? data.data : {}

                if (eventName === 'connected') {
                    pushLog('本机', 'WsCheat 已连接，正在同步 relay 状态', 'success')
                    if (isRecord(eventData.relay)) updateRelayState(eventData.relay)
                    sendJSON({ cmd: 'relay_status' })
                    return
                }

                if (eventName === 'relay_status') {
                    updateRelayState(eventData)
                    pushLog('状态', `relay 状态：${relayState.state}`, 'info')
                    return
                }

                if (eventName === 'relay_room_list') {
                    const list = Array.isArray(eventData.rooms) ? eventData.rooms : []
                    rooms.value = list.map(normalizeRoom).filter((room): room is RelayRoom => room !== null)
                    roomListLoading.value = false
                    pushLog('大厅', `已刷新房间列表，共 ${rooms.value.length} 个房间`, 'success')
                    return
                }

                if (eventName === 'relay_room_event') {
                    pushLog('房间', describeRoomEvent(eventData), 'info')
                    sendJSON({ cmd: 'relay_status' })
                    return
                }

                if (eventName === 'multiplayer_peer_event') {
                    pushLog('原生联机', describeNativeEvent(eventData), 'info')
                    return
                }

                if (eventName === 'relay_error') {
                    const code = asString(eventData.code, 'backend_error')
                    const message = asString(eventData.message, '联机系统返回错误')
                    setRelayError(code, message)
                    relayState.state = asString(eventData.state, 'relay_error')
                    pushLog('错误', `${code}：${message}`, 'error')
                }

                return
            }

            const cmd = asString(data.cmd)
            const status = asString(data.status)
            if (!cmd.startsWith('relay_') || (status !== 'ok' && status !== 'error')) return

            pendingCommand.value = ''
            if (cmd !== 'relay_list_rooms' || status === 'error') {
                roomListLoading.value = false
            }

            const message = asString(data.message)
            const payload = isRecord(data.data) ? data.data : null

            if (status === 'error') {
                if (cmd === 'relay_config') connectAfterConfig = false
                const code = asString(data.code, 'backend_error')
                setRelayError(code, message)
                pushLog('错误', `${code}：${message || '命令执行失败'}`, 'error')
                return
            }

            if (payload) {
                if (cmd === 'relay_status' || cmd === 'relay_connect' || cmd === 'relay_create_room' || cmd === 'relay_join_room' || cmd === 'relay_leave_room' || cmd === 'relay_disconnect') {
                    updateRelayState(payload)
                }
                if (cmd === 'relay_config') {
                    syncConfig(payload)
                }
            }

            if (cmd === 'relay_config') {
                pushLog('配置', message || '联机配置已更新', 'success')
                if (connectAfterConfig) {
                    connectAfterConfig = false
                    sendRelayCommand('relay_connect')
                }
            } else if (cmd !== 'relay_status') {
                pushLog('命令', message || `${cmd} 已受理`, 'success')
            }
        })
    }

    return {
        wsStatus,
        statusColor,
        statusText,
        isConnected,
        relayState,
        configForm,
        createForm,
        roomFilter,
        rooms,
        eventLogs,
        lastError,
        pendingCommand,
        roomListLoading,
        isTransitioning,
        hasRoom,
        canUseRelay,
        canSaveConfig,
        canConnectBackend,
        canRefreshRooms,
        canCreateRoom,
        canJoinRooms,
        canLeaveRoom,
        canDisconnectBackend,
        connectLocal: connect,
        disconnectLocal: disconnect,
        ensureLocalConnection,
        refreshStatus,
        saveConfig,
        connectBackend,
        disconnectBackend,
        refreshRooms,
        createRoom,
        joinRoom,
        leaveRoom,
        clearEventLogs
    }
}
