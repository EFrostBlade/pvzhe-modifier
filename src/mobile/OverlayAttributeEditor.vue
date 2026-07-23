<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RefreshCw, Search } from 'lucide-vue-next'
import { useGameState } from '@/composables/useGameState'
import { useSavedGameConfig } from '@/composables/useSavedGameConfig'
import { useWebSocket } from '@/composables/useWebSocket'
import { useIncrementalList } from '@/composables/useIncrementalList'
import IncrementalListFooter from '@/components/IncrementalListFooter.vue'
import {
  GAME_CONFIG_SCHEMAS,
  normalizeConfigValue,
  serializeConfigValue,
  type ConfigFieldSchema,
  type GameConfigKind
} from '@/config/gameConfigSchemas'
import StructuredFieldInput from './StructuredFieldInput.vue'

const emit = defineEmits<{
  'focus-change': [enabled: boolean]
  'dirty-change': [dirty: boolean]
}>()

const {
  isConnected,
  configPlants,
  configZombies,
  configProjectiles,
  queryConfigPlants,
  queryConfigZombies,
  queryConfigProjectiles
} = useGameState()
const { sendJSON, onMessage } = useWebSocket()
const { saveGameConfigCommand } = useSavedGameConfig()

const kind = ref<GameConfigKind>('plant')
const search = ref('')
const selectedKey = ref('')
const scope = ref<'selected' | 'all'>('selected')
const values = ref<Record<string, unknown>>({})
const baseline = ref<Record<string, unknown>>({})
const formError = ref('')
const holding = ref(false)
const pendingApply = ref<PendingApply | null>(null)
const pendingQuery = ref<PendingQuery | null>(null)
const pendingNavigation = ref<PendingNavigation | null>(null)
const queryStatus = ref('')
let holdTimer: ReturnType<typeof setTimeout> | null = null
let pendingTimer: ReturnType<typeof setTimeout> | null = null
let queryTimer: ReturnType<typeof setTimeout> | null = null

interface PendingApply {
  commandName: string
  kind: GameConfigKind
  selectedKey: string
  appliedValues: Record<string, unknown>
  savedEntry: {
    id: string
    label: string
    command: Record<string, unknown>
  }
}

interface PendingQuery {
  commandName: string
  kind: GameConfigKind
  key: string
}

type PendingNavigation =
  | { type: 'kind'; kind: GameConfigKind }
  | { type: 'config'; kind: GameConfigKind; key: string }

const schema = computed(() => GAME_CONFIG_SCHEMAS[kind.value])
const configs = computed<Record<string, unknown>[]>(() => {
  if (kind.value === 'plant') return configPlants.value as Record<string, unknown>[]
  if (kind.value === 'zombie') return configZombies.value as Record<string, unknown>[]
  return configProjectiles.value as Record<string, unknown>[]
})
const selected = computed(() => configs.value.find(item => itemKey(item) === selectedKey.value) ?? null)
const hasDetail = computed(() => selected.value !== null && selected.value[schema.value.detailSentinel] !== undefined)
const filteredConfigs = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  const matches = query
    ? configs.value.filter(item => `${item.display ?? ''} ${itemKey(item)} ${item.configName ?? ''}`.toLocaleLowerCase().includes(query))
    : [...configs.value]
  const selectedIndex = matches.findIndex(item => itemKey(item) === selectedKey.value)
  if (selectedIndex > 0) matches.unshift(...matches.splice(selectedIndex, 1))
  return matches
})
const {
  items: visibleConfigs,
  total: filteredConfigCount,
  loadMore: loadMoreConfigs
} = useIncrementalList(filteredConfigs)
const visibleFields = computed(() => schema.value.fields.filter(field => selected.value && field.key in selected.value))
const groups = computed(() => Array.from(new Set(visibleFields.value.map(field => field.group))))
const dirtyFields = computed(() => visibleFields.value.filter(field => stable(values.value[field.key]) !== stable(baseline.value[field.key])))
const busy = computed(() => pendingApply.value !== null || pendingQuery.value !== null)
const interactionLocked = computed(() => busy.value || pendingNavigation.value !== null)
const pendingNavigationLabel = computed(() => {
  const pending = pendingNavigation.value
  if (!pending) return ''
  if (pending.type === 'kind') return GAME_CONFIG_SCHEMAS[pending.kind].label
  const item = configs.value.find(config => itemKey(config) === pending.key)
  return item ? itemLabel(item) : pending.key
})

