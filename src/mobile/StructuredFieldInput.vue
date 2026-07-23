<script setup lang="ts">
import { computed } from 'vue'
import { Plus, Trash2 } from 'lucide-vue-next'
import type { ConfigFieldSchema } from '@/config/gameConfigSchemas'

const props = defineProps<{
  field: ConfigFieldSchema
  modelValue: unknown
}>()

const emit = defineEmits<{
  'update:modelValue': [value: unknown]
  'focus-change': [enabled: boolean]
}>()

const arrayValue = computed(() => Array.isArray(props.modelValue) ? props.modelValue : [])
const vectorValue = computed(() => isRecord(props.modelValue) ? props.modelValue : { x: 0, y: 0 })
const nullableValue = computed(() => isRecord(props.modelValue) ? props.modelValue : { enabled: false, value: 0 })

function updateArray(index: number, value: unknown) {
  const next = [...arrayValue.value]
  next[index] = value
  emit('update:modelValue', next)
}

function updateVector(index: number, axis: 'x' | 'y', value: unknown) {
  const current = isRecord(arrayValue.value[index]) ? arrayValue.value[index] : { x: 0, y: 0 }
  updateArray(index, { ...current, [axis]: Number(value) || 0 })
}

function updateDictionary(index: number, key: 'x' | 'y' | 'value', value: unknown) {
  const current = isRecord(arrayValue.value[index]) ? arrayValue.value[index] : { x: 0, y: 0, value: '' }
  updateArray(index, { ...current, [key]: key === 'value' ? String(value) : Number(value) || 0 })
}

function addArrayItem() {
  const item = props.field.type === 'vector-array' ? { x: 0, y: 0 }
    : props.field.type === 'vector-dictionary' ? { x: 0, y: 0, value: '' }
      : props.field.type === 'int-array' ? 0 : ''
  emit('update:modelValue', [...arrayValue.value, item])
}

function removeArrayItem(index: number) {
  emit('update:modelValue', arrayValue.value.filter((_, itemIndex) => itemIndex !== index))
}

function updateObject(key: string, value: unknown) {
  emit('update:modelValue', { ...vectorValue.value, [key]: value })
}

