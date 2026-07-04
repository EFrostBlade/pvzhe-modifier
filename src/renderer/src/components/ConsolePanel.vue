<script setup lang="ts">
/**
 * WebSocket 中控台组件
 * 功能：连接/断开游戏、查看日志、发送 JSON 指令与自定义指令
 */
import { computed, ref, nextTick, watch } from 'vue'
import { useWebSocket } from '../composables/useWebSocket'
import { useGameState } from '../composables/useGameState'

const {
  status,
  statusColor,
  statusText,
  isConnected,
  canSend,
  logs,
  targetUrl,
  defaultTargetUrl,
  setTargetUrl,
  resetTargetUrl,
  connect,
  disconnect,
  sendMessage,
  sendJSON,
  clearLogs
} = useWebSocket()
const { getStatus } = useGameState()

/** 自定义指令输入框的值 */
const customCmd = ref('')
/** 日志滚动容器引用 */
const logContainer = ref<HTMLElement | null>(null)
const wsUrlInput = ref(targetUrl.value)
const wsUrlError = ref('')
const isWsUrlDirty = computed(() => wsUrlInput.value.trim() !== targetUrl.value)
const isScanningLan = ref(false)
const scanMessage = ref('')
const scannedCount = ref(0)
const scanTotal = ref(0)

// ─── 快捷指令定义（使用 JSON 命令格式） ───────────────────────────────────────
const quickCommands = [

  { label: '+5000 阳光', obj: { cmd: 'add_sun', value: 5000 },     color: 'bg-yellow-700 hover:bg-yellow-600' },
  { label: '无冷却',     obj: { cmd: 'set_no_cooldown', enabled: true }, color: 'bg-cyan-600 hover:bg-cyan-500' },
  { label: '免费种',     obj: { cmd: 'set_no_cost', enabled: true },    color: 'bg-green-600 hover:bg-green-500' },
  { label: '不失败',     obj: { cmd: 'set_no_fail', enabled: true },    color: 'bg-blue-600 hover:bg-blue-500' },
  { label: '直接胜利',   obj: { cmd: 'instant_win' },                    color: 'bg-red-600 hover:bg-red-500' },
]

// ─── 自动滚动到底部 ───────────────────────────────────────────────────────────
watch(
  () => logs.value.length,
  async () => {
    await nextTick()
    if (logContainer.value) {
      logContainer.value.scrollTop = logContainer.value.scrollHeight
    }
  }
)

watch(targetUrl, value => {
  wsUrlInput.value = value
})

// ─── 发送快捷指令 ─────────────────────────────────────────────────────────────
function sendQuick(obj: Record<string, unknown>) {
  if (!canSend.value) return
  sendJSON(obj)
}

function applyWsUrl(): boolean {
  const ok = setTargetUrl(wsUrlInput.value)
  if (!ok) {
    wsUrlError.value = '地址格式无效'
    return false
  }
  wsUrlInput.value = targetUrl.value
  wsUrlError.value = ''
  return true
}

function resetWsUrl() {
  resetTargetUrl()
  wsUrlInput.value = defaultTargetUrl
  wsUrlError.value = ''
}

function connectWithTarget() {
  if (!applyWsUrl()) return
  connect()
}

async function scanLanAndConnect() {
  if (isScanningLan.value || isConnected.value || status.value === 'connecting') return

  isScanningLan.value = true
  scanMessage.value = '正在获取本机局域网网段…'
  scannedCount.value = 0
  scanTotal.value = 0

  try {
    const targets = await window.api.getLanScanTargets()
    const hosts = targets.hosts
    scanTotal.value = hosts.length

    if (hosts.length === 0) {
      scanMessage.value = '未发现可扫描的局域网 IPv4 网段'
      return
    }

    const networkText = targets.networks
      .map(network => `${network.address}/${network.scanPrefix}`)
      .join(', ')
    scanMessage.value = `正在扫描 ${networkText} 的 19826 端口…`

    const found = await scanHosts(hosts)
    if (!found) {
      scanMessage.value = `扫描完成，未发现 WsCheat 服务（${scannedCount.value}/${scanTotal.value}）`
      return
    }

    const url = `ws://${found}:19826/`
    wsUrlInput.value = url
    if (applyWsUrl()) {
      scanMessage.value = `已发现 WsCheat: ${url}，正在连接…`
      connect()
    }
  } catch (err) {
    scanMessage.value = `扫描失败: ${err instanceof Error ? err.message : String(err)}`
  } finally {
    isScanningLan.value = false
  }
}

