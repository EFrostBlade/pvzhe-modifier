<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { getPlatformBridge, type ModStatus, type StoragePermissionStatus } from '@/platform'
import { useWebSocket } from '@/composables/useWebSocket'
import { useGameState } from '@/composables/useGameState'

type QuickAction = {
  id: string
  label: string
  tone: 'normal' | 'good' | 'warn' | 'danger'
  command: () => Record<string, unknown>
  disabled?: () => boolean
}

const bridge = getPlatformBridge()
const {
  status,
  statusText,
  isConnected,
  logs,
  targetUrl,
  connect,
  disconnect,
  sendJSON,
  sendMessage,
  setTargetUrl,
  onMessage,
  clearLogs
} = useWebSocket()
const { gameStatus, getStatus } = useGameState()

const appVersion = ref('')
const storage = ref<StoragePermissionStatus>({ granted: false, mode: 'none' })
const modStatus = ref<ModStatus>({
  installed: false,
  active: false,
  path: '/sdcard/PVZHybridR/Mods/WsCheat.pck',
  needsUpdate: false,
  message: '正在检查...'
})
const nativeBusy = ref(false)
const nativeMessage = ref('')
const nativeMessageType = ref<'ok' | 'error' | 'info'>('info')
const lastSyncAt = ref('')
const manualJson = ref('{"cmd":"get_status"}')
const pending = reactive<Record<string, boolean>>({})
const feedback = reactive<Record<string, string>>({})

const quickActions: QuickAction[] = [
  { id: 'sun_50', label: '+50 阳光', tone: 'normal', command: () => ({ cmd: 'add_sun', value: 50 }) },
  { id: 'sun_500', label: '+500 阳光', tone: 'normal', command: () => ({ cmd: 'add_sun', value: 500 }) },
  { id: 'sun_5000', label: '+5000 阳光', tone: 'normal', command: () => ({ cmd: 'add_sun', value: 5000 }) },
  { id: 'sun_max', label: '阳光拉满', tone: 'normal', command: () => ({ cmd: 'set_sun', value: 9999 }) },
  { id: 'coin_5000', label: '+5000 金币', tone: 'good', command: () => ({ cmd: 'add_coin', value: 5000 }) },
  { id: 'crystal_10', label: '+10 水晶', tone: 'good', command: () => ({ cmd: 'add_crystal', value: 10 }) },
  { id: 'no_cooldown', label: '无冷却', tone: 'good', command: () => ({ cmd: 'set_no_cooldown', enabled: !gameStatus.no_cooldown }) },
  { id: 'no_cost', label: '无消耗', tone: 'good', command: () => ({ cmd: 'set_no_cost', enabled: !gameStatus.no_cost }) },
  { id: 'pause_spawn', label: '暂停出怪', tone: 'warn', command: () => ({ cmd: 'pause_spawn', enabled: !gameStatus.pause_spawn }) },
  { id: 'free_seedbank', label: '自由选卡', tone: 'warn', command: () => ({ cmd: 'set_free_seedbank', enabled: !gameStatus.free_seedbank }) },
  { id: 'status', label: '刷新状态', tone: 'normal', command: () => ({ cmd: 'get_status' }) },
  { id: 'win', label: '直接胜利', tone: 'danger', command: () => ({ cmd: 'instant_win' }) }
]

const connectionHint = computed(() => {
  if (isConnected.value) return '已连接游戏内 WsCheat'
  if (status.value === 'connecting') return '正在等待游戏响应；如果游戏在后台，请切回游戏一次'
  if (status.value === 'failed') return '连接失败；请确认游戏已启动且 Mod 已生效'
  return 'WebView 主 App 的指令会在游戏回到前台后排队生效'
})

const mainActionLabel = computed(() => {
  if (!storage.value.granted) return '去授权'
  if (!modStatus.value.installed) return '安装 Mod'
  if (modStatus.value.needsUpdate) return '更新 Mod'
  if (!isConnected.value) return '启动游戏'
  return '刷新状态'
})

const statusCards = computed(() => [
  {
    label: '文件状态',
    value: !storage.value.granted
      ? '未授权'
      : modStatus.value.installed
      ? (modStatus.value.needsUpdate ? '可更新' : '已安装')
      : '未安装',
    detail: modStatus.value.message
  },
  {
    label: '连接状态',
    value: statusText.value,
    detail: connectionHint.value
  },
  {
    label: '游戏状态',
    value: gameStatus.in_battle ? '战斗中' : '非战斗/未知',
    detail: lastSyncAt.value ? `最后同步 ${lastSyncAt.value}` : '尚未同步'
  }
])

