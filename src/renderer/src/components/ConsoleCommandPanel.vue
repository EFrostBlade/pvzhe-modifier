<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useWebSocket } from '../composables/useWebSocket'
import {
  useConsoleCommands,
  type ConsoleArgInfo,
  type ConsoleCategory,
  type ConsoleCommandInfo,
  type ConsoleDanger,
  type ConsoleDebugOption,
  type ConsoleOutputLevel,
} from '../composables/useConsoleCommands'

const { isConnected, canSend, connect } = useWebSocket()
const {
  commands, debugOptions, debugMasterEnabled, outputs, refreshCommands, executeConsoleCommand, executeConsoleInput, clearOutputs,
} = useConsoleCommands()

const search = ref('')
const activeCategory = ref<'all' | ConsoleCategory>('all')
const selectedName = ref('')
const formValues = ref<Record<string, string | number | boolean>>({})
const formError = ref('')
const rawInput = ref('')
const outputContainer = ref<HTMLElement | null>(null)

const categories = [
  { id: 'all', label: '全部' },
  { id: 'resource', label: '资源' },
  { id: 'battle', label: '战斗' },
  { id: 'debug', label: '调试' },
  { id: 'system', label: '系统' },
  { id: 'other', label: '其它' },
] as const

const featuredNames = ['sun', 'coin', 'timescale', 'debug', 'killall', 'win', 'skipwave', 'debuglist']

const selectedCommand = computed(() => commands.value.find(command => command.name === selectedName.value) ?? null)
const showDebugSwitches = computed(() => debugOptions.value.length > 0 && ['debug', 'debuglist'].includes(selectedCommand.value?.name ?? ''))
const featuredCommands = computed(() => featuredNames
  .map(name => commands.value.find(command => command.name === name))
  .filter((command): command is ConsoleCommandInfo => !!command))

const filteredCommands = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  return commands.value.filter(command => {
    const categoryMatched = activeCategory.value === 'all' || command.category === activeCategory.value
    const keywordMatched = !keyword
      || command.name.includes(keyword)
      || command.description.toLowerCase().includes(keyword)
      || command.usage.toLowerCase().includes(keyword)
    return categoryMatched && keywordMatched
  })
})

const previewInput = computed(() => {
  const command = selectedCommand.value
  if (!command) return ''
  return `/${command.name}${collectArgsForPreview(command).map(formatPreviewArg).map(arg => ` ${arg}`).join('')}`
})

const dangerText = computed(() => selectedCommand.value ? dangerDescription(selectedCommand.value.danger) : '')

watch(commands, value => {
  if (!selectedName.value && value.length > 0) selectCommand(value[0])
})

watch(selectedCommand, command => {
  if (command) resetForm(command)
})

watch(() => outputs.value.length, async () => {
  await nextTick()
  if (outputContainer.value) outputContainer.value.scrollTop = outputContainer.value.scrollHeight
})

watch(isConnected, connected => {
  if (connected && commands.value.length === 0) refreshCommands()
})

onMounted(() => {
  if (isConnected.value && commands.value.length === 0) refreshCommands()
})

function selectCommand(command: ConsoleCommandInfo): void {
  selectedName.value = command.name
  formError.value = ''
}

