import { expect, test, type Page } from '@playwright/test'

const WORKSPACE_ROUTES = [
  '资源',
  '战斗',
  '卡槽与场地',
  '存档与解锁',
  '基础属性',
  '开火组件',
  '场上查询',
  '游戏控制台',
  '诊断与日志',
  '悬浮窗设置'
] as const

const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 412, height: 915 },
  { width: 915, height: 412 }
] as const

interface FakeGameRuntimeOptions {
  holdConnection?: boolean
  savedTarget?: string
  reachableHost?: string
}

async function installFakeGameRuntime(page: Page, options: FakeGameRuntimeOptions = {}) {
  await page.addInitScript((runtimeOptions: FakeGameRuntimeOptions) => {
    const pad = (value: number) => String(value).padStart(3, '0')
    const plants = Array.from({ length: 520 }, (_, index) => ({
      name: `PlantGenerated${pad(index)}`,
      display: `测试植物 ${pad(index)}`,
      cost: index
    }))
    const zombies = Array.from({ length: 520 }, (_, index) => ({
      name: `ZombieGenerated${pad(index)}`,
      display: `测试僵尸 ${pad(index)}`,
      cost: index
    }))
    const plantConfigs = plants.map(item => ({ packetName: item.name, display: item.display }))
    const zombieConfigs = zombies.map(item => ({ packetName: item.name, display: item.display }))
    const projectiles = Array.from({ length: 520 }, (_, index) => ({
      name: `ProjectileGenerated${pad(index)}`
    }))
    const fieldPlants = plants.map((item, index) => ({ iid: index + 1, name: item.name }))
    const fieldZombies = zombies.map((item, index) => ({ iid: index + 1001, name: item.name }))
    const slots = plants.slice(0, 7).map((item, index) => ({
      slot: index,
      name: item.name,
      originalName: item.name,
      display: item.display,
      cost: item.cost,
      cooldown: 7.5,
      cooldownOpen: false,
      cooldownTimer: 0,
      ready: true,
      changed: false
    }))
    if (runtimeOptions.savedTarget) localStorage.setItem('pvzhe.wsUrl', runtimeOptions.savedTarget)
    const consoleCommands = [
      { name: 'fps', description: '显示帧率', usage: '/fps', args: [], danger: 'safe', category: 'builtin' },
      {
        name: 'sun',
        description: '设置阳光',
        usage: '/sun <value>',
        args: [{ name: 'value', type: 'int', required: true, default: 500, description: '阳光数量' }],
        danger: 'notice',
        category: 'resource'
      },
      { name: 'debug', description: '切换调试选项', usage: '/debug <name>', args: [], danger: 'medium', category: 'debug' },
      { name: 'quit', description: '关闭游戏', usage: '/quit', args: [], danger: 'high', category: 'system' }
    ]
    let windowState = { mode: 'workspace', collapsed: false, width: innerWidth, height: innerHeight }
    const requests: Array<Record<string, unknown>> = []
    ;(window as any).__wscheatCommandDelays = {}
    ;(window as any).__wscheatRequests = requests
    ;(window as any).__wscheatProbeOverrides = {}
    ;(window as any).__wscheatInputFocusEvents = []
    ;(window as any).__wscheatNativeLogCalls = { copy: [], share: [] }
    ;(window as any).__wscheatSocketUrls = []
    let notificationQuickAction = 'sun_500'
    let pendingNotificationQuickActions: string[] = []
    ;(window as any).__wscheatNativeNotificationQuickActions = { updates: [], reports: [] }
    ;(window as any).__queueNativeNotificationQuickAction = (actionId: string) => {
      pendingNotificationQuickActions.push(actionId)
      window.dispatchEvent(new Event('wscheat:notification-action-pending'))
    }

    ;(window as any).OverlayWsCheat = {
      collapse() {},
      close() {},
      getSettings() { return JSON.stringify({ size: 'normal', opacity: 0.92 }) },
      updateSettings() {},
      getNotificationQuickAction() {
        return JSON.stringify({ id: notificationQuickAction, label: '+500 阳光' })
      },
      updateNotificationQuickAction(actionId: string) {
        notificationQuickAction = actionId
        ;((window as any).__wscheatNativeNotificationQuickActions.updates as string[]).push(actionId)
      },
      takeNotificationQuickActions() {
        const result = pendingNotificationQuickActions
        pendingNotificationQuickActions = []
        return JSON.stringify(result)
      },
      reportNotificationQuickAction(text: string) {
        ;((window as any).__wscheatNativeNotificationQuickActions.reports as string[]).push(text)
      },
      setInputFocus(enabled: boolean) {
        ;((window as any).__wscheatInputFocusEvents as boolean[]).push(enabled)
      },
      setWindowMode(mode: 'compact' | 'workspace') {
        windowState = { ...windowState, mode }
        window.dispatchEvent(new CustomEvent('wscheat:window-mode', { detail: windowState }))
      },
      getWindowState() { return JSON.stringify(windowState) },
      getLanScanTargets() {
        return JSON.stringify({
          networks: [{
            name: 'wlan0',
            address: '192.168.2.199',
            netmask: '255.255.255.0',
            prefixLength: 24,
            scanPrefix: 30,
            hosts: ['192.168.2.199']
          }],
          hosts: ['192.168.2.199']
        })
      },
      copyText(text: string) {
        ;((window as any).__wscheatNativeLogCalls.copy as string[]).push(text)
      },
      shareText(text: string) {
        ;((window as any).__wscheatNativeLogCalls.share as string[]).push(text)
      }
    }

    class FakeWebSocket {
      static readonly CONNECTING = 0
      static readonly OPEN = 1
      static readonly CLOSING = 2
      static readonly CLOSED = 3

      readyState = FakeWebSocket.CONNECTING
      onopen: ((event: object) => void) | null = null
      onmessage: ((event: { data: string }) => void) | null = null
      onerror: ((event: object) => void) | null = null
      onclose: ((event: { code: number }) => void) | null = null
      readonly url: string

      constructor(url: string) {
        this.url = url
        ;((window as any).__wscheatSocketUrls as string[]).push(url)
        ;(window as any).__wscheatSocket = this
        Object.defineProperty(this, '__v_skip', { value: true })
        if (runtimeOptions.reachableHost && !url.includes(runtimeOptions.reachableHost)) return
        if (runtimeOptions.holdConnection) return
        setTimeout(() => {
          this.readyState = FakeWebSocket.OPEN
          this.onopen?.({})
          this.emit({
            event: 'connected',
            data: {
              mod_build_id: '0.25.0-playwright',
              plants,
              zombies,
              catalog_ready: true
            }
          })
        }, 20)
      }

      private emit(payload: unknown) {
        const cmd = typeof payload === 'object' && payload !== null
          ? String((payload as Record<string, unknown>).cmd || '')
          : ''
        const delays = (window as any).__wscheatCommandDelays as Record<string, number>
        const delay = Number(delays?.[cmd] || 0)
        setTimeout(() => {
          if (this.readyState === FakeWebSocket.OPEN) {
            this.onmessage?.({ data: JSON.stringify(payload) })
          }
        }, delay)
      }

      send(raw: string) {
        const request = JSON.parse(raw) as Record<string, unknown>
        requests.push(request)
        const cmd = String(request.cmd || '')
        const filter = request.filter as Record<string, unknown> | undefined
        const probeOverride = (window as any).__wscheatProbeOverrides[cmd]

        if (probeOverride) {
          this.emit(probeOverride)
          return
        }

        if (cmd === 'get_status') {
          this.emit({
            cmd,
            status: 'ok',
            data: {
              in_battle: true,
              sun: 500,
              coins: 5000,
              crystal: 20,
              slots,
              no_fail: false,
              no_cost: false,
              no_cooldown: false,
              free_place: false,
              conveyor_full: false,
              seed_rain_fast: false,
              cannon_no_cooldown: false,
              pause_spawn: false,
              fog_vision: false,
              vase_preview_overlay: false,
              plant_column: false,
              free_seedbank: false,
              no_thunder_flash: false
            }
          })
        } else if (cmd === 'query_plants') {
          this.emit({ cmd, status: 'ok', data: { plants } })
        } else if (cmd === 'query_zombies') {
          this.emit({ cmd, status: 'ok', data: { zombies } })
        } else if (cmd === 'query_config_plants') {
          const target = filter?.name
            ? plantConfigs.find(item => item.packetName === String(filter.name))
            : null
          this.emit({
            cmd,
            status: 'ok',
            data: { plants: target ? [{ ...target, hitpoints: 100, itemCost: 50 }] : plantConfigs }
          })
        } else if (cmd === 'query_config_zombies') {
          const target = filter?.name
            ? zombieConfigs.find(item => item.packetName === String(filter.name))
            : null
          this.emit({
            cmd,
            status: 'ok',
            data: { zombies: target ? [{ ...target, hitpoints: 200, walkSpeed: 1 }] : zombieConfigs }
          })
        } else if (cmd === 'query_config_projectiles') {
          const target = filter?.name
            ? projectiles.find(item => item.name === String(filter.name))
            : null
          this.emit({
            cmd,
            status: 'ok',
            data: { projectiles: target ? [{ ...target, baseDamage: 20, speed: 1 }] : projectiles }
          })
        } else if (cmd === 'query_config_fire_components') {
          this.emit({ cmd, status: 'ok', data: { plants: plantConfigs } })
        } else if (cmd === 'query_plants_field') {
          this.emit({ cmd, status: 'ok', data: { plants: filter ? [] : fieldPlants } })
        } else if (cmd === 'query_zombies_field') {
          this.emit({ cmd, status: 'ok', data: { zombies: filter ? [] : fieldZombies } })
        } else if (cmd === 'console_list_commands') {
          this.emit({ cmd, status: 'ok', data: { commands: consoleCommands } })
        } else if (cmd === 'visual_console_probe') {
          this.emit({ cmd, status: 'ok', data: { manager_exists: true, gui_layer_exists: true, visible: false } })
        } else if (cmd === 'unlock_probe') {
          this.emit({
            cmd,
            status: 'ok',
            data: {
              cards: { total: 520, locked: 12 },
              costumes: { total: 80, locked: 3 },
              levels: { total: 100, unfinished: 4 },
              tutorials: { total: 10, unfinished: 0 }
            }
          })
        } else if (cmd === 'daily_challenge_probe') {
          this.emit({
            cmd,
            status: 'ok',
            data: {
              loaded_data: { months: ['2026-06'] },
              current_loaded_scope: { days: 30, levels: 90, unfinished_levels: 5 }
            }
          })
        } else if (cmd === 'compat_probe') {
          this.emit({ cmd, status: 'ok', data: { build_id: 'playwright' } })
        } else if (cmd === 'conveyor_probe') {
          this.emit({ cmd, status: 'ok', data: { in_battle: true, feature: { exists: true, running: true, has_spawn: true }, manager: { exists: true } } })
        } else if (cmd === 'pause_spawn_probe') {
          this.emit({ cmd, status: 'ok', data: { in_battle: true, controller_exists: true } })
        } else if (cmd === 'free_seedbank_probe') {
          this.emit({ cmd, status: 'ok', data: { in_battle: true, config: { exists: true }, seed_bank: { exists: true }, native_debug: { command_manager_exists: true } } })
        } else if (cmd === 'vase_preview_overlay_probe') {
          this.emit({ cmd, status: 'ok', data: { mode: 'native_plantern_light', native_path_used: true, enabled: false } })
        } else if (cmd === 'instant_win_probe') {
          this.emit({ cmd, status: 'ok', data: { in_battle: true, process_exists: true, supported: true, can_finish: true, award_create: false } })
        } else if (cmd === 'slot_mutation_probe') {
          this.emit({
            cmd,
            status: 'ok',
            data: {
              in_battle: true,
              requested: { slot: request.slot, name: request.name },
              feasibility: {
                set_slot_replace_via_reinit: { possible: true },
                set_slot_count_runtime: { possible: true }
              }
            }
          })
        } else if (cmd === 'no_fail_probe') {
          this.emit({
            cmd,
            status: 'ok',
            data: {
              in_battle: true,
              fail_area: { exists: true },
              native_debug: { command_manager_exists: true }
            }
          })
        } else if (cmd.endsWith('_probe')) {
          this.emit({ cmd, status: 'ok', data: { in_battle: true, supported: true, manager_exists: true } })
        } else if (cmd === 'query_fire_components') {
          this.emit({ cmd, status: 'ok', data: { plants: [] } })
        } else if (cmd === 'query_base_overrides') {
          this.emit({ cmd, status: 'ok', data: { overrides: [] } })
        } else {
          this.emit({ cmd, status: 'ok', data: {} })
        }
      }

      close() {
        this.readyState = FakeWebSocket.CLOSED
        this.onclose?.({ code: 1000 })
      }
    }

    ;(window as any).WebSocket = FakeWebSocket
  }, options)
}