watch(() => dirtyFields.value.length > 0, dirty => emit('dirty-change', dirty), { immediate: true })

watch(kind, () => {
  selectedKey.value = ''
  values.value = {}
  baseline.value = {}
  formError.value = ''
  queryListIfEmpty()
})

watch(selected, item => {
  if (!item || !hasDetail.value) return
  if (dirtyFields.value.length > 0) return
  const next: Record<string, unknown> = {}
  for (const field of schema.value.fields) {
    if (field.key in item) next[field.key] = normalizeConfigValue(field, item[field.key])
  }
  values.value = next
  baseline.value = cloneValue(next)
  formError.value = ''
})

const cleanupMessage = onMessage(data => {
  if (!isRecord(data) || !pendingApply.value) return
  const pending = pendingApply.value
  if (data.cmd !== pending.commandName || (data.status !== 'ok' && data.status !== 'error')) return
  clearPendingTimer()
  pendingApply.value = null

  if (data.status === 'error') {
    if (kind.value === pending.kind && selectedKey.value === pending.selectedKey) {
      formError.value = String(data.message || '修改失败，表单内容已保留')
    }
    return
  }

  saveGameConfigCommand(pending.savedEntry)
  if (kind.value !== pending.kind || selectedKey.value !== pending.selectedKey) return
  baseline.value = cloneValue(pending.appliedValues)
  queryDetail(pending.kind, pending.selectedKey)
})

const cleanupQueryMessage = onMessage(data => {
  if (!isRecord(data) || !pendingQuery.value) return
  const pending = pendingQuery.value
  if (data.cmd !== pending.commandName || (data.status !== 'ok' && data.status !== 'error')) return
  clearQueryTimer()
  pendingQuery.value = null
  queryStatus.value = data.status === 'ok'
    ? pending.key ? '配置详情已更新' : '配置列表已更新'
    : String(data.message || (pending.key ? '配置详情查询失败' : '配置列表查询失败'))
})

onMounted(queryListIfEmpty)
onBeforeUnmount(() => {
  cancelHold()
  clearPendingTimer()
  clearQueryTimer()
  pendingNavigation.value = null
  cleanupMessage()
  cleanupQueryMessage()
  emit('dirty-change', false)
})

watch(isConnected, connected => {
  if (connected) {
    queryListIfEmpty()
    return
  }
  cancelHold()
  clearPendingTimer()
  clearQueryTimer()
  pendingApply.value = null
  pendingQuery.value = null
  pendingNavigation.value = null
  formError.value = '连接已断开，表单内容已保留'
  queryStatus.value = '连接已断开'
})

function queryListIfEmpty() {
  if (!isConnected.value || configs.value.length > 0) return
  queryCurrentList()
}

function queryCurrentList() {
  if (dirtyFields.value.length > 0) return
  sendConfigQuery(kind.value)
}

function requestKind(nextKind: GameConfigKind) {
  if (interactionLocked.value || nextKind === kind.value) return
  if (dirtyFields.value.length > 0) {
    pendingNavigation.value = { type: 'kind', kind: nextKind }
    return
  }
  kind.value = nextKind
}

function requestConfig(item: Record<string, unknown>) {
  if (interactionLocked.value) return
  const key = itemKey(item)
  if (key === selectedKey.value) return
  if (dirtyFields.value.length > 0) {
    pendingNavigation.value = { type: 'config', kind: kind.value, key }
    return
  }
  selectConfig(item)
}

function selectConfig(item: Record<string, unknown>) {
  const key = itemKey(item)
  selectedKey.value = key
  values.value = {}
  baseline.value = {}
  formError.value = ''
  if (item[schema.value.detailSentinel] !== undefined) return
  sendConfigQuery(kind.value, key)
}

