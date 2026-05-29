<script setup lang="ts">
/**
 * 僵尸基础配置编辑器
 * 对应 API: query_config_zombies / modify_config_zombies
 */
import { ref, computed, watch } from 'vue'
import { useGameState } from '../composables/useGameState'
import { useSavedGameConfig } from '../composables/useSavedGameConfig'
import { propertyTitle } from '../utils/propertyTooltips'

const { isConnected, configZombies, queryConfigZombies, modifyConfigZombies } = useGameState()
const { saveGameConfigCommand } = useSavedGameConfig()

const searchConfig = ref('')
const selectedKey  = ref<string | null>(null)
const modifyScope  = ref<'selected' | 'all'>('selected')
const isLoadingDetail = ref(false)

const hasDetail = computed(() =>
  selected.value !== null && (selected.value as any).hitpoints !== undefined
)

function selectConfig(key: string) {
  selectedKey.value = key
  editFields.value = {}
  baselineFields.value = {}
  formError.value = ''
  const item = configZombies.value.find(c => c.packetName === key) as any
  if (item?.hitpoints === undefined) {
    isLoadingDetail.value = true
    queryConfigZombies({ name: key })
  } else {
    isLoadingDetail.value = false
  }
}

const filteredConfigs = computed(() => {
  const q = searchConfig.value.toLowerCase()
  if (!q) return configZombies.value
  return configZombies.value.filter(c =>
    String(c.display ?? '').toLowerCase().includes(q) ||
    c.packetName.toLowerCase().includes(q) ||
    String(c.configName ?? '').toLowerCase().includes(q)
  )
})

const selected = computed(() =>
  configZombies.value.find(c => c.packetName === selectedKey.value) ?? null
)

const editFields = ref<Record<string, string>>({})
const baselineFields = ref<Record<string, string>>({})
const formError = ref('')

function formatEditValue(value: unknown) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function parseJsonValue(raw: string, key: string) {
  try { return JSON.parse(raw) }
  catch { throw new Error(`${labelForKey(key)} 需要填写合法 JSON`) }
}

const numericProps = [
  { key: 'hitpoints', label: '生命值' },
  { key: 'hitpointsNearDeath', label: '濒死生命' },
  { key: 'height', label: '高度' },
  { key: 'homeWorld', label: '所属世界' },
  { key: 'cost', label: '费用' },
  { key: 'costNight', label: '夜晚费用' },
  { key: 'costRise', label: '费用增量' },
  { key: 'costMultiple', label: '费用倍率' },
  { key: 'packetCooldown', label: '冷却时间' },
  { key: 'startingCooldown', label: '初始冷却' },
  { key: 'physique', label: '体质' },
  { key: 'attack', label: '攻击力' },
  { key: 'smashAttack', label: '碾压攻击' },
  { key: 'weight', label: '重量' },
  { key: 'wavePointCost', label: '波次消耗点' },
  { key: 'collisionFlags', label: '碰撞标志' },
  { key: 'maskFlags', label: '遮罩标志' },
  { key: 'unUseBuffFlags', label: '未使用Buff' },
  { key: 'physiqueTypeFlags', label: '体质标志' },
  { key: 'elementFlags', label: '元素标志' },
  { key: 'explosionHurt', label: '爆炸伤害' },
  { key: 'smashHurt', label: '碾压伤害' },
  { key: 'dragHurt', label: '拖动伤害' },
  { key: 'spikeHurt', label: '尖刺伤害' },
  { key: 'biteHurt', label: '咬伤' },
]

const overrideProps = [
  { key: 'overrideCost', label: '覆盖费用' },
  { key: 'overridePacketCooldown', label: '覆盖冷却' },
  { key: 'overrideStartingCooldown', label: '覆盖初始冷却' },
  { key: 'overrideCostRise', label: '覆盖费用增量' },
  { key: 'overrideWeight', label: '覆盖重量' },
  { key: 'overrideWavePointCost', label: '覆盖波次消耗' },
]

const boolProps = [
  { key: 'warnningLineFliter', label: '警戒行过滤' },
  { key: 'canDragIntoWater', label: '可拖入水' },
  { key: 'canImitate', label: '可模仿' },
  { key: 'canCopy', label: '可复制' },
  { key: 'canSpawnPlantfood', label: '能触发植物食品' },
  { key: 'preview', label: '预览生成' },
]

const textProps = [
  { key: 'sleepTime', label: '睡眠时间' },
  { key: 'impactAudio', label: '受击音效' },
]

const jsonProps = [
  { key: 'excludeLineGridType', label: '排除行格类型' },
  { key: 'spawnLineNeed', label: '生成行需求' },
]