async function openWorkspace(page: Page, title: string) {
  await page.getByTitle('工作台首页').click()
  await page.locator('.workspace-home-grid').waitFor()
  await page.locator('.workspace-home-item').filter({ hasText: title }).click()
}

async function expectNoRootOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    height: document.documentElement.scrollHeight - document.documentElement.clientHeight
  }))
  expect(overflow.width).toBe(0)
}

test('overlay keeps the saved WS target instead of forcing loopback', async ({ page }) => {
  await installFakeGameRuntime(page, { savedTarget: 'ws://192.168.2.40:19826/' })
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()

  const gameSocketUrls = await page.evaluate(() => (
    ((window as any).__wscheatSocketUrls as string[]).filter(url => url.includes(':19826'))
  ))
  expect(gameSocketUrls[0]).toBe('ws://192.168.2.40:19826/')
  expect(gameSocketUrls).not.toContain('ws://127.0.0.1:19826/')
})

test('overlay workspace discovers and connects to a LAN WsCheat endpoint', async ({ page }) => {
  await installFakeGameRuntime(page, {
    savedTarget: 'ws://192.168.2.250:19826/',
    reachableHost: '192.168.2.199'
  })
  await page.goto('/?overlay=1')
  await page.getByTitle('取消连接').click()
  await page.getByTitle('工作台首页').click()
  await page.locator('.workspace-home-item').filter({ hasText: '悬浮窗设置' }).click()

  await page.getByRole('button', { name: '扫描局域网', exact: true }).click()
  await expect(page.locator('.workspace-input').first()).toHaveValue('ws://192.168.2.199:19826/')
  await expect(page.getByText('已发现 WsCheat: ws://192.168.2.199:19826/，正在连接…')).toBeVisible()
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  expect(await page.evaluate(() => (window as any).__wscheatSocketUrls)).toContain('ws://192.168.2.199:19826/')
})

