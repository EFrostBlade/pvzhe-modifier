<script setup lang="ts">
/**
 * 子弹类型编辑器 (共享组件)
 * 用于 FieldFireComponent 和 BaseFireOverride
 */
import { ref, computed, watch } from 'vue'
import SectionCard from './SectionCard.vue'
import type { FCCheckItem, FCProjectileRef } from '../composables/useGameState'
import PropertyHint from './PropertyHint.vue'
import { useIncrementalList } from '../composables/useIncrementalList'
import IncrementalListFooter from './IncrementalListFooter.vue'

const props = withDefaults(defineProps<{
  checks?: FCCheckItem[]
  knownBullets?: string[]
  disabled?: boolean
  allowRandom?: boolean
  applyLabel?: string
}>(), { checks: () => [], knownBullets: () => [], disabled: false, allowRandom: true, applyLabel: '应用子弹类型' })

const emit = defineEmits<{
  apply: [params: { bullet?: string; random?: boolean; random_pool?: string[]; check_id: number }]
}>()

const bulletMode    = ref<'fixed' | 'random' | 'pool'>('fixed')
const bulletCheckId = ref(-1)
watch(() => props.allowRandom, allowed => {
  if (!allowed && bulletMode.value !== 'fixed') bulletMode.value = 'fixed'
})

// ── fixed mode ────────────────────────────────────────────────────────────────
const fixedValue  = ref('')   // actual bullet name to send
const fixedSearch = ref('')   // search input display text
const fixedOpen   = ref(false)

const fixedFiltered = computed(() => {
  const q = fixedSearch.value.toLowerCase()
  return (props.knownBullets ?? []).filter(b => !q || b.toLowerCase().includes(q))
})
const {
  items: visibleFixedBullets,
  total: fixedBulletCount,
  loadMore: loadMoreFixedBullets
} = useIncrementalList(fixedFiltered)

function fixedSelect(b: string) {
  fixedValue.value  = b
  fixedSearch.value = b
  fixedOpen.value   = false
}
function onFixedFocus() { fixedOpen.value = true }
function onFixedBlur()  { setTimeout(() => { fixedOpen.value = false }, 150) }
function onFixedInput() { fixedOpen.value = true; fixedValue.value = fixedSearch.value }

// ── pool mode ─────────────────────────────────────────────────────────────────
const poolItems  = ref<string[]>([])
const poolSearch = ref('')
const poolOpen   = ref(false)

const poolFiltered = computed(() => {
  const q = poolSearch.value.toLowerCase()
  return (props.knownBullets ?? []).filter(b =>
    (!q || b.toLowerCase().includes(q)) && !poolItems.value.includes(b)
  )
})
const {
  items: visiblePoolBullets,
  total: poolBulletCount,
  loadMore: loadMorePoolBullets
} = useIncrementalList(poolFiltered)

function poolAdd(b: string)    { if (b && !poolItems.value.includes(b)) poolItems.value.push(b) }
function poolAddSearch()       { const v = poolSearch.value.trim(); poolAdd(v); poolSearch.value = '' }
function poolRemove(b: string) { poolItems.value = poolItems.value.filter(x => x !== b) }
function onPoolFocus() { poolOpen.value = true }
function onPoolBlur()  { setTimeout(() => { poolOpen.value = false }, 150) }

// ── helpers ───────────────────────────────────────────────────────────────────
function bulletLabel(p: FCProjectileRef | undefined): string {
  if (!p) return '—'
  if (p.type === 'single') return p.bullet ?? '—'
  if (p.type === 'weight') return `随机池(${p.bullets?.length ?? 0}种)`
  return '随机'
}

function doApply() {
  const params: { bullet?: string; random?: boolean; random_pool?: string[]; check_id: number } = {
    check_id: bulletCheckId.value,
  }
  if (bulletMode.value === 'fixed') {
    if (!fixedValue.value.trim()) return
    params.bullet = fixedValue.value.trim()
  } else if (bulletMode.value === 'random') {
    params.random = true
  } else {
    if (!poolItems.value.length) return
    params.random_pool = [...poolItems.value]
  }
  emit('apply', params)
}
</script>

