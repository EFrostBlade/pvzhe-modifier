import { expect, test, type Locator, type Page } from '@playwright/test'

interface MainRuntimeOptions {
  buildId?: string
  storageGranted?: boolean
  installed?: boolean
  openSocket?: boolean
  dropCommands?: string[]
  quickActionIds?: string[]
  asyncNative?: boolean
  nativeDelayMs?: number
  appUpdate?: boolean
  apkInstallGranted?: boolean
}

async function installMainRuntime(page: Page, options: MainRuntimeOptions = {}) {
  await page.addInitScript((runtimeOptions: MainRuntimeOptions) => {
    const storageGranted = runtimeOptions.storageGranted !== false
    let installed = runtimeOptions.installed !== false
    let apkInstallGranted = runtimeOptions.apkInstallGranted !== false
    const openSocket = runtimeOptions.openSocket !== false
    const dropCommands = new Set(runtimeOptions.dropCommands || [])
    const nativeCalls: string[] = []
    const requests: Array<Record<string, unknown>> = []
    let socketCount = 0
    let gameSocket: FakeWebSocket | null = null

    if (runtimeOptions.quickActionIds) {
      localStorage.setItem('pvzhe.mobile.quickActions', JSON.stringify(runtimeOptions.quickActionIds))
    }

    ;(window as any).__mainTestState = {
      nativeCalls,
      requests,
      get socketCount() { return socketCount },
      grantApkInstallPermission() { apkInstallGranted = true },
      respond(cmd: string, status = 'ok') { gameSocket?.respond(cmd, status) }
    }
    function invokeNative(raw: string) {
      const request = JSON.parse(raw) as { id?: string; method?: string }
      const method = String(request.method || '')
      nativeCalls.push(method)
      let data: unknown = null

      if (method === 'getAppInfo') {
        data = {
          appVersion: '0.1.2-test',
          appVersionCode: 3,
          latestVersion: runtimeOptions.appUpdate ? '0.2.0' : '0.1.1',
          latestVersionCode: runtimeOptions.appUpdate ? 4 : 2,
          needsUpdate: runtimeOptions.appUpdate === true
        }
      } else if (method === 'checkStoragePermission') data = { granted: storageGranted, mode: storageGranted ? 'manage_all_files' : 'none' }
      else if (method === 'checkApkInstallPermission') data = { granted: apkInstallGranted }
      else if (method === 'openApkInstallPermissionSettings') data = null
      else if (method === 'checkOverlayPermission') data = { granted: true, running: false }
      else if (method === 'getOverlaySettings') data = { size: 'normal', opacity: 0.92 }
      else if (method === 'getModStatus') {
        data = {
          installed,
          active: false,
          path: '/sdcard/PVZHybridR/Mods/WsCheat.pck',
          version: '0.25.0',
          activeVersion: '',
          needsUpdate: false,
          message: installed ? 'Mod 文件已安装' : '尚未安装 Mod'
        }
      } else if (method === 'installOrUpdateMod') {
        installed = true
        data = { success: true, message: 'WsCheat.pck 已安装' }
      } else if (method === 'installOrUpdateApp') {
        data = { success: true, message: '已打开 Android 修改器安装界面' }
      } else if (method === 'launchGame') data = { success: true, message: '已启动游戏' }
      else if (method === 'startOverlay') data = { success: true, message: '悬浮窗已启动' }
      else if (method === 'stopOverlay') data = { success: true, message: '悬浮窗已关闭' }
      else if (method === 'updateOverlaySettings') data = { success: true, message: '设置已保存' }

      return JSON.stringify({ id: request.id, ok: true, data })
    }

    if (runtimeOptions.asyncNative) {
      ;(window as any).AndroidWsCheat = {
        invokeAsync(raw: string) {
          const request = JSON.parse(raw) as { id?: string; method?: string }
          const delay = runtimeOptions.nativeDelayMs ?? 30
          if (request.method === 'installOrUpdateMod' || request.method === 'installOrUpdateApp') {
            const updatingApp = request.method === 'installOrUpdateApp'
            setTimeout(() => {
              ;(window as any).__wscheatAndroidNativeProgress?.(
                String(request.id || ''),
                JSON.stringify({
                  stage: 'downloading',
                  completedBytes: 5 * 1024 * 1024,
                  totalBytes: 10 * 1024 * 1024,
                  message: updatingApp ? '正在下载 Android 修改器 APK' : '正在下载 WsCheat.pck'
                })
              )
            }, Math.max(10, Math.floor(delay / 2)))
          }
          setTimeout(() => {
            ;(window as any).__wscheatAndroidNativeResponse?.(
              String(request.id || ''),
              invokeNative(raw)
            )
          }, delay)
        }
      }
    } else {
      ;(window as any).AndroidWsCheat = { invoke: invokeNative }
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

      constructor(url: string) {
        if (String(url).includes(':19826')) {
          socketCount++
          gameSocket = this
        }
        Object.defineProperty(this, '__v_skip', { value: true })
        if (!openSocket) return
        setTimeout(() => {
          this.readyState = FakeWebSocket.OPEN
          this.onopen?.({})
          const data: Record<string, unknown> = {
            plants: [{ name: 'PlantPeaShooter', display: '双发射手', cost: 200 }],
            zombies: [{ name: 'ZombieNormal', display: '普通僵尸', cost: 50 }],
            catalog_ready: true
          }
          if (runtimeOptions.buildId) data.mod_build_id = runtimeOptions.buildId
          this.emit({ event: 'connected', data })
        }, 20)
      }

      private emit(payload: unknown) {
        setTimeout(() => this.onmessage?.({ data: JSON.stringify(payload) }), 0)
      }

      send(raw: string) {
        const request = JSON.parse(raw) as Record<string, unknown>
        requests.push(request)
        const cmd = String(request.cmd || '')
        if (dropCommands.has(cmd)) return
        if (cmd === 'compat_probe') {
          this.emit({ cmd, status: 'ok', data: { probe_version: 4 } })
        } else if (cmd === 'get_status') {
          this.emit({
            cmd,
            status: 'ok',
            data: {
              in_battle: true,
              sun: 500,
              coins: 5000,
              crystal: 20,
              slots: [],
              no_fail: false,
              no_cost: false,
              no_cooldown: false,
              free_place: false
            }
          })
        } else if (cmd === 'query_plants') {
          this.emit({ cmd, status: 'ok', data: { plants: [{ name: 'PlantPeaShooter', display: '双发射手', cost: 200 }] } })
        } else if (cmd === 'query_zombies') {
          this.emit({ cmd, status: 'ok', data: { zombies: [{ name: 'ZombieNormal', display: '普通僵尸', cost: 50 }] } })
        } else {
          this.emit({ cmd, status: 'ok', data: {} })
        }
      }

      respond(cmd: string, status: string) {
        this.emit({ cmd, status, data: {} })
      }

      close() {
        this.readyState = FakeWebSocket.CLOSED
        this.onclose?.({ code: 1000 })
      }
    }

    ;(window as any).WebSocket = FakeWebSocket
  }, options)
}

