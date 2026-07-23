import { effectScope, nextTick, type Ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isConnected: null as unknown as Ref<boolean>,
  handlers: new Set<(data: unknown) => void>(),
  plants: null as unknown as Ref<Array<{ name: string; display: string; cost: number }>>,
  zombies: null as unknown as Ref<Array<{ name: string; display: string; cost: number }>>,
  queryPlants: vi.fn(),
  queryZombies: vi.fn(),
  hydrateCardCatalog: vi.fn()
}))

vi.mock('@/composables/useWebSocket', async () => {
  const { ref } = await import('vue')
  mocks.isConnected = ref(false)
  return {
    useWebSocket: () => ({
      isConnected: mocks.isConnected,
      onMessage(handler: (data: unknown) => void) {
        mocks.handlers.add(handler)
        return () => mocks.handlers.delete(handler)
      }
    })
  }
})

vi.mock('@/composables/useGameState', async () => {
  const { ref } = await import('vue')
  mocks.plants = ref([])
  mocks.zombies = ref([])
  return {
    useGameState: () => ({
      plants: mocks.plants,
      zombies: mocks.zombies,
      cardCatalogState: { ready: false, waiting: false, error: '' },
      queryPlants: mocks.queryPlants,
      queryZombies: mocks.queryZombies,
      hydrateCardCatalog: mocks.hydrateCardCatalog
    })
  }
})

vi.mock('../mobilePreferences', () => ({
  CARD_CATALOG_STORAGE_KEY: 'catalog',
  loadCardCatalog: () => ({ plants: [], zombies: [] }),
  saveCardCatalog: vi.fn()
}))

import { useMobileCardCatalog } from '../useMobileCardCatalog'

describe('mobile card catalog lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.isConnected.value = false
    mocks.handlers.clear()
    mocks.plants.value = []
    mocks.zombies.value = []
    mocks.queryPlants.mockClear()
    mocks.queryZombies.mockClear()
    mocks.hydrateCardCatalog.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('revalidates catalogs after reconnect and retries only missing data', async () => {
    const scope = effectScope()
    scope.run(() => useMobileCardCatalog())

    mocks.isConnected.value = true
    await nextTick()
    expect(mocks.queryPlants).toHaveBeenCalledTimes(1)
    expect(mocks.queryZombies).toHaveBeenCalledTimes(1)

    mocks.plants.value = [{ name: 'PlantPeaShooter', display: '豌豆射手', cost: 100 }]
    for (const handler of mocks.handlers) {
      handler({ cmd: 'query_plants', data: { plants: mocks.plants.value } })
    }

    await vi.advanceTimersByTimeAsync(3000)
    expect(mocks.queryPlants).toHaveBeenCalledTimes(1)
    expect(mocks.queryZombies).toHaveBeenCalledTimes(2)

    mocks.isConnected.value = false
    await nextTick()
    mocks.isConnected.value = true
    await nextTick()
    expect(mocks.queryPlants).toHaveBeenCalledTimes(2)
    expect(mocks.queryZombies).toHaveBeenCalledTimes(3)

    scope.stop()
  })

  it('makes the visible refresh action query both live catalogs', async () => {
    const scope = effectScope()
    let controller: ReturnType<typeof useMobileCardCatalog> | undefined
    scope.run(() => { controller = useMobileCardCatalog() })

    mocks.isConnected.value = true
    await nextTick()
    mocks.plants.value = [{ name: 'PlantPeaShooter', display: '豌豆射手', cost: 100 }]
    mocks.zombies.value = [{ name: 'ZombieNormal', display: '普通僵尸', cost: 50 }]
    for (const handler of mocks.handlers) {
      handler({ event: 'connected', data: { catalog_ready: true, plants: mocks.plants.value, zombies: mocks.zombies.value } })
    }

    mocks.queryPlants.mockClear()
    mocks.queryZombies.mockClear()
    controller?.refresh()
    expect(mocks.queryPlants).toHaveBeenCalledOnce()
    expect(mocks.queryZombies).toHaveBeenCalledOnce()

    scope.stop()
  })
})