function resetForm(command: ConsoleCommandInfo): void {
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

function argLabel(arg: ConsoleArgInfo): string {
  const type = arg.type === 'int' ? '整数'
    : arg.type === 'float' ? '小数'
      : arg.type === 'bool' ? '开关'
        : '文本'
  return arg.required ? `${type}，必填` : `${type}，可选`
}

function inputStep(arg: ConsoleArgInfo): string {
  return arg.type === 'int' ? '1' : '0.1'
}

function collectArgs(command: ConsoleCommandInfo): unknown[] | null {
  formError.value = ''
  const args: unknown[] = []
  for (const arg of command.args) {
    const value = formValues.value[arg.name]
    const empty = value === '' || value === null || value === undefined
    if (empty && arg.required) {
      formError.value = `请填写参数“${arg.name}”`
      return null
    }
    if (empty && !arg.required) break

    if (arg.type === 'int') {
      const parsed = Number(value)
      if (!Number.isInteger(parsed)) {
        formError.value = `参数“${arg.name}”需要填写整数`
        return null
      }
      args.push(parsed)
    } else if (arg.type === 'float') {
      const parsed = Number(value)
      if (!Number.isFinite(parsed)) {
        formError.value = `参数“${arg.name}”需要填写数字`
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

function collectArgsForPreview(command: ConsoleCommandInfo): unknown[] {
  const args: unknown[] = []
  for (const arg of command.args) {
    const value = formValues.value[arg.name]
    if (value === '' || value === null || value === undefined) {
      if (arg.required) args.push(`<${arg.name}>`)
      continue
    }
    args.push(value)
  }
  return args
}

function formatPreviewArg(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  const text = String(value)
  return text.includes(' ') ? `"${text.replaceAll('"', "'")}"` : text
}

function executeSelected(): void {
  const command = selectedCommand.value
  if (!command || !canSend.value) return
  const args = collectArgs(command)
  if (!args) return
  executeConsoleCommand(command.name, args)
}

function executeRaw(): void {
  const text = rawInput.value.trim()
  if (!text || !canSend.value) return
  const normalized = text.startsWith('/') ? text : `/${text}`
  if (executeConsoleInput(normalized)) rawInput.value = ''
}

function fillDebugOption(option: string): void {
  if (selectedCommand.value?.name !== 'debug') return
  formValues.value.option = option
  if (!formValues.value.value) formValues.value.value = 'toggle'
}

function applyDebugOption(option: ConsoleDebugOption, value: 'on' | 'off' | 'toggle'): void {
  if (!canSend.value) return
  executeConsoleCommand('debug', [option.key, value])
}

function debugOptionStatusText(option: ConsoleDebugOption): string {
  if (!option.enabled) return '已关闭'
  if (option.requires_debug && !option.effective && option.effect_status !== 'invalid') return '需总开关'
  switch (option.effect_status) {
    case 'invalid': return '可能无效'
    case 'partial': return '部分生效'
    case 'new_session': return '需重进'
    case 'refresh': return '需刷新'
    default: return option.effective ? '已生效' : '已开启'
  }
}

function debugOptionEffectText(option: ConsoleDebugOption): string {
  switch (option.effect_status) {
    case 'invalid': return '源码审查：可能无效'
    case 'partial': return '源码审查：只覆盖部分场景'
    case 'new_session': return '源码审查：通常要重新进入流程'
    case 'refresh': return '源码审查：刷新界面后体现'
    case 'runtime': return '源码审查：可实时读取'
    default: return ''
  }
}

function debugOptionEffectClass(option: ConsoleDebugOption): string {
  switch (option.effect_status) {
    case 'invalid': return 'border-red-900/70 bg-red-950/30 text-red-100'
    case 'partial': return 'border-yellow-900/70 bg-yellow-950/25 text-yellow-100'
    case 'new_session': return 'border-blue-900/70 bg-blue-950/25 text-blue-100'
    case 'refresh': return 'border-cyan-900/70 bg-cyan-950/25 text-cyan-100'
    case 'runtime': return 'border-emerald-900/70 bg-emerald-950/25 text-emerald-100'
    default: return 'border-gray-700 bg-gray-900 text-gray-300'
  }
}

function debugOptionCardClass(option: ConsoleDebugOption): string {
  if (option.effect_status === 'invalid' && option.enabled) return 'border-red-900/60 bg-red-950/10'
  if (option.effect_status === 'partial' && option.enabled) return 'border-yellow-900/60 bg-yellow-950/10'
  return 'border-blue-900/50 bg-gray-950/70'
}

function debugOptionStatusClass(option: ConsoleDebugOption): string {
  if (!option.enabled) return 'bg-gray-700 text-gray-300'
  if (option.effect_status === 'invalid') return 'bg-red-900 text-red-100'
  if (option.effect_status === 'partial') return 'bg-yellow-900 text-yellow-100'
  if (option.effect_status === 'new_session' || option.effect_status === 'refresh') return 'bg-blue-900 text-blue-100'
  if (option.requires_debug && !option.effective) return 'bg-yellow-900 text-yellow-100'
  if (option.effective) return 'bg-emerald-900 text-emerald-100'
  if (option.enabled) return 'bg-blue-900 text-blue-100'
  return 'bg-gray-700 text-gray-300'
}

function dangerDescription(danger: ConsoleDanger): string {
  switch (danger) {
    case 'critical': return '会关闭游戏或造成明显中断，执行前请确认当前进度已保存。'
    case 'danger': return '会直接改变当前战斗进程，例如胜利、跳波、清场或移除场地对象。'
    case 'notice': return '会修改游戏状态或调试开关，通常可恢复，但仍建议确认目标数值。'
    default: return '普通查询或输出类指令。'
  }
}

function commandButtonClass(command: ConsoleCommandInfo): string {
  if (selectedName.value === command.name) return 'border-emerald-500 bg-emerald-950/50 text-emerald-100'
  if (command.danger === 'critical') return 'border-red-900/70 bg-red-950/20 text-red-100 hover:bg-red-950/40'
  if (command.danger === 'danger') return 'border-orange-900/70 bg-orange-950/20 text-orange-100 hover:bg-orange-950/40'
  return 'border-gray-700 bg-gray-900/70 text-gray-200 hover:bg-gray-800'
}

function dangerBadgeClass(danger: ConsoleDanger): string {
  switch (danger) {
    case 'critical': return 'bg-red-900 text-red-100'
    case 'danger': return 'bg-orange-900 text-orange-100'
    case 'notice': return 'bg-yellow-900 text-yellow-100'
    default: return 'bg-emerald-900 text-emerald-100'
  }
}

function dangerBadgeText(danger: ConsoleDanger): string {
  switch (danger) {
    case 'critical': return '高风险'
    case 'danger': return '会改变战局'
    case 'notice': return '修改状态'
    default: return '安全'
  }
}

function outputClass(level: ConsoleOutputLevel): string {
  switch (level) {
    case 'success': return 'text-emerald-300'
    case 'error': return 'text-red-300'
    case 'warning': return 'text-yellow-300'
    case 'info': return 'text-cyan-300'
    case 'muted': return 'text-gray-400'
    default: return 'text-gray-200'
  }
}
</script>

<template>
  <div class="h-full min-h-0 rounded-xl bg-gray-800 p-4 flex flex-col gap-4">
    <header class="shrink-0 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-base font-semibold text-white">内置指令面板</h2>
        <p class="mt-1 text-xs leading-5 text-gray-400">
          这里读取游戏自带指令，按参数生成表单。每条指令都会保留原始用法，并标注风险等级。
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button
          v-if="!isConnected"
          @click="connect"
          class="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-600"
        >连接游戏</button>
        <button
          @click="refreshCommands"
          :disabled="!isConnected"
          class="rounded-lg bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 hover:bg-gray-600 disabled:opacity-40"
        >刷新指令</button>
      </div>
    </header>

    <div v-if="!isConnected" class="rounded-lg border border-yellow-900/60 bg-yellow-950/30 px-4 py-3 text-sm text-yellow-100">
      未连接游戏。连接后会自动读取所有内置指令和参数说明。
    </div>

    <div class="rounded-lg border border-amber-800/60 bg-amber-950/30 px-4 py-3 text-sm text-amber-100">
      内置指令来自游戏原生控制台，输出以游戏为准；这些指令不代表 WsCheat 已验证功能，部分战斗指令只在特定关卡或流程中生效。
    </div>

    <div class="grid flex-1 min-h-0 grid-cols-[360px_minmax(0,1fr)] gap-4">
      <aside class="min-h-0 flex flex-col gap-3 rounded-lg border border-gray-700 bg-gray-900/50 p-3">
        <div class="space-y-2 shrink-0">
          <input
            v-model="search"
            type="text"
            placeholder="搜索指令、说明或用法"
            class="w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none placeholder-gray-600 focus:border-emerald-500"
          />
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="category in categories"
              :key="category.id"
              @click="activeCategory = category.id"
              class="rounded-md px-2.5 py-1 text-xs transition-colors"
              :class="activeCategory === category.id ? 'bg-emerald-700 text-white' : 'bg-gray-800 text-gray-400 hover:text-gray-100'"
            >{{ category.label }}</button>
          </div>
        </div>

        <div v-if="featuredCommands.length > 0" class="shrink-0 space-y-2">
          <p class="text-xs font-medium text-gray-500">常用</p>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="command in featuredCommands"
              :key="command.name"
              @click="selectCommand(command)"
              class="rounded-md border px-2 py-1.5 text-left text-xs transition-colors"
              :class="commandButtonClass(command)"
            >
              <span class="block font-mono">/{{ command.name }}</span>
              <span class="block truncate text-[11px] opacity-70">{{ command.description }}</span>
            </button>
          </div>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto space-y-1 pr-1">
          <button
            v-for="command in filteredCommands"
            :key="command.name"
            @click="selectCommand(command)"
            class="w-full rounded-lg border px-3 py-2 text-left transition-colors"
            :class="commandButtonClass(command)"
          >
            <span class="flex items-center gap-2">
              <span class="font-mono text-sm">/{{ command.name }}</span>
              <span :class="['rounded px-1.5 py-0.5 text-[10px]', dangerBadgeClass(command.danger)]">{{ dangerBadgeText(command.danger) }}</span>
            </span>
            <span class="mt-1 block text-xs leading-4 text-gray-400">{{ command.description }}</span>
          </button>
          <p v-if="filteredCommands.length === 0" class="px-2 py-6 text-center text-sm text-gray-500">
            没有匹配的指令。
          </p>
        </div>
      </aside>

      <section class="min-h-0 flex flex-col gap-4 overflow-y-auto pr-1">
        <div v-if="selectedCommand" class="rounded-lg border border-gray-700 bg-gray-900/60 p-4 space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <h3 class="font-mono text-lg font-semibold text-white">/{{ selectedCommand.name }}</h3>
                <span :class="['rounded px-2 py-0.5 text-xs', dangerBadgeClass(selectedCommand.danger)]">{{ dangerBadgeText(selectedCommand.danger) }}</span>
              </div>
              <p class="mt-2 text-sm leading-6 text-gray-300">{{ selectedCommand.description }}</p>
            </div>
            <button
              @click="executeSelected"
              :disabled="!canSend || !!formError"
              class="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-40"
            >执行指令</button>
          </div>

          <div class="grid gap-3 lg:grid-cols-2">
            <div class="rounded-lg border border-gray-700 bg-gray-950/70 p-3">
              <p class="text-xs font-medium text-gray-500">原始用法</p>
              <code class="mt-2 block rounded bg-gray-900 px-3 py-2 font-mono text-sm text-cyan-200">{{ selectedCommand.usage }}</code>
            </div>
            <div class="rounded-lg border border-gray-700 bg-gray-950/70 p-3">
              <p class="text-xs font-medium text-gray-500">即将执行</p>
              <code class="mt-2 block rounded bg-gray-900 px-3 py-2 font-mono text-sm text-emerald-200">{{ previewInput }}</code>
            </div>
          </div>

          <div class="rounded-lg border border-gray-700 bg-gray-950/60 p-3 text-sm leading-6 text-gray-300">
            <span class="text-gray-500">影响：</span>{{ dangerText }}
          </div>

          <div v-if="showDebugSwitches" class="rounded-lg border border-blue-900/60 bg-blue-950/20 p-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="text-sm font-medium text-blue-100">调试开关</p>
                <p class="mt-1 text-xs leading-5 text-blue-100/70">
                  状态来自游戏内置 debuglist。部分开关需要调试总开关；源码审查发现可能无效或只在特定时机生效的项目会直接标出。
                </p>
              </div>
              <div class="flex items-center gap-2">
                <span
                  class="rounded px-2 py-1 text-xs"
                  :class="debugMasterEnabled ? 'bg-emerald-900 text-emerald-100' : 'bg-gray-700 text-gray-300'"
                >调试总开关：{{ debugMasterEnabled ? '已开启' : '未开启' }}</span>
                <button
                  @click="refreshCommands"
                  :disabled="!isConnected"
                  class="rounded bg-blue-900/60 px-2.5 py-1 text-xs text-blue-100 hover:bg-blue-800 disabled:opacity-40"
                >刷新状态</button>
              </div>
            </div>
            <div class="mt-3 grid grid-cols-1 gap-2 xl:grid-cols-2">
              <div
                v-for="option in debugOptions"
                :key="option.key"
                class="rounded-lg border p-3"
                :class="debugOptionCardClass(option)"
              >
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <p class="truncate text-sm font-medium text-gray-100">{{ option.label }}</p>
                    <p class="mt-1 font-mono text-xs text-blue-200">{{ option.key }}</p>
                  </div>
                  <span
                    class="shrink-0 rounded px-2 py-0.5 text-xs"
                    :class="debugOptionStatusClass(option)"
                  >{{ debugOptionStatusText(option) }}</span>
                </div>
                <p
                  v-if="debugOptionEffectText(option)"
                  class="mt-2 rounded border px-2 py-1 text-xs leading-5"
                  :class="debugOptionEffectClass(option)"
                >{{ debugOptionEffectText(option) }}</p>
                <p v-if="option.note" class="mt-2 text-xs leading-5 text-gray-400">{{ option.note }}</p>
                <p v-if="option.requires_debug" class="mt-1 text-xs text-yellow-200/80">前置：需要调试总开关。</p>
                <div class="mt-3 grid grid-cols-3 gap-1.5">
                  <button
                    @click="applyDebugOption(option, 'on')"
                    :disabled="!canSend || option.enabled"
                    class="rounded bg-emerald-800 px-2 py-1.5 text-xs text-white hover:bg-emerald-700 disabled:opacity-40"
                  >开启</button>
                  <button
                    @click="applyDebugOption(option, 'off')"
                    :disabled="!canSend || !option.enabled"
                    class="rounded bg-gray-700 px-2 py-1.5 text-xs text-gray-100 hover:bg-gray-600 disabled:opacity-40"
                  >关闭</button>
                  <button
                    @click="applyDebugOption(option, 'toggle')"
                    :disabled="!canSend"
                    class="rounded bg-blue-800 px-2 py-1.5 text-xs text-white hover:bg-blue-700 disabled:opacity-40"
                  >切换</button>
                </div>
                <button
                  v-if="selectedCommand.name === 'debug'"
                  @click="fillDebugOption(option.key)"
                  class="mt-2 text-xs text-blue-300 hover:text-blue-100"
                >填入上方参数表单</button>
              </div>
            </div>
          </div>

          <div v-if="selectedCommand.args.length > 0" class="space-y-3">
            <div
              v-for="arg in selectedCommand.args"
              :key="arg.name"
              class="rounded-lg border border-gray-700 bg-gray-950/50 p-3"
            >
              <label class="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-200">
                <span class="font-mono">{{ arg.name }}</span>
                <span class="rounded bg-gray-800 px-1.5 py-0.5 text-[11px] text-gray-400">{{ argLabel(arg) }}</span>
              </label>
              <p v-if="arg.description" class="mt-1 text-xs leading-5 text-gray-400">{{ arg.description }}</p>
              <div class="mt-2">
                <label v-if="arg.type === 'bool'" class="inline-flex items-center gap-2 text-sm text-gray-300">
                  <input v-model="formValues[arg.name]" type="checkbox" class="accent-emerald-500" />
                  开启
                </label>
                <input
                  v-else-if="arg.type === 'int' || arg.type === 'float'"
                  v-model="formValues[arg.name]"
                  type="number"
                  :step="inputStep(arg)"
                  class="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-gray-100 outline-none focus:border-emerald-500"
                />
                <input
                  v-else
                  v-model="formValues[arg.name]"
                  type="text"
                  class="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-gray-100 outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>
          <p v-else class="rounded-lg border border-gray-700 bg-gray-950/50 px-3 py-2 text-sm text-gray-400">
            该指令不需要填写参数。
          </p>

          <p v-if="formError" class="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-100">
            {{ formError }}
          </p>
        </div>

        <div v-else class="rounded-lg border border-gray-700 bg-gray-900/60 p-6 text-center text-gray-500">
          连接游戏并刷新后会显示内置指令。
        </div>

        <div class="rounded-lg border border-gray-700 bg-gray-900/60 p-4 space-y-3">
          <div class="flex items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-semibold text-gray-200">高级输入</h3>
              <p class="mt-1 text-xs text-gray-500">保留原始命令入口，适合粘贴 `/help`、`/debuglist` 或临时测试命令。</p>
            </div>
            <button
              @click="executeRaw"
              :disabled="!canSend || !rawInput.trim()"
              class="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-600 disabled:opacity-40"
            >发送</button>
          </div>
          <input
            v-model="rawInput"
            @keydown.enter.prevent="executeRaw"
            type="text"
            placeholder="例如 /help 或 /timescale 0.5"
            class="w-full rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 font-mono text-sm text-gray-100 outline-none placeholder-gray-600 focus:border-blue-500"
          />
        </div>

        <div class="min-h-[240px] rounded-lg border border-gray-700 bg-gray-950/80 p-4 flex flex-col">
          <div class="mb-2 flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-gray-200">执行反馈</h3>
            <button
              @click="clearOutputs"
              :disabled="outputs.length === 0"
              class="rounded bg-gray-800 px-2 py-1 text-xs text-gray-400 hover:text-white disabled:opacity-40"
            >清空</button>
          </div>
          <div ref="outputContainer" class="min-h-0 flex-1 overflow-y-auto space-y-1 rounded bg-gray-900 p-3 select-text">
            <p v-if="outputs.length === 0" class="text-sm text-gray-600">执行指令后会在这里显示游戏控制台输出。</p>
            <p
              v-for="entry in outputs"
              :key="entry.id"
              class="font-mono text-xs leading-5"
              :class="outputClass(entry.level)"
            >
              <span class="mr-2 text-gray-600">[{{ entry.time }}]</span>{{ entry.text }}
            </p>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