const allPropKeys = [
  ...numericProps.map(p => p.key),
  ...overrideProps.map(p => p.key),
  ...boolProps.map(p => p.key),
  ...textProps.map(p => p.key),
  ...jsonProps.map(p => p.key),
]
const propLabelMap = new Map([
  ...numericProps, ...overrideProps, ...boolProps, ...textProps, ...jsonProps,
].map(p => [p.key, p.label]))
const dirtyKeys = computed(() => allPropKeys.filter(key => editFields.value[key] !== baselineFields.value[key]))

function labelForKey(key: string) {
  return propLabelMap.get(key) ?? key
}
const boolKeySet = new Set(boolProps.map(p => p.key))
const textKeySet = new Set(textProps.map(p => p.key))
const jsonKeySet = new Set(jsonProps.map(p => p.key))

watch(selected, (c) => {
  if (!c || (c as any).hitpoints === undefined) return
  isLoadingDetail.value = false
  const f: Record<string, string> = {}
  for (const key of allPropKeys) {
    const v = c[key]
    f[key] = formatEditValue(v)
  }
  editFields.value = f
  baselineFields.value = { ...f }
  formError.value = ''
})

function applyModify() {
  const props: Record<string, unknown> = {}
  formError.value = ''
  if (!hasDetail.value || isLoadingDetail.value) return
  for (const key of dirtyKeys.value) {
    const raw = editFields.value[key]
    if (raw === '' || raw === undefined) continue
    if (boolKeySet.has(key)) {
      props[key] = raw === 'true'
    } else if (textKeySet.has(key)) {
      props[key] = raw
    } else if (jsonKeySet.has(key)) {
      try {
        props[key] = parseJsonValue(raw, key)
      } catch (err) {
        formError.value = err instanceof Error ? err.message : String(err)
        return
      }
    } else {
      const n = Number(raw)
      if (Number.isNaN(n)) {
        formError.value = `${labelForKey(key)} 需要填写数字`
        return
      }
      props[key] = n
    }
  }
  if (Object.keys(props).length === 0) {
    formError.value = dirtyKeys.value.length ? '修改项为空，不会提交' : '没有需要提交的修改'
    return
  }
  const filter = modifyScope.value === 'selected' && selectedKey.value
    ? { name: selectedKey.value } : undefined
  modifyConfigZombies(props, filter)
  saveGameConfigCommand({
    id: `modify_config_zombies:${filter?.name ?? '*'}`,
    label: filter ? `僵尸配置 ${selected.value?.display ?? filter.name}` : '全部僵尸配置',
    command: filter ? { cmd: 'modify_config_zombies', props, filter } : { cmd: 'modify_config_zombies', props },
  })
  baselineFields.value = { ...editFields.value }
}
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden p-3 gap-2">

    <div class="flex items-center gap-2 shrink-0">
      <button @click="queryConfigZombies()" :disabled="!isConnected"
        class="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 rounded disabled:opacity-40">
        查询配置
      </button>
      <span class="text-xs text-gray-500">共 {{ configZombies.length }} 种僵尸配置</span>
    </div>

    <div class="flex-1 min-h-0 flex gap-3">

      <!-- 左：列表 -->
      <div class="w-56 shrink-0 flex flex-col rounded-lg overflow-hidden border border-gray-700">
        <div class="px-2 py-1.5 bg-gray-700 shrink-0">
          <input v-model="searchConfig" placeholder="搜索名称..."
            class="w-full px-2 py-1 bg-gray-600 rounded text-xs outline-none" />
        </div>
        <div class="flex-1 overflow-y-auto">
          <div
            v-for="c in filteredConfigs" :key="c.packetName"
            @click="selectConfig(c.packetName)"
            class="px-2 py-1.5 cursor-pointer border-b border-gray-700/50 transition-colors"
            :class="selectedKey === c.packetName ? 'bg-red-700/30 text-white' : 'hover:bg-gray-700/50'"
          >
            <div class="text-sm font-medium truncate">{{ c.display }}</div>
            <div class="text-[11px] text-gray-500 truncate">{{ c.packetName }}</div>
          </div>
          <div v-if="configZombies.length === 0" class="p-4 text-sm text-gray-500 text-center">
            点击"查询配置"加载
          </div>
        </div>
      </div>

      <!-- 右：属性编辑 -->
      <div class="flex-1 min-w-0 flex flex-col gap-2 overflow-hidden">
        <template v-if="selected && hasDetail">
          <div class="flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2">
              <div>
                <span class="font-semibold text-sm">{{ selected.display }}</span>
                <span class="text-xs text-gray-500 ml-2">{{ selected.packetName }}</span>
              </div>
              <span v-if="isLoadingDetail" class="text-xs text-blue-400 animate-pulse">加载中...</span>
            </div>
            <div class="flex items-center gap-1 text-xs">
              <span class="text-gray-500">范围：</span>
              <button @click="modifyScope = 'selected'"
                class="px-2 py-0.5 rounded transition-colors"
                :class="modifyScope === 'selected' ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">
                仅选中
              </button>
              <button @click="modifyScope = 'all'"
                class="px-2 py-0.5 rounded transition-colors"
                :class="modifyScope === 'all' ? 'bg-orange-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">
                全部僵尸
              </button>
            </div>
          </div>

          <div class="flex-1 min-h-0 overflow-y-auto space-y-3">
            <!-- 数值属性 -->
            <div class="bg-gray-700/50 rounded-lg p-3">
              <div class="text-xs text-gray-400 font-semibold mb-2">数值属性</div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div v-for="p in numericProps" :key="p.key" class="flex items-center gap-2">
                  <span class="text-xs text-gray-400 w-24 shrink-0" :title="propertyTitle(p.key, p.label)">{{ p.label }}</span>
                  <input v-model="editFields[p.key]"
                    class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs text-right font-mono outline-none focus:ring-1 focus:ring-blue-500" />
                </div>
              </div>
            </div>

            <!-- 覆盖值 -->
            <div class="bg-gray-700/50 rounded-lg p-3">
              <div class="text-xs text-gray-400 font-semibold mb-2">覆盖值（空=不修改）</div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div v-for="p in overrideProps" :key="p.key" class="flex items-center gap-2">
                  <span class="text-xs text-gray-400 w-28 shrink-0" :title="propertyTitle(p.key, p.label)">{{ p.label }}</span>
                  <input v-model="editFields[p.key]" placeholder="null"
                    class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs text-right font-mono outline-none focus:ring-1 focus:ring-blue-500" />
                </div>
              </div>
            </div>

            <!-- 布尔属性 -->
            <div class="bg-gray-700/50 rounded-lg p-3">
              <div class="text-xs text-gray-400 font-semibold mb-2">布尔属性</div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div v-for="p in boolProps" :key="p.key" class="flex items-center gap-2">
                  <span class="text-xs text-gray-400 w-28 shrink-0" :title="propertyTitle(p.key, p.label)">{{ p.label }}</span>
                  <select v-model="editFields[p.key]"
                    class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs outline-none">
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                </div>
              </div>
            </div>

            <!-- 文本属性 -->
            <div class="bg-gray-700/50 rounded-lg p-3">
              <div class="text-xs text-gray-400 font-semibold mb-2">文本属性</div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div v-for="p in textProps" :key="p.key" class="flex items-center gap-2">
                  <span class="text-xs text-gray-400 w-28 shrink-0" :title="propertyTitle(p.key, p.label)">{{ p.label }}</span>
                  <input v-model="editFields[p.key]"
                    class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs font-mono outline-none focus:ring-1 focus:ring-blue-500" />
                </div>
              </div>
            </div>

            <!-- JSON属性 -->
            <div class="bg-gray-700/50 rounded-lg p-3">
              <div class="text-xs text-gray-400 font-semibold mb-2">复合属性（JSON）</div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div v-for="p in jsonProps" :key="p.key" class="flex items-center gap-2">
                  <span class="text-xs text-gray-400 w-28 shrink-0" :title="propertyTitle(p.key, p.label)">{{ p.label }}</span>
                  <input v-model="editFields[p.key]" placeholder="[] / {} / 值"
                    class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs font-mono outline-none focus:ring-1 focus:ring-blue-500" />
                </div>
              </div>
            </div>
          </div>

          <div class="shrink-0 pt-1">
            <button @click="applyModify" :disabled="!isConnected || isLoadingDetail || dirtyKeys.length === 0"
              class="w-full py-2 bg-green-600 hover:bg-green-500 rounded-lg text-sm font-medium disabled:opacity-40">
              {{ dirtyKeys.length > 0 ? `应用 ${dirtyKeys.length} 项修改` : '没有待应用修改' }}
            </button>
            <p v-if="formError" class="mt-1 text-xs text-red-400 text-center">{{ formError }}</p>
            <p v-if="modifyScope === 'all'" class="mt-1 text-xs text-orange-400 text-center">
              ⚠ 将修改全部僵尸配置（不影响已在场上的僵尸）
            </p>
          </div>
        </template>

        <div v-else-if="selected" class="flex-1 flex items-center justify-center text-blue-400 text-sm">
          加载配置详情中...
        </div>

        <div v-else class="flex-1 flex items-center justify-center text-gray-500 text-sm">
          从左侧选择僵尸配置查看/编辑属性
        </div>
      </div>
    </div>
  </div>
</template>