async function pressFor(page: Page, target: Locator, durationMs: number) {
  const handle = await target.elementHandle()
  if (!handle) throw new Error('hold target was not found')
  await handle.dispatchEvent('pointerdown')
  await page.waitForTimeout(durationMs)
  await handle.dispatchEvent('pointerup')
}

test('installed Mod auto-connects and confirms the connected build ID', async ({ page }) => {
  await installMainRuntime(page, { buildId: '0.25.0-test-build' })
  await page.goto('/')

  await expect(page.getByText('probe 0.25.0-test-build', { exact: true })).toBeVisible()
  await expect(page.getByTestId('main-action')).toHaveText('刷新状态')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()
  expect(await page.evaluate(() => (window as any).__mainTestState.socketCount)).toBe(1)
})

test('compat probe without mod_build_id is not accepted as active', async ({ page }) => {
  await installMainRuntime(page)
  await page.goto('/')

  await expect(page.getByText('compat_probe 已回包，但连接事件缺少 mod_build_id').first()).toBeVisible()
  await expect(page.getByTestId('main-action')).toHaveText('探测生效')
  await expect(page.getByText('未确认', { exact: true })).toBeVisible()
})

test('storage permission is the first main action and does not start WS', async ({ page }) => {
  await installMainRuntime(page, { storageGranted: false, installed: false })
  await page.goto('/')

  await expect(page.getByTestId('main-action')).toHaveText('去授权')
  await page.getByTestId('main-action').click()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).toContain('openStoragePermissionSettings')
  expect(await page.evaluate(() => (window as any).__mainTestState.socketCount)).toBe(0)
})

test('main action is disabled while automatic connection is pending', async ({ page }) => {
  await installMainRuntime(page, { openSocket: false })
  await page.goto('/')

  await expect(page.getByTestId('main-action')).toHaveText('等待连接')
  await expect(page.getByTestId('main-action')).toBeDisabled()
  expect(await page.evaluate(() => (window as any).__mainTestState.socketCount)).toBe(1)
})