async function scanHosts(hosts: string[]): Promise<string | null> {
  let nextIndex = 0
  let found: string | null = null
  const concurrency = Math.min(32, hosts.length)

  async function worker() {
    while (!found && nextIndex < hosts.length) {
      const host = hosts[nextIndex++]
      const ok = await probeWsHost(host)
      scannedCount.value++
      if (ok && !found) {
        found = host
        break
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  return found
}

function probeWsHost(host: string): Promise<boolean> {
  return new Promise(resolve => {
    let settled = false
    let socket: WebSocket | null = null
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { socket?.close() } catch { /* ignore close failures */ }
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), 900)

    try {
      socket = new WebSocket(`ws://${host}:19826/`)
    } catch {
      finish(false)
      return
    }

    socket.onopen = () => {
      try {
        socket?.send(JSON.stringify({ cmd: 'compat_probe' }))
      } catch {
        finish(false)
      }
    }
    socket.onmessage = async event => {
      const raw = await normalizeProbeMessage(event.data)
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>
        if (parsed.event === 'connected' || parsed.cmd === 'compat_probe' || parsed.status === 'ok') {
          finish(true)
        }
      } catch {
        // Ignore non-JSON services that happen to be on the same port.
      }
    }
    socket.onerror = () => finish(false)
    socket.onclose = () => finish(false)
  })
}

async function normalizeProbeMessage(data: unknown): Promise<string> {
  if (typeof data === 'string') return data
  if (data instanceof Blob) return await data.text()
  if (data instanceof ArrayBuffer) return new TextDecoder().decode(data)
  if (ArrayBuffer.isView(data)) return new TextDecoder().decode(data as ArrayBufferView)
  return String(data)
}

// ─── 发送自定义指令（支持原始 JSON 或纯文本） ─────────────────────────────────
function sendCustom() {
  const text = customCmd.value.trim()
  if (!text) return
  // 尝试当 JSON 发送，失败则当纯文本发送
  try {
    const obj = JSON.parse(text) as Record<string, unknown>
    if (sendJSON(obj)) customCmd.value = ''
  } catch {
    if (sendMessage(text)) customCmd.value = ''
  }
}

// ─── 回车发送 ─────────────────────────────────────────────────────────────────
function onInputKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    sendCustom()
  }
}

// ─── 复制全部日志 ─────────────────────────────────────────────────────────────
const copySuccess = ref(false)
async function copyLogs() {
  await navigator.clipboard.writeText(logs.value.join('\n'))
  copySuccess.value = true
  setTimeout(() => { copySuccess.value = false }, 1500)
}
</script>

