<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRelayLobby, type RelayEventLog, type RelayMember, type RelayRoom } from '../composables/useRelayLobby'

const {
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
  canSaveConfig,
  canConnectBackend,
  canRefreshRooms,
  canCreateRoom,
  canJoinRooms,
  canLeaveRoom,
  canDisconnectBackend,
  connectLocal,
  disconnectLocal,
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
} = useRelayLobby()

const relayStateLabels: Record<string, string> = {
  idle: '未连接后端',
  control_connecting: '正在连接后端',
  control_connected: '后端已连接',
  creating_room: '正在创建房间',
  hosting: '房主等待中',
  joining: '正在加入房间',
  in_room: '已在房间',
  leaving: '正在离开房间',
  relay_error: '联机系统错误'
}

const roomStateLabels: Record<string, string> = {
  waiting: '等待中',
  playing: '游戏中',
  closed: '已关闭'
}

const errorCodeLabels: Record<string, string> = {
  invalid_json: '后端消息格式异常',
  invalid_request: '请求参数错误',
  not_registered: '后端会话未注册，请重连',
  already_registered: '重复注册，可刷新状态',
  already_in_room: '当前已在房间中',
  room_not_found: '房间不存在或已关闭',
  room_full: '房间已满',
  version_mismatch: '房间版本不兼容',
  rate_limited: '操作过快，请稍后再试',
  host_not_ready: '房主 relay 尚未就绪',
  invalid_token: 'relay token 无效，请重新加入',
  invalid_endpoint: 'relay endpoint 异常，请重置连接',
  packet_too_large: 'relay 数据包过大',
  protocol_error: 'relay 协议不匹配',
  internal_error: '后端内部错误',
  invalid_config: '控制面 URL 或配置无效',
  control_not_connected: '尚未连接后端控制面',
  control_connect_failed: '无法连接后端控制面',
  control_disconnected: '后端控制面已断开',
  backend_error: '后端返回错误',
  native_create_failed: '游戏原生建房失败',
  native_join_failed: '游戏原生加房失败',
  native_join_timeout: '等待原生 match_joined 超时',
  relay_tunnel_failed: 'UDP relay 或本地代理启动失败',
  relay_timeout: 'UDP relay 超时',
  relay_closed: '后端 relay 主动关闭当前会话',
  host_disconnected: '房主断开',
  not_in_room: '当前不在房间中'
}

onMounted(() => {
  ensureLocalConnection()
  if (isConnected.value) refreshStatus()
})

const stateLabel = computed(() => relayStateLabels[relayState.state] ?? (relayState.state || '未知'))
const roleLabel = computed(() => relayState.is_host ? 'Host' : hasRoom.value ? 'Client' : '未进房')
const localHint = computed(() => isConnected.value ? '本机 WsCheat 已连接' : '请启动游戏并确认 WsCheat mod 已加载')
const roomTip = computed(() => {
  if (relayState.state === 'hosting') return '房间已创建。请回到游戏内选择关卡；其他玩家加入后会随房主进入战斗。'
  if (relayState.state === 'in_room' && !relayState.is_host) return '已加入房间。请等待房主在游戏内选择关卡。'
  if (relayState.state === 'relay_error') return '联机系统进入错误态，可先离开房间或直接断开后端。'
  return ''
})

function roomStateLabel(value: string): string {
  return roomStateLabels[value] ?? (value || '未知')
}

function errorCodeLabel(code: string): string {
  return errorCodeLabels[code] ?? code
}

function boolText(value: boolean): string {
  return value ? '是' : '否'
}

function formatVersion(room: RelayRoom): string {
  const game = room.game_version || '-'
  const mod = room.mod_version || '-'
  const protocol = room.relay_protocol_version || '-'
  return `${game} / ${mod} / P${protocol}`
}

function formatTime(ms: number): string {
  if (!ms) return '-'
  return new Date(ms).toLocaleTimeString('zh-CN', { hour12: false })
}

function memberName(member: RelayMember, index: number): string {
  return member.name || member.player_id || `玩家 ${index + 1}`
}

function canJoinRoom(room: RelayRoom): boolean {
  return canJoinRooms.value && room.compatible && room.player_count < room.max_players && room.state === 'waiting'
}

function roomDisabledReason(room: RelayRoom): string {
  if (!room.compatible) return room.incompatible_reason || '版本不兼容'
  if (room.player_count >= room.max_players) return '房间已满'
  if (room.state !== 'waiting') return '房间不可加入'
  return ''
}

function logClass(log: RelayEventLog): string {
  switch (log.level) {
    case 'success': return 'border-green-700/60 bg-green-950/30 text-green-200'
    case 'warning': return 'border-amber-700/60 bg-amber-950/30 text-amber-200'
    case 'error': return 'border-red-700/60 bg-red-950/30 text-red-200'
    default: return 'border-gray-700 bg-gray-950/60 text-gray-300'
  }
}