test('async native install keeps the WebView responsive while work is pending', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installMainRuntime(page, {
    installed: false,
    openSocket: false,
    asyncNative: true,
    nativeDelayMs: 300
  })
  await page.goto('/')

  const mainAction = page.getByTestId('main-action')
  await expect(mainAction).toHaveText('安装 Mod')
  await mainAction.click()
  await expect(mainAction).toHaveText('处理中...')
  await expect(page.getByText('正在安装 Mod...')).toBeVisible()
  const progress = page.getByTestId('install-progress')
  await expect(progress).toContainText('正在下载 WsCheat.pck')
  await expect(progress).toContainText('50%')
  await testInfo.attach('android-install-progress', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png'
  })
  await expect(page.getByText('WsCheat.pck 已安装')).toBeVisible()
  await expect(mainAction).toHaveText('等待连接')
  expect(await page.evaluate(() => (window as any).__mainTestState.socketCount)).toBe(1)
})

test('app update banner is only shown for a newer versionCode', async ({ page }) => {
  await installMainRuntime(page)
  await page.goto('/')
  await expect(page.getByTestId('app-update-banner')).toHaveCount(0)
})

test('app update reports APK progress without blocking the WebView', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 412, height: 915 })
  await installMainRuntime(page, {
    appUpdate: true,
    apkInstallGranted: true,
    asyncNative: true,
    nativeDelayMs: 300
  })
  await page.goto('/')

  const banner = page.getByTestId('app-update-banner')
  await expect(banner).toContainText('当前 0.1.2-test，最新 0.2.0')
  const updateAction = page.getByTestId('app-update-action')
  await updateAction.click()
  await expect(updateAction).toHaveText('处理中...')
  const progress = page.getByTestId('install-progress')
  await expect(progress).toHaveAttribute('aria-label', 'Android 修改器更新进度')
  await expect(progress).toContainText('正在下载 Android 修改器 APK')
  await expect(progress).toContainText('50%')
  await testInfo.attach('android-app-update-progress', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png'
  })
  await expect(page.getByText('已打开 Android 修改器安装界面')).toBeVisible()
})

test('returning from unknown-source settings resumes the app update', async ({ page }) => {
  await installMainRuntime(page, { appUpdate: true, apkInstallGranted: false })
  await page.goto('/')

  const updateAction = page.getByTestId('app-update-action')
  await updateAction.click()
  await expect(updateAction).toHaveText('等待授权')
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).toContain('openApkInstallPermissionSettings')

  await page.evaluate(() => {
    ;(window as any).__mainTestState.grantApkInstallPermission()
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByText('已打开 Android 修改器安装界面')).toBeVisible()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).toContain('installOrUpdateApp')
})

test('a command timeout unlocks its button for retry', async ({ page }) => {
  await installMainRuntime(page, { buildId: '0.25.0-test-build', dropCommands: ['add_sun'] })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()
  await page.clock.install()

  const action = page.locator('button').filter({ hasText: '+500 阳光' }).first()
  await action.click()
  await expect(action).toContainText('已排队')
  await page.clock.fastForward(8100)
  await expect(action).toContainText('等待超时，可重试')
  await expect(action).toBeEnabled()
})

test('same-command responses settle pending actions in FIFO order', async ({ page }) => {
  await installMainRuntime(page, {
    buildId: '0.25.0-test-build',
    dropCommands: ['add_sun'],
    quickActionIds: ['sun_50', 'sun_500']
  })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()

  const first = page.locator('button').filter({ hasText: '+50 阳光' }).first()
  const second = page.locator('button').filter({ hasText: '+500 阳光' }).first()
  await first.click()
  await second.click()
  await expect(first).toContainText('已排队')
  await expect(second).toContainText('已排队')

  await page.evaluate(() => (window as any).__mainTestState.respond('add_sun', 'ok'))
  await expect(first).toContainText('已生效')
  await expect(second).toContainText('已排队')

  await page.evaluate(() => (window as any).__mainTestState.respond('add_sun', 'ok'))
  await expect(second).toContainText('已生效')
})

test('removed quick actions do not consume visible customization slots', async ({ page }) => {
  await installMainRuntime(page, {
    storageGranted: false,
    installed: false,
    quickActionIds: ['removed_legacy_action', 'sun_500']
  })
  await page.goto('/')
  await page.getByRole('button', { name: '自定义' }).click()

  await expect(page.getByText('已选择 1/12，主界面与悬浮窗共享')).toBeVisible()
  await expect(page.getByText('removed_legacy_action')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(
    localStorage.getItem('pvzhe.mobile.quickActions') || '[]'
  ))).toEqual(['sun_500'])
})

test('an explicitly empty quick action list stays empty', async ({ page }) => {
  await installMainRuntime(page, {
    storageGranted: false,
    installed: false,
    quickActionIds: []
  })
  await page.goto('/')
  await page.getByRole('button', { name: '自定义' }).click()

  await expect(page.getByText('已选择 0/12，主界面与悬浮窗共享')).toBeVisible()
  expect(await page.evaluate(() => JSON.parse(
    localStorage.getItem('pvzhe.mobile.quickActions') || '[]'
  ))).toEqual([])
})