test('custom resource presets run from the compact overlay with their saved command', async ({ page }) => {
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()

  await page.locator('.workspace-home-item').filter({ hasText: '悬浮窗设置' }).click()
  await page.getByLabel('资源预设命令').selectOption('add_sun')
  await page.getByLabel('资源预设数值').fill('777')
  await page.getByTestId('resource-preset-add').click()
  await expect(page.getByText('已保存资源预设：+777 阳光')).toBeVisible()

  await page.getByTitle('返回紧凑模式').click()
  await page.getByRole('button', { name: '资源', exact: true }).click()
  const preset = page.locator('[data-testid^="resource-preset-run-"]')
  await expect(preset).toHaveText('+777 阳光')
  await preset.click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'add_sun' && request.value === 777).length
  })).toBe(1)
})

test('notification quick action is configurable and settles through the overlay WebSocket', async ({ page }) => {
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()

  await openWorkspace(page, '悬浮窗设置')
  const notificationActions = page.getByRole('heading', { name: '通知快捷操作' }).locator('..')
  await notificationActions.getByRole('button', { name: '+50 阳光', exact: true }).click()
  expect(await page.evaluate(() => (window as any).__wscheatNativeNotificationQuickActions.updates)).toEqual(['sun_50'])

  await page.evaluate(() => (window as any).__queueNativeNotificationQuickAction('sun_500'))
  await expect.poll(() => page.evaluate(() => (
    (window as any).__wscheatRequests.some((request: Record<string, unknown>) => (
      request.cmd === 'add_sun' && request.value === 500
    ))
  ))).toBe(true)
  await expect.poll(() => page.evaluate(() => (
    (window as any).__wscheatNativeNotificationQuickActions.reports as string[]
  ))).toContain('+500 阳光：已生效')
})