<template>
  <SectionCard badge="子弹" title="修改子弹类型" color="yellow">
    <div class="flex flex-col gap-3">

      <!-- 模式 + 目标检测规则 -->
      <div class="flex items-center gap-4 flex-wrap">
        <label class="flex items-center gap-1.5 text-xs cursor-pointer">
          <input type="radio" v-model="bulletMode" value="fixed"  class="accent-yellow-500" /> 固定子弹
        </label>
        <PropertyHint prop-key="bullet" label="说明" label-class="text-xs text-gray-400 shrink-0" side="right" />
        <label v-if="allowRandom" class="flex items-center gap-1.5 text-xs cursor-pointer">
          <input type="radio" v-model="bulletMode" value="random" class="accent-yellow-500" /> 纯随机
        </label>
        <PropertyHint v-if="allowRandom" prop-key="random" label="说明" label-class="text-xs text-gray-400 shrink-0" side="right" />
        <label v-if="allowRandom" class="flex items-center gap-1.5 text-xs cursor-pointer">
          <input type="radio" v-model="bulletMode" value="pool"   class="accent-yellow-500" /> 自定义池
        </label>
        <PropertyHint v-if="allowRandom" prop-key="random_pool" label="说明" label-class="text-xs text-gray-400 shrink-0" side="right" />
        <div class="flex items-center gap-1.5 ml-auto text-xs text-gray-400">
          <PropertyHint prop-key="check_id" label="目标检测规则" label-class="text-xs text-gray-400 shrink-0" />
          <select v-model.number="bulletCheckId" class="bg-gray-600 rounded px-2 py-0.5 text-xs outline-none">
            <option :value="-1">全部</option>
            <option v-for="c in (checks ?? [])" :key="c.check_id" :value="c.check_id">
              #{{ c.check_id }} ({{ bulletLabel(c.projectile) }})
            </option>
          </select>
        </div>
      </div>

      <!-- fixed mode：可搜索内联展开列表 -->
      <template v-if="bulletMode === 'fixed'">
        <input
          v-model="fixedSearch"
          @focus="onFixedFocus"
          @blur="onFixedBlur"
          @input="onFixedInput"
          placeholder="搜索或输入子弹名..."
          class="w-full px-3 py-1.5 bg-gray-600 rounded-lg text-sm font-mono outline-none focus:ring-1 focus:ring-yellow-500"
        />
        <!-- inline 展开列表，随内容撑高父容器 -->
        <div v-if="fixedOpen" class="border border-gray-600 rounded-lg overflow-hidden bg-gray-800">
          <div class="max-h-52 overflow-y-auto">
            <button
              v-for="b in visibleFixedBullets"
              :key="b"
              @mousedown.prevent="fixedSelect(b)"
              class="w-full text-left px-3 py-1.5 text-xs font-mono hover:bg-gray-700 transition-colors"
              :class="fixedValue === b ? 'bg-yellow-700/30 text-yellow-200' : 'text-gray-300'"
            >{{ b }}</button>
            <div v-if="!fixedBulletCount && !(knownBullets ?? []).length"
                 class="px-3 py-2 text-xs text-amber-500 text-center">
              暂无子弹列表，请先查询
            </div>
            <div v-else-if="!fixedBulletCount"
                 class="px-3 py-2 text-xs text-gray-500 text-center">
              无匹配 — 输入内容将作为自定义子弹名
            </div>
            <IncrementalListFooter :shown="visibleFixedBullets.length" :total="fixedBulletCount" @more="loadMoreFixedBullets" />
          </div>
        </div>
        <p v-if="fixedValue && !fixedOpen" class="text-xs text-gray-400">
          已选：<span class="font-mono text-yellow-300">{{ fixedValue }}</span>
        </p>
      </template>

      <!-- pool mode：芯片列表 + 内联展开搜索 -->
      <template v-else-if="bulletMode === 'pool'">
        <!-- 当前池 -->
        <div v-if="poolItems.length" class="flex flex-wrap gap-1">
          <span
            v-for="b in poolItems" :key="b"
            class="flex items-center gap-1 text-xs font-mono bg-yellow-900/60 text-yellow-200 rounded px-2 py-0.5"
          >
            {{ b }}
            <button @click="poolRemove(b)" class="text-yellow-400 hover:text-red-400 ml-0.5 leading-none">×</button>
          </span>
        </div>
        <p v-else class="text-xs text-gray-500">池为空，请从下方选择或输入子弹名</p>

        <!-- 搜索 + 添加 -->
        <div class="flex gap-2">
          <input
            v-model="poolSearch"
            @focus="onPoolFocus"
            @blur="onPoolBlur"
            @keydown.enter.prevent="poolAddSearch"
            placeholder="搜索或输入子弹名，回车添加..."
            class="flex-1 px-3 py-1.5 bg-gray-600 rounded-lg text-xs font-mono outline-none focus:ring-1 focus:ring-yellow-500"
          />
          <button @click="poolAddSearch" :disabled="!poolSearch.trim()"
                  class="px-3 py-1.5 text-xs bg-yellow-700 hover:bg-yellow-600 rounded-lg disabled:opacity-40">+ 添加</button>
          <button @click="poolItems = []" :disabled="!poolItems.length"
                  class="px-2 py-1.5 text-xs bg-gray-600 hover:bg-gray-500 rounded-lg disabled:opacity-40">清空</button>
        </div>
        <!-- inline 展开列表 -->
        <div v-if="poolOpen && poolBulletCount" class="border border-gray-600 rounded-lg overflow-hidden bg-gray-800">
          <div class="max-h-44 overflow-y-auto">
            <button
              v-for="b in visiblePoolBullets" :key="b"
              @mousedown.prevent="() => { poolAdd(b); poolSearch = '' }"
              class="w-full text-left px-3 py-1.5 text-xs font-mono hover:bg-gray-700 transition-colors text-gray-300"
            >{{ b }}</button>
            <IncrementalListFooter :shown="visiblePoolBullets.length" :total="poolBulletCount" @more="loadMorePoolBullets" />
          </div>
        </div>
      </template>

      <!-- random mode -->
      <p v-else class="text-xs text-yellow-400">每次射击时从全部已知子弹中随机选择</p>

      <button @click="doApply" :disabled="disabled"
              class="self-start px-4 py-1.5 text-sm bg-yellow-600 hover:bg-yellow-500 rounded-lg disabled:opacity-40">
        {{ applyLabel }}
      </button>
    </div>
  </SectionCard>
</template>