function confirmPendingNavigation() {
  const request = pendingNavigation.value
  if (!request) return
  pendingNavigation.value = null
  values.value = {}
  baseline.value = {}
  formError.value = ''
  if (request.type === 'kind') {
    kind.value = request.kind
    return
  }
  const item = configs.value.find(config => itemKey(config) === request.key)
  if (item) selectConfig(item)
}

function cancelPendingNavigation() {
  pendingNavigation.value = null
}

function itemKey(item: Record<string, unknown>) {
  return String(item[schema.value.keyField] ?? '')
}

function itemLabel(item: Record<string, unknown>) {
  return String(item.display || itemKey(item))
}

function fieldsForGroup(group: string) {
  return visibleFields.value.filter(field => field.group === group)
}

function updateField(field: ConfigFieldSchema, value: unknown) {
  values.value = { ...values.value, [field.key]: value }
}

function resetChanges() {
  values.value = cloneValue(baseline.value)
  formError.value = ''
}

function beginApply() {
  if (pendingApply.value) return
  if (scope.value !== 'all') {
    applyChanges()
    return
  }
  cancelHold()
  holding.value = true
  holdTimer = setTimeout(() => {
    holdTimer = null
    holding.value = false
    applyChanges()
  }, 600)
}

function cancelHold() {
  if (holdTimer) clearTimeout(holdTimer)
  holdTimer = null
  holding.value = false
}

function applyChanges() {
  formError.value = ''
  if (!isConnected.value || pendingApply.value || !hasDetail.value || dirtyFields.value.length === 0) return
  const props: Record<string, unknown> = {}
  for (const field of dirtyFields.value) {
    const serialized = serializeConfigValue(field, values.value[field.key])
    if (field.type === 'number' && !Number.isFinite(serialized)) {
      formError.value = `${field.label} 需要有效数字`
      return
    }
    props[field.key] = serialized
  }

  const filter = scope.value === 'selected' ? { name: selectedKey.value } : undefined
  const command = filter
    ? { cmd: schema.value.modifyCommand, props, filter }
    : { cmd: schema.value.modifyCommand, props }
  const pending: PendingApply = {
    commandName: schema.value.modifyCommand,
    kind: kind.value,
    selectedKey: selectedKey.value,
    appliedValues: cloneValue(values.value),
    savedEntry: {
      id: `${schema.value.modifyCommand}:${filter?.name ?? '*'}`,
      label: filter ? `${schema.value.label} ${itemLabel(selected.value!)}` : `全部${schema.value.label}`,
      command
    }
  }
  if (!sendJSON(command)) {
    formError.value = '发送失败，表单内容已保留'
    return
  }
  pendingApply.value = pending
  clearPendingTimer()
  pendingTimer = setTimeout(() => {
    pendingTimer = null
    if (!pendingApply.value) return
    pendingApply.value = null
    formError.value = '等待游戏回包超时，表单内容已保留'
  }, 8000)
}

function queryDetail(targetKind: GameConfigKind, key: string) {
  if (!key) return
  sendConfigQuery(targetKind, key)
}

