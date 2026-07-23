<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RefreshCw, Search } from 'lucide-vue-next'
import { useGameState, type FieldEntitySummary } from '@/composables/useGameState'
import { useIncrementalList } from '@/composables/useIncrementalList'
import IncrementalListFooter from '@/components/IncrementalListFooter.vue'
import { useWebSocket } from '@/composables/useWebSocket'

const emit = defineEmits<{
  'focus-change': [enabled: boolean]
}>()

const {
  isConnected,
  plants,
  zombies,
  fieldPlants,
  fieldZombies,
  selectedFieldPlant,
  selectedFieldZombie
} = useGameState()
const { sendJSON, onMessage } = useWebSocket()

const entityType = ref<'plant' | 'zombie'>('plant')
const search = ref('')
const selectedIid = ref<number | null>(null)
const pendingQuery = ref<'query_plants_field' | 'query_zombies_field' | null>(null)
const queryStatus = ref('')
let queryTimer: ReturnType<typeof setTimeout> | null = null

const summaries = computed(() => entityType.value === 'plant' ? fieldPlants.value : fieldZombies.value)
const selected = computed<Record<string, unknown> | null>(() => {
  if (selectedIid.value === null) return null
  const candidate = entityType.value === 'plant'
    ? selectedFieldPlant.value as unknown as Record<string, unknown> | null
    : selectedFieldZombie.value as unknown as Record<string, unknown> | null
  return candidate && Number(candidate.iid) === selectedIid.value ? candidate : null
})
const displayNames = computed(() => new Map((entityType.value === 'plant' ? plants.value : zombies.value).map(item => [item.name, item.display])))
const filtered = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  const matches = query
    ? summaries.value.filter(item => `${item.name} ${displayName(item.name)}`.toLocaleLowerCase().includes(query))
    : [...summaries.value]
  const selectedIndex = matches.findIndex(item => item.iid === selectedIid.value)
  if (selectedIndex > 0) matches.unshift(...matches.splice(selectedIndex, 1))
  return matches
})
const {
  items: visibleEntities,
  total: filteredEntityCount,
  loadMore: loadMoreEntities
} = useIncrementalList(filtered)
const scalarEntries = computed(() => {
  if (!selected.value) return []
  return Object.entries(selected.value)
    .filter(([key, value]) => !IDENTITY_KEYS.has(key) && (typeof value === 'number' || typeof value === 'string'))
    .map(([key, value]) => ({ key, label: FIELD_LABELS[key] || key, value }))
})
const booleanEntries = computed(() => {
  if (!selected.value) return []
  return Object.entries(selected.value)
    .filter(([, value]) => typeof value === 'boolean')
    .map(([key, value]) => ({ key, label: FIELD_LABELS[key] || key, value }))
})
const gridPos = computed(() => isRecord(selected.value?.gridPos) ? selected.value.gridPos : null)
const armor = computed(() => Array.isArray(selected.value?.armor) ? selected.value.armor.filter(isRecord) : [])

const cleanup = onMessage(data => {
  if (!isRecord(data) || data.cmd !== pendingQuery.value || (data.status !== 'ok' && data.status !== 'error')) return
  clearQueryTimer()
  pendingQuery.value = null
  queryStatus.value = data.status === 'ok' ? '查询已完成' : String(data.message || '查询失败')
})

watch(isConnected, connected => {
  if (!connected) {
    clearQueryTimer()
    pendingQuery.value = null
    queryStatus.value = '连接已断开'
  }
})

onBeforeUnmount(() => {
  cleanup()
  clearQueryTimer()
})

const IDENTITY_KEYS = new Set(['iid', 'index', 'name', 'display', 'gridPos', 'globalPos', 'armor'])
const FIELD_LABELS: Record<string, string> = {
  hitpoints: '生命值', hitpointsSave: '保存血量', hitpointsBase: '基础生命',
  hitpointsNearDeath: '濒死生命', height: '高度', hitpointScale: '血量倍数',
  dealHurtScale: '伤害倍数', walkSpeedScale: '移速倍数', timeScale: '时间缩放',
  camp: '阵营', collisionFlags: '碰撞标志', config_attack: '攻击力',
  config_smashAttack: '碾压攻击', invincible: '无敌', sleep: '睡眠', wakeUp: '唤醒',
  hypnoses: '催眠', invisible: '隐形', inWater: '水中', iceSpeedDown: '冰冻减速'
}