test('notification quick action can run a safe custom resource preset', async ({ page }) => {
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()

  await openWorkspace(page, '悬浮窗设置')
  await page.getByLabel('资源预设命令').selectOption('add_crystal')
  await page.getByLabel('资源预设数值').fill('25')
  await page.getByTestId('resource-preset-add').click()

  const notificationActions = page.getByRole('heading', { name: '通知快捷操作' }).locator('..')
  await notificationActions.getByRole('button', { name: '+25 水晶', exact: true }).click()
  const customActionId = await page.evaluate(() => {
    const updates = (window as any).__wscheatNativeNotificationQuickActions.updates as string[]
    return updates.at(-1)
  })
  expect(customActionId).toMatch(/^resource_preset:/)

  await page.evaluate((actionId: string) => {
    ;(window as any).__queueNativeNotificationQuickAction(actionId)
  }, customActionId)
  await expect.poll(() => page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).some(request => request.cmd === 'add_crystal' && request.value === 25))).toBe(true)
  await expect.poll(() => page.evaluate(() => (
    (window as any).__wscheatNativeNotificationQuickActions.reports as string[]
  ))).toContain('+25 水晶：已生效')
})

test('large catalogs paginate without losing late search results', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()

  await page.locator('.workspace-home-item').filter({ hasText: '卡槽与场地' }).click()
  await page.locator('.card-picker .picker-trigger:not([disabled])').first().click()
  await expect(page.locator('.picker-search')).toBeFocused()
  await expect(page.locator('.picker-item')).toHaveCount(80)
  await expect(page.locator('.incremental-list-footer').first()).toContainText('80 / 520')
  await page.locator('.picker-search').fill('PlantGenerated519')
  await expect(page.locator('.picker-item')).toHaveCount(1)
  await expect(page.locator('.picker-item')).toContainText('PlantGenerated519')

  await openWorkspace(page, '基础属性')
  await expect(page.locator('.config-list > button')).toHaveCount(80)
  await page.locator('.config-search input').fill('PlantGenerated519')
  await expect(page.locator('.config-list > button')).toHaveCount(1)
  await expect(page.locator('.config-list > button')).toContainText('PlantGenerated519')

  await openWorkspace(page, '场上查询')
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await expect(page.locator('.field-list > button')).toHaveCount(80)
  await page.locator('.field-search input').fill('PlantGenerated519')
  await expect(page.locator('.field-list > button')).toHaveCount(1)
  await expect(page.locator('.field-list > button')).toContainText('PlantGenerated519')

  await openWorkspace(page, '开火组件')
  await page.getByRole('button', { name: '基础覆盖', exact: true }).click()
  const plantInput = page.locator('input[placeholder="留空 = 全局生效"]')
  await plantInput.click()
  await expect(page.locator('.incremental-list-footer').filter({ hasText: '80 / 520' }).first()).toBeVisible()
  await plantInput.fill('PlantGenerated519')
  await expect(page.getByRole('button', { name: /PlantGenerated519/ })).toBeVisible()

  const bulletInput = page.locator('input[placeholder="搜索或输入子弹名..."]').first()
  await bulletInput.fill('ProjectileGenerated519')
  await expect(page.getByRole('button', { name: 'ProjectileGenerated519', exact: true })).toBeVisible()
  const persistedLogs = await page.evaluate(() => {
    const value = JSON.parse(localStorage.getItem('pvzhe.wsLogs') || '[]')
    return Array.isArray(value) ? value.map(String) : []
  })
  expect(persistedLogs.some(line => line.includes('connected · build=0.25.0-playwright · plants=520 · zombies=520'))).toBe(true)
  expect(persistedLogs.every(line => line.length <= 2048)).toBe(true)
  expect(persistedLogs.join('\n')).not.toContain('"plants":[')
  expect(persistedLogs.join('\n')).not.toContain('"zombies":[')
  await expectNoRootOverflow(page)
})

test('overlay shell can cancel an in-flight WebSocket connection', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page, { holdConnection: true })
  await page.goto('/?overlay=1')

  const cancel = page.getByTitle('取消连接')
  await expect(cancel).toBeVisible()
  await expect(page.getByText('连接中…', { exact: true })).toBeVisible()
  await cancel.click()

  await expect(page.getByTitle('刷新连接状态')).toBeVisible()
  await expect(page.getByText('未连接', { exact: true })).toBeVisible()
  await expect(page.locator('footer')).toContainText('已取消连接')
})

test('direct actions expose pending state and disconnect clears it', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()

  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.add_sun = 350
  })
  await page.locator('.workspace-home-item').filter({ hasText: '资源' }).click()
  const addSun = page.getByRole('button', { name: '增加', exact: true })
  await addSun.click()
  await expect(page.getByRole('button', { name: '等待回包', exact: true }).first()).toBeDisabled()
  await expect(addSun).toBeEnabled()

  await page.getByTitle('工作台首页').click()
  await page.locator('.workspace-home-item').filter({ hasText: '卡槽与场地' }).click()
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.set_slot = 350
  })
  const replaceSlot = page.getByRole('button', { name: '替换当前卡槽', exact: true })
  await replaceSlot.click()
  await expect(page.getByRole('button', { name: '等待回包', exact: true })).toBeDisabled()
  await expect(replaceSlot).toBeEnabled()

  await page.getByTitle('工作台首页').click()
  await page.locator('.workspace-home-item').filter({ hasText: '资源' }).click()
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.add_sun = 5000
  })
  await addSun.click()
  await expect(page.getByRole('button', { name: '等待回包', exact: true }).first()).toBeDisabled()
  await page.evaluate(() => (window as any).__wscheatSocket.close())
  await expect(page.getByText('未连接')).toBeVisible()
  await expect(page.getByRole('button', { name: '增加', exact: true })).toBeDisabled()
})