const cleanupMessage = onMessage(data => {
  const msg = data as Record<string, unknown>
  if (msg.cmd === 'get_status' && msg.status === 'ok') {
    lastSyncAt.value = new Date().toLocaleTimeString('zh-CN')
  }
  if (typeof msg.cmd !== 'string' || (msg.status !== 'ok' && msg.status !== 'error')) return

  const action = quickActions.find(item => pending[item.id] && item.command().cmd === msg.cmd)
  if (!action) return

  pending[action.id] = false
  feedback[action.id] = msg.status === 'ok' ? '已生效' : '失败'
  setTimeout(() => {
    if (!pending[action.id]) feedback[action.id] = ''
  }, 1800)
})

onMounted(async () => {
  setTargetUrl('ws://127.0.0.1:19826')
  await refreshNativeState()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  cleanupMessage()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

async function refreshNativeState() {
  try {
    const info = await bridge.getAppInfo()
    appVersion.value = info.appVersion
  } catch {
    appVersion.value = bridge.platform
  }

  try {
    storage.value = await bridge.checkStoragePermission()
    modStatus.value = await bridge.getModStatus()
  } catch (err) {
    setNativeMessage(`状态检查失败: ${messageOf(err)}`, 'error')
  }
}

function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return
  refreshNativeState()
  if (isConnected.value) getStatus()
}

async function runMainAction() {
  if (nativeBusy.value) return

  if (!storage.value.granted) {
    await bridge.openStoragePermissionSettings()
    return
  }

  if (!modStatus.value.installed || modStatus.value.needsUpdate) {
    await installOrUpdateMod()
    return
  }

  if (!isConnected.value) {
    await launchGame()
    return
  }

  getStatus()
}

async function installOrUpdateMod() {
  nativeBusy.value = true
  setNativeMessage('正在安装 Mod...', 'info')
  try {
    const result = await bridge.installOrUpdateMod()
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
    await refreshNativeState()
  } catch (err) {
    setNativeMessage(`安装失败: ${messageOf(err)}`, 'error')
  } finally {
    nativeBusy.value = false
  }
}

async function launchGame() {
  nativeBusy.value = true
  try {
    const result = await bridge.launchGame()
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
    if (!result.success) connect()
  } catch (err) {
    setNativeMessage(`启动失败: ${messageOf(err)}`, 'error')
    connect()
  } finally {
    nativeBusy.value = false
  }
}

function toggleConnection() {
  if (isConnected.value || status.value === 'connecting') disconnect()
  else connect()
}

function runQuick(action: QuickAction) {
  if (action.disabled?.() || pending[action.id]) return
  if (!isConnected.value) {
    feedback[action.id] = '未连接'
    setTimeout(() => { feedback[action.id] = '' }, 1200)
    return
  }

  const ok = sendJSON(action.command())
  if (!ok) return
  pending[action.id] = true
  feedback[action.id] = '已排队'
  vibrate(20)
}

function sendManualJson() {
  const text = manualJson.value.trim()
  if (!text) return
  try {
    JSON.parse(text)
    if (sendMessage(text)) vibrate(15)
  } catch {
    setNativeMessage('手动指令不是有效 JSON', 'error')
  }
}

async function copyLogs() {
  await bridge.copyText(logs.value.join('\n'))
  setNativeMessage('日志已复制', 'ok')
}

async function shareLogs() {
  await bridge.shareText(logs.value.join('\n'))
}

function setNativeMessage(text: string, type: 'ok' | 'error' | 'info') {
  nativeMessage.value = text
  nativeMessageType.value = type
}

function messageOf(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

function actionClass(action: QuickAction) {
  if (action.tone === 'danger') return 'border-red-700 bg-red-950 text-red-100'
  if (action.tone === 'warn') return 'border-amber-700 bg-amber-950 text-amber-100'
  if (action.tone === 'good') return 'border-emerald-700 bg-emerald-950 text-emerald-100'
  return 'border-blue-700 bg-blue-950 text-blue-100'
}

function vibrate(ms: number) {
  try { navigator.vibrate?.(ms) } catch { /* ignore */ }
}
</script>

<template>
  <main class="min-h-screen bg-gray-950 text-gray-100">
    <div
      class="mx-auto flex min-h-screen max-w-3xl flex-col gap-4 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
      style="padding-top: max(env(safe-area-inset-top), 2.75rem);"
    >
      <header class="flex shrink-0 items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold">WsCheat Android</h1>
          <p class="mt-0.5 text-xs text-gray-500">安装器 + 排队控制端</p>
        </div>
        <span class="rounded-full border border-gray-700 px-2.5 py-1 text-xs text-gray-400">
          {{ appVersion || bridge.platform }}
        </span>
      </header>

      <section class="grid gap-2 sm:grid-cols-3">
        <div
          v-for="card in statusCards"
          :key="card.label"
          class="rounded-lg border border-gray-800 bg-gray-900 p-3"
        >
          <p class="text-xs text-gray-500">{{ card.label }}</p>
          <p class="mt-1 text-base font-semibold text-gray-100">{{ card.value }}</p>
          <p class="mt-1 line-clamp-2 text-xs text-gray-400">{{ card.detail }}</p>
        </div>
      </section>

      <section class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="flex items-center gap-2">
          <button
            @click="runMainAction"
            :disabled="nativeBusy"
            class="min-h-12 flex-1 rounded-lg bg-blue-600 px-4 py-3 text-base font-semibold text-white active:bg-blue-700 disabled:opacity-50"
          >
            {{ nativeBusy ? '处理中...' : mainActionLabel }}
          </button>
          <button
            @click="toggleConnection"
            class="min-h-12 rounded-lg px-4 py-3 text-sm font-medium text-white"
            :class="isConnected || status === 'connecting' ? 'bg-red-700' : 'bg-emerald-700'"
          >
            {{ isConnected || status === 'connecting' ? '断开' : '连接' }}
          </button>
        </div>
        <div class="mt-3 rounded border border-gray-800 bg-gray-950 px-3 py-2">
          <p class="text-xs text-gray-500">WS</p>
          <p class="mt-1 break-all font-mono text-xs text-gray-300">{{ targetUrl }}</p>
        </div>
        <p
          v-if="nativeMessage"
          class="mt-3 break-all rounded px-3 py-2 text-sm"
          :class="nativeMessageType === 'error'
            ? 'bg-red-950 text-red-100'
            : nativeMessageType === 'ok'
            ? 'bg-emerald-950 text-emerald-100'
            : 'bg-gray-800 text-gray-200'"
        >
          {{ nativeMessage }}
        </p>
      </section>

      <section class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-gray-200">常用操作</h2>
          <span class="text-xs text-gray-500">未回执前会防连点</span>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            v-for="action in quickActions"
            :key="action.id"
            @click="runQuick(action)"
            :disabled="pending[action.id]"
            class="min-h-14 rounded-lg border px-3 py-2 text-left text-sm font-medium disabled:opacity-60"
            :class="actionClass(action)"
          >
            <span>{{ action.label }}</span>
            <span class="mt-1 block text-xs opacity-70">
              {{ pending[action.id] ? '已排队' : feedback[action.id] || '点按发送' }}
            </span>
          </button>
        </div>
      </section>

      <section class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="mb-2 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-gray-200">手动 JSON</h2>
          <button @click="sendManualJson" class="rounded bg-blue-700 px-3 py-1.5 text-xs text-white">发送</button>
        </div>
        <textarea
          v-model="manualJson"
          rows="3"
          class="w-full resize-none rounded border border-gray-800 bg-gray-950 p-2 font-mono text-xs text-gray-100 outline-none focus:border-blue-600"
        />
      </section>

      <section class="flex min-h-0 flex-1 flex-col rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="mb-2 flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-gray-200">日志</h2>
          <div class="flex gap-2">
            <button @click="copyLogs" class="rounded bg-gray-700 px-2.5 py-1 text-xs text-gray-100">复制</button>
            <button @click="shareLogs" class="rounded bg-gray-700 px-2.5 py-1 text-xs text-gray-100">分享</button>
            <button @click="clearLogs" class="rounded bg-gray-800 px-2.5 py-1 text-xs text-gray-400">清空</button>
          </div>
        </div>
        <div class="max-h-64 flex-1 overflow-y-auto rounded bg-gray-950 p-2">
          <p v-if="logs.length === 0" class="text-xs text-gray-600">暂无日志</p>
          <p
            v-for="(line, index) in logs"
            :key="index"
            class="select-text break-all font-mono text-[11px] leading-5"
            :class="line.includes('→') ? 'text-green-400' : line.includes('←') ? 'text-blue-300' : 'text-gray-400'"
          >
            {{ line }}
          </p>
        </div>
      </section>
    </div>
  </main>
</template>
