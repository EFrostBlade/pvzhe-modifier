<script setup lang="ts">
/**
 * FC通用属性编辑器 (共享组件)
 * 用于 FieldFireComponent 和 BaseFireOverride
 */
import { ref, watch } from 'vue'
import SectionCard from './SectionCard.vue'
import type { FireComponentData } from '../composables/useGameState'
import PropertyHint from './PropertyHint.vue'

interface PropDef { key: string; label: string; type: 'float' | 'int' | 'bool' | 'string' }

const PROP_DEFS: PropDef[] = [
  { key: 'fireAudioName',            label: '开火音效',           type: 'string' },
  { key: 'fireEventName',            label: '开火事件',           type: 'string' },
  { key: 'fireOverEventName',        label: '开火结束事件',       type: 'string' },
  { key: 'fireAnimeClips',           label: '攻击动画片段',       type: 'string' },
  { key: 'restoreAnimeClips',        label: '恢复动画片段',       type: 'string' },
  { key: 'spliceIdleAnimeClips',     label: '拼接待机片段',       type: 'string' },
  { key: 'fireIntervalBase',   label: '基准间隔(s)',       type: 'float' },
  { key: 'fireIntervalOffset', label: '间隔随机偏移',       type: 'float' },
  { key: 'fireNum',            label: '连射数',             type: 'int'   },
  { key: 'fireLength',         label: '有效射程(-1全场)',   type: 'float' },
  { key: 'restoreTime',        label: '恢复时间',           type: 'float' },
  { key: 'checkLength',        label: '检测距离(-1全场)',   type: 'float' },
  { key: 'checkIntervalMax',   label: '帧检测间隔',         type: 'int'   },
  { key: 'fireAnimeTimeScale', label: '动画速率',           type: 'float' },
  { key: 'spliceIdleAnimeTimeScale', label: '拼接待机速率', type: 'float' },
  { key: 'isSpliceSprite',     label: '拼接精灵',           type: 'bool'  },
  { key: 'onlyEmitSignal',     label: '仅发射信号',         type: 'bool'  },
  { key: 'fireDirect',         label: '跳过开火动画',       type: 'bool'  },
  { key: 'useCollisionEveryPos', label: '发射点独立碰撞',   type: 'bool'  },
  { key: 'readyConfirmProjectile', label: '等待确认射弹',   type: 'bool'  },
  { key: 'checkAllLine',       label: '检测全行',           type: 'bool'  },
  { key: 'checkHeight',        label: '区分高低空',         type: 'bool'  },
  { key: 'airFirst',           label: '优先空中目标',       type: 'bool'  },
  { key: 'catapultFirstFar',   label: '投石优先最远',       type: 'bool'  },
  { key: 'randomChoose',       label: '随机选目标',         type: 'bool'  },
  { key: 'canTargetGargantuar', label: '可锁定巨人',        type: 'bool'  },
  { key: 'checkUse',           label: '需要检测到敌人',     type: 'bool'  },
]

const props = withDefaults(defineProps<{
  fcData?: Partial<FireComponentData>
  disabled?: boolean
  applyLabel?: string
}>(), { disabled: false, applyLabel: '应用属性' })

const emit = defineEmits<{
  apply: [props: Record<string, unknown>]
}>()

const values = ref<Record<string, string>>({})

function syncFromData(data?: Partial<FireComponentData>) {
  const v: Record<string, string> = {}
  for (const d of PROP_DEFS) {
    const val = data?.[d.key as keyof FireComponentData]
    v[d.key] = val !== undefined ? String(val) : ''
  }
  values.value = v
}

watch(() => props.fcData, syncFromData, { immediate: true, deep: true })

function doApply() {
  const out: Record<string, unknown> = {}
  for (const d of PROP_DEFS) {
    const raw = values.value[d.key]
    if (raw === '' || raw === undefined) continue
    if (d.type === 'bool')  { out[d.key] = raw === 'true' }
    else if (d.type === 'string') { out[d.key] = raw }
    else if (d.type === 'int')  { const n = parseInt(raw);  if (!isNaN(n)) out[d.key] = n }
    else                        { const n = parseFloat(raw); if (!isNaN(n)) out[d.key] = n }
  }
  if (Object.keys(out).length) emit('apply', out)
}
</script>

<template>
  <SectionCard badge="属性" title="修改 FireComponent 属性" color="blue">
    <div class="flex flex-col gap-3">
      <div class="grid grid-cols-2 gap-x-6 gap-y-2">
        <div v-for="d in PROP_DEFS" :key="d.key" class="flex items-center gap-2 min-w-0">
          <PropertyHint :prop-key="d.key" :label="d.label" label-class="text-xs text-gray-400 shrink-0 w-32" />
          <select
            v-if="d.type === 'bool'"
            v-model="values[d.key]"
            class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs outline-none"
          >
            <option value="">—</option>
            <option value="true">true</option>
            <option value="false">false</option>
          </select>
          <input
            v-else
            v-model="values[d.key]"
            :type="d.type === 'string' ? 'text' : 'number'"
            :step="d.type === 'float' ? 0.1 : 1"
            class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs text-right font-mono outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>
      <button @click="doApply" :disabled="disabled" class="self-start px-4 py-1.5 text-sm bg-blue-600 hover:bg-blue-500 rounded-lg disabled:opacity-40">
        {{ applyLabel }}
      </button>
    </div>
  </SectionCard>
</template>