test('unlock writes require a full hold and remain pending until the real response', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '存档与解锁' }).click()

  const unlockCards = page.locator('.unlock-actions button').first()
  await unlockCards.dispatchEvent('pointerdown')
  await page.waitForTimeout(250)
  await unlockCards.dispatchEvent('pointerup')
  await page.waitForTimeout(450)
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'unlock_all_cards').length)).toBe(0)

  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.unlock_all_cards = 450
  })
  await unlockCards.dispatchEvent('pointerdown')
  await page.waitForTimeout(650)
  await expect(unlockCards).toContainText('等待回包')
  await expect(unlockCards).toBeDisabled()
  await expect(unlockCards).toContainText('解锁卡片', { timeout: 1500 })
  await expect(unlockCards).toBeEnabled()
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'unlock_all_cards').length)).toBe(1)
})

test('daily challenge ranges expose missing months as load actions', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatProbeOverrides.complete_all_daily_challenges = {
      cmd: 'complete_all_daily_challenges',
      status: 'error',
      message: '目标月份尚未加载',
      data: { missing_months: ['2025-12', '2026-01'] }
    }
  })
  await page.locator('.workspace-home-item').filter({ hasText: '存档与解锁' }).click()
  await page.getByRole('button', { name: '范围', exact: true }).click()
  await page.getByLabel('每日挑战起始年').fill('2025')
  await page.getByLabel('每日挑战起始月').fill('12')
  await page.getByLabel('每日挑战结束年').fill('2026')
  await page.getByLabel('每日挑战结束月').fill('2')

  const completeRange = page.getByRole('button', { name: '完成 2025-12 至 2026-02', exact: true })
  await completeRange.dispatchEvent('pointerdown')
  await page.waitForTimeout(650)
  await expect(page.getByText('缺少已加载月份：2025-12、2026-01')).toBeVisible()
  const completeRequest = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.find(request => request.cmd === 'complete_all_daily_challenges')
  })
  expect(completeRequest).toMatchObject({
    from_year: 2025,
    from_month: 12,
    to_year: 2026,
    to_month: 2
  })

  await page.getByRole('button', { name: '2025-12', exact: true }).click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'daily_challenge_load_month').length
  })).toBe(1)
  const loadRequest = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.find(request => request.cmd === 'daily_challenge_load_month')
  })
  expect(loadRequest).toMatchObject({ year: 2025, month: 12 })
})

test('battle controls honor the published no-fail probe', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatProbeOverrides.no_fail_probe = {
      cmd: 'no_fail_probe',
      status: 'ok',
      data: {
        in_battle: true,
        fail_area: { exists: false },
        native_debug: { command_manager_exists: false }
      }
    }
  })
  await page.locator('.workspace-home-item').filter({ hasText: '战斗' }).click()

  const noFail = page.locator('.overlay-toggle').filter({ hasText: '不会失败' })
  await expect(noFail).toBeDisabled()
  await expect(noFail).toContainText('未找到失败保护入口')
})

test('pause spawn uses the native Wave controller probe before sending writes', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '战斗' }).click()

  const pauseSpawn = page.locator('.overlay-toggle').filter({ hasText: '暂停刷怪' })
  await expect(pauseSpawn).toBeEnabled()
  await pauseSpawn.click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'pause_spawn').length
  })).toBe(1)
  const request = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.find(item => item.cmd === 'pause_spawn')
  })
  expect(request).toEqual({ cmd: 'pause_spawn', enabled: true })
})

test('conditional battle writes stay locked while a fresh probe is pending', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.no_fail_probe = 450
  })
  await page.locator('.workspace-home-item').filter({ hasText: '战斗' }).click()

  const noFail = page.locator('.overlay-toggle').filter({ hasText: '不会失败' })
  await expect(noFail).toBeDisabled()
  await expect(noFail).toContainText('正在探测当前流程')
  await expect(noFail).toBeEnabled({ timeout: 1500 })
  await expect(noFail).toContainText('OFF')
})

test('battle refresh reruns probes without overlapping the same command', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  const baseline = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'no_fail_probe').length
  })
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.no_fail_probe = 450
  })
  await page.locator('.workspace-home-item').filter({ hasText: '战斗' }).click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'no_fail_probe').length
  })).toBe(baseline + 1)

  const refresh = page.locator('.workspace-page').getByRole('button', { name: '刷新状态与能力', exact: true })
  await refresh.click()
  await refresh.click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'no_fail_probe').length
  }), { timeout: 300 }).toBe(baseline + 1)
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'no_fail_probe').length
  }), { timeout: 1500 }).toBe(baseline + 2)
})

test('slot writes stay locked until the current feasibility probe returns', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.slot_mutation_probe = 450
  })
  await page.locator('.workspace-home-item').filter({ hasText: '卡槽与场地' }).click()

  const replace = page.getByRole('button', { name: '探测中', exact: true }).first()
  await expect(page.getByText('正在探测卡槽能力')).toBeVisible()
  await expect(replace).toBeDisabled()
  await expect(page.getByRole('button', { name: '替换当前卡槽', exact: true })).toBeEnabled({ timeout: 1500 })
  await expect(page.getByRole('button', { name: '扩至 10 格', exact: true })).toBeEnabled()
})

test('slot probe serializes a changed target before enabling writes', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  const baseline = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'slot_mutation_probe').length
  })
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.slot_mutation_probe = 450
  })
  await page.locator('.workspace-home-item').filter({ hasText: '卡槽与场地' }).click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'slot_mutation_probe').length
  })).toBe(baseline + 1)

  await page.locator('.slot-item').filter({ hasText: '槽 1' }).click()
  await expect(page.getByText('目标已变化，正在重新探测')).toBeVisible()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'slot_mutation_probe').length
  }), { timeout: 300 }).toBe(baseline + 1)
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'slot_mutation_probe').length
  }), { timeout: 1500 }).toBe(baseline + 2)
  await expect(page.getByRole('button', { name: '替换当前卡槽', exact: true })).toBeEnabled({ timeout: 1500 })
})

