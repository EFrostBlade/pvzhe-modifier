import { computed, effectScope, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { useIncrementalList } from '../../renderer/src/composables/useIncrementalList'

describe('incremental list', () => {
  it('pages the full source without discarding later entries', () => {
    const scope = effectScope()
    scope.run(() => {
      const source = ref(Array.from({ length: 205 }, (_, index) => index))
      const list = useIncrementalList(source, 80)
      expect(list.items.value).toHaveLength(80)
      list.loadMore()
      list.loadMore()
      expect(list.items.value).toHaveLength(205)
      expect(list.items.value.at(-1)).toBe(204)
      expect(list.hasMore.value).toBe(false)
    })
    scope.stop()
  })

  it('resets the visible window when a full-data search changes', () => {
    const scope = effectScope()
    scope.run(() => {
      const query = ref('')
      const source = ref(Array.from({ length: 200 }, (_, index) => `item-${index}`))
      const filtered = computed(() => source.value.filter(item => item.includes(query.value)))
      const list = useIncrementalList(filtered, 40)
      list.loadMore()
      expect(list.items.value).toHaveLength(80)
      query.value = '19'
      expect(list.items.value).toEqual(filtered.value)
      query.value = ''
      expect(list.items.value).toHaveLength(40)
    })
    scope.stop()
  })
})
