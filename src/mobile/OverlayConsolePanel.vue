<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Play, RefreshCw, Search, Trash2 } from 'lucide-vue-next'
import { useWebSocket } from '@/composables/useWebSocket'
import {
  useConsoleCommands,
  type ConsoleArgInfo,
  type ConsoleCommandInfo
} from '@/composables/useConsoleCommands'

const emit = defineEmits<{
  'focus-change': [enabled: boolean]
}>()

const { isConnected, sendJSON, onMessage } = useWebSocket()
const { commands, outputs, refreshCommands: refreshConsoleCommands, executeConsoleCommand, executeConsoleInput, clearOutputs } = useConsoleCommands()
const search = ref('')
const selectedName = ref('')
const formValues = ref<Record<string, string | number | boolean>>({})
const formError = ref('')
const rawInput = ref('/fps')
const holdProgress = ref(false)
const rawHoldProgress = ref(false)
const commandListPending = ref(false)
const consoleExecutePending = ref(false)
const consoleStatus = ref('')
const visualConsoleAvailable = ref(false)
const visualConsoleVisible = ref(false)
const visualConsolePending = ref(false)
let holdTimer: ReturnType<typeof setTimeout> | null = null
let rawHoldTimer: ReturnType<typeof setTimeout> | null = null
let commandListTimer: ReturnType<typeof setTimeout> | null = null
let consoleExecuteTimer: ReturnType<typeof setTimeout> | null = null
let visualConsoleTimer: ReturnType<typeof setTimeout> | null = null

const cleanupMessage = onMessage(data => {
  if (!isRecord(data)) return
  if (data.cmd === 'console_list_commands' && (data.status === 'ok' || data.status === 'error')) {
    clearCommandListTimer()
    commandListPending.value = false
    consoleStatus.value = data.status === 'ok' ? '指令列表已刷新' : String(data.message || '指令列表刷新失败')
  }
  if (data.cmd === 'console_execute' && (data.status === 'ok' || data.status === 'error')) {
    clearConsoleExecuteTimer()
    consoleExecutePending.value = false
    consoleStatus.value = String(data.message || (data.status === 'ok' ? '指令执行完成' : '指令执行失败'))
  }
  if (data.cmd !== 'visual_console_probe' && data.cmd !== 'set_visual_console') return
  clearVisualConsoleTimer()
  visualConsolePending.value = false
  if (data.status !== 'ok' || !isRecord(data.data)) {
    visualConsoleAvailable.value = false
    return
  }
  visualConsoleAvailable.value = data.data.manager_exists === true
    && (data.data.gui_layer_exists === true || data.data.gui_layer_visible !== undefined)
  visualConsoleVisible.value = data.data.visible === true || data.data.gui_layer_visible === true
})