test('slot capability exposes an in-place retry control', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  const baseline = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'slot_mutation_probe').length
  })
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.slot_mutation_probe = 450
  })
  await page.locator('.workspace-home-item').filter({ hasText: '卡槽与场地' }).click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'slot_mutation_probe').length
  })).toBe(baseline + 1)
  await expect(page.getByRole('button', { name: '替换当前卡槽', exact: true })).toBeEnabled({ timeout: 1500 })

  const retry = page.getByTitle('重新探测卡槽能力')
  await expect(retry).toBeEnabled()
  await retry.click()
  await expect(retry).toBeDisabled()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'slot_mutation_probe').length
  })).toBe(baseline + 2)
  await expect(retry).toBeEnabled({ timeout: 1500 })
})

test('slot writes honor replacement and expansion feasibility', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatProbeOverrides.slot_mutation_probe = {
      cmd: 'slot_mutation_probe',
      status: 'ok',
      data: {
        in_battle: true,
        feasibility: {
          set_slot_replace_via_reinit: { possible: false },
          set_slot_count_runtime: { possible: false }
        }
      }
    }
  })
  await page.locator('.workspace-home-item').filter({ hasText: '卡槽与场地' }).click()

  await expect(page.getByText('当前流程不支持卡槽替换或扩槽')).toBeVisible()
  await expect(page.getByRole('button', { name: '替换当前卡槽', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '扩至 10 格', exact: true })).toBeDisabled()
})

test('battle controls follow the Mod probe response contracts', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatProbeOverrides.vase_preview_overlay_probe = {
      cmd: 'vase_preview_overlay_probe',
      status: 'ok',
      data: { mode: 'native_plantern_light', native_path_used: true, enabled: false }
    }
    ;(window as any).__wscheatProbeOverrides.instant_win_probe = {
      cmd: 'instant_win_probe',
      status: 'ok',
      data: { supported: true, can_finish: false, award_create: false }
    }
  })
  await page.locator('.workspace-home-item').filter({ hasText: '战斗' }).click()

  const vase = page.locator('.overlay-toggle').filter({ hasText: '固定内容花瓶预览' })
  await expect(vase).toBeEnabled()
  const instantWin = page.getByRole('button', { name: '当前仍有待处理战斗操作', exact: true })
  await expect(instantWin).toBeDisabled()
})

test('compact battle exposes direct win with the same hold guard', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 340, height: 430 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => (window as any).OverlayWsCheat.setWindowMode('compact'))
  const quickInstantWin = page.locator('.overlay-toggle').filter({ hasText: '直接胜利' })
  await expect(quickInstantWin).toContainText('按住直接胜利')
  await page.getByRole('button', { name: '战斗', exact: true }).click()

  const instantWin = page.getByTestId('compact-instant-win')
  await expect(instantWin).toBeEnabled()
  await expect(instantWin).toHaveText('按住直接胜利')
  await expectNoRootOverflow(page)
  await testInfo.attach('compact-battle-direct-win', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png'
  })
  await instantWin.dispatchEvent('pointerdown')
  await page.waitForTimeout(250)
  await instantWin.dispatchEvent('pointerup')
  await page.waitForTimeout(450)
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'instant_win').length)).toBe(0)

  await instantWin.dispatchEvent('pointerdown')
  await page.waitForTimeout(650)
  await expect.poll(async () => page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'instant_win').length)).toBe(1)
})

test('console danger commands require hold and expose pending state', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '游戏控制台' }).click()

  const mediumCommand = page.locator('.console-command-list > button').filter({ hasText: '/debug' })
  await expect(mediumCommand).toBeVisible()
  await mediumCommand.click()
  const execute = page.locator('.execute-button')
  await expect(execute).toContainText('按住执行')
  await execute.dispatchEvent('pointerdown')
  await page.waitForTimeout(250)
  await execute.dispatchEvent('pointerup')
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'console_execute').length)).toBe(0)

  const quitCommand = page.locator('.console-command-list > button').filter({ hasText: '/quit' })
  await expect(quitCommand).toBeVisible()
  await quitCommand.click()
  await execute.dispatchEvent('pointerdown')
  await page.waitForTimeout(250)
  await execute.dispatchEvent('pointerup')
  await page.waitForTimeout(450)
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'console_execute').length)).toBe(0)

  const rawInput = page.locator('.console-raw-row input')
  await rawInput.fill('/quit')
  await rawInput.press('Enter')
  await expect(page.getByText('危险或未知原始指令需要按住执行按钮')).toBeVisible()
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'console_execute').length)).toBe(0)

  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.console_execute = 450
  })
  await execute.dispatchEvent('pointerdown')
  await page.waitForTimeout(650)
  await expect(execute).toContainText('等待回包')
  await expect(execute).toBeDisabled()
  await expect(execute).toContainText('按住执行', { timeout: 1500 })
  await expect(execute).toBeEnabled()
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'console_execute').length)).toBe(1)
})

test('diagnostic probes lock until their matching response', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '诊断与日志' }).click()
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.network_probe = 450
  })
  await page.getByLabel('诊断探针').selectOption('network_probe')
  const runProbe = page.getByRole('button', { name: '运行', exact: true })
  await runProbe.click()
  await expect(page.getByRole('button', { name: '等待回包', exact: true })).toBeDisabled()
  await expect(runProbe).toBeEnabled({ timeout: 1500 })
  await expect(page.getByText('探针已返回')).toBeVisible()
})

