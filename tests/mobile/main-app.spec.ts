import { expect, test, type Locator, type Page } from '@playwright/test'

interface MainRuntimeOptions {
  buildId?: string
  installed?: boolean
  localModSelected?: boolean
  modResumeBytes?: number
  openSocket?: boolean
  dropCommands?: string[]
  commandDelays?: Record<string, number>
  probeOverrides?: Record<string, Record<string, unknown>>
  quickActionIds?: string[]
  asyncNative?: boolean
  nativeDelayMs?: number
  appUpdate?: boolean
  apkInstallGranted?: boolean
  notificationPermissionGranted?: boolean
  savedTarget?: string
  modCompatible?: boolean
}

async function installMainRuntime(page: Page, options: MainRuntimeOptions = {}) {
  await page.addInitScript((runtimeOptions: MainRuntimeOptions) => {
    if (runtimeOptions.asyncNative) window.confirm = () => true
    let installed = runtimeOptions.installed !== false
    let localModSelected = runtimeOptions.localModSelected === true
    let modResumeBytes = Math.max(0, runtimeOptions.modResumeBytes || 0)
    let modExport = {
      state: 'idle',
      displayName: '',
      size: 0,
      sha256: '',
      message: '旧 PCK 导出流程已停用'
    }
    let apkInstallGranted = runtimeOptions.apkInstallGranted !== false
    let notificationPermissionGranted = runtimeOptions.notificationPermissionGranted !== false
    let modInstallCancelled = false
    let modInstallCancelCalls = 0
    const openSocket = runtimeOptions.openSocket !== false
    const dropCommands = new Set(runtimeOptions.dropCommands || [])
    const commandDelays = runtimeOptions.commandDelays || {}
    const probeOverrides = runtimeOptions.probeOverrides || {}
    const nativeCalls: string[] = []
    const nativeRequests: Array<{ method: string; params: Record<string, unknown> }> = []
    const requests: Array<Record<string, unknown>> = []
    let socketCount = 0
    const socketUrls: string[] = []
    let gameSocket: FakeWebSocket | null = null
    const slots = [{
      slot: 0,
      name: 'PlantPeaShooter',
      display: '双发射手',
      cost: 200,
      cooldown: 7.5,
      ready: true
    }]

    if (runtimeOptions.quickActionIds) {
      localStorage.setItem('pvzhe.mobile.quickActions', JSON.stringify(runtimeOptions.quickActionIds))
    }
    if (runtimeOptions.savedTarget) localStorage.setItem('pvzhe.wsUrl', runtimeOptions.savedTarget)

    ;(window as any).__mainTestState = {
      nativeCalls,
      nativeRequests,
      requests,
      get socketCount() { return socketCount },
      socketUrls,
      get modInstallCancelCalls() { return modInstallCancelCalls },
      setLocalModSelected(value: boolean) { localModSelected = value },
      grantApkInstallPermission() { apkInstallGranted = true },
      setProbeOverride(cmd: string, data: Record<string, unknown>) { probeOverrides[cmd] = data },
      respond(cmd: string, status = 'ok') { gameSocket?.respond(cmd, status) }
    }
    function invokeNative(raw: string) {
      const request = JSON.parse(raw) as { id?: string; method?: string; params?: Record<string, unknown> }
      const method = String(request.method || '')
      nativeCalls.push(method)
      nativeRequests.push({ method, params: request.params || {} })
      let data: unknown = null

      if (method === 'getAppInfo') {
        data = {
          appVersion: '0.1.2-test',
          appVersionCode: 3,
          latestVersion: runtimeOptions.appUpdate ? '0.2.0' : '0.1.1',
          latestVersionCode: runtimeOptions.appUpdate ? 4 : 2,
          needsUpdate: runtimeOptions.appUpdate === true
        }
      } else if (method === 'checkStoragePermission') {
        data = {
          granted: true,
          mode: 'none',
          message: 'pmod 由游戏导入，无需共享存储权限'
        }
      }
      else if (method === 'getLocalModSource') {
        data = localModSelected
          ? {
              selected: true,
              displayName: 'WsCheat-local.pmod',
              size: 1024 * 1024,
              message: '已选择 WsCheat-local.pmod'
            }
          : { selected: false, displayName: '', size: 0, message: '未选择本地 pmod' }
      }
      else if (method === 'openLocalModFilePicker') {
        localModSelected = true
        data = null
      }
      else if (method === 'checkApkInstallPermission') data = { granted: apkInstallGranted }
      else if (method === 'openApkInstallPermissionSettings') data = null
      else if (method === 'checkNotificationPermission') data = { supported: true, granted: notificationPermissionGranted }
      else if (method === 'requestNotificationPermission') {
        notificationPermissionGranted = true
        data = { success: true, message: '请在系统弹窗允许通知，以使用悬浮窗通知操作' }
      }
      else if (method === 'checkOverlayPermission') data = { granted: true, running: false }
      else if (method === 'getOverlaySettings') data = { size: 'normal', opacity: 0.92 }
      else if (method === 'getModStatus') {
        data = {
          installed,
          filePresent: installed,
          integrity: installed ? 'valid' : 'missing',
          active: false,
          path: '游戏 user://Mods（由游戏导入）',
          version: '1.6.1',
          activeVersion: '',
          needsUpdate: false,
          message: !installed
            ? '尚未向游戏交付 WsCheat.pmod'
            : 'pmod 已交付给游戏；实际安装状态由游戏内 Mod 管理器确认'
        }
      } else if (method === 'getModBackupStatus') {
        data = { available: false, message: 'pmod 回退由游戏内 Mod 管理器处理' }
      } else if (method === 'getModDownloadResumeStatus') {
        data = modResumeBytes > 0
          ? {
              available: true,
              downloadedBytes: modResumeBytes,
              version: '1.6.1',
              message: '已保留同版本 pmod 暂存，可继续下载'
            }
          : { available: false, downloadedBytes: 0, version: '', message: '没有可继续的 pmod 下载' }
      } else if (method === 'getModExportStatus') {
        data = modExport
      } else if (method === 'checkModCompatibility') {
        const compatible = runtimeOptions.modCompatible !== false
        data = {
          compatible,
          gameVersion: compatible ? '0.26.1.0' : '0.27.0.0',
          supportedGameVersions: ['0.26.1'],
          source: request.params?.source === 'local_mod' ? 'local' : 'remote',
          packageSha256: 'A'.repeat(64),
          warning: compatible ? '' : '当前 pmod 未声明支持已安装游戏 0.27.0.0，继续可能导致功能异常或游戏崩溃。'
        }
      } else if (method === 'installOrUpdateMod') {
        if (modInstallCancelled) {
          data = { success: false, message: '已取消 Mod 下载，已保留同版本暂存内容；下次安装将继续下载' }
        } else {
          installed = true
          modResumeBytes = 0
          data = { success: true, message: 'WsCheat.pmod 已交付并启动游戏；请在游戏内确认加载状态' }
        }
      } else if (method === 'installLocalMod') {
        installed = true
        localModSelected = false
        data = { success: true, message: 'WsCheat.pmod 已交付并启动游戏；请在游戏内确认加载状态' }
      } else if (method === 'installOrUpdateApp') {
        data = { success: true, message: '已打开 Android 修改器安装界面' }
      } else if (method === 'launchGame') data = { success: true, message: '已启动游戏' }
      else if (method === 'startOverlay') data = { success: true, message: '悬浮窗已启动' }
      else if (method === 'stopOverlay') data = { success: true, message: '悬浮窗已关闭' }
      else if (method === 'requestQuickSettingsTile') data = { success: true, message: '已请求系统添加 WsCheat 悬浮窗快捷开关' }
      else if (method === 'updateOverlaySettings') data = { success: true, message: '设置已保存' }

      return JSON.stringify({ id: request.id, ok: true, data })
    }

    if (runtimeOptions.asyncNative) {
      ;(window as any).AndroidWsCheat = {
        invokeAsync(raw: string) {
          const request = JSON.parse(raw) as { id?: string; method?: string }
          const delay = runtimeOptions.nativeDelayMs ?? 30
          if (request.method === 'installOrUpdateMod' || request.method === 'installLocalMod' || request.method === 'installOrUpdateApp') {
            const updatingApp = request.method === 'installOrUpdateApp'
            const installingLocalMod = request.method === 'installLocalMod'
            setTimeout(() => {
              ;(window as any).__wscheatAndroidNativeProgress?.(
                String(request.id || ''),
                JSON.stringify({
                  completedBytes: 5 * 1024 * 1024,
                  totalBytes: 10 * 1024 * 1024,
                  stage: installingLocalMod ? 'copying' : 'downloading',
                  message: updatingApp
                    ? '正在下载 Android 修改器 APK'
                    : installingLocalMod
                      ? '正在读取 WsCheat-local.pmod'
                      : '正在下载 WsCheat.pmod'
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
        },
        cancelModInstall() {
          modInstallCancelCalls++
          modInstallCancelled = true
          return true
        }
      }
    } else {
      ;(window as any).AndroidWsCheat = {
        invoke: invokeNative,
        cancelModInstall() {
          modInstallCancelCalls++
          modInstallCancelled = true
          return true
        }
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

      constructor(url: string) {
        socketUrls.push(url)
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
        const cmd = payload && typeof payload === 'object'
          ? String((payload as Record<string, unknown>).cmd || '')
          : ''
        const delay = Math.max(0, Number(commandDelays[cmd] || 0))
        setTimeout(() => this.onmessage?.({ data: JSON.stringify(payload) }), delay)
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
        } else if (cmd === 'no_fail_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { fail_area: { exists: true }, native_debug: { command_manager_exists: false } } })
        } else if (cmd === 'conveyor_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { feature: { exists: false, running: false, has_spawn: false }, manager: { exists: false } } })
        } else if (cmd === 'seed_rain_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { feature: { exists: false }, config: { exists: false } } })
        } else if (cmd === 'pause_spawn_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { controller_exists: true } })
        } else if (cmd === 'cannon_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { count: 1, definition_count: 1 } })
        } else if (cmd === 'free_seedbank_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { config: { exists: true }, seed_bank: { exists: true }, native_debug: { command_manager_exists: false } } })
        } else if (cmd === 'vase_preview_overlay_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { native_path_used: true, mode: 'native_plantern_light' } })
        } else if (cmd === 'instant_win_probe') {
          this.emit({ cmd, status: 'ok', data: probeOverrides[cmd] || { supported: true, can_finish: true, award_create: false } })
        } else if (cmd === 'slot_mutation_probe') {
          this.emit({
            cmd,
            status: 'ok',
            data: probeOverrides[cmd] || {
              requested: { slot: Number(request.slot), name: String(request.name || '') },
              feasibility: {
                set_slot_replace_via_reinit: { possible: true },
                set_slot_count_runtime: { possible: true }
              }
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

test('Android main app resets a legacy remote WS target to loopback', async ({ page }) => {
  await installMainRuntime(page, {
    buildId: '0.25.0-test-build',
    savedTarget: 'ws://192.168.2.40:19826/'
  })
  await page.goto('/')

  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()
  await expect(page.getByText('ws://127.0.0.1:19826', { exact: true })).toBeVisible()
  const gameSocketUrls = await page.evaluate(() => (
    ((window as any).__mainTestState.socketUrls as string[]).filter(url => url.includes(':19826'))
  ))
  expect(gameSocketUrls[0]).toBe('ws://127.0.0.1:19826')
  expect(gameSocketUrls).not.toContain('ws://192.168.2.40:19826/')
  expect(await page.evaluate(() => localStorage.getItem('pvzhe.wsUrl'))).toBe('ws://127.0.0.1:19826')
})

test('Android main app requests the system quick-settings tile', async ({ page }) => {
  await installMainRuntime(page)
  await page.goto('/')

  await page.getByTestId('quick-settings-tile').click()
  await expect.poll(() => (
    page.evaluate(() => (window as any).__mainTestState.nativeCalls as string[])
  )).toContain('requestQuickSettingsTile')
  await expect(page.getByText('已请求系统添加 WsCheat 悬浮窗快捷开关')).toBeVisible()
})

test('Android main app requests notification permission for overlay actions', async ({ page }) => {
  await installMainRuntime(page, { notificationPermissionGranted: false })
  await page.goto('/')

  await page.getByTestId('notification-permission').click()
  await expect.poll(() => (
    page.evaluate(() => (window as any).__mainTestState.nativeCalls as string[])
  )).toContain('requestNotificationPermission')
  await expect(page.getByText('请在系统弹窗允许通知，以使用悬浮窗通知操作')).toBeVisible()
})

test('compat probe without mod_build_id is not accepted as active', async ({ page }) => {
  await installMainRuntime(page)
  await page.goto('/')

  await expect(page.getByText('compat_probe 已回包，但连接事件缺少 mod_build_id').first()).toBeVisible()
  await expect(page.getByTestId('main-action')).toHaveText('探测生效')
  await expect(page.getByText('未确认', { exact: true })).toBeVisible()
})

test('Android pmod install does not request shared storage and requires cold-start confirmation', async ({ page }) => {
  await installMainRuntime(page, { installed: false, openSocket: false })
  await page.goto('/')

  await expect(page.getByTestId('main-action')).toHaveText('安装并启动游戏')
  await expect(page.getByTestId('storage-all-files')).toHaveCount(0)
  await expect(page.getByText('Mod 交付', { exact: true })).toBeVisible()

  page.once('dialog', dialog => dialog.dismiss())
  await page.getByTestId('main-action').click()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).not.toContain('installOrUpdateMod')
  await expect(page.getByText('已取消 Mod 安装')).toBeVisible()

  page.once('dialog', dialog => dialog.accept())
  await page.getByTestId('main-action').click()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).toContain('installOrUpdateMod')
  const installRequest = await page.evaluate(() => {
    const requests = (window as any).__mainTestState.nativeRequests as Array<{ method: string; params: Record<string, unknown> }>
    return requests.filter(request => request.method === 'installOrUpdateMod').pop()
  })
  expect(installRequest?.params.allowUnsupportedGameVersion).toBe(false)
  expect(installRequest?.params.confirmedGameVersion).toBe('0.26.1.0')
  expect(installRequest?.params.confirmedPackageSha256).toBe('A'.repeat(64))
  await expect(page.getByText('WsCheat.pmod 已交付并启动游戏；请在游戏内确认加载状态')).toBeVisible()
})

test('Android pmod install warns on an unsupported game and only bypasses the version gate after confirmation', async ({ page }) => {
  await installMainRuntime(page, { installed: false, openSocket: false, modCompatible: false })
  await page.goto('/')

  let warning = ''
  page.once('dialog', async dialog => {
    warning = dialog.message()
    await dialog.dismiss()
  })
  await page.getByTestId('main-action').click()
  expect(warning).toContain('0.27.0.0')
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).not.toContain('installOrUpdateMod')

  page.once('dialog', dialog => dialog.accept())
  await page.getByTestId('main-action').click()
  await expect(page.getByText('WsCheat.pmod 已交付并启动游戏；请在游戏内确认加载状态')).toBeVisible()
  const installRequest = await page.evaluate(() => {
    const requests = (window as any).__mainTestState.nativeRequests as Array<{ method: string; params: Record<string, unknown> }>
    return requests.filter(request => request.method === 'installOrUpdateMod').pop()
  })
  expect(installRequest?.params.allowUnsupportedGameVersion).toBe(true)
  expect(installRequest?.params.confirmedGameVersion).toBe('0.27.0.0')
  expect(installRequest?.params.confirmedPackageSha256).toBe('A'.repeat(64))
})

test('Android local pmod unsupported override is bound to the confirmed package and game version', async ({ page }) => {
  await installMainRuntime(page, { installed: false, openSocket: false, modCompatible: false })
  await page.goto('/')

  await page.getByTestId('local-mod-select').click()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByTestId('local-mod-install')).toBeVisible()

  page.once('dialog', dialog => dialog.accept())
  await page.getByTestId('local-mod-install').click()
  const installRequest = await page.evaluate(() => {
    const requests = (window as any).__mainTestState.nativeRequests as Array<{ method: string; params: Record<string, unknown> }>
    return requests.filter(request => request.method === 'installLocalMod').pop()
  })
  expect(installRequest?.params.allowUnsupportedGameVersion).toBe(true)
  expect(installRequest?.params.confirmedGameVersion).toBe('0.27.0.0')
  expect(installRequest?.params.confirmedPackageSha256).toBe('A'.repeat(64))
})

test('Android pmod delivery can be retried when the game has not confirmed the runtime', async ({ page }) => {
  await installMainRuntime(page, { installed: true, openSocket: false })
  await page.goto('/')

  await expect(page.getByTestId('mod-redeliver')).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await page.getByTestId('mod-redeliver').click()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).toContain('installOrUpdateMod')
})

test('Android main app hands an explicitly selected local pmod to the native bridge', async ({ page }) => {
  await installMainRuntime(page, { installed: false, openSocket: false })
  await page.goto('/')

  await page.getByTestId('local-mod-select').click()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).toContain('openLocalModFilePicker')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByTestId('local-mod-install')).toBeVisible()
  await expect(page.getByText('WsCheat-local.pmod', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).not.toContain('installLocalMod')
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).not.toContain('installOrUpdateMod')

  page.once('dialog', dialog => dialog.accept())
  await page.getByTestId('local-mod-install').click()
  expect(await page.evaluate(() => (window as any).__mainTestState.nativeCalls)).toContain('installLocalMod')
  await expect(page.getByText('WsCheat.pmod 已交付并启动游戏；请在游戏内确认加载状态')).toBeVisible()
  await expect(page.getByTestId('local-mod-install')).toHaveCount(0)
})

test('Android main app refreshes a local pmod selection reported by native import', async ({ page }) => {
  await installMainRuntime(page, { openSocket: false })
  await page.goto('/')

  await expect(page.getByTestId('local-mod-install')).toHaveCount(0)
  await page.evaluate(() => {
    ;(window as any).__mainTestState.setLocalModSelected(true)
    window.dispatchEvent(new Event('wscheat-native-state'))
  })
  await expect(page.getByTestId('local-mod-install')).toBeVisible()
})

test('Android main app exposes a matching partial pmod as a resumable download', async ({ page }) => {
  await installMainRuntime(page, { installed: false, openSocket: false, modResumeBytes: 5 * 1024 * 1024 })
  await page.goto('/')

  await expect(page.getByTestId('main-action')).toHaveText('继续下载并交付')
  await expect(page.getByText('已保留同版本 pmod 暂存，可继续下载')).toBeVisible()
  await expect(page.getByText('5.0 MB')).toBeVisible()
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
  await page.evaluate(() => { window.confirm = () => true })

  const mainAction = page.getByTestId('main-action')
  await expect(mainAction).toHaveText('安装并启动游戏')
  await expect(mainAction).toBeEnabled()
  await mainAction.click()
  await expect(mainAction).toHaveText('处理中...')
  await expect(page.getByText('正在下载并交付 pmod...')).toBeVisible()
  const progress = page.getByTestId('install-progress')
  await expect(progress).toContainText('正在下载 WsCheat.pmod')
  await expect(progress).toContainText('50%')
  await testInfo.attach('android-install-progress', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png'
  })
  await expect(page.getByText('WsCheat.pmod 已交付并启动游戏；请在游戏内确认加载状态')).toBeVisible()
  await expect(mainAction).toHaveText('等待连接')
  expect(await page.evaluate(() => (window as any).__mainTestState.socketCount)).toBe(1)
})

test('Android main app cancels a remote pmod download without queueing behind it', async ({ page }) => {
  await installMainRuntime(page, {
    installed: false,
    openSocket: false,
    asyncNative: true,
    nativeDelayMs: 1000
  })
  await page.goto('/')
  await page.evaluate(() => { window.confirm = () => true })

  const mainAction = page.getByTestId('main-action')
  await expect(mainAction).toHaveText('安装并启动游戏')
  await mainAction.click()
  await expect(page.getByTestId('mod-install-cancel')).toBeVisible()
  await page.getByTestId('mod-install-cancel').click()
  await expect.poll(() => page.evaluate(() => (window as any).__mainTestState.modInstallCancelCalls)).toBe(1)
  await expect(page.getByText('已取消 Mod 下载，已保留同版本暂存内容；下次安装将继续下载')).toBeVisible()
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
    nativeDelayMs: 1000
  })
  await page.goto('/')

  const banner = page.getByTestId('app-update-banner')
  await expect(banner).toContainText('当前 0.1.2-test，最新 0.2.0')
  const updateAction = page.getByTestId('app-update-action')
  await updateAction.click()
  await expect(updateAction).toHaveText('处理中...')
  const progress = page.getByTestId('install-progress')
  await expect(progress).toHaveAttribute('aria-label', 'Android 修改器更新进度')
  await expect(progress).toContainText(/正在下载 Android 修改器 APK[\s\S]*50%/)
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

test('Main App blocks conditional battle writes until the real probe permits them', async ({ page }) => {
  await installMainRuntime(page, {
    buildId: '0.25.0-test-build',
    probeOverrides: {
      conveyor_probe: {
        feature: { exists: true, running: false, has_spawn: false },
        manager: { exists: true }
      },
      instant_win_probe: {
        supported: false,
        can_finish: false,
        award_create: false,
        unsupported_reason: '该流程没有已验证的 Finish 路径'
      }
    }
  })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()

  const quickWin = page.locator('button').filter({ hasText: '直接胜利' }).first()
  await expect(quickWin).toBeDisabled()
  await expect(quickWin).toContainText('该流程没有已验证的 Finish 路径')

  await page.getByRole('button', { name: '战斗', exact: true }).click()
  const conveyor = page.getByRole('button', { name: /传送带填满/ })
  await expect(conveyor).toBeDisabled()
  await expect(conveyor).toContainText('当前无传送带')
  expect(await requestCount(page, 'set_conveyor_full')).toBe(0)
  expect(await requestCount(page, 'instant_win')).toBe(0)
})

test('Main App serializes slot mutation behind its returned feasibility contract', async ({ page }) => {
  await installMainRuntime(page, {
    buildId: '0.25.0-test-build',
    probeOverrides: {
      slot_mutation_probe: {
        requested: { slot: 0, name: 'PlantPeaShooter' },
        feasibility: {
          set_slot_replace_via_reinit: { possible: false },
          set_slot_count_runtime: { possible: false }
        }
      }
    }
  })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()
  await page.getByRole('button', { name: '卡槽', exact: true }).click()

  await expect(page.getByText('当前流程不支持卡槽替换或扩槽')).toBeVisible()
  const replace = page.getByRole('button', { name: '替换卡槽', exact: true })
  const expand = page.getByRole('button', { name: '扩展格数', exact: true })
  await expect(replace).toBeDisabled()
  await expect(expand).toBeDisabled()

  const cost = page.getByRole('button', { name: '改费用', exact: true })
  await expect(cost).toBeEnabled()
  await cost.click()
  await expect.poll(() => requestCount(page, 'set_packet_cost')).toBe(1)
  expect(await requestCount(page, 'set_slot')).toBe(0)
  expect(await requestCount(page, 'set_slot_count')).toBe(0)
})

test('Main App keeps slot writes locked until the matching capability probe returns', async ({ page }) => {
  await installMainRuntime(page, {
    buildId: '0.25.0-test-build',
    commandDelays: { slot_mutation_probe: 300 }
  })
  await page.goto('/')
  await expect(page.getByText('WS 已连接，Mod 运行态已确认')).toBeVisible()
  await page.getByRole('button', { name: '卡槽', exact: true }).click()

  const replace = page.getByRole('button', { name: '探测中', exact: true }).first()
  await expect(replace).toBeDisabled()
  expect(await requestCount(page, 'set_slot')).toBe(0)
  const readyReplace = page.getByRole('button', { name: '替换卡槽', exact: true })
  await expect(readyReplace).toBeEnabled()

  await page.getByPlaceholder('槽位').fill('1')
  await expect(page.getByRole('button', { name: '探测中', exact: true }).first()).toBeDisabled()
  await expect.poll(() => requestCount(page, 'slot_mutation_probe')).toBe(2)
  await expect(readyReplace).toBeEnabled()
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