<template>
  <div class="rounded-xl bg-gray-800 p-4 space-y-4 flex flex-col h-full">
    <!-- ── 标题栏与连接状态 ────────────────────────────────────────────────── -->
    <div class="flex items-center justify-between">
      <h2 class="text-sm font-semibold text-gray-300 flex items-center gap-2">
        <!-- 终端图标 -->
        <svg class="w-4 h-4 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        游戏中控台
      </h2>

      <!-- 连接状态指示器 -->
      <div class="flex items-center gap-2">
        <!-- 状态指示灯（connected 时加脉冲动画） -->
        <span
          class="inline-block w-2.5 h-2.5 rounded-full"
          :class="[statusColor, isConnected ? 'animate-pulse' : '']"
        />
        <span class="text-xs text-gray-400">{{ statusText }}</span>
      </div>
    </div>

    <!-- ── 连接目标 ────────────────────────────────────────────────────────── -->
    <div class="rounded-lg border border-gray-700 bg-gray-900/60 p-2 space-y-1">
      <div class="flex items-center gap-2">
        <span class="shrink-0 text-xs text-gray-500">WS 地址</span>
        <input
          v-model="wsUrlInput"
          @keydown.enter.prevent="applyWsUrl"
          :disabled="isConnected || status === 'connecting'"
          type="text"
          placeholder="ws://127.0.0.1:19826 或 手机IP:19826"
          class="min-w-0 flex-1 rounded border border-gray-700 bg-gray-950 px-2 py-1.5 text-xs font-mono text-gray-100 outline-none transition-colors
                 placeholder-gray-600 focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
        />
        <button
          @click="applyWsUrl"
          :disabled="isConnected || status === 'connecting' || !isWsUrlDirty"
          class="rounded bg-blue-700 px-2.5 py-1.5 text-xs text-white hover:bg-blue-600 disabled:opacity-40 disabled:cursor-not-allowed"
        >应用</button>
        <button
          @click="resetWsUrl"
          :disabled="isConnected || status === 'connecting'"
          class="rounded bg-gray-700 px-2.5 py-1.5 text-xs text-gray-200 hover:bg-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
        >本机</button>
        <button
          @click="scanLanAndConnect"
          :disabled="isConnected || status === 'connecting' || isScanningLan"
          class="rounded bg-emerald-700 px-2.5 py-1.5 text-xs text-white hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed"
        >{{ isScanningLan ? '扫描中…' : '扫描' }}</button>
      </div>
      <p v-if="wsUrlError" class="text-[11px] text-red-400">{{ wsUrlError }}</p>
      <p v-else-if="scanMessage" class="text-[11px] text-emerald-300">
        {{ scanMessage }}
        <span v-if="isScanningLan && scanTotal > 0" class="font-mono text-emerald-400">
          {{ scannedCount }}/{{ scanTotal }}
        </span>
      </p>
      <p v-else class="text-[11px] text-gray-500">
        手机局域网控制可填 <span class="font-mono text-gray-400">手机IP:19826</span>，也可扫描自动发现；当前不启用鉴权。
      </p>
    </div>

    <!-- ── 连接控制按钮 ────────────────────────────────────────────────────── -->
    <div class="flex gap-2">
      <button
        v-if="!isConnected"
        @click="status === 'connecting' ? disconnect() : connectWithTarget()"
        class="flex-1 rounded-lg py-2 px-4 text-sm font-medium transition-colors
               text-white"
        :class="status === 'connecting'
          ? 'bg-red-700 hover:bg-red-600 active:bg-red-800'
          : 'bg-green-700 hover:bg-green-600 active:bg-green-800'"
      >
        {{ status === 'connecting' ? '取消连接' : '连接游戏' }}
      </button>

      <button
        v-else
        @click="disconnect"
        class="flex-1 rounded-lg py-2 px-4 text-sm font-medium transition-colors
               bg-gray-700 hover:bg-gray-600 active:bg-gray-800 text-white"
      >
        断开连接
      </button>

      <!-- 清空日志 -->
      <button
        @click="clearLogs"
        class="rounded-lg py-2 px-3 text-sm text-gray-400 hover:text-white
               hover:bg-gray-700 transition-colors"
        title="清空日志"
      >
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>

      <!-- 复制全部日志 -->
      <button
        @click="copyLogs"
        :disabled="logs.length === 0"
        class="rounded-lg py-2 px-3 text-sm transition-colors
               disabled:opacity-40 disabled:cursor-not-allowed"
        :class="copySuccess ? 'text-green-400 bg-gray-700' : 'text-gray-400 hover:text-white hover:bg-gray-700'"
        title="复制全部日志"
      >
        <svg v-if="!copySuccess" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
        </svg>
        <svg v-else class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
        </svg>
      </button>
    </div>

    <!-- ── 快捷指令区 ──────────────────────────────────────────────────────── -->
    <div class="space-y-2">
      <div class="flex items-center justify-between">
        <p class="text-xs text-gray-500">快捷指令</p>
        <button
          @click="getStatus"
          :disabled="!canSend"
          class="text-xs text-gray-500 hover:text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed"
        >同步状态</button>
      </div>
      <div class="grid grid-cols-3 gap-1.5">
        <button
          v-for="qc in quickCommands"
          :key="JSON.stringify(qc.obj)"
          @click="sendQuick(qc.obj)"
          :disabled="!canSend"
          :class="['rounded-lg py-1.5 px-2 text-xs font-medium text-white transition-colors', qc.color,
                   'disabled:opacity-40 disabled:cursor-not-allowed']"
        >
          {{ qc.label }}
        </button>
        <button
          disabled
          title="0.23.5 C# 当前无效，暂时搁置"
          class="rounded-lg py-1.5 px-2 text-xs font-medium text-amber-200 transition-colors bg-gray-900 border border-amber-900/60 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          时停无效
        </button>
      </div>
    </div>

    <!-- ── 自定义指令输入框 ────────────────────────────────────────────────── -->
    <div class="flex gap-2">
      <input
        v-model="customCmd"
        @keydown="onInputKeydown"
        :disabled="!canSend"
        type="text"
        placeholder="输入自定义指令（Enter 发送）"
        class="flex-1 rounded-lg bg-gray-900 border border-gray-700 px-3 py-2 text-sm font-mono
               text-gray-100 placeholder-gray-600 outline-none
               focus:border-blue-500 transition-colors
               disabled:opacity-40 disabled:cursor-not-allowed"
      />
      <button
        @click="sendCustom"
        :disabled="!canSend || !customCmd.trim()"
        class="rounded-lg py-2 px-4 text-sm font-medium transition-colors
               bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white
               disabled:opacity-40 disabled:cursor-not-allowed"
      >
        发送
      </button>
    </div>

    <!-- ── 游戏日志区 ──────────────────────────────────────────────────────── -->
    <div class="flex-1 flex flex-col min-h-0">
      <p class="text-xs text-gray-500 mb-1">游戏日志</p>
      <div
        ref="logContainer"
        class="flex-1 min-h-0 overflow-y-auto rounded-lg bg-gray-950 border border-gray-700
               p-2 space-y-0.5 scroll-smooth select-text cursor-text"
      >
        <!-- 无日志时显示提示 -->
        <p v-if="logs.length === 0" class="text-gray-600 text-xs font-mono italic">
          等待游戏连接后显示日志…
        </p>
        <!-- 日志列表 -->
        <p
          v-for="(line, idx) in logs"
          :key="idx"
          class="text-xs font-mono break-all leading-5"
          :class="{
            'text-green-400':  line.includes('→'),     // 已发送指令
            'text-blue-300':   line.includes('←'),     // 游戏返回数据
            'text-red-400':    line.includes('失败') || line.includes('出错'),
            'text-yellow-300': line.includes('重连') || line.includes('断开'),
            'text-gray-400':   !line.includes('→') && !line.includes('←')
          }"
        >{{ line }}</p>
      </div>
    </div>
  </div>
</template>