function commandBusy(cmd: string): boolean {
  return pendingCommand.value === cmd
}
</script>

<template>
  <div class="h-full min-h-0 rounded-xl bg-gray-800 p-4 flex flex-col gap-4 overflow-y-auto">
    <div class="flex items-start justify-between gap-4 shrink-0">
      <div>
        <h2 class="text-base font-semibold text-white">联机大厅</h2>
        <p class="text-xs text-gray-500 mt-1">本机 WebSocket：ws://localhost:19826</p>
      </div>
      <div class="flex items-center gap-2 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2">
        <span class="w-2.5 h-2.5 rounded-full" :class="[statusColor, isConnected ? 'animate-pulse' : '']" />
        <div class="text-right">
          <p class="text-xs text-gray-300">{{ statusText }}</p>
          <p class="text-[11px] text-gray-500">{{ localHint }}</p>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-1 2xl:grid-cols-[360px_minmax(0,1fr)] gap-4 min-h-0">
      <div class="space-y-4">
        <section class="rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-gray-200">本地连接状态</h3>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-medium" :class="isConnected ? 'bg-green-900/70 text-green-200' : 'bg-red-900/70 text-red-200'">
              {{ isConnected ? '已连接' : '未连接' }}
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="rounded-lg bg-gray-950 p-2">
              <p class="text-gray-500">Relay API</p>
              <p class="font-mono text-gray-200">{{ relayState.relay_api_version || '-' }}</p>
            </div>
            <div class="rounded-lg bg-gray-950 p-2">
              <p class="text-gray-500">Relay 协议</p>
              <p class="font-mono text-gray-200">{{ relayState.relay_protocol_version || '-' }}</p>
            </div>
            <div class="rounded-lg bg-gray-950 p-2">
              <p class="text-gray-500">游戏版本</p>
              <p class="font-mono text-gray-200">{{ relayState.game_version || '-' }}</p>
            </div>
            <div class="rounded-lg bg-gray-950 p-2">
              <p class="text-gray-500">Mod 版本</p>
              <p class="font-mono text-gray-200">{{ relayState.mod_version || '-' }}</p>
            </div>
          </div>
          <div class="flex gap-2">
            <button
              v-if="!isConnected"
              @click="connectLocal"
              :disabled="wsStatus === 'connecting'"
              class="flex-1 rounded-lg bg-green-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed"
            >{{ wsStatus === 'connecting' ? '连接中...' : '连接本机' }}</button>
            <button
              v-else
              @click="disconnectLocal"
              class="flex-1 rounded-lg bg-gray-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-600"
            >断开本机</button>
            <button
              @click="refreshStatus"
              :disabled="!isConnected || commandBusy('relay_status')"
              class="rounded-lg bg-gray-700 px-3 py-2 text-sm text-gray-200 transition-colors hover:bg-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
            >同步</button>
          </div>
        </section>

        <section class="rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-gray-200">后端配置</h3>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-medium" :class="relayState.control_connected ? 'bg-blue-900/70 text-blue-200' : 'bg-gray-700 text-gray-300'">
              {{ relayState.control_connected ? '控制面在线' : '控制面离线' }}
            </span>
          </div>
          <form class="space-y-3" @submit.prevent="saveConfig">
            <label class="block text-xs text-gray-400">
              控制面 URL
              <input
                v-model="configForm.controlUrl"
                type="text"
                class="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none transition-colors focus:border-blue-500"
                placeholder="wss://relay.example.com/v1/control"
              />
            </label>
            <div class="grid grid-cols-[1fr_104px] gap-2">
              <label class="block text-xs text-gray-400">
                玩家名
                <input
                  v-model="configForm.playerName"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none transition-colors focus:border-blue-500"
                  placeholder="Player"
                />
              </label>
              <label class="block text-xs text-gray-400">
                区域
                <input
                  v-model="configForm.relayRegion"
                  type="text"
                  class="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none transition-colors focus:border-blue-500"
                  placeholder="auto"
                />
              </label>
            </div>
            <label class="flex items-center justify-between rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-xs text-gray-300">
              <span>自动重连后端</span>
              <input v-model="configForm.autoReconnect" type="checkbox" class="h-4 w-4 accent-blue-500" />
            </label>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="submit"
                :disabled="!canSaveConfig || commandBusy('relay_config')"
                class="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed"
              >保存配置</button>
              <button
                type="button"
                @click="connectBackend"
                :disabled="!canConnectBackend || commandBusy('relay_connect')"
                class="rounded-lg bg-green-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed"
              >连接后端</button>
            </div>
            <button
              type="button"
              @click="disconnectBackend"
              :disabled="!canDisconnectBackend || commandBusy('relay_disconnect')"
              class="w-full rounded-lg bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 transition-colors hover:bg-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
            >断开后端</button>
          </form>
        </section>

        <section class="rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3">
          <h3 class="text-sm font-semibold text-gray-200">建房面板</h3>
          <label class="block text-xs text-gray-400">
            房间名
            <input
              v-model="createForm.roomName"
              type="text"
              class="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none transition-colors focus:border-blue-500 disabled:opacity-40"
              placeholder="测试房间"
              :disabled="!isConnected"
            />
          </label>
          <div class="grid grid-cols-[1fr_104px] gap-2">
            <label class="block text-xs text-gray-400">
              可见性
              <select
                v-model="createForm.visibility"
                class="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none transition-colors focus:border-blue-500 disabled:opacity-40"
                :disabled="!isConnected"
              >
                <option value="public">public</option>
              </select>
            </label>
            <label class="block text-xs text-gray-400">
              最大人数
              <input
                v-model.number="createForm.maxPlayers"
                type="number"
                min="1"
                max="4"
                class="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none transition-colors focus:border-blue-500 disabled:opacity-40"
                :disabled="!isConnected"
              />
            </label>
          </div>
          <button
            @click="createRoom"
            :disabled="!canCreateRoom || commandBusy('relay_create_room')"
            class="w-full rounded-lg bg-purple-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-purple-600 disabled:opacity-40 disabled:cursor-not-allowed"
          >{{ commandBusy('relay_create_room') || relayState.state === 'creating_room' ? '创建中...' : '创建房间' }}</button>
        </section>
      </div>

      <div class="min-w-0 space-y-4">
        <section class="rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-semibold text-gray-200">大厅列表</h3>
              <p class="text-xs text-gray-500 mt-1">{{ rooms.length }} 个房间</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input
                v-model="roomFilter.search"
                @keydown.enter="refreshRooms"
                type="text"
                class="w-44 rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none transition-colors focus:border-blue-500"
                placeholder="搜索房间"
              />
              <label class="flex items-center gap-2 rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-xs text-gray-300">
                <input v-model="roomFilter.compatibleOnly" type="checkbox" class="h-4 w-4 accent-blue-500" />
                仅兼容
              </label>
              <button
                @click="refreshRooms"
                :disabled="!canRefreshRooms || roomListLoading"
                class="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed"
              >{{ roomListLoading ? '刷新中...' : '刷新列表' }}</button>
            </div>
          </div>

          <div class="overflow-x-auto rounded-lg border border-gray-700">
            <table class="min-w-full text-left text-xs">
              <thead class="bg-gray-950 text-gray-500">
                <tr>
                  <th class="px-3 py-2 font-medium">房间</th>
                  <th class="px-3 py-2 font-medium">房主</th>
                  <th class="px-3 py-2 font-medium">人数</th>
                  <th class="px-3 py-2 font-medium">状态</th>
                  <th class="px-3 py-2 font-medium">版本</th>
                  <th class="px-3 py-2 font-medium">区域</th>
                  <th class="px-3 py-2 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-800 bg-gray-900">
                <tr v-if="rooms.length === 0">
                  <td colspan="7" class="px-3 py-8 text-center text-gray-500">
                    {{ relayState.control_connected ? '暂无房间，刷新后会显示后端大厅列表' : '连接后端控制面后可刷新房间列表' }}
                  </td>
                </tr>
                <tr v-for="room in rooms" :key="room.room_id" class="hover:bg-gray-800/70">
                  <td class="px-3 py-3 align-top">
                    <p class="font-medium text-gray-100">{{ room.room_name }}</p>
                    <p class="font-mono text-[11px] text-gray-500">{{ room.room_id }} · {{ formatTime(room.created_at_unix_ms) }}</p>
                    <p v-if="!room.compatible" class="mt-1 text-[11px] text-amber-300">{{ room.incompatible_reason || '版本不兼容' }}</p>
                  </td>
                  <td class="px-3 py-3 text-gray-300 align-top">{{ room.host_name }}</td>
                  <td class="px-3 py-3 font-mono text-gray-300 align-top">{{ room.player_count }}/{{ room.max_players }}</td>
                  <td class="px-3 py-3 align-top">
                    <span class="rounded-full bg-gray-800 px-2 py-0.5 text-[11px] text-gray-300">{{ roomStateLabel(room.state) }}</span>
                  </td>
                  <td class="px-3 py-3 font-mono text-[11px] text-gray-400 align-top">{{ formatVersion(room) }}</td>
                  <td class="px-3 py-3 text-gray-400 align-top">{{ room.region }}</td>
                  <td class="px-3 py-3 text-right align-top">
                    <button
                      @click="joinRoom(room.room_id)"
                      :disabled="!canJoinRoom(room) || commandBusy('relay_join_room')"
                      class="rounded-lg bg-green-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed"
                      :title="roomDisabledReason(room)"
                    >加入</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4">
          <div class="rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3">
            <div class="flex items-center justify-between gap-3">
              <h3 class="text-sm font-semibold text-gray-200">当前房间</h3>
              <span class="rounded-full px-2 py-0.5 text-[11px] font-medium" :class="relayState.state === 'relay_error' ? 'bg-red-900/70 text-red-200' : relayState.relay_active ? 'bg-green-900/70 text-green-200' : 'bg-gray-700 text-gray-300'">
                {{ stateLabel }}
              </span>
            </div>
            <p v-if="roomTip" class="rounded-lg border border-blue-800 bg-blue-950/40 px-3 py-2 text-xs text-blue-100">{{ roomTip }}</p>
            <div class="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs">
              <div class="rounded-lg bg-gray-950 p-2">
                <p class="text-gray-500">Room ID</p>
                <p class="font-mono text-gray-200 break-all">{{ relayState.room_id || '-' }}</p>
              </div>
              <div class="rounded-lg bg-gray-950 p-2">
                <p class="text-gray-500">身份</p>
                <p class="text-gray-200">{{ roleLabel }}</p>
              </div>
              <div class="rounded-lg bg-gray-950 p-2">
                <p class="text-gray-500">控制面</p>
                <p class="text-gray-200">{{ boolText(relayState.control_connected) }}</p>
              </div>
              <div class="rounded-lg bg-gray-950 p-2">
                <p class="text-gray-500">UDP relay</p>
                <p class="text-gray-200">{{ boolText(relayState.relay_active) }}</p>
              </div>
              <div class="rounded-lg bg-gray-950 p-2">
                <p class="text-gray-500">Native Match</p>
                <p class="font-mono text-gray-200 break-all">{{ relayState.native_match_id || '-' }}</p>
              </div>
              <div class="rounded-lg bg-gray-950 p-2">
                <p class="text-gray-500">端口</p>
                <p class="font-mono text-gray-200">
                  H: {{ relayState.native_host_port || '-' }} / C: {{ relayState.local_proxy_port || '-' }}
                </p>
              </div>
            </div>
            <div class="flex gap-2">
              <button
                @click="leaveRoom"
                :disabled="!canLeaveRoom || commandBusy('relay_leave_room') || isTransitioning"
                class="rounded-lg bg-amber-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed"
              >离开房间</button>
              <button
                @click="disconnectBackend"
                :disabled="!canDisconnectBackend || commandBusy('relay_disconnect')"
                class="rounded-lg bg-red-700 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed"
              >断开后端</button>
            </div>
          </div>

          <div class="rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3">
            <h3 class="text-sm font-semibold text-gray-200">成员列表</h3>
            <div class="space-y-2">
              <div v-if="relayState.members.length === 0" class="rounded-lg bg-gray-950 px-3 py-6 text-center text-xs text-gray-500">暂无成员</div>
              <div v-for="(member, index) in relayState.members" :key="`${member.player_id}-${index}`" class="rounded-lg bg-gray-950 px-3 py-2 text-sm">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-gray-200">{{ memberName(member, index) }}</span>
                  <span class="rounded-full px-2 py-0.5 text-[11px]" :class="member.is_host ? 'bg-purple-900/70 text-purple-200' : 'bg-gray-800 text-gray-300'">
                    {{ member.is_host ? 'Host' : 'Client' }}
                  </span>
                </div>
                <p class="mt-1 font-mono text-[11px] text-gray-500">peer {{ member.virtual_peer_id || '-' }}</p>
              </div>
            </div>
          </div>
        </section>

        <section class="rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3">
          <div class="flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-gray-200">日志与错误</h3>
            <button
              @click="clearEventLogs"
              :disabled="eventLogs.length === 0"
              class="rounded-lg px-3 py-1.5 text-xs text-gray-400 transition-colors hover:bg-gray-800 hover:text-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
            >清空</button>
          </div>
          <div v-if="lastError" class="rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-100">
            <p class="font-medium">{{ errorCodeLabel(lastError.code) }}</p>
            <p class="mt-0.5 text-xs text-red-200">{{ lastError.message }}</p>
          </div>
          <div class="max-h-64 overflow-y-auto space-y-2 pr-1">
            <p v-if="eventLogs.length === 0" class="rounded-lg bg-gray-950 px-3 py-6 text-center text-xs text-gray-500">等待 relay 事件...</p>
            <div
              v-for="log in eventLogs"
              :key="log.id"
              class="rounded-lg border px-3 py-2 text-xs"
              :class="logClass(log)"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-medium">{{ log.source }}</span>
                <span class="font-mono text-[11px] opacity-70">{{ log.time }}</span>
              </div>
              <p class="mt-1 leading-5">{{ log.message }}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
