import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'

type ReactiveList<T> = ComputedRef<readonly T[]> | Ref<readonly T[]>

export function useIncrementalList<T>(source: ReactiveList<T>, pageSize = 80) {
  const safePageSize = Math.max(1, Math.trunc(pageSize))
  const limit = ref(safePageSize)
  const items = computed(() => source.value.slice(0, limit.value) as T[])
  const total = computed(() => source.value.length)
  const hasMore = computed(() => limit.value < total.value)

  watch(() => [source.value, source.value.length], () => reset(), { flush: 'sync' })

  function loadMore() {
    limit.value = Math.min(total.value, limit.value + safePageSize)
  }

  function reset() {
    limit.value = safePageSize
  }

  return { items, total, hasMore, loadMore, reset }
}