test('placement keeps API coordinates one-based in the Main App fallback', async ({ page }) => {
  await installMainRuntime(page, { buildId: '0.25.0-test-build' })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()
  await page.getByRole('button', { name: '放置', exact: true }).click()

  await page.getByPlaceholder('列 x（从 1 开始）').fill('1')
  await page.getByPlaceholder('行 y（从 1 开始）').fill('1')
  await page.getByRole('button', { name: '放置植物', exact: true }).click()
  await page.getByPlaceholder('行 line（从 1 开始）').fill('1')
  await page.getByRole('button', { name: '生成僵尸', exact: true }).click()

  const placementRequests = await page.evaluate(() => (
    (window as any).__mainTestState.requests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === 'place_plant' || request.cmd === 'place_zombie'))
  expect(placementRequests).toEqual([
    { cmd: 'place_plant', name: 'PlantPeaShooter', x: 1, y: 1 },
    { cmd: 'place_zombie', name: 'ZombieNormal', line: 1 }
  ])
})

test('Main App dangerous quick actions and persistent unlocks require a full hold', async ({ page }) => {
  await installMainRuntime(page, {
    buildId: '0.25.0-test-build',
    quickActionIds: ['instant_win']
  })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()

  const quickWin = page.locator('button').filter({ hasText: '直接胜利' }).first()
  await pressFor(page, quickWin, 250)
  await page.waitForTimeout(450)
  expect(await requestCount(page, 'instant_win')).toBe(0)

  await pressFor(page, quickWin, 650)
  await expect.poll(() => requestCount(page, 'instant_win')).toBe(1)

  await page.getByRole('button', { name: '解锁', exact: true }).click()
  const unlockCards = page.getByRole('button', { name: '按住解锁卡片', exact: true })
  await pressFor(page, unlockCards, 250)
  await page.waitForTimeout(450)
  expect(await requestCount(page, 'unlock_all_cards')).toBe(0)

  await pressFor(page, unlockCards, 650)
  await expect.poll(() => requestCount(page, 'unlock_all_cards')).toBe(1)
})

test('Main App guards bulk config and raw command fallbacks without blocking targeted edits', async ({ page }) => {
  await installMainRuntime(page, { buildId: '0.25.0-test-build' })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()

  await page.getByRole('button', { name: '属性', exact: true }).click()
  const targetName = page.getByPlaceholder('目标 name；留空则批量')
  const modify = page.getByRole('button', { name: '应用基础属性修改', exact: true })
  await modify.click()
  await expect.poll(() => requestCount(page, 'modify_config_plants')).toBe(1)

  await targetName.fill('')
  const modifyAll = page.getByRole('button', { name: '按住应用全部目标', exact: true })
  await modifyAll.click()
  await page.waitForTimeout(650)
  expect(await requestCount(page, 'modify_config_plants')).toBe(1)

  await pressFor(page, modifyAll, 650)
  await expect.poll(() => requestCount(page, 'modify_config_plants')).toBe(2)
  const configRequests = await requestsFor(page, 'modify_config_plants')
  expect(configRequests[0]).toMatchObject({ filter: { name: 'PlantPeaShooter' }, props: { cost: 1 } })
  expect(configRequests[1]).toMatchObject({ props: { cost: 1 } })
  expect(configRequests[1]).not.toHaveProperty('filter')

  await page.getByRole('button', { name: '控制台', exact: true }).click()
  const consoleExecute = page.getByRole('button', { name: '按住执行', exact: true })
  await pressFor(page, consoleExecute, 250)
  await page.waitForTimeout(450)
  expect(await requestCount(page, 'console_execute')).toBe(0)

  await pressFor(page, consoleExecute, 650)
  await expect.poll(() => requestCount(page, 'console_execute')).toBe(1)

  const manualInput = page.locator('textarea').last()
  await manualInput.fill('{"cmd":"clear_craters"}')
  const manualSend = page.getByRole('button', { name: '按住发送', exact: true })
  await pressFor(page, manualSend, 250)
  await page.waitForTimeout(450)
  expect(await requestCount(page, 'clear_craters')).toBe(0)

  await pressFor(page, manualSend, 650)
  await expect.poll(() => requestCount(page, 'clear_craters')).toBe(1)
})

async function requestsFor(page: Page, cmd: string) {
  return page.evaluate(command => (
    (window as any).__mainTestState.requests as Array<Record<string, unknown>>
  ).filter(request => request.cmd === command), cmd)
}

async function requestCount(page: Page, cmd: string) {
  return (await requestsFor(page, cmd)).length
}
