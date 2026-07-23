import { computed, onScopeDispose, ref, watch, type ComputedRef } from 'vue'
import { useGameState } from '@/composables/useGameState'
import { useWebSocket } from '@/composables/useWebSocket'
import {
  CARD_CATALOG_STORAGE_KEY,
  loadCardCatalog,
  saveCardCatalog
} from './mobilePreferences'

const RETRY_INTERVAL_MS = 3000

export interface MobileCardCatalogController {
  loading: ComputedRef<boolean>
  message: ComputedRef<string>
  refresh(): void
  handleStorageEvent(event: StorageEvent): void
}

export function useMobileCardCatalog(): MobileCardCatalogController {
  const { isConnected, onMessage } = useWebSocket()
  const {
    plants,
    zombies,
    cardCatalogState,
    queryPlants,
    queryZombies,
    hydrateCardCatalog
  } = useGameState()

  const livePlantsLoaded = ref(false)
  const liveZombiesLoaded = ref(false)
  let retryTimer: ReturnType<typeof setTimeout> | null = null

  hydrateFromStorage()

  const loading = computed(() => isConnected.value
    && (!livePlantsLoaded.value || !liveZombiesLoaded.value))

  const message = computed(() => {
    if (livePlantsLoaded.value && liveZombiesLoaded.value) {
      return `植物 ${plants.value.length} · 僵尸 ${zombies.value.length}`
    }
    if (plants.value.length > 0 || zombies.value.length > 0) {
      return `使用本地缓存：植物 ${plants.value.length} · 僵尸 ${zombies.value.length}，后台同步中`
    }
    if (!isConnected.value) return '连接游戏后加载植物和僵尸列表'
    if (cardCatalogState.error) return `${cardCatalogState.error}，将自动重试`
    return '游戏正在加载卡牌资源…'
  })

  const cleanupMessage = onMessage(data => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return
    const msg = data as Record<string, unknown>

    if (msg.event === 'connected') {
      const payload = asRecord(msg.data)
      if (payload.catalog_ready === true) {
        livePlantsLoaded.value = hasItems(payload.plants)
        liveZombiesLoaded.value = hasItems(payload.zombies)
        persistLiveCatalog()
      } else {
        scheduleRetry()
      }
      return
    }

    if (msg.event === 'catalog_status') {
      scheduleRetry()
      return
    }

    if (msg.cmd === 'query_plants' && hasItems(msg.data)) {
      livePlantsLoaded.value = true
      persistLiveCatalog()
    }
    if (msg.cmd === 'query_zombies' && hasItems(msg.data)) {
      liveZombiesLoaded.value = true
      persistLiveCatalog()
    }

    if (livePlantsLoaded.value && liveZombiesLoaded.value) clearRetry()
    else if (msg.cmd === 'query_plants' || msg.cmd === 'query_zombies') scheduleRetry()
  })

  const stopConnectionWatch = watch(isConnected, connected => {
    // Cached entries remain usable, but every socket connection must prove that
    // both live catalogs belong to the currently running game process.
    livePlantsLoaded.value = false
    liveZombiesLoaded.value = false
    clearRetry()
    if (connected) requestCatalog(false)
  }, { immediate: true })

  function refresh() {
    requestCatalog(true)
  }

  function requestCatalog(force: boolean) {
    if (!isConnected.value) return
    if (force || !livePlantsLoaded.value) queryPlants()
    if (force || !liveZombiesLoaded.value) queryZombies()
    scheduleRetry()
  }

  function scheduleRetry() {
    if (!isConnected.value || (livePlantsLoaded.value && liveZombiesLoaded.value)) return
    clearRetry()
    retryTimer = setTimeout(() => {
      retryTimer = null
      requestCatalog(false)
    }, RETRY_INTERVAL_MS)
  }

  function clearRetry() {
    if (retryTimer !== null) clearTimeout(retryTimer)
    retryTimer = null
  }

  function hydrateFromStorage() {
    const cached = loadCardCatalog()
    hydrateCardCatalog(cached.plants, cached.zombies)
  }

  function persistLiveCatalog() {
    if (plants.value.length === 0 && zombies.value.length === 0) return
    saveCardCatalog(plants.value, zombies.value)
  }

  function handleStorageEvent(event: StorageEvent) {
    if (event.key === CARD_CATALOG_STORAGE_KEY) hydrateFromStorage()
  }

  onScopeDispose(() => {
    cleanupMessage()
    stopConnectionWatch()
    clearRetry()
  })

  return { loading, message, refresh, handleStorageEvent }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function hasItems(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  const record = asRecord(value)
  return ['items', 'list', 'plants', 'zombies', 'data'].some(key => Array.isArray(record[key]) && record[key].length > 0)
}