const selected = computed(() => commands.value.find(command => command.name === selectedName.value) ?? null)
const filteredCommands = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  if (!query) return commands.value
  return commands.value.filter(command => `${command.name} ${command.description} ${command.usage}`.toLocaleLowerCase().includes(query))
})
const requiresHold = computed(() => selected.value?.danger === 'danger' || selected.value?.danger === 'critical')
const rawCommand = computed(() => {
  const name = rawInput.value.trim().replace(/^\//, '').split(/\s+/, 1)[0]?.toLocaleLowerCase() || ''
  return commands.value.find(command => command.name.toLocaleLowerCase() === name) ?? null
})
const rawRequiresHold = computed(() => !rawCommand.value || rawCommand.value.danger === 'danger' || rawCommand.value.danger === 'critical')
const preview = computed(() => {
  if (!selected.value) return ''
  const args = selected.value.args.map(arg => formValues.value[arg.name]).filter(value => value !== '' && value !== undefined)
  return `/${selected.value.name}${args.length ? ` ${args.map(formatArg).join(' ')}` : ''}`
})

watch(commands, value => {
  if (!selectedName.value && value.length) selectCommand(value[0])
})

watch(selected, command => {
  if (command) resetForm(command)
})

onMounted(() => {
  if (!isConnected.value) return
  if (commands.value.length === 0) requestCommands()
  probeVisualConsole()
})

watch(isConnected, connected => {
  if (connected) {
    if (commands.value.length === 0) requestCommands()
    probeVisualConsole()
  } else {
    cancelHold()
    cancelRawHold()
    clearCommandPending()
    clearVisualConsoleTimer()
    visualConsolePending.value = false
    consoleStatus.value = '连接已断开'
  }
})

onBeforeUnmount(() => {
  cancelHold()
  cancelRawHold()
  clearCommandPending()
  clearVisualConsoleTimer()
  cleanupMessage()
})

function selectCommand(command: ConsoleCommandInfo) {
  selectedName.value = command.name
  formError.value = ''
}

function resetForm(command: ConsoleCommandInfo) {
  const values: Record<string, string | number | boolean> = {}
  for (const arg of command.args) {
    if (arg.default !== null && arg.default !== undefined) values[arg.name] = normalizeDefault(arg)
    else values[arg.name] = arg.type === 'bool' ? false : ''
  }
  formValues.value = values
}

function normalizeDefault(arg: ConsoleArgInfo): string | number | boolean {
  if (arg.type === 'bool') return Boolean(arg.default)
  if (arg.type === 'int' || arg.type === 'float') return Number(arg.default)
  return String(arg.default)
}

function collectArgs(command: ConsoleCommandInfo): unknown[] | null {
  formError.value = ''
  const args: unknown[] = []
  for (const arg of command.args) {
    const value = formValues.value[arg.name]
    const empty = value === '' || value === null || value === undefined
    if (empty && arg.required) {
      formError.value = `请填写 ${arg.name}`
      return null
    }
    if (empty) break
    if (arg.type === 'int') {
      const parsed = Number(value)
      if (!Number.isInteger(parsed)) {
        formError.value = `${arg.name} 需要整数`
        return null
      }
      args.push(parsed)
    } else if (arg.type === 'float') {
      const parsed = Number(value)
      if (!Number.isFinite(parsed)) {
        formError.value = `${arg.name} 需要数字`
        return null
      }
      args.push(parsed)
    } else if (arg.type === 'bool') {
      args.push(Boolean(value))
    } else {
      args.push(String(value))
    }
  }
  return args
}

function executeSelected() {
  const command = selected.value
  if (!command || !isConnected.value || consoleExecutePending.value) return
  const args = collectArgs(command)
  if (args) sendConsoleExecution(() => executeConsoleCommand(command.name, args))
}

function beginHold() {
  if (consoleExecutePending.value) return
  if (!requiresHold.value) {
    executeSelected()
    return
  }
  cancelHold()
  holdProgress.value = true
  holdTimer = setTimeout(() => {
    holdTimer = null
    holdProgress.value = false
    executeSelected()
  }, 600)
}

function cancelHold() {
  if (holdTimer) clearTimeout(holdTimer)
  holdTimer = null
  holdProgress.value = false
}

function executeRaw() {
  const value = rawInput.value.trim()
  if (!value || !isConnected.value || consoleExecutePending.value) return
  sendConsoleExecution(() => executeConsoleInput(value.startsWith('/') ? value : `/${value}`))
}

function beginRawHold() {
  if (consoleExecutePending.value) return
  if (!rawRequiresHold.value) {
    executeRaw()
    return
  }
  cancelRawHold()
  rawHoldProgress.value = true
  rawHoldTimer = setTimeout(() => {
    rawHoldTimer = null
    rawHoldProgress.value = false
    executeRaw()
  }, 600)
}

function cancelRawHold() {
  if (rawHoldTimer) clearTimeout(rawHoldTimer)
  rawHoldTimer = null
  rawHoldProgress.value = false
}

function onRawEnter() {
  if (!rawRequiresHold.value) {
    executeRaw()
    return
  }
  consoleStatus.value = '危险或未知原始指令需要按住执行按钮'
}

function requestCommands() {
  if (!isConnected.value || commandListPending.value || !refreshConsoleCommands()) return
  commandListPending.value = true
  consoleStatus.value = '正在刷新指令列表'
  clearCommandListTimer()
  commandListTimer = setTimeout(() => {
    commandListTimer = null
    commandListPending.value = false
    consoleStatus.value = '指令列表等待超时，可重试'
  }, 8000)
}

function sendConsoleExecution(send: () => boolean) {
  if (consoleExecutePending.value || !send()) return
  consoleExecutePending.value = true
  consoleStatus.value = '已发送，等待游戏真实输出'
  clearConsoleExecuteTimer()
  consoleExecuteTimer = setTimeout(() => {
    consoleExecuteTimer = null
    consoleExecutePending.value = false
    consoleStatus.value = '等待游戏回包超时，可重试'
  }, 8000)
}

function clearCommandListTimer() {
  if (commandListTimer) clearTimeout(commandListTimer)
  commandListTimer = null
}

function clearConsoleExecuteTimer() {
  if (consoleExecuteTimer) clearTimeout(consoleExecuteTimer)
  consoleExecuteTimer = null
}

function clearCommandPending() {
  clearCommandListTimer()
  clearConsoleExecuteTimer()
  commandListPending.value = false
  consoleExecutePending.value = false
}

function probeVisualConsole() {
  if (!isConnected.value) return
  sendVisualConsoleCommand({ cmd: 'visual_console_probe' })
}

function toggleVisualConsole() {
  if (!isConnected.value || !visualConsoleAvailable.value || visualConsolePending.value) return
  sendVisualConsoleCommand({ cmd: 'set_visual_console', enabled: !visualConsoleVisible.value })
}

function sendVisualConsoleCommand(command: Record<string, unknown>) {
  if (!sendJSON(command)) return
  visualConsolePending.value = true
  clearVisualConsoleTimer()
  visualConsoleTimer = setTimeout(() => {
    visualConsoleTimer = null
    visualConsolePending.value = false
  }, 8000)
}

function clearVisualConsoleTimer() {
  if (visualConsoleTimer) clearTimeout(visualConsoleTimer)
  visualConsoleTimer = null
}

function formatArg(value: unknown) {
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  const text = String(value)
  return text.includes(' ') ? `"${text.replace(/"/g, "'")}"` : text
}

function dangerLabel(command: ConsoleCommandInfo) {
  if (command.danger === 'critical') return '高风险'
  if (command.danger === 'danger') return '改变战局'
  if (command.danger === 'notice') return '修改状态'
  return '安全'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
</script>

<template>
  <div class="console-layout">
    <aside class="console-list">
      <div class="console-search">
        <Search :size="16" />
        <input
          v-model="search"
          placeholder="搜索指令"
          @focus="emit('focus-change', true)"
          @blur="emit('focus-change', false)"
        />
        <button title="刷新指令" :disabled="!isConnected || commandListPending" @click="requestCommands"><RefreshCw :size="16" /></button>
      </div>
      <div class="console-command-list">
        <button
          v-for="command in filteredCommands"
          :key="command.name"
          :class="selectedName === command.name ? 'selected' : ''"
          :disabled="consoleExecutePending"
          @click="selectCommand(command)"
        >
          <span class="min-w-0 flex-1">
            <b>/{{ command.name }}</b>
            <small>{{ command.description }}</small>
          </span>
          <em :class="command.danger">{{ dangerLabel(command) }}</em>
        </button>
        <p v-if="filteredCommands.length === 0">无匹配指令</p>
      </div>
    </aside>

    <section class="console-detail">
      <div class="visual-console-row">
        <span>游戏内可视控制台</span>
        <b :class="visualConsoleVisible ? 'on' : ''">{{ visualConsolePending ? '探测中' : visualConsoleAvailable ? visualConsoleVisible ? '已打开' : '已关闭' : '不可用' }}</b>
        <button :disabled="!isConnected || !visualConsoleAvailable || visualConsolePending" @click="toggleVisualConsole">
          {{ visualConsoleVisible ? '关闭' : '打开' }}
        </button>
      </div>
      <template v-if="selected">
        <div class="console-title-row">
          <div class="min-w-0">
            <h2>/{{ selected.name }}</h2>
            <p>{{ selected.usage }}</p>
          </div>
          <button
            class="execute-button"
            :class="requiresHold ? 'danger' : ''"
            :disabled="!isConnected || consoleExecutePending"
            @pointerdown.prevent="beginHold"
            @pointerup.prevent="cancelHold"
            @pointercancel="cancelHold"
            @pointerleave="cancelHold"
          >
            <Play :size="16" fill="currentColor" />
            {{ consoleExecutePending ? '等待回包' : holdProgress ? '继续按住' : requiresHold ? '按住执行' : '执行' }}
          </button>
        </div>
        <div v-if="selected.args.length" class="console-args">
          <label v-for="arg in selected.args" :key="arg.name">
            <span>{{ arg.name }}<small>{{ arg.description }}</small></span>
            <input
              v-if="arg.type === 'int' || arg.type === 'float'"
              v-model.number="formValues[arg.name]"
              type="number"
              :step="arg.type === 'int' ? 1 : 0.1"
              @focus="emit('focus-change', true)"
              @blur="emit('focus-change', false)"
            />
            <input
              v-else-if="arg.type !== 'bool'"
              v-model="formValues[arg.name]"
              @focus="emit('focus-change', true)"
              @blur="emit('focus-change', false)"
            />
            <input v-else v-model="formValues[arg.name]" type="checkbox" class="console-checkbox" />
          </label>
        </div>
        <p v-if="formError" class="console-error">{{ formError }}</p>
        <code class="console-preview">{{ preview }}</code>
      </template>
      <p v-if="consoleStatus" class="console-status">{{ consoleStatus }}</p>

      <div class="console-raw-row">
        <input
          v-model="rawInput"
          placeholder="/fps"
          @focus="emit('focus-change', true)"
          @blur="emit('focus-change', false)"
          @keyup.enter="onRawEnter"
        />
        <button
          :class="rawRequiresHold ? 'danger' : ''"
          :disabled="!isConnected || consoleExecutePending || !rawInput.trim()"
          :title="rawRequiresHold ? '按住执行原始指令' : '执行原始指令'"
          :aria-label="rawRequiresHold ? '按住执行原始指令' : '执行原始指令'"
          @pointerdown.prevent="beginRawHold"
          @pointerup.prevent="cancelRawHold"
          @pointercancel="cancelRawHold"
          @pointerleave="cancelRawHold"
        ><Play :size="16" :class="rawHoldProgress ? 'animate-pulse' : ''" /></button>
        <button title="清空输出" @click="clearOutputs"><Trash2 :size="16" /></button>
      </div>
      <div class="console-output">
        <p v-for="entry in outputs" :key="entry.id" :class="entry.level">
          <time>{{ entry.time }}</time>{{ entry.text }}
        </p>
        <p v-if="outputs.length === 0" class="muted">暂无输出</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.console-layout {
  @apply grid min-h-[28rem] grid-cols-1 border-y border-slate-800 md:grid-cols-[minmax(13rem,32%)_minmax(0,1fr)];
}

.console-list {
  @apply flex min-h-64 flex-col border-b border-slate-800 bg-slate-900 md:border-b-0 md:border-r;
}

.console-search {
  @apply flex h-12 items-center gap-2 border-b border-slate-800 px-3 text-slate-500;
}

.console-search input {
  @apply min-w-0 flex-1 bg-transparent text-sm text-white outline-none;
}

.console-search button { @apply flex h-9 w-9 items-center justify-center rounded-md active:bg-slate-800; }
.console-search button:disabled { @apply opacity-40; }
.console-command-list { @apply max-h-64 flex-1 overflow-y-auto md:max-h-none; }
.console-command-list > button { @apply flex min-h-14 w-full items-center gap-2 border-b border-slate-800 px-3 py-2 text-left; }
.console-command-list > button.selected { @apply bg-blue-950; }
.console-command-list b { @apply block truncate font-mono text-xs text-slate-100; }
.console-command-list small { @apply mt-0.5 block truncate text-[10px] text-slate-500; }
.console-command-list em { @apply shrink-0 rounded px-1.5 py-0.5 text-[9px] not-italic; }
.console-command-list em.safe { @apply bg-emerald-950 text-emerald-300; }
.console-command-list em.notice { @apply bg-amber-950 text-amber-300; }
.console-command-list em.danger,
.console-command-list em.critical { @apply bg-red-950 text-red-300; }
.console-command-list > p { @apply p-6 text-center text-xs text-slate-500; }

.console-detail { @apply min-w-0 p-3; }
.visual-console-row { @apply mb-3 grid min-h-10 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b border-slate-800 pb-3 text-xs text-slate-400; }
.visual-console-row b { @apply font-normal text-slate-500; }
.visual-console-row b.on { @apply text-emerald-300; }
.visual-console-row button { @apply min-h-9 rounded-md bg-blue-700 px-3 font-semibold text-white disabled:opacity-40; }
.console-title-row { @apply flex items-start justify-between gap-3 border-b border-slate-800 pb-3; }
.console-title-row h2 { @apply truncate font-mono text-base font-semibold; }
.console-title-row p { @apply mt-1 truncate text-xs text-slate-500; }
.execute-button { @apply flex min-h-10 shrink-0 items-center gap-2 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white disabled:opacity-40; }
.execute-button.danger { @apply bg-red-800; }
.console-args { @apply divide-y divide-slate-800; }
.console-args label { @apply grid min-h-14 grid-cols-[minmax(7rem,1fr)_minmax(7rem,1fr)] items-center gap-3 py-2 text-xs; }
.console-args label > span { @apply min-w-0 text-slate-300; }
.console-args label small { @apply mt-0.5 block truncate text-[10px] text-slate-600; }
.console-args input:not(.console-checkbox),
.console-raw-row input { @apply min-h-10 min-w-0 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-white outline-none focus:border-blue-500; }
.console-checkbox { @apply h-5 w-5 justify-self-end accent-emerald-500; }
.console-error { @apply mt-2 text-xs text-red-300; }
.console-status { @apply mt-2 rounded-md bg-slate-900 px-3 py-2 text-xs text-slate-400; }
.console-preview { @apply mt-3 block overflow-x-auto rounded-md bg-black px-3 py-2 font-mono text-xs text-emerald-300; }
.console-raw-row { @apply mt-3 grid grid-cols-[minmax(0,1fr)_2.5rem_2.5rem] gap-2; }
.console-raw-row button { @apply flex min-h-10 items-center justify-center rounded-md bg-slate-800 text-slate-300 disabled:opacity-40; }
.console-raw-row button.danger { @apply bg-red-900 text-red-100; }
.console-output { @apply mt-2 max-h-52 overflow-y-auto rounded-md bg-black p-2 font-mono text-[10px] leading-5 text-slate-300; }
.console-output p { @apply break-all; }
.console-output time { @apply mr-2 text-slate-600; }
.console-output .error { @apply text-red-300; }
.console-output .warning { @apply text-amber-300; }
.console-output .success { @apply text-emerald-300; }
.console-output .muted { @apply text-slate-500; }
</style>
