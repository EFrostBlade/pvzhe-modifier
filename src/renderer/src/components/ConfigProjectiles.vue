<script setup lang="ts">
/**
 * 射弹基础配置编辑器
 * 对应 API: query_config_projectiles / modify_config_projectiles
 */
import { ref, computed, watch } from 'vue'
import { useGameState } from '../composables/useGameState'
import { useSavedGameConfig } from '../composables/useSavedGameConfig'
import { propertyTitle } from '../utils/propertyTooltips'

const { isConnected, configProjectiles, queryConfigProjectiles, modifyConfigProjectiles } = useGameState()
const { saveGameConfigCommand } = useSavedGameConfig()

const searchConfig = ref('')
const selectedKey  = ref<string | null>(null)
const modifyScope  = ref<'selected' | 'all'>('selected')
const isLoadingDetail = ref(false)

const hasDetail = computed(() =>
  selected.value !== null && (selected.value as any).baseDamage !== undefined
)

function selectConfig(key: string) {
  selectedKey.value = key
  editFields.value = {}
  baselineFields.value = {}
  formError.value = ''
  if ((configProjectiles.value.find(c => c.name === key) as any)?.baseDamage === undefined) {
    isLoadingDetail.value = true
    queryConfigProjectiles({ name: key })
  } else {
    isLoadingDetail.value = false
  }
}

const filteredConfigs = computed(() => {
  const q = searchConfig.value.toLowerCase()
  if (!q) return configProjectiles.value
  return configProjectiles.value.filter(c =>
    String(c.name ?? '').toLowerCase().includes(q)
  )
})

const selected = computed(() =>
  configProjectiles.value.find(c => c.name === selectedKey.value) ?? null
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
  { key: 'baseDamage', label: '基础伤害' },
  { key: 'hitChestsScale', label: '箱子伤害倍率' },
  { key: 'hitNutScale', label: '坚果伤害倍率' },
  { key: 'hitFrozenScale', label: '冰冻伤害倍率' },
  { key: 'hitPesontage', label: '百分比伤害' },
  { key: 'catapultHeight', label: '弹射高度' },
  { key: 'backDuration', label: '击退持续时间' },
  { key: 'blockHurt', label: '阻挡伤害' },
  { key: 'penetrateNum', label: '穿透数' },
  { key: 'damageFlags', label: '伤害标志' },
  { key: 'fireMethodFlags', label: '射击方法标志' },
  { key: 'collisionFlags', label: '碰撞标志' },
  { key: 'rotateScale', label: '旋转缩放' },
]

const boolProps = [
  { key: 'rotateFollowVelocity', label: '旋转跟随速度' },
  { key: 'hitBody', label: '击中身体' },
  { key: 'useRange', label: '使用范围' },
  { key: 'penetrateOverBack', label: '穿透后击退' },
  { key: 'backOutGround', label: '击退出地' },
]

const textProps = [
  { key: 'skinName', label: '皮肤名' },
  { key: 'splatAudio', label: '命中音效' },
  { key: 'rangeType', label: '范围类型' },
]

const jsonProps = [
  { key: 'size', label: '尺寸' },
  { key: 'scale', label: '缩放' },
  { key: 'rangeSize', label: '范围大小' },
]

const allPropKeys = [
  ...numericProps.map(p => p.key),
  ...boolProps.map(p => p.key),
  ...textProps.map(p => p.key),
  ...jsonProps.map(p => p.key),
]
const propLabelMap = new Map([
  ...numericProps, ...boolProps, ...textProps, ...jsonProps,
].map(p => [p.key, p.label]))
const dirtyKeys = computed(() => allPropKeys.filter(key => editFields.value[key] !== baselineFields.value[key]))

function labelForKey(key: string) {
  return propLabelMap.get(key) ?? key
}
const boolKeySet = new Set(boolProps.map(p => p.key))
const textKeySet = new Set(textProps.map(p => p.key))
const jsonKeySet = new Set(jsonProps.map(p => p.key))

watch(selected, (c) => {
  if (!c || (c as any).baseDamage === undefined) return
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
  modifyConfigProjectiles(props, filter)
  saveGameConfigCommand({
    id: `modify_config_projectiles:${filter?.name ?? '*'}`,
    label: filter ? `射弹配置 ${filter.name}` : '全部射弹配置',
    command: filter ? { cmd: 'modify_config_projectiles', props, filter } : { cmd: 'modify_config_projectiles', props },
  })
  baselineFields.value = { ...editFields.value }
}
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden p-3 gap-2">

    <div class="flex items-center gap-2 shrink-0">
      <button @click="queryConfigProjectiles()" :disabled="!isConnected"
        class="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 rounded disabled:opacity-40">
        查询配置
      </button>
      <span class="text-xs text-gray-500">共 {{ configProjectiles.length }} 种射弹配置</span>
      <span class="text-xs text-yellow-500 ml-2">⚡ 修改立即影响后续发射的同类射弹</span>
    </div>

    <div class="flex-1 min-h-0 flex gap-3">

      <!-- 左：列表 -->
      <div class="w-56 shrink-0 flex flex-col rounded-lg overflow-hidden border border-gray-700">
        <div class="px-2 py-1.5 bg-gray-700 shrink-0">
          <input v-model="searchConfig" placeholder="搜索射弹名..."
            class="w-full px-2 py-1 bg-gray-600 rounded text-xs outline-none" />
        </div>
        <div class="flex-1 overflow-y-auto">
          <div
            v-for="c in filteredConfigs" :key="c.name as string"
            @click="selectConfig(c.name as string)"
            class="px-2 py-2 cursor-pointer border-b border-gray-700/50 transition-colors text-sm"
            :class="selectedKey === c.name ? 'bg-purple-700/30 text-white' : 'hover:bg-gray-700/50'"
          >
            <div class="font-medium font-mono truncate">{{ c.name }}</div>
          </div>
          <div v-if="configProjectiles.length === 0" class="p-4 text-sm text-gray-500 text-center">
            点击"查询配置"加载
          </div>
        </div>
      </div>

      <!-- 右：属性编辑 -->
      <div class="flex-1 min-w-0 flex flex-col gap-2 overflow-hidden">
        <template v-if="selected && hasDetail">
          <div class="flex items-center justify-between shrink-0">
            <div class="flex items-center gap-2">
              <span class="font-semibold font-mono text-sm">{{ selected.name }}</span>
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
                全部射弹
              </button>
            </div>
          </div>

          <div class="flex-1 min-h-0 overflow-y-auto space-y-3">
            <!-- 数值属性 -->
            <div class="bg-gray-700/50 rounded-lg p-3">
              <div class="text-xs text-gray-400 font-semibold mb-2">数值属性</div>
              <div class="grid grid-cols-2 gap-x-4 gap-y-1.5">
                <div v-for="p in numericProps" :key="p.key" class="flex items-center gap-2">
                  <span class="text-xs text-gray-400 w-28 shrink-0" :title="propertyTitle(p.key, p.label)">{{ p.label }}</span>
                  <input v-model="editFields[p.key]"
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
              ⚠ 将修改全部射弹配置
            </p>
          </div>
        </template>

        <div v-else-if="selected" class="flex-1 flex items-center justify-center text-blue-400 text-sm">
          加载配置详情中...
        </div>

        <div v-else class="flex-1 flex items-center justify-center text-gray-500 text-sm">
          从左侧选择射弹配置查看/编辑属性
        </div>
      </div>
    </div>
  </div>
</template>