function displayName(name: string) {
  return displayNames.value.get(name) || name
}

function queryList() {
  selectedIid.value = null
  sendFieldQuery(entityType.value === 'plant' ? 'query_plants_field' : 'query_zombies_field')
}

function selectEntity(entity: FieldEntitySummary) {
  selectedIid.value = entity.iid
  sendFieldQuery(
    entityType.value === 'plant' ? 'query_plants_field' : 'query_zombies_field',
    { iid: entity.iid }
  )
}

function setEntityType(type: 'plant' | 'zombie') {
  if (pendingQuery.value) return
  entityType.value = type
  selectedIid.value = null
}

function sendFieldQuery(cmd: 'query_plants_field' | 'query_zombies_field', filter?: Record<string, unknown>) {
  if (!isConnected.value || pendingQuery.value) return
  const payload: Record<string, unknown> = { cmd }
  if (filter) payload.filter = filter
  if (!sendJSON(payload)) return
  pendingQuery.value = cmd
  queryStatus.value = '已发送，等待场上数据'
  clearQueryTimer()
  queryTimer = setTimeout(() => {
    queryTimer = null
    pendingQuery.value = null
    queryStatus.value = '场上查询等待超时，可重试'
  }, 8000)
}

function clearQueryTimer() {
  if (queryTimer) clearTimeout(queryTimer)
  queryTimer = null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
</script>

<template>
  <div class="field-query">
    <div class="field-toolbar">
      <div class="field-segments">
        <button :class="entityType === 'plant' ? 'active' : ''" :disabled="Boolean(pendingQuery)" @click="setEntityType('plant')">植物</button>
        <button :class="entityType === 'zombie' ? 'active red' : ''" :disabled="Boolean(pendingQuery)" @click="setEntityType('zombie')">僵尸</button>
      </div>
      <label class="field-search">
        <Search :size="16" />
        <input
          v-model="search"
          placeholder="搜索名称"
          @focus="emit('focus-change', true)"
          @blur="emit('focus-change', false)"
        />
      </label>
      <button class="field-refresh" :disabled="!isConnected || Boolean(pendingQuery)" @click="queryList"><RefreshCw :size="17" />{{ pendingQuery ? '等待回包' : '查询' }}</button>
    </div>
    <p v-if="queryStatus" class="field-query-status">{{ queryStatus }}</p>

    <div class="field-layout">
      <aside class="field-list">
        <button
          v-for="entity in visibleEntities"
          :key="entity.iid"
          :class="selectedIid === entity.iid ? 'selected' : ''"
          :disabled="!isConnected || Boolean(pendingQuery)"
          @click="selectEntity(entity)"
        >
          <span class="min-w-0 flex-1">
            <b>{{ displayName(entity.name) }}</b>
            <small>{{ entity.name }}</small>
          </span>
          <em>#{{ entity.iid }}</em>
        </button>
        <p v-if="filteredEntityCount === 0">进入战斗后查询</p>
        <IncrementalListFooter :shown="visibleEntities.length" :total="filteredEntityCount" @more="loadMoreEntities" />
      </aside>

      <section class="field-detail">
        <template v-if="selected">
          <header>
            <div class="min-w-0">
              <h2>{{ selected.display || displayName(String(selected.name || '')) }}</h2>
              <p>{{ selected.name }} · #{{ selected.iid }}</p>
            </div>
            <span v-if="gridPos">格 ({{ gridPos.x }}, {{ gridPos.y }})</span>
          </header>
          <div v-if="armor.length" class="armor-row">
            <span v-for="item in armor" :key="String(item.name)">{{ item.name }} {{ item.hp }}/{{ item.maxHp }}</span>
          </div>
          <section v-if="scalarEntries.length" class="property-band">
            <h3>数值</h3>
            <dl>
              <div v-for="item in scalarEntries" :key="item.key">
                <dt>{{ item.label }}</dt><dd>{{ item.value }}</dd>
              </div>
            </dl>
          </section>
          <section v-if="booleanEntries.length" class="property-band">
            <h3>状态</h3>
            <dl>
              <div v-for="item in booleanEntries" :key="item.key">
                <dt>{{ item.label }}</dt><dd :class="item.value ? 'on' : ''">{{ item.value ? 'ON' : 'OFF' }}</dd>
              </div>
            </dl>
          </section>
        </template>
        <p v-else class="field-empty">选择目标查看详情</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.field-query { @apply border-y border-slate-800; }
.field-toolbar { @apply grid grid-cols-1 gap-2 border-b border-slate-800 bg-slate-900 p-2 sm:grid-cols-[auto_minmax(10rem,1fr)_auto]; }
.field-segments { @apply grid grid-cols-2 gap-1; }
.field-segments button { @apply min-h-10 rounded-md bg-slate-800 px-3 text-xs text-slate-400; }
.field-segments button:disabled { @apply opacity-50; }
.field-segments button.active { @apply bg-emerald-950 text-emerald-200; }
.field-segments button.active.red { @apply bg-red-950 text-red-200; }
.field-search { @apply flex min-h-10 items-center gap-2 rounded-md border border-slate-700 bg-slate-950 px-3 text-slate-500; }
.field-search input { @apply min-w-0 flex-1 bg-transparent text-xs text-white outline-none; }
.field-refresh { @apply flex min-h-10 items-center justify-center gap-2 rounded-md bg-blue-700 px-3 text-xs font-semibold disabled:opacity-40; }
.field-query-status { @apply border-b border-slate-800 bg-slate-950 px-3 py-2 text-[10px] text-slate-400; }
.field-layout { @apply grid min-h-[26rem] grid-cols-1 md:grid-cols-[minmax(13rem,30%)_minmax(0,1fr)]; }
.field-list { @apply max-h-64 overflow-y-auto border-b border-slate-800 bg-slate-900 md:max-h-none md:border-b-0 md:border-r; }
.field-list button { @apply flex min-h-14 w-full items-center gap-2 border-b border-slate-800 px-3 py-2 text-left disabled:opacity-40; }
.field-list button.selected { @apply bg-blue-950; }
.field-list b { @apply block truncate text-xs text-slate-100; }
.field-list small { @apply mt-0.5 block truncate text-[10px] text-slate-500; }
.field-list em { @apply max-w-24 shrink-0 truncate font-mono text-[9px] not-italic text-slate-600; }
.field-list > p { @apply p-6 text-center text-xs text-slate-500; }
.field-detail { @apply min-w-0 p-3; }
.field-detail > header { @apply flex items-start justify-between gap-3 border-b border-slate-800 pb-3; }
.field-detail h2 { @apply truncate text-base font-semibold; }
.field-detail header p { @apply mt-1 truncate font-mono text-[10px] text-slate-500; }
.field-detail header > span { @apply shrink-0 rounded bg-slate-800 px-2 py-1 text-xs text-slate-300; }
.armor-row { @apply flex flex-wrap gap-1 border-b border-slate-800 py-2; }
.armor-row span { @apply rounded bg-slate-800 px-2 py-1 text-[10px] text-amber-200; }
.property-band { @apply border-b border-slate-800 py-3 last:border-b-0; }
.property-band h3 { @apply mb-2 text-xs font-semibold text-slate-500; }
.property-band dl { @apply grid grid-cols-1 gap-x-5 sm:grid-cols-2; }
.property-band dl div { @apply flex min-h-8 items-center justify-between gap-3 border-b border-slate-900 text-xs; }
.property-band dt { @apply min-w-0 truncate text-slate-500; }
.property-band dd { @apply shrink-0 font-mono text-slate-300; }
.property-band dd.on { @apply text-emerald-300; }
.field-empty { @apply flex min-h-64 items-center justify-center text-xs text-slate-500; }
</style>