test('diagnostic probe options build structured performance and projectile payloads', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '诊断与日志' }).click()

  const probeSelect = page.getByLabel('诊断探针')
  await probeSelect.selectOption('random_projectile_probe')
  await page.getByLabel('随机射弹样本数').fill('32')
  await page.getByLabel('随机射弹发射标志').fill('7')
  await page.getByLabel('随机射弹模板').fill('ProjectileGenerated001')
  await page.getByLabel('随机射弹池搜索').fill('ProjectileGenerated519')
  const projectileResult = page.locator('.projectile-results > div').filter({ hasText: 'ProjectileGenerated519' })
  await expect(projectileResult).toBeVisible()
  await projectileResult.getByTitle('加入随机池').click()
  await expectNoRootOverflow(page)
  await testInfo.attach('diagnostics-random-projectile-options', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png'
  })
  await page.getByRole('button', { name: '运行', exact: true }).click()

  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'random_projectile_probe').length
  })).toBe(1)
  const projectileRequest = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.find(request => request.cmd === 'random_projectile_probe')
  })
  expect(projectileRequest).toMatchObject({
    samples: 32,
    fire_method_flags: 7,
    source_bullet: 'ProjectileGenerated001',
    random_pool: ['ProjectileGenerated519']
  })

  await probeSelect.selectOption('performance_probe')
  await page.getByLabel('读取后清零').check()
  await page.getByRole('button', { name: '运行', exact: true }).click()
  await expect.poll(async () => page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.filter(request => request.cmd === 'performance_probe').length
  })).toBe(1)
  const performanceRequest = await page.evaluate(() => {
    const requests = (window as any).__wscheatRequests as Array<Record<string, unknown>>
    return requests.find(request => request.cmd === 'performance_probe')
  })
  expect(performanceRequest).toMatchObject({ reset: true })
  await expect(page.getByLabel('读取后清零')).not.toBeChecked()
})

test('diagnostic log actions pass the shared log text to the native bridge', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '诊断与日志' }).click()

  await page.getByTitle('复制').click()
  await page.getByTitle('分享').click()
  const nativeCalls = await page.evaluate(() => (window as any).__wscheatNativeLogCalls)
  expect(nativeCalls.copy).toHaveLength(1)
  expect(nativeCalls.share).toHaveLength(1)
  expect(nativeCalls.copy[0]).toContain('connected · build=0.25.0-playwright')
  expect(nativeCalls.share[0]).toBe(nativeCalls.copy[0])
})

test('field queries lock entity controls until the matching response', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '场上查询' }).click()

  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.query_plants_field = 450
  })
  const query = page.getByRole('button', { name: '查询', exact: true })
  const plantType = page.getByRole('button', { name: '植物', exact: true })
  const zombieType = page.getByRole('button', { name: '僵尸', exact: true })
  await query.click()

  await expect(page.getByRole('button', { name: '等待回包', exact: true })).toBeDisabled()
  await expect(plantType).toBeDisabled()
  await expect(zombieType).toBeDisabled()
  await expect(page.getByText('已发送，等待场上数据')).toBeVisible()

  await expect(query).toBeEnabled({ timeout: 1500 })
  await expect(plantType).toBeEnabled()
  await expect(zombieType).toBeEnabled()
  await expect(page.getByText('查询已完成')).toBeVisible()
  await expect(page.locator('.field-list > button').first()).toBeEnabled()
})

test('FireComponent actions wait for real responses before unlocking or saving', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '开火组件' }).click()

  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.query_fire_components = 450
  })
  const fieldQuery = page.getByRole('button', { name: '查询', exact: true })
  await fieldQuery.click()
  await expect(page.getByRole('button', { name: '等待回包', exact: true })).toBeDisabled()
  await expect(page.getByPlaceholder('植物名称筛选')).toBeDisabled()
  await expect(fieldQuery).toBeEnabled({ timeout: 1500 })
  await expect(page.getByText('场上开火组件已更新')).toBeVisible()

  await page.getByRole('button', { name: '基础覆盖', exact: true }).click()
  const rateEditor = page.locator('section').filter({ hasText: '修改射击间隔' }).first()
  await rateEditor.locator('input[type="number"]').first().fill('0.25')
  await page.evaluate(() => {
    localStorage.removeItem('app:savedGameConfig.commands')
    ;(window as any).__wscheatCommandDelays.set_base_fire_rate = 450
  })
  const applyRate = rateEditor.getByRole('button', { name: '应用', exact: true })
  await applyRate.click()

  await expect(applyRate).toBeDisabled()
  await expect(page.getByText('修改已发送，等待游戏回包')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('app:savedGameConfig.commands'))).toBeNull()

  await expect(applyRate).toBeEnabled({ timeout: 1500 })
  await expect.poll(async () => page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('app:savedGameConfig.commands') || '[]')
    return saved.length
  })).toBe(1)
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'set_base_fire_rate').length)).toBe(1)
})

test('Fire Profile drafts lock their target until applied or cleared', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '开火组件' }).click()
  await page.getByRole('button', { name: '基础覆盖', exact: true }).click()
  await page.getByRole('button', { name: '原子 Profile', exact: true }).click()

  const target = page.getByPlaceholder('留空 = 全局生效')
  await expect(target).toBeEnabled()
  const rateEditor = page.locator('section').filter({ hasText: '修改射击间隔' }).first()
  await rateEditor.locator('input[type="number"]').first().fill('0.2')
  await page.getByRole('button', { name: '加入 Profile', exact: true }).first().click()

  await expect(target).toBeDisabled()
  await expect(page.locator('.profile-blocks')).toContainText('射速')
  await page.getByRole('button', { name: '清空暂存', exact: true }).click()
  await expect(target).toBeEnabled()
})

test('attribute queries lock type and target controls until data returns', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.query_config_plants = 450
  })
  await page.locator('.workspace-home-item').filter({ hasText: '基础属性' }).click()

  await expect(page.getByText('正在刷新配置列表')).toBeVisible()
  await expect(page.getByRole('button', { name: '植物', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '僵尸', exact: true })).toBeDisabled()
  await expect(page.getByTitle('刷新配置')).toBeDisabled()

  await expect(page.getByTitle('刷新配置')).toBeEnabled({ timeout: 1500 })
  await expect(page.getByText('配置列表已更新')).toBeVisible()
  await expect(page.locator('.config-list > button')).toHaveCount(80)
  await expect(page.locator('.config-list > button').first()).toBeEnabled()
})