function updateNullable(key: 'enabled' | 'value', value: unknown) {
  emit('update:modelValue', {
    ...nullableValue.value,
    [key]: key === 'enabled' ? Boolean(value) : Number(value) || 0
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
</script>

<template>
  <label v-if="field.type === 'number' || field.type === 'text'" class="field-row">
    <span><b>{{ field.label }}</b><small>{{ field.key }}</small></span>
    <input
      :value="modelValue as string | number"
      :type="field.type === 'number' ? 'number' : 'text'"
      :step="field.step"
      @input="emit('update:modelValue', field.type === 'number' ? Number(($event.target as HTMLInputElement).value) : ($event.target as HTMLInputElement).value)"
      @focus="emit('focus-change', true)"
      @blur="emit('focus-change', false)"
    />
  </label>

  <label v-else-if="field.type === 'boolean'" class="field-row boolean">
    <span><b>{{ field.label }}</b><small>{{ field.key }}</small></span>
    <input
      type="checkbox"
      :checked="Boolean(modelValue)"
      @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
  </label>

  <div v-else-if="field.type === 'nullable-number'" class="field-row nullable">
    <span><b>{{ field.label }}</b><small>{{ field.key }}</small></span>
    <label class="override-toggle">
      <input
        type="checkbox"
        :checked="Boolean(nullableValue.enabled)"
        @change="updateNullable('enabled', ($event.target as HTMLInputElement).checked)"
      />
      <span>{{ nullableValue.enabled ? '覆盖' : '默认' }}</span>
    </label>
    <input
      type="number"
      :step="field.step"
      :disabled="!nullableValue.enabled"
      :value="Number(nullableValue.value)"
      @input="updateNullable('value', ($event.target as HTMLInputElement).value)"
      @focus="emit('focus-change', true)"
      @blur="emit('focus-change', false)"
    />
  </div>

  <div v-else-if="field.type === 'vector2'" class="field-row vector">
    <span><b>{{ field.label }}</b><small>{{ field.key }}</small></span>
    <label>X<input type="number" step="0.1" :value="Number(vectorValue.x)" @input="updateObject('x', Number(($event.target as HTMLInputElement).value))" /></label>
    <label>Y<input type="number" step="0.1" :value="Number(vectorValue.y)" @input="updateObject('y', Number(($event.target as HTMLInputElement).value))" /></label>
  </div>

  <div v-else class="array-field">
    <header>
      <span><b>{{ field.label }}</b><small>{{ field.key }}</small></span>
      <button type="button" title="添加" @click="addArrayItem"><Plus :size="16" /></button>
    </header>
    <div v-for="(item, index) in arrayValue" :key="index" class="array-item" :class="field.type">
      <template v-if="field.type === 'string-array' || field.type === 'int-array'">
        <input
          :type="field.type === 'int-array' ? 'number' : 'text'"
          :value="item as string | number"
          @input="updateArray(index, field.type === 'int-array' ? Number(($event.target as HTMLInputElement).value) : ($event.target as HTMLInputElement).value)"
          @focus="emit('focus-change', true)"
          @blur="emit('focus-change', false)"
        />
      </template>
      <template v-else-if="field.type === 'vector-array'">
        <label>X<input type="number" :value="Number((item as Record<string, unknown>).x)" @input="updateVector(index, 'x', ($event.target as HTMLInputElement).value)" /></label>
        <label>Y<input type="number" :value="Number((item as Record<string, unknown>).y)" @input="updateVector(index, 'y', ($event.target as HTMLInputElement).value)" /></label>
      </template>
      <template v-else-if="field.type === 'vector-dictionary'">
        <label>X<input type="number" :value="Number((item as Record<string, unknown>).x)" @input="updateDictionary(index, 'x', ($event.target as HTMLInputElement).value)" /></label>
        <label>Y<input type="number" :value="Number((item as Record<string, unknown>).y)" @input="updateDictionary(index, 'y', ($event.target as HTMLInputElement).value)" /></label>
        <input :value="String((item as Record<string, unknown>).value ?? '')" placeholder="value" @input="updateDictionary(index, 'value', ($event.target as HTMLInputElement).value)" />
      </template>
      <button type="button" title="删除" @click="removeArrayItem(index)"><Trash2 :size="15" /></button>
    </div>
    <p v-if="arrayValue.length === 0">无条目</p>
  </div>
</template>

<style scoped>
.field-row {
  @apply grid min-h-14 grid-cols-[minmax(8rem,1fr)_minmax(7rem,1fr)] items-center gap-3 border-b border-slate-800 py-2 text-xs;
}

.field-row > span,
.array-field header > span { @apply min-w-0; }
.field-row b,
.array-field b { @apply block truncate font-medium text-slate-300; }
.field-row small,
.array-field small { @apply mt-0.5 block truncate font-mono text-[9px] text-slate-600; }
.field-row > input:not([type='checkbox']),
.array-item > input { @apply min-h-10 min-w-0 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-white outline-none focus:border-blue-500 disabled:opacity-40; }
.field-row.boolean > input { @apply h-5 w-5 justify-self-end accent-emerald-500; }
.field-row.nullable { @apply grid-cols-[minmax(7rem,1fr)_auto_minmax(6rem,0.8fr)]; }
.override-toggle { @apply flex items-center gap-1 text-[10px] text-slate-400; }
.override-toggle input { @apply h-4 w-4 accent-emerald-500; }
.field-row.vector { @apply grid-cols-[minmax(7rem,1fr)_minmax(5rem,0.7fr)_minmax(5rem,0.7fr)]; }
.field-row.vector label,
.array-item label { @apply flex min-w-0 items-center gap-1 text-[10px] text-slate-500; }
.field-row.vector input,
.array-item label input { @apply min-h-9 min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-white outline-none; }
.array-field { @apply border-b border-slate-800 py-2; }
.array-field header { @apply flex min-h-10 items-center justify-between gap-3; }
.array-field header button,
.array-item > button { @apply flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-800 text-slate-400; }
.array-item { @apply mb-1 grid grid-cols-[minmax(0,1fr)_auto] gap-2 last:mb-0; }
.array-item.vector-array { @apply grid-cols-[minmax(5rem,0.6fr)_minmax(5rem,0.6fr)_auto]; }
.array-item.vector-dictionary { @apply grid-cols-[minmax(4rem,0.45fr)_minmax(4rem,0.45fr)_minmax(6rem,1fr)_auto]; }
.array-field > p { @apply py-2 text-xs text-slate-600; }
</style>