function sendConfigQuery(targetKind: GameConfigKind, key = '') {
  if (!isConnected.value || busy.value) return false
  const filter = key ? { name: key } : undefined
  const sent = targetKind === 'plant'
    ? queryConfigPlants(filter)
    : targetKind === 'zombie'
      ? queryConfigZombies(filter)
      : queryConfigProjectiles(filter)
  if (!sent) {
    queryStatus.value = '发送失败，可重试'
    return false
  }
  pendingQuery.value = { commandName: GAME_CONFIG_SCHEMAS[targetKind].queryCommand, kind: targetKind, key }
  queryStatus.value = key ? '正在加载配置详情' : '正在刷新配置列表'
  clearQueryTimer()
  queryTimer = setTimeout(() => {
    queryTimer = null
    pendingQuery.value = null
    queryStatus.value = key ? '配置详情等待超时，可重试' : '配置列表等待超时，可重试'
  }, 8000)
  return true
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clearPendingTimer() {
  if (pendingTimer) clearTimeout(pendingTimer)
  pendingTimer = null
}

function clearQueryTimer() {
  if (queryTimer) clearTimeout(queryTimer)
  queryTimer = null
}

function stable(value: unknown) {
  return JSON.stringify(value)
}

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
</script>

<template>
  <div class="attribute-editor">
    <nav class="attribute-tabs">
      <button v-for="item in (['plant', 'zombie', 'projectile'] as const)" :key="item" :disabled="interactionLocked" :class="kind === item ? 'active' : ''" @click="requestKind(item)">
        {{ GAME_CONFIG_SCHEMAS[item].label }}
      </button>
    </nav>

    <div class="attribute-layout">
      <aside class="config-list-panel">
        <div class="config-search">
          <Search :size="16" />
          <input v-model="search" placeholder="搜索配置" @focus="emit('focus-change', true)" @blur="emit('focus-change', false)" />
          <button title="刷新配置" :disabled="!isConnected || interactionLocked || dirtyFields.length > 0" @click="queryCurrentList"><RefreshCw :size="16" /></button>
        </div>
        <p v-if="queryStatus" class="config-query-status">{{ queryStatus }}</p>
        <div class="config-list">
          <button v-for="item in visibleConfigs" :key="itemKey(item)" :disabled="interactionLocked" :class="selectedKey === itemKey(item) ? 'selected' : ''" @click="requestConfig(item)">
            <b>{{ itemLabel(item) }}</b>
            <small>{{ itemKey(item) }}</small>
          </button>
          <p v-if="filteredConfigCount === 0">点击刷新加载</p>
          <IncrementalListFooter :shown="visibleConfigs.length" :total="filteredConfigCount" @more="loadMoreConfigs" />
        </div>
      </aside>

      <section class="config-editor-panel">
        <template v-if="selected && hasDetail">
          <header class="config-editor-header">
            <div class="min-w-0">
              <h2>{{ itemLabel(selected) }}</h2>
              <p>{{ selectedKey }}</p>
            </div>
            <div class="scope-control">
              <button :disabled="interactionLocked" :class="scope === 'selected' ? 'active' : ''" @click="scope = 'selected'">当前</button>
              <button :disabled="interactionLocked" :class="scope === 'all' ? 'active danger' : ''" @click="scope = 'all'">全部</button>
            </div>
          </header>

          <div class="config-fields">
            <section v-for="group in groups" :key="group" class="config-group">
              <h3>{{ group }}</h3>
              <StructuredFieldInput
                v-for="field in fieldsForGroup(group)"
                :key="field.key"
                :field="field"
                :model-value="values[field.key]"
                @update:model-value="updateField(field, $event)"
                @focus-change="emit('focus-change', $event)"
              />
            </section>
          </div>

          <footer class="config-submit-bar">
            <button class="reset" :disabled="dirtyFields.length === 0 || interactionLocked" @click="resetChanges">还原</button>
            <button
              class="apply"
              :class="scope === 'all' ? 'danger' : ''"
              :disabled="!isConnected || dirtyFields.length === 0 || interactionLocked"
              @pointerdown.prevent="beginApply"
              @pointerup.prevent="cancelHold"
              @pointercancel="cancelHold"
              @pointerleave="cancelHold"
            >{{ pendingApply ? '等待游戏回包' : holding ? '继续按住' : scope === 'all' ? `按住应用 ${dirtyFields.length} 项` : `应用 ${dirtyFields.length} 项` }}</button>
          </footer>
          <p v-if="formError" class="config-error">{{ formError }}</p>
        </template>
        <div v-else-if="selected" class="config-empty">{{ pendingQuery?.key ? '加载详情中' : queryStatus || '详情未加载，可重新选择' }}</div>
        <div v-else class="config-empty">选择配置</div>
      </section>
    </div>
    <section v-if="pendingNavigation" class="config-navigation-confirm" role="alertdialog" aria-label="放弃属性修改确认">
      <div>
        <b>存在未应用修改</b>
        <span>切换到 {{ pendingNavigationLabel }}</span>
      </div>
      <button class="keep" @click="cancelPendingNavigation">保留修改</button>
      <button class="discard" @click="confirmPendingNavigation">放弃并切换</button>
    </section>
  </div>
</template>

<style scoped>
.attribute-editor { @apply border-y border-slate-800; }
.attribute-tabs { @apply grid grid-cols-3 gap-1 border-b border-slate-800 bg-slate-900 p-2; }
.attribute-tabs button { @apply min-h-10 rounded-md text-xs text-slate-400; }
.attribute-tabs button:disabled { @apply opacity-50; }
.attribute-tabs button.active { @apply bg-blue-700 text-white; }
.attribute-layout { @apply grid min-h-[32rem] grid-cols-1 md:grid-cols-[minmax(13rem,30%)_minmax(0,1fr)]; }
.config-list-panel { @apply flex max-h-72 flex-col border-b border-slate-800 bg-slate-900 md:max-h-none md:border-b-0 md:border-r; }
.config-search { @apply flex min-h-12 items-center gap-2 border-b border-slate-800 px-3 text-slate-500; }
.config-search input { @apply min-w-0 flex-1 bg-transparent text-xs text-white outline-none; }
.config-search button { @apply flex h-9 w-9 items-center justify-center rounded-md active:bg-slate-800; }
.config-search button:disabled { @apply opacity-40; }
.config-query-status { @apply m-0 border-b border-slate-800 px-3 py-2 text-[10px] text-slate-500; }
.config-list { @apply flex-1 overflow-y-auto; }
.config-list button { @apply min-h-14 w-full border-b border-slate-800 px-3 py-2 text-left; }
.config-list button:disabled { @apply opacity-50; }
.config-list button.selected { @apply bg-blue-950; }
.config-list b { @apply block truncate text-xs text-slate-200; }
.config-list small { @apply mt-0.5 block truncate font-mono text-[9px] text-slate-600; }
.config-list > p { @apply p-6 text-center text-xs text-slate-500; }
.config-editor-panel { @apply flex min-h-[28rem] min-w-0 flex-col; }
.config-editor-header { @apply flex min-h-14 items-center justify-between gap-3 border-b border-slate-800 px-3; }
.config-editor-header h2 { @apply truncate text-sm font-semibold; }
.config-editor-header p { @apply mt-0.5 truncate font-mono text-[9px] text-slate-600; }
.scope-control { @apply grid shrink-0 grid-cols-2 gap-1 rounded-md bg-slate-900 p-1; }
.scope-control button { @apply min-h-8 rounded px-2 text-[10px] text-slate-500; }
.scope-control button.active { @apply bg-blue-700 text-white; }
.scope-control button.active.danger { @apply bg-red-800; }
.config-fields { @apply min-h-0 flex-1 overflow-y-auto px-3; }
.config-group { @apply border-b border-slate-800 py-2 last:border-b-0; }
.config-group > h3 { @apply sticky top-0 z-10 bg-slate-950 py-2 text-xs font-semibold text-slate-500; }
.config-submit-bar { @apply grid grid-cols-[auto_minmax(0,1fr)] gap-2 border-t border-slate-800 bg-slate-900 p-2; }
.config-submit-bar button { @apply min-h-11 rounded-md px-4 text-xs font-semibold disabled:opacity-40; }
.config-submit-bar .reset { @apply bg-slate-800 text-slate-300; }
.config-submit-bar .apply { @apply bg-emerald-700 text-white; }
.config-submit-bar .apply.danger { @apply bg-red-800; }
.config-error { @apply bg-red-950 px-3 py-2 text-xs text-red-200; }
.config-empty { @apply flex min-h-72 flex-1 items-center justify-center text-xs text-slate-500; }
.config-navigation-confirm { @apply sticky bottom-0 z-30 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-t border-amber-700 bg-slate-950 p-2 shadow-2xl; }
.config-navigation-confirm div { @apply min-w-0; }
.config-navigation-confirm b { @apply block text-xs text-amber-200; }
.config-navigation-confirm span { @apply mt-0.5 block truncate text-[10px] text-slate-500; }
.config-navigation-confirm button { @apply min-h-10 rounded-md px-3 text-xs font-semibold disabled:opacity-40; }
.config-navigation-confirm .keep { @apply bg-slate-800 text-slate-200; }
.config-navigation-confirm .discard { @apply bg-red-800 text-white; }

@media (max-width: 520px) {
  .config-navigation-confirm { @apply grid-cols-2; }
  .config-navigation-confirm div { @apply col-span-2; }
}
</style>