test('attribute internal navigation confirms before discarding dirty fields', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '基础属性' }).click()
  const firstConfig = page.locator('.config-list > button').first()
  await firstConfig.click()
  await expect(page.getByText('配置详情已更新')).toBeVisible()

  const hitpoints = page.locator('.field-row').filter({ hasText: '生命值' }).locator('input')
  await hitpoints.fill('123')
  await expect(page.getByText('1 项未提交', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '僵尸', exact: true }).click()
  const confirm = page.getByRole('alertdialog', { name: '放弃属性修改确认' })
  await expect(confirm).toBeVisible()
  await expect(confirm).toContainText('切换到 僵尸')
  await expectNoRootOverflow(page)
  await testInfo.attach('attributes-dirty-navigation-confirm', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png'
  })
  await confirm.getByRole('button', { name: '保留修改', exact: true }).click()
  await expect(hitpoints).toHaveValue('123')
  await expect(page.getByRole('button', { name: '植物', exact: true })).toHaveClass(/active/)

  await page.getByRole('button', { name: '僵尸', exact: true }).click()
  await confirm.getByRole('button', { name: '放弃并切换', exact: true }).click()
  await expect(page.getByRole('button', { name: '僵尸', exact: true })).toHaveClass(/active/)
  await expect(page.locator('.config-list > button')).toHaveCount(80)
})

test('saved configuration batches stay pending until every real response returns', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.addInitScript(() => {
    localStorage.setItem('app:savedGameConfig.autoApply', 'false')
    localStorage.setItem('app:savedGameConfig.commands', JSON.stringify([
      { id: 'test:one', label: '测试一', command: { cmd: 'set_no_cost', enabled: true }, updatedAt: 1 },
      { id: 'test:two', label: '测试二', command: { cmd: 'set_no_cost', enabled: false }, updatedAt: 2 }
    ]))
  })
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => {
    ;(window as any).__wscheatCommandDelays.set_no_cost = 450
  })
  await page.locator('.workspace-home-item').filter({ hasText: '悬浮窗设置' }).click()

  const applySaved = page.getByRole('button', { name: '立即应用', exact: true })
  await applySaved.click()
  await expect(page.getByRole('button', { name: '等待 0/2', exact: true })).toBeDisabled()
  await expect(page.getByText('应用保存配置：等待 0/2')).toBeVisible()

  await expect(page.getByText('保存配置已全部应用（2 条）')).toBeVisible({ timeout: 1500 })
  await expect(applySaved).toBeEnabled()
  expect(await page.evaluate(() => (
    (window as any).__wscheatRequests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'set_no_cost').length)).toBe(2)
})

test('quick actions can be reordered and persist in compact mode', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '悬浮窗设置' }).click()

  await page.getByTitle('上移 +5000 金币').click()
  await expect.poll(async () => page.evaluate(() => (
    JSON.parse(localStorage.getItem('pvzhe.mobile.quickActions') || '[]') as string[]
  ).slice(0, 2))).toEqual(['coin_5000', 'sun_500'])

  await page.evaluate(() => (window as any).OverlayWsCheat.setWindowMode('compact'))
  await expect(page.locator('.overlay-toggle').nth(0)).toContainText('+5000 金币')
  await expect(page.locator('.overlay-toggle').nth(1)).toContainText('+500 阳光')
})

test('native input focus is requested only for keyboard inputs', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.locator('.workspace-home-item').filter({ hasText: '悬浮窗设置' }).click()

  await page.getByLabel('执行成功后自动收起').click()
  await page.locator('input[type="range"]').click()
  expect(await page.evaluate(() => (window as any).__wscheatInputFocusEvents)).not.toContain(true)

  await openWorkspace(page, '资源')
  await page.locator('.workspace-input').first().focus()
  await expect.poll(async () => page.evaluate(() => (
    ((window as any).__wscheatInputFocusEvents as boolean[]).at(-1)
  ))).toBe(true)
  await page.locator('.workspace-input').first().blur()
  await expect.poll(async () => page.evaluate(() => (
    ((window as any).__wscheatInputFocusEvents as boolean[]).at(-1)
  ))).toBe(false)
})

test('all compact tabs fit the native compact viewport', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 340, height: 430 })
  await installFakeGameRuntime(page)
  await page.goto('/?overlay=1')
  await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()
  await page.evaluate(() => (window as any).OverlayWsCheat.setWindowMode('compact'))

  for (const tab of ['常用', '战斗', '资源', '卡槽', '放置']) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await expectNoRootOverflow(page)
    await testInfo.attach(`compact-${tab}`, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png'
    })
  }
})

for (const viewport of VIEWPORTS) {
  test(`all workspace routes fit ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    const pageErrors: string[] = []
    page.on('pageerror', error => pageErrors.push(String(error)))
    await page.setViewportSize(viewport)
    await installFakeGameRuntime(page)
    await page.goto('/?overlay=1')
    await expect(page.getByText('Mod 已生效 · 战斗中')).toBeVisible()

    await expectNoRootOverflow(page)
    for (const route of WORKSPACE_ROUTES) {
      await openWorkspace(page, route)
      await expectNoRootOverflow(page)
      await testInfo.attach(`${viewport.width}x${viewport.height}-${route}`, {
        body: await page.screenshot({ animations: 'disabled' }),
        contentType: 'image/png'
      })
    }
    expect(pageErrors).toEqual([])
  })
}
