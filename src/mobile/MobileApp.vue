<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import {
  getPlatformBridge,
  type AppInfo,
  type ModInstallProgress,
  type ModStatus,
  type OverlayPermissionStatus,
  type OverlaySettings,
  type StoragePermissionStatus
} from '@/platform'
import { useWebSocket } from '@/composables/useWebSocket'
import { rememberVasePreviewOverlayPreference, useGameState, type CardInfo, type GameStatus, type SlotInfo } from '@/composables/useGameState'
import {
  buildQuickActionCommand,
  defaultQuickActionIds,
  loadQuickActionIds,
  loadRecentCards,
  mobileQuickActionCatalog,
  QUICK_ACTIONS_STORAGE_KEY,
  RECENT_CARDS_STORAGE_KEY,
  rememberRecentCard,
  resolveQuickActions,
  saveQuickActionIds,
  type BooleanStatusKey,
  type MobileQuickActionDefinition,
  type QuickActionTone,
  type RecentCard
} from './mobilePreferences'
import { useMobileCardCatalog } from './useMobileCardCatalog'
import OverlayCardPicker from './OverlayCardPicker.vue'
import { clampPlacementCoordinate } from './placementCoordinates'

type MobileTab = 'home' | 'resources' | 'battle' | 'slots' | 'place' | 'unlock' | 'config' | 'console'

type ToggleAction = {
  id: string
  label: string
  statusKey: BooleanStatusKey
  command: (enabled: boolean) => Record<string, unknown>
  experimental?: boolean
  note?: string
}

const bridge = getPlatformBridge()
const {
  status,
  statusText,
  isConnected,
  logs,
  targetUrl,
  connect,
  disconnect,
  sendJSON,
  setTargetUrl,
  onMessage,
  clearLogs
} = useWebSocket()

const game = useGameState()
const {
  gameStatus,
  plants,
  zombies,
  configPlants,
  configZombies,
  configProjectiles,
  getStatus,
  queryConfigPlants,
  queryConfigZombies,
  queryConfigProjectiles
} = game
const cardCatalog = useMobileCardCatalog()

const appVersion = ref('')
const appInfo = ref<AppInfo>({ appVersion: '' })
const selectedTab = ref<MobileTab>('home')
const storage = ref<StoragePermissionStatus>({ granted: false, mode: 'none' })
const overlayStatus = ref<OverlayPermissionStatus>({ granted: false, running: false })
const overlaySettings = ref<OverlaySettings>({ size: 'normal', opacity: 0.92 })
const modStatus = ref<ModStatus>({
  installed: false,
  active: false,
  path: '/sdcard/PVZHybridR/Mods/WsCheat.pck',
  needsUpdate: false,
  message: '正在检查...'
})
const nativeBusy = ref(false)
const installProgress = ref<ModInstallProgress | null>(null)
const installOperation = ref<'mod' | 'app' | null>(null)
const awaitingApkInstallPermission = ref(false)
const nativeMessage = ref('')
const nativeMessageType = ref<'ok' | 'error' | 'info'>('info')
const lastSyncAt = ref('')
const activeProbePending = ref(false)
const activeProbeMessage = ref('尚未探测')
const runtimeBuildId = ref('')
const compatProbeConfirmed = ref(false)
const manualJson = ref('{"cmd":"get_status"}')
const consoleInput = ref('/fps')
const pending = reactive<Record<string, boolean>>({})
const pendingCmd = reactive<Record<string, string>>({})
const feedback = reactive<Record<string, string>>({})
const pendingStarted = new Map<string, number>()
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()
const feedbackTimers = new Map<string, ReturnType<typeof setTimeout>>()
const holdingActionId = ref('')
const editingQuickActions = ref(false)
const quickActionIds = ref(loadQuickActionIds())
const recentCards = ref(loadRecentCards())
let activeProbeTimer: ReturnType<typeof setTimeout> | null = null
let holdActionTimer: ReturnType<typeof setTimeout> | null = null

const resources = reactive({
  sun: '9999',
  sunAdd: '500',
  coinAdd: '5000',
  crystal: '100',
  crystalAdd: '10'
})

const slotForm = reactive({
  slot: '0',
  name: 'PlantPeaShooter',
  cost: '0',
  cooldown: '0.1',
  count: '10'
})

const placeForm = reactive({
  plantName: 'PlantPeaShooter',
  plantX: '3',
  plantY: '2',
  zombieName: 'ZombieNormal',
  zombieLine: '3',
  zombieOffset: ''
})

const configForm = reactive({
  target: 'plants' as 'plants' | 'zombies' | 'projectiles',
  name: 'PlantPeaShooter',
  props: '{"cost":1}'
})

const tabs: Array<{ id: MobileTab; label: string }> = [
  { id: 'home', label: '常用' },
  { id: 'resources', label: '资源' },
  { id: 'battle', label: '战斗' },
  { id: 'slots', label: '卡槽' },
  { id: 'place', label: '放置' },
  { id: 'unlock', label: '解锁' },
  { id: 'config', label: '属性' },
  { id: 'console', label: '控制台' }
]
const overlaySizeOptions: Array<{ id: OverlaySettings['size']; label: string }> = [
  { id: 'compact', label: '小' },
  { id: 'normal', label: '中' },
  { id: 'large', label: '大' }
]

const quickActions = computed(() => resolveQuickActions(quickActionIds.value))
const quickActionCategories = ['资源', '战斗', '特殊'] as const

const battleToggles: ToggleAction[] = [
  { id: 'no_fail', label: '不会失败', statusKey: 'no_fail', command: enabled => ({ cmd: 'set_no_fail', enabled }) },
  { id: 'no_cost', label: '免费种植', statusKey: 'no_cost', command: enabled => ({ cmd: 'set_no_cost', enabled }) },
  { id: 'no_cooldown', label: '卡牌无冷却', statusKey: 'no_cooldown', command: enabled => ({ cmd: 'set_no_cooldown', enabled }) },
  { id: 'free_place', label: '自由放置', statusKey: 'free_place', command: enabled => ({ cmd: 'set_free_place', enabled }) },
  { id: 'conveyor_full', label: '传送带填满', statusKey: 'conveyor_full', command: enabled => ({ cmd: 'set_conveyor_full', enabled }) },
  { id: 'seed_rain_fast', label: '种子雨极速', statusKey: 'seed_rain_fast', command: enabled => ({ cmd: 'set_seed_rain_fast', enabled }) },
  { id: 'cannon_no_cooldown', label: '炮类无冷却', statusKey: 'cannon_no_cooldown', command: enabled => ({ cmd: 'set_cannon_no_cooldown', enabled }) },
  { id: 'pause_spawn', label: '暂停刷怪', statusKey: 'pause_spawn', command: enabled => ({ cmd: 'pause_spawn', enabled }) },
  { id: 'fog_vision', label: '浓雾透视', statusKey: 'fog_vision', command: enabled => ({ cmd: 'set_fog_vision', enabled }) },
  { id: 'vase_preview_overlay', label: '固定内容花瓶预览', statusKey: 'vase_preview_overlay', command: enabled => ({ cmd: 'set_vase_preview_overlay', enabled }), experimental: true, note: 'Experimental：仅固定内容花瓶' },
  { id: 'plant_column', label: '竖排种植', statusKey: 'plant_column', command: enabled => ({ cmd: 'set_plant_column', enabled }) },
  { id: 'free_seedbank', label: '自由选卡', statusKey: 'free_seedbank', command: enabled => ({ cmd: 'set_free_seedbank', enabled }) },
  { id: 'no_thunder_flash', label: '屏蔽雷电', statusKey: 'no_thunder_flash', command: enabled => ({ cmd: 'set_no_thunder_flash', enabled }) },
]

const cardOptions = computed<CardInfo[]>(() => [...plants.value, ...zombies.value])
const knownCards = computed(() => {
  const seen = new Set<string>()
  return cardOptions.value.filter(card => {
    if (seen.has(card.name)) return false
    seen.add(card.name)
    return true
  })
})

const slotCards = computed(() => gameStatus.slots)
const currentSlot = computed(() =>
  gameStatus.slots.find(slot => slot.slot === toInt(slotForm.slot, 0)) ?? null
)

const configCount = computed(() => {
  if (configForm.target === 'plants') return configPlants.value.length
  if (configForm.target === 'zombies') return configZombies.value.length
  return configProjectiles.value.length
})

const modRuntimeText = computed(() => {
  if (!isConnected.value) return '未连接'
  if (activeProbePending.value) return '探测中'
  return modStatus.value.active ? '已生效' : '未确认'
})

const connectionHint = computed(() => {
  if (isConnected.value && modStatus.value.active) return 'WS 已连接，Mod 运行态已确认'
  if (isConnected.value) return activeProbeMessage.value
  if (status.value === 'connecting') return '正在等待游戏响应；如果游戏在后台，请切回游戏一次'
  if (status.value === 'failed') return '连接失败；请确认游戏已启动且 Mod 已生效'
  return '游戏切到后台时指令会排队，回到前台后执行'
})

const mainActionLabel = computed(() => {
  if (nativeBusy.value) return '处理中...'
  if (!storage.value.granted) return '去授权'
  if (!modStatus.value.installed) return '安装 Mod'
  if (modStatus.value.needsUpdate) return '更新 Mod'
  if (status.value === 'connecting') return '等待连接'
  if (!isConnected.value) return '启动并连接'
  if (activeProbePending.value) return '探测中...'
  if (!modStatus.value.active) return '探测生效'
  return '刷新状态'
})

const appUpdateAvailable = computed(() => {
  const current = appInfo.value.appVersionCode
  const latest = appInfo.value.latestVersionCode
  return typeof current === 'number' && typeof latest === 'number' && latest > current
})

const appUpdateButtonLabel = computed(() => {
  if (awaitingApkInstallPermission.value) return '等待授权'
  if (nativeBusy.value) return '处理中...'
  return '立即更新'
})

const installProgressAriaLabel = computed(() =>
  installOperation.value === 'app' ? 'Android 修改器更新进度' : 'Mod 安装进度'
)

const installProgressPercent = computed(() => {
  const progress = installProgress.value
  if (!progress || progress.totalBytes <= 0) return null
  return Math.max(0, Math.min(100, Math.round(progress.completedBytes / progress.totalBytes * 100)))
})

const installProgressDetail = computed(() => {
  const progress = installProgress.value
  if (!progress) return ''
  if (progress.totalBytes > 0) {
    return `${formatBytes(progress.completedBytes)} / ${formatBytes(progress.totalBytes)}`
  }
  return progress.completedBytes > 0 ? formatBytes(progress.completedBytes) : '正在准备'
})

const statusCards = computed(() => [
  {
    label: '文件状态',
    value: !storage.value.granted
      ? '未授权'
      : modStatus.value.installed
      ? (modStatus.value.needsUpdate ? '可更新' : '已安装')
      : '未安装',
    detail: modStatus.value.message
  },
  {
    label: '运行状态',
    value: modRuntimeText.value,
    detail: modStatus.value.activeVersion
      ? `probe ${modStatus.value.activeVersion}`
      : activeProbeMessage.value
  },
  {
    label: '连接状态',
    value: statusText.value,
    detail: connectionHint.value
  },
  {
    label: '游戏状态',
    value: gameStatus.in_battle ? '战斗中' : '非战斗/未知',
    detail: lastSyncAt.value ? `最后同步 ${lastSyncAt.value}` : '尚未同步'
  }
])

const cleanupMessage = onMessage(data => {
  const msg = data as Record<string, unknown>

  if (msg.event === 'connected' && isRecord(msg.data)) {
    const buildId = String(msg.data.mod_build_id ?? '').trim()
    runtimeBuildId.value = buildId
    if (buildId && compatProbeConfirmed.value) markRuntimeActive()
  }

  if (msg.cmd === 'compat_probe') {
    finishActiveProbe(msg)
  }

  if (msg.cmd === 'get_status' && msg.status === 'ok') {
    lastSyncAt.value = new Date().toLocaleTimeString('zh-CN')
  }

  if (typeof msg.cmd !== 'string' || (msg.status !== 'ok' && msg.status !== 'error')) return
  resolvePending(msg.cmd, msg.status)
})

watch(isConnected, connected => {
  if (connected) {
    probeModActive()
    getStatus()
  } else {
    cancelHeldAction()
    clearAllPending('连接已断开')
    setRuntimeInactive('WS 未连接', true)
  }
})

onMounted(async () => {
  setTargetUrl('ws://127.0.0.1:19826')
  await refreshNativeState()
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('storage', onSharedStorageChanged)
  if (modStatus.value.installed && !isConnected.value && status.value !== 'connecting') connect()
})

onUnmounted(() => {
  cleanupMessage()
  cancelHeldAction()
  clearActiveProbeTimer()
  clearAllPending()
  for (const timer of feedbackTimers.values()) clearTimeout(timer)
  feedbackTimers.clear()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('storage', onSharedStorageChanged)
})

async function refreshNativeState() {
  try {
    const info = await bridge.getAppInfo()
    appInfo.value = info
    appVersion.value = info.appVersion
  } catch {
    appInfo.value = { appVersion: bridge.platform }
    appVersion.value = bridge.platform
  }

  try {
    storage.value = await bridge.checkStoragePermission()
    overlayStatus.value = await bridge.checkOverlayPermission()
    overlaySettings.value = await bridge.getOverlaySettings()
    const nativeStatus = await bridge.getModStatus()
    modStatus.value = {
      ...nativeStatus,
      active: isConnected.value ? modStatus.value.active : false,
      activeVersion: isConnected.value ? modStatus.value.activeVersion : ''
    }
  } catch (err) {
    setNativeMessage(`状态检查失败: ${messageOf(err)}`, 'error')
  }
}

async function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return
  quickActionIds.value = loadQuickActionIds()
  recentCards.value = loadRecentCards()
  if (awaitingApkInstallPermission.value) {
    awaitingApkInstallPermission.value = false
    try {
      const permission = await bridge.checkApkInstallPermission()
      if (permission.granted) await installOrUpdateApp()
      else setNativeMessage('仍未允许安装未知应用', 'error')
    } catch (err) {
      setNativeMessage(`安装权限检查失败: ${messageOf(err)}`, 'error')
    }
  }
  await refreshNativeState()
  if (modStatus.value.installed && !isConnected.value && status.value !== 'connecting') connect()
  if (isConnected.value) {
    probeModActive()
    getStatus()
  }
}

async function runMainAction() {
  if (nativeBusy.value || status.value === 'connecting' || activeProbePending.value) return

  if (!storage.value.granted) {
    await bridge.openStoragePermissionSettings()
    return
  }

  if (!modStatus.value.installed || modStatus.value.needsUpdate) {
    await installOrUpdateMod()
    return
  }

  if (!isConnected.value) {
    await startGameAndConnect()
    return
  }

  if (!modStatus.value.active) {
    probeModActive()
    return
  }

  getStatus()
}

async function installOrUpdateMod() {
  nativeBusy.value = true
  installOperation.value = 'mod'
  installProgress.value = {
    stage: 'preparing',
    completedBytes: 0,
    totalBytes: -1,
    message: '正在准备安装 Mod'
  }
  setNativeMessage('正在安装 Mod...', 'info')
  try {
    const result = await bridge.installOrUpdateMod(progress => {
      installProgress.value = progress
      setNativeMessage(progress.message, 'info')
    })
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
    await refreshNativeState()
  } catch (err) {
    setNativeMessage(`安装失败: ${messageOf(err)}`, 'error')
  } finally {
    installProgress.value = null
    installOperation.value = null
    nativeBusy.value = false
  }
}

async function requestAppUpdate() {
  if (nativeBusy.value) return
  try {
    const permission = await bridge.checkApkInstallPermission()
    if (!permission.granted) {
      awaitingApkInstallPermission.value = true
      setNativeMessage('请允许本应用安装未知应用；返回后将自动继续', 'info')
      await bridge.openApkInstallPermissionSettings()
      return
    }
    await installOrUpdateApp()
  } catch (err) {
    awaitingApkInstallPermission.value = false
    setNativeMessage(`控制端更新失败: ${messageOf(err)}`, 'error')
  }
}

async function installOrUpdateApp() {
  nativeBusy.value = true
  installOperation.value = 'app'
  installProgress.value = {
    stage: 'preparing',
    completedBytes: 0,
    totalBytes: -1,
    message: '正在准备更新 Android 修改器'
  }
  setNativeMessage('正在更新 Android 修改器...', 'info')
  try {
    const result = await bridge.installOrUpdateApp(progress => {
      installProgress.value = progress
      setNativeMessage(progress.message, 'info')
    })
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
  } catch (err) {
    setNativeMessage(`控制端更新失败: ${messageOf(err)}`, 'error')
  } finally {
    installProgress.value = null
    installOperation.value = null
    nativeBusy.value = false
  }
}

async function startGameAndConnect() {
  nativeBusy.value = true
  setNativeMessage('已开始连接，启动游戏后请回到控制端确认状态', 'info')
  connect()
  try {
    const result = await bridge.launchGame()
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
    if (!result.success) disconnect()
  } catch (err) {
    disconnect()
    setNativeMessage(`启动失败: ${messageOf(err)}`, 'error')
  } finally {
    nativeBusy.value = false
  }
}

function toggleConnection() {
  if (isConnected.value || status.value === 'connecting') disconnect()
  else connect()
}

async function toggleOverlay() {
  if (!overlayStatus.value.granted) {
    await bridge.openOverlayPermissionSettings()
    return
  }

  nativeBusy.value = true
  try {
    const result = overlayStatus.value.running
      ? await bridge.stopOverlay()
      : await bridge.startOverlay()
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
    await new Promise(resolve => setTimeout(resolve, 250))
    overlayStatus.value = await bridge.checkOverlayPermission()
  } catch (err) {
    setNativeMessage(`悬浮窗操作失败: ${messageOf(err)}`, 'error')
  } finally {
    nativeBusy.value = false
  }
}

async function applyOverlaySettings() {
  try {
    const result = await bridge.updateOverlaySettings(overlaySettings.value)
    if (!result.success) setNativeMessage(result.message, 'error')
  } catch (err) {
    setNativeMessage(`悬浮窗设置失败: ${messageOf(err)}`, 'error')
  }
}

function setOverlaySize(size: OverlaySettings['size']) {
  overlaySettings.value = { ...overlaySettings.value, size }
  applyOverlaySettings()
}

function onSharedStorageChanged(event: StorageEvent) {
  if (event.key === QUICK_ACTIONS_STORAGE_KEY) quickActionIds.value = loadQuickActionIds()
  if (event.key === RECENT_CARDS_STORAGE_KEY) recentCards.value = loadRecentCards()
  cardCatalog.handleStorageEvent(event)
}

function probeModActive() {
  if (!isConnected.value || activeProbePending.value) return
  compatProbeConfirmed.value = false
  activeProbePending.value = true
  activeProbeMessage.value = '正在发送 compat_probe'
  if (!sendJSON({ cmd: 'compat_probe' })) {
    activeProbePending.value = false
    activeProbeMessage.value = 'compat_probe 发送失败'
    setRuntimeInactive(activeProbeMessage.value)
    return
  }
  clearActiveProbeTimer()
  activeProbeTimer = setTimeout(() => {
    activeProbePending.value = false
    activeProbeMessage.value = '连接成功但 compat_probe 未回包'
    setRuntimeInactive(activeProbeMessage.value)
  }, 6000)
}

function finishActiveProbe(msg: Record<string, unknown>) {
  clearActiveProbeTimer()
  activeProbePending.value = false
  if (msg.status === 'ok') {
    compatProbeConfirmed.value = true
    if (runtimeBuildId.value) markRuntimeActive()
    else {
      modStatus.value = { ...modStatus.value, active: false, activeVersion: '' }
      activeProbeMessage.value = 'compat_probe 已回包，但连接事件缺少 mod_build_id'
    }
  } else {
    setRuntimeInactive(String(msg.message ?? 'compat_probe 返回错误'))
  }
}

function markRuntimeActive() {
  modStatus.value = {
    ...modStatus.value,
    active: true,
    activeVersion: runtimeBuildId.value,
    message: 'Mod 文件已安装，运行态已确认'
  }
  activeProbeMessage.value = `compat_probe ok · ${runtimeBuildId.value}`
}

function clearActiveProbeTimer() {
  if (activeProbeTimer !== null) {
    clearTimeout(activeProbeTimer)
    activeProbeTimer = null
  }
}

function setRuntimeInactive(message: string, clearBuildId = false) {
  clearActiveProbeTimer()
  activeProbePending.value = false
  compatProbeConfirmed.value = false
  if (clearBuildId) runtimeBuildId.value = ''
  modStatus.value = {
    ...modStatus.value,
    active: false,
    activeVersion: ''
  }
  activeProbeMessage.value = message
}

function runQuick(action: MobileQuickActionDefinition) {
  if (pending[action.id]) return
  const payload = buildQuickActionCommand(action, gameStatus)
  if (payload.cmd === 'set_vase_preview_overlay') rememberVasePreviewOverlayPreference(Boolean(payload.enabled))
  runCommand(action.id, payload)
}

function runQuickClick(action: MobileQuickActionDefinition) {
  if (action.tone !== 'danger') runQuick(action)
}

function beginQuickHold(action: MobileQuickActionDefinition) {
  if (action.tone === 'danger' && !pending[action.id]) {
    beginHeldAction(action.id, () => runQuick(action))
  }
}

function beginHeldCommand(id: string, payload: Record<string, unknown>) {
  if (!pending[id]) beginHeldAction(id, () => runCommand(id, payload))
}

function beginHeldAction(id: string, callback: () => void) {
  cancelHeldAction()
  holdingActionId.value = id
  holdActionTimer = setTimeout(() => {
    holdActionTimer = null
    holdingActionId.value = ''
    callback()
  }, 600)
}

function cancelHeldAction() {
  if (holdActionTimer) clearTimeout(holdActionTimer)
  holdActionTimer = null
  holdingActionId.value = ''
}

function toggleQuickAction(id: string) {
  const current = quickActionIds.value
  const next = current.includes(id)
    ? current.filter(item => item !== id)
    : [...current, id]
  quickActionIds.value = saveQuickActionIds(next)
}

function resetQuickActions() {
  quickActionIds.value = saveQuickActionIds(defaultQuickActionIds)
}

function moveQuickAction(id: string, direction: -1 | 1) {
  const current = [...quickActionIds.value]
  const index = current.indexOf(id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= current.length) return
  const [item] = current.splice(index, 1)
  current.splice(target, 0, item)
  quickActionIds.value = saveQuickActionIds(current)
}

function isQuickActionSelected(id: string) {
  return quickActionIds.value.includes(id)
}

function actionsInQuickCategory(category: string) {
  return mobileQuickActionCatalog.filter(action => action.category === category)
}

function runToggle(action: ToggleAction) {
  if (pending[action.id]) return
  const enabled = !Boolean(gameStatus[action.statusKey])
  if (action.id === 'vase_preview_overlay') rememberVasePreviewOverlayPreference(enabled)
  runCommand(action.id, action.command(enabled))
}

function runCommand(id: string, payload: Record<string, unknown>) {
  if (pending[id]) return false
  if (!isConnected.value) {
    setFeedback(id, '未连接')
    return false
  }

  const ok = sendJSON(payload)
  if (!ok) return false

  pending[id] = true
  pendingCmd[id] = String(payload.cmd ?? '')
  pendingStarted.set(id, Date.now())
  feedback[id] = '已排队'
  clearPendingTimer(id)
  pendingTimers.set(id, setTimeout(() => {
    pendingTimers.delete(id)
    if (!pending[id]) return
    pending[id] = false
    delete pendingCmd[id]
    pendingStarted.delete(id)
    setTimedFeedback(id, '等待超时，可重试', 2400)
  }, 8000))
  vibrate(20)
  return true
}

function resolvePending(cmd: string, result: 'ok' | 'error') {
  const id = Object.keys(pendingCmd)
    .filter(item => pending[item] && pendingCmd[item] === cmd)
    .sort((left, right) => (pendingStarted.get(left) ?? 0) - (pendingStarted.get(right) ?? 0))[0]
  if (!id) return

  pending[id] = false
  delete pendingCmd[id]
  pendingStarted.delete(id)
  clearPendingTimer(id)
  setTimedFeedback(id, result === 'ok' ? '已生效' : '失败', 1800)

  if (result === 'ok' && shouldRefreshAfter(cmd)) {
    setTimeout(() => getStatus(), 250)
  }
}

function shouldRefreshAfter(cmd: string) {
  return ![
    'get_status',
    'compat_probe',
    'query_plants',
    'query_zombies',
    'query_config_plants',
    'query_config_zombies',
    'query_config_projectiles',
    'console_execute'
  ].includes(cmd)
}

function setFeedback(id: string, text: string) {
  setTimedFeedback(id, text, 1400)
}

function setTimedFeedback(id: string, text: string, duration: number) {
  clearFeedbackTimer(id)
  feedback[id] = text
  feedbackTimers.set(id, setTimeout(() => {
    feedbackTimers.delete(id)
    if (!pending[id]) feedback[id] = ''
  }, duration))
}

function clearPendingTimer(id: string) {
  const timer = pendingTimers.get(id)
  if (timer) clearTimeout(timer)
  pendingTimers.delete(id)
}

function clearFeedbackTimer(id: string) {
  const timer = feedbackTimers.get(id)
  if (timer) clearTimeout(timer)
  feedbackTimers.delete(id)
}

function clearAllPending(message = '') {
  for (const timer of pendingTimers.values()) clearTimeout(timer)
  pendingTimers.clear()
  for (const id of Object.keys(pending)) {
    if (!pending[id]) continue
    pending[id] = false
    delete pendingCmd[id]
    pendingStarted.delete(id)
    if (message) setTimedFeedback(id, message, 1800)
  }
}

function sendManualJson() {
  const text = manualJson.value.trim()
  if (!text) return
  try {
    const payload = JSON.parse(text) as unknown
    if (!isRecord(payload) || typeof payload.cmd !== 'string' || !payload.cmd.trim()) {
      throw new Error('手动指令必须是包含 cmd 的 JSON 对象')
    }
    runCommand('manual_json', payload)
  } catch (err) {
    setNativeMessage(messageOf(err), 'error')
  }
}

function runConsoleInput() {
  const input = consoleInput.value.trim()
  if (!input) return
  runCommand('console_execute', { cmd: 'console_execute', input })
}

function beginConsoleInputHold() {
  if (!consoleInput.value.trim() || pending.console_execute) return
  beginHeldAction('console_execute', runConsoleInput)
}

function beginManualJsonHold() {
  if (!manualJson.value.trim()) return
  beginHeldAction('manual_json', sendManualJson)
}

function runResource(id: string, payload: Record<string, unknown>) {
  runCommand(id, payload)
}

function applySlot(slot: SlotInfo) {
  slotForm.slot = String(slot.slot)
  slotForm.name = slot.name
  slotForm.cost = String(slot.cost)
  slotForm.cooldown = String(slot.cooldown)
}

function applySlotReplace() {
  const sent = runCommand('set_slot', {
    cmd: 'set_slot',
    slot: toInt(slotForm.slot, 0),
    name: slotForm.name.trim()
  })
  if (sent) rememberCard(slotForm.name.trim())
}

function applySlotCost() {
  runCommand('set_packet_cost', {
    cmd: 'set_packet_cost',
    slot: toInt(slotForm.slot, 0),
    cost: toInt(slotForm.cost, 0)
  })
}

function applySlotCooldown() {
  runCommand('set_packet_cooldown', {
    cmd: 'set_packet_cooldown',
    slot: toInt(slotForm.slot, 0),
    cooldown: toNumber(slotForm.cooldown, 0.1)
  })
}

function applySlotCount() {
  const count = clamp(toInt(slotForm.count, 7), 1, 16)
  if (gameStatus.slots.length === 0 || count <= gameStatus.slots.length) {
    setNativeMessage('仅支持扩展现有卡槽，目标数量必须大于当前数量', 'error')
    return
  }
  runCommand('set_slot_count', {
    cmd: 'set_slot_count',
    count
  })
}

function placePlant() {
  const sent = runCommand('place_plant', {
    cmd: 'place_plant',
    name: placeForm.plantName.trim(),
    x: clampPlacementCoordinate(toInt(placeForm.plantX, 3), 1, 16),
    y: clampPlacementCoordinate(toInt(placeForm.plantY, 2), 1, 9)
  })
  if (sent) rememberCard(placeForm.plantName.trim(), 'plant')
}

function placeZombie() {
  const payload: Record<string, unknown> = {
    cmd: 'place_zombie',
    name: placeForm.zombieName.trim(),
    line: clampPlacementCoordinate(toInt(placeForm.zombieLine, 3), 1, 9)
  }
  if (placeForm.zombieOffset.trim()) payload.x_offset = toNumber(placeForm.zombieOffset, 0)
  if (runCommand('place_zombie', payload)) rememberCard(placeForm.zombieName.trim(), 'zombie')
}

function rememberCard(name: string, forcedType?: RecentCard['type']) {
  if (!name) return
  const plant = plants.value.find(card => card.name === name)
  const zombie = zombies.value.find(card => card.name === name)
  const type = forcedType || (zombie && !plant ? 'zombie' : 'plant')
  const card = type === 'zombie' ? zombie : plant
  recentCards.value = rememberRecentCard({
    name,
    type,
    display: card?.display || name
  })
}

function useRecentCard(card: RecentCard, target: 'slot' | 'place') {
  if (target === 'slot') {
    slotForm.name = card.name
    return
  }
  if (card.type === 'zombie') placeForm.zombieName = card.name
  else placeForm.plantName = card.name
}

function queryConfig() {
  if (configForm.target === 'plants') {
    queryConfigPlants()
    setFeedback('query_config', '已发送')
  } else if (configForm.target === 'zombies') {
    queryConfigZombies()
    setFeedback('query_config', '已发送')
  } else {
    queryConfigProjectiles()
    setFeedback('query_config', '已发送')
  }
}

function applyConfigModify() {
  let props: Record<string, unknown>
  try {
    props = parseObject(configForm.props)
  } catch (err) {
    setNativeMessage(messageOf(err), 'error')
    return
  }

  const name = configForm.name.trim()
  const filter = name ? { name } : undefined
  const cmd = configForm.target === 'plants'
    ? 'modify_config_plants'
    : configForm.target === 'zombies'
    ? 'modify_config_zombies'
    : 'modify_config_projectiles'
  runCommand('modify_config', filter ? { cmd, props, filter } : { cmd, props })
}

function applyConfigModifyClick() {
  if (configForm.name.trim()) applyConfigModify()
}

function beginConfigModify() {
  if (pending.modify_config) return
  if (!configForm.name.trim()) beginHeldAction('modify_config', applyConfigModify)
}

async function copyLogs() {
  await bridge.copyText(logs.value.join('\n'))
  setNativeMessage('日志已复制', 'ok')
}

async function shareLogs() {
  await bridge.shareText(logs.value.join('\n'))
}

function setNativeMessage(text: string, type: 'ok' | 'error' | 'info') {
  nativeMessage.value = text
  nativeMessageType.value = type
}

function messageOf(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseObject(raw: string) {
  const value = JSON.parse(raw) as unknown
  if (!isRecord(value)) throw new Error('属性 JSON 必须是对象')
  return value
}

function toInt(raw: string, fallback: number) {
  const value = Number.parseInt(raw, 10)
  return Number.isFinite(value) ? value : fallback
}

function toNumber(raw: string, fallback: number) {
  const value = Number(raw)
  return Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function actionClass(tone: QuickActionTone) {
  if (tone === 'danger') return 'border-red-700 bg-red-950 text-red-100'
  if (tone === 'warn') return 'border-amber-700 bg-amber-950 text-amber-100'
  if (tone === 'good') return 'border-emerald-700 bg-emerald-950 text-emerald-100'
  return 'border-blue-700 bg-blue-950 text-blue-100'
}

function buttonFeedback(id: string, experimental = false) {
  const state = holdingActionId.value === id
    ? '继续按住'
    : pending[id]
    ? '已排队'
    : feedback[id] || '点按发送'
  return experimental ? `Experimental · ${state}` : state
}

function vibrate(ms: number) {
  try { navigator.vibrate?.(ms) } catch { /* ignore */ }
}

function formatBytes(value: number) {
  const bytes = Math.max(0, Number.isFinite(value) ? value : 0)
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <main class="min-h-screen bg-gray-950 text-gray-100">
    <div
      class="mx-auto flex min-h-screen max-w-3xl flex-col gap-4 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
      style="padding-top: max(env(safe-area-inset-top), 2.75rem);"
    >
      <header class="flex shrink-0 items-center justify-between gap-3">
        <div>
          <h1 class="text-xl font-bold">WsCheat Android</h1>
          <p class="mt-0.5 text-xs text-gray-500">安装器 + 全功能 WebView</p>
        </div>
        <span class="rounded-full border border-gray-700 px-2.5 py-1 text-xs text-gray-400">
          {{ appVersion || bridge.platform }}
        </span>
      </header>

      <section
        v-if="appUpdateAvailable"
        data-testid="app-update-banner"
        class="flex items-center gap-3 rounded-lg border border-amber-700 bg-amber-950 px-3 py-2.5"
      >
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-amber-100">Android 修改器有新版本</p>
          <p class="mt-0.5 break-words text-xs text-amber-300">
            当前 {{ appInfo.appVersion || '未知' }}，最新 {{ appInfo.latestVersion || appInfo.latestVersionCode }}
          </p>
        </div>
        <button
          data-testid="app-update-action"
          type="button"
          :disabled="nativeBusy || awaitingApkInstallPermission"
          class="min-h-10 shrink-0 rounded bg-amber-600 px-3 py-2 text-sm font-semibold text-white active:bg-amber-700 disabled:opacity-50"
          @click="requestAppUpdate"
        >
          {{ appUpdateButtonLabel }}
        </button>
      </section>

      <section class="grid gap-2 sm:grid-cols-4">
        <div
          v-for="card in statusCards"
          :key="card.label"
          class="rounded-lg border border-gray-800 bg-gray-900 p-3"
        >
          <p class="text-xs text-gray-500">{{ card.label }}</p>
          <p class="mt-1 text-base font-semibold text-gray-100">{{ card.value }}</p>
          <p class="mt-1 line-clamp-2 text-xs text-gray-400">{{ card.detail }}</p>
        </div>
      </section>

      <section class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="flex items-center gap-2">
          <button
            data-testid="main-action"
            @click="runMainAction"
            :disabled="nativeBusy || status === 'connecting' || activeProbePending"
            class="min-h-12 flex-1 rounded-lg bg-blue-600 px-4 py-3 text-base font-semibold text-white active:bg-blue-700 disabled:opacity-50"
          >
            {{ mainActionLabel }}
          </button>
          <button
            @click="toggleConnection"
            class="min-h-12 rounded-lg px-4 py-3 text-sm font-medium text-white"
            :class="isConnected || status === 'connecting' ? 'bg-red-700' : 'bg-emerald-700'"
          >
            {{ isConnected || status === 'connecting' ? '断开' : '连接' }}
          </button>
        </div>
        <div class="mt-3 rounded border border-gray-800 bg-gray-950 px-3 py-2">
          <p class="text-xs text-gray-500">WS</p>
          <p class="mt-1 break-all font-mono text-xs text-gray-300">{{ targetUrl }}</p>
        </div>
        <div class="mt-3 flex items-center gap-2 rounded border border-gray-800 bg-gray-950 p-2">
          <div class="min-w-0 flex-1 px-1">
            <p class="text-xs font-medium text-gray-200">悬浮控制</p>
            <p class="mt-0.5 truncate text-xs text-gray-500">
              {{ !overlayStatus.granted ? '需要悬浮窗权限' : overlayStatus.running ? '运行中，可切回游戏操作' : '已授权，尚未开启' }}
            </p>
          </div>
          <button
            @click="toggleOverlay"
            :disabled="nativeBusy"
            class="min-h-10 shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            :class="overlayStatus.running ? 'bg-red-800' : overlayStatus.granted ? 'bg-violet-700' : 'bg-amber-700'"
          >
            {{ !overlayStatus.granted ? '去授权' : overlayStatus.running ? '关闭' : '开启' }}
          </button>
        </div>
        <div v-if="overlayStatus.granted" class="mt-2 space-y-2 rounded border border-gray-800 bg-gray-950 p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs text-gray-400">悬浮窗尺寸</span>
            <div class="flex gap-1">
              <button
                v-for="option in overlaySizeOptions"
                :key="option.id"
                class="rounded px-3 py-1 text-xs"
                :class="overlaySettings.size === option.id ? 'bg-violet-700 text-white' : 'bg-gray-800 text-gray-400'"
                @click="setOverlaySize(option.id)"
              >{{ option.label }}</button>
            </div>
          </div>
          <label class="flex items-center gap-3 text-xs text-gray-400">
            <span class="shrink-0">透明度 {{ Math.round(overlaySettings.opacity * 100) }}%</span>
            <input
              v-model.number="overlaySettings.opacity"
              type="range"
              min="0.55"
              max="1"
              step="0.05"
              class="min-w-0 flex-1 accent-violet-500"
              @change="applyOverlaySettings"
            />
          </label>
        </div>
        <div
          v-if="installProgress"
          data-testid="install-progress"
          class="mt-3 space-y-1.5 px-1"
          role="progressbar"
          :aria-label="installProgressAriaLabel"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="installProgressPercent ?? undefined"
        >
          <div class="flex items-start justify-between gap-3 text-xs">
            <span class="min-w-0 break-words text-gray-200">{{ installProgress.message }}</span>
            <span class="shrink-0 tabular-nums text-gray-400">
              {{ installProgressPercent === null ? installProgressDetail : `${installProgressPercent}%` }}
            </span>
          </div>
          <div class="h-1.5 overflow-hidden rounded bg-gray-800">
            <div
              class="h-full rounded bg-blue-500 transition-[width] duration-200"
              :class="installProgressPercent === null ? 'animate-pulse' : ''"
              :style="{ width: installProgressPercent === null ? '35%' : `${installProgressPercent}%` }"
            />
          </div>
          <p v-if="installProgressPercent !== null" class="text-right text-[11px] text-gray-500">
            {{ installProgressDetail }}
          </p>
        </div>
        <p
          v-if="nativeMessage"
          class="mt-3 break-all rounded px-3 py-2 text-sm"
          :class="nativeMessageType === 'error'
            ? 'bg-red-950 text-red-100'
            : nativeMessageType === 'ok'
            ? 'bg-emerald-950 text-emerald-100'
            : 'bg-gray-800 text-gray-200'"
        >
          {{ nativeMessage }}
        </p>
      </section>

      <nav class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          @click="selectedTab = tab.id"
          class="shrink-0 rounded-full border px-3 py-1.5 text-sm"
          :class="selectedTab === tab.id
            ? 'border-blue-500 bg-blue-600 text-white'
            : 'border-gray-800 bg-gray-900 text-gray-400'"
        >
          {{ tab.label }}
        </button>
      </nav>

      <section v-if="selectedTab === 'home'" class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-sm font-semibold text-gray-200">常用操作</h2>
          <button class="rounded bg-gray-800 px-2.5 py-1 text-xs text-gray-300" @click="editingQuickActions = !editingQuickActions">
            {{ editingQuickActions ? '完成' : '自定义' }}
          </button>
        </div>
        <div v-if="editingQuickActions" class="mb-3 space-y-3 rounded-lg border border-gray-800 bg-gray-950 p-3">
          <div class="flex items-center justify-between text-xs text-gray-500">
            <span>已选择 {{ quickActionIds.length }}/12，主界面与悬浮窗共享</span>
            <button class="text-blue-400" @click="resetQuickActions">恢复默认</button>
          </div>
          <div class="space-y-1.5">
            <div
              v-for="(action, index) in quickActions"
              :key="action.id"
              class="flex items-center gap-2 rounded border border-gray-800 bg-gray-900 px-2.5 py-2"
            >
              <span class="min-w-0 flex-1 truncate text-xs text-gray-200">{{ index + 1 }}. {{ action.label }}</span>
              <button class="rounded bg-gray-800 px-2 py-1 text-xs text-gray-300 disabled:opacity-30" :disabled="index === 0" @click="moveQuickAction(action.id, -1)">↑</button>
              <button class="rounded bg-gray-800 px-2 py-1 text-xs text-gray-300 disabled:opacity-30" :disabled="index === quickActions.length - 1" @click="moveQuickAction(action.id, 1)">↓</button>
              <button class="rounded bg-red-950 px-2 py-1 text-xs text-red-300" @click="toggleQuickAction(action.id)">移除</button>
            </div>
          </div>
          <div v-for="category in quickActionCategories" :key="category">
            <p class="mb-1.5 text-xs font-medium text-gray-400">{{ category }}</p>
            <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              <button
                v-for="action in actionsInQuickCategory(category)"
                :key="action.id"
                class="rounded border px-2 py-2 text-left text-xs"
                :class="isQuickActionSelected(action.id) ? 'border-blue-500 bg-blue-950 text-blue-100' : 'border-gray-800 bg-gray-900 text-gray-500'"
                @click="toggleQuickAction(action.id)"
              >{{ action.label }}</button>
            </div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            v-for="action in quickActions"
            :key="action.id"
            @click="runQuickClick(action)"
            @pointerdown="beginQuickHold(action)"
            @pointerup="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
            :disabled="!isConnected || pending[action.id]"
            class="min-h-14 rounded-lg border px-3 py-2 text-left text-sm font-medium disabled:opacity-60"
            :class="actionClass(action.tone)"
          >
            <span>{{ action.label }}</span>
            <span class="mt-1 block text-xs opacity-70">{{ buttonFeedback(action.id, action.experimental) }}</span>
          </button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'resources'" class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="mb-3 grid grid-cols-3 gap-2 text-center text-xs text-gray-400">
          <div class="rounded bg-gray-950 p-2">阳光 <b class="block text-base text-yellow-200">{{ gameStatus.sun }}</b></div>
          <div class="rounded bg-gray-950 p-2">金币 <b class="block text-base text-amber-200">{{ gameStatus.coins }}</b></div>
          <div class="rounded bg-gray-950 p-2">水晶 <b class="block text-base text-cyan-200">{{ gameStatus.crystal }}</b></div>
        </div>
        <div class="space-y-3">
          <div class="grid grid-cols-[1fr_auto_auto] gap-2">
            <input v-model="resources.sunAdd" inputmode="numeric" class="mobile-input" placeholder="增加阳光" />
            <button class="mobile-button blue" :disabled="!isConnected || pending.add_sun_custom" @click="runResource('add_sun_custom', { cmd: 'add_sun', value: toInt(resources.sunAdd, 0) })">{{ pending.add_sun_custom ? '等待回包' : '增加' }}</button>
            <button class="mobile-button blue" :disabled="!isConnected || pending.set_sun_custom" @click="runResource('set_sun_custom', { cmd: 'set_sun', value: toInt(resources.sun, 9999) })">{{ pending.set_sun_custom ? '等待回包' : '设为' }}</button>
          </div>
          <input v-model="resources.sun" inputmode="numeric" class="mobile-input" placeholder="目标阳光" />
          <div class="grid grid-cols-[1fr_auto] gap-2">
            <input v-model="resources.coinAdd" inputmode="numeric" class="mobile-input" placeholder="增加金币" />
            <button class="mobile-button green" :disabled="!isConnected || pending.add_coin_custom" @click="runResource('add_coin_custom', { cmd: 'add_coin', value: toInt(resources.coinAdd, 0) })">{{ pending.add_coin_custom ? '等待回包' : '增加金币' }}</button>
          </div>
          <div class="grid grid-cols-[1fr_auto_auto] gap-2">
            <input v-model="resources.crystalAdd" inputmode="numeric" class="mobile-input" placeholder="增加水晶" />
            <button class="mobile-button green" :disabled="!isConnected || pending.add_crystal_custom" @click="runResource('add_crystal_custom', { cmd: 'add_crystal', value: toInt(resources.crystalAdd, 0) })">{{ pending.add_crystal_custom ? '等待回包' : '增加' }}</button>
            <button class="mobile-button green" :disabled="!isConnected || pending.set_crystal_custom" @click="runResource('set_crystal_custom', { cmd: 'set_crystal', value: toInt(resources.crystal, 0) })">{{ pending.set_crystal_custom ? '等待回包' : '设为' }}</button>
          </div>
          <input v-model="resources.crystal" inputmode="numeric" class="mobile-input" placeholder="目标水晶" />
        </div>
      </section>

      <section v-else-if="selectedTab === 'battle'" class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button
            v-for="action in battleToggles"
            :key="action.id"
            @click="runToggle(action)"
            :disabled="!isConnected || pending[action.id]"
            class="min-h-16 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-45"
            :class="Boolean(gameStatus[action.statusKey])
              ? 'border-emerald-600 bg-emerald-950 text-emerald-100'
              : 'border-gray-700 bg-gray-950 text-gray-200'"
          >
            <span class="font-medium">{{ action.label }}</span>
            <span class="mt-1 block text-xs opacity-70">
              {{ action.experimental ? 'Experimental · ' : '' }}{{ action.note || (pending[action.id] ? '已排队' : Boolean(gameStatus[action.statusKey]) ? 'ON' : 'OFF') }}
            </span>
          </button>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2">
          <button
            class="mobile-button red"
            :disabled="!isConnected || pending.instant_win"
            @pointerdown.prevent="beginHeldCommand('instant_win', { cmd: 'instant_win' })"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ pending.instant_win ? '等待回包' : holdingActionId === 'instant_win' ? '继续按住' : '按住直接胜利' }}</button>
          <button class="mobile-button warn" :disabled="!isConnected || pending.clear_craters" @click="runCommand('clear_craters', { cmd: 'clear_craters' })">{{ pending.clear_craters ? '等待回包' : '清除弹坑' }}</button>
          <button class="mobile-button gray" :disabled="!isConnected || pending.get_status_battle" @click="runCommand('get_status_battle', { cmd: 'get_status' })">{{ pending.get_status_battle ? '等待回包' : '刷新状态' }}</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'slots'" class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="flex gap-2">
          <button class="mobile-button gray flex-1" :disabled="!isConnected || pending.get_status_slots" @click="runCommand('get_status_slots', { cmd: 'get_status' })">{{ pending.get_status_slots ? '等待回包' : '刷新卡槽' }}</button>
          <button class="mobile-button gray flex-1" :disabled="!isConnected || cardCatalog.loading.value" @click="cardCatalog.refresh">{{ cardCatalog.loading.value ? '加载中' : '刷新卡牌' }}</button>
        </div>
        <p class="rounded bg-gray-950 px-3 py-2 text-xs text-gray-500">{{ cardCatalog.message.value }}</p>
        <div v-if="recentCards.length" class="flex gap-1.5 overflow-x-auto pb-1">
          <button
            v-for="card in recentCards"
            :key="card.name"
            class="shrink-0 rounded-full border border-gray-700 bg-gray-950 px-2.5 py-1 text-xs text-gray-300"
            @click="useRecentCard(card, 'slot')"
          >{{ card.display || card.name }}</button>
        </div>
        <div v-if="slotCards.length" class="grid grid-cols-2 gap-2">
          <button
            v-for="slot in slotCards"
            :key="slot.slot"
            @click="applySlot(slot)"
            class="rounded border border-gray-800 bg-gray-950 p-2 text-left text-xs"
            :class="currentSlot?.slot === slot.slot ? 'border-blue-500' : ''"
          >
            <span class="text-gray-500">槽 {{ slot.slot }}</span>
            <b class="mt-1 block truncate text-sm text-gray-100">{{ slot.display || slot.name }}</b>
            <span class="text-gray-500">☀{{ slot.cost }} / {{ slot.cooldown }}s</span>
          </button>
        </div>
        <div v-else class="rounded bg-gray-950 p-3 text-sm text-gray-500">战斗中刷新后显示卡槽</div>
        <div class="grid grid-cols-2 gap-2">
          <input v-model="slotForm.slot" inputmode="numeric" class="mobile-input" placeholder="槽位" />
          <input v-model="slotForm.count" inputmode="numeric" class="mobile-input" :placeholder="`扩槽 > ${gameStatus.slots.length || 0}，最大 16`" />
          <div class="col-span-2">
            <OverlayCardPicker v-model="slotForm.name" :cards="knownCards" empty-text="卡牌列表尚未就绪" />
          </div>
          <input v-model="slotForm.cost" inputmode="numeric" class="mobile-input" placeholder="费用" />
          <input v-model="slotForm.cooldown" inputmode="decimal" class="mobile-input" placeholder="冷却秒" />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button class="mobile-button blue" :disabled="!isConnected || pending.set_slot" @click="applySlotReplace">{{ pending.set_slot ? '等待回包' : '替换卡槽' }}</button>
          <button class="mobile-button blue" :disabled="!isConnected || pending.set_packet_cost" @click="applySlotCost">{{ pending.set_packet_cost ? '等待回包' : '改费用' }}</button>
          <button class="mobile-button blue" :disabled="!isConnected || pending.set_packet_cooldown" @click="applySlotCooldown">{{ pending.set_packet_cooldown ? '等待回包' : '改冷却' }}</button>
          <button class="mobile-button warn" :disabled="!isConnected || pending.set_slot_count || gameStatus.slots.length === 0" @click="applySlotCount">{{ pending.set_slot_count ? '等待回包' : '扩展格数' }}</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'place'" class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div v-if="recentCards.length" class="flex gap-1.5 overflow-x-auto pb-1">
          <button
            v-for="card in recentCards"
            :key="card.name"
            class="shrink-0 rounded-full border border-gray-700 bg-gray-950 px-2.5 py-1 text-xs text-gray-300"
            @click="useRecentCard(card, 'place')"
          >{{ card.type === 'zombie' ? '僵' : '植' }} · {{ card.display || card.name }}</button>
        </div>
        <div class="rounded border border-gray-800 bg-gray-950 p-3">
          <h2 class="mb-2 text-sm font-semibold">放置植物</h2>
          <OverlayCardPicker v-model="placeForm.plantName" :cards="plants" empty-text="植物列表尚未就绪" />
          <div class="mt-2 grid grid-cols-2 gap-2">
            <input v-model="placeForm.plantX" type="number" inputmode="numeric" min="1" max="16" class="mobile-input" placeholder="列 x（从 1 开始）" />
            <input v-model="placeForm.plantY" type="number" inputmode="numeric" min="1" max="9" class="mobile-input" placeholder="行 y（从 1 开始）" />
          </div>
          <button class="mobile-button green mt-2 w-full" :disabled="!isConnected || pending.place_plant || !placeForm.plantName.trim()" @click="placePlant">{{ pending.place_plant ? '等待回包' : '放置植物' }}</button>
        </div>
        <div class="rounded border border-gray-800 bg-gray-950 p-3">
          <h2 class="mb-2 text-sm font-semibold">生成僵尸</h2>
          <OverlayCardPicker v-model="placeForm.zombieName" :cards="zombies" empty-text="僵尸列表尚未就绪" />
          <div class="mt-2 grid grid-cols-2 gap-2">
            <input v-model="placeForm.zombieLine" type="number" inputmode="numeric" min="1" max="9" class="mobile-input" placeholder="行 line（从 1 开始）" />
            <input v-model="placeForm.zombieOffset" inputmode="decimal" class="mobile-input" placeholder="偏移 可空" />
          </div>
          <button class="mobile-button red mt-2 w-full" :disabled="!isConnected || pending.place_zombie || !placeForm.zombieName.trim()" @click="placeZombie">{{ pending.place_zombie ? '等待回包' : '生成僵尸' }}</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'unlock'" class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="grid grid-cols-2 gap-2">
          <button
            class="mobile-button red"
            :disabled="!isConnected || pending.unlock_cards"
            @pointerdown.prevent="beginHeldCommand('unlock_cards', { cmd: 'unlock_all_cards' })"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ pending.unlock_cards ? '等待回包' : holdingActionId === 'unlock_cards' ? '继续按住' : '按住解锁卡片' }}</button>
          <button
            class="mobile-button red"
            :disabled="!isConnected || pending.unlock_costumes"
            @pointerdown.prevent="beginHeldCommand('unlock_costumes', { cmd: 'unlock_all_costumes' })"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ pending.unlock_costumes ? '等待回包' : holdingActionId === 'unlock_costumes' ? '继续按住' : '按住解锁装扮' }}</button>
          <button
            class="mobile-button red"
            :disabled="!isConnected || pending.unlock_levels"
            @pointerdown.prevent="beginHeldCommand('unlock_levels', { cmd: 'unlock_all_levels' })"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ pending.unlock_levels ? '等待回包' : holdingActionId === 'unlock_levels' ? '继续按住' : '按住解锁关卡' }}</button>
          <button
            class="mobile-button warn"
            :disabled="!isConnected || pending.daily_done"
            @pointerdown.prevent="beginHeldCommand('daily_done', { cmd: 'complete_all_daily_challenges' })"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ pending.daily_done ? '等待回包' : holdingActionId === 'daily_done' ? '继续按住' : '按住完成每日挑战' }}</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'config'" class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="grid grid-cols-[1fr_auto] gap-2">
          <select v-model="configForm.target" class="mobile-input">
            <option value="plants">植物配置</option>
            <option value="zombies">僵尸配置</option>
            <option value="projectiles">射弹配置</option>
          </select>
          <button class="mobile-button gray" :disabled="!isConnected" @click="queryConfig">查询 {{ configCount }}</button>
        </div>
        <input v-model="configForm.name" class="mobile-input" placeholder="目标 name；留空则批量" />
        <textarea v-model="configForm.props" rows="4" class="mobile-textarea" placeholder='{"cost":1}' />
        <button
          class="mobile-button warn w-full"
          :disabled="!isConnected || pending.modify_config"
          @click="applyConfigModifyClick"
          @pointerdown="beginConfigModify"
          @pointerup="cancelHeldAction"
          @pointercancel="cancelHeldAction"
          @pointerleave="cancelHeldAction"
        >{{ pending.modify_config ? '等待回包' : holdingActionId === 'modify_config' ? '继续按住' : configForm.name.trim() ? '应用基础属性修改' : '按住应用全部目标' }}</button>
      </section>

      <section v-else class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="grid grid-cols-[1fr_auto] gap-2">
          <input v-model="consoleInput" class="mobile-input" placeholder="/fps" />
          <button
            class="mobile-button red"
            :disabled="!isConnected || pending.console_execute || !consoleInput.trim()"
            @pointerdown.prevent="beginConsoleInputHold"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ pending.console_execute ? '等待回包' : holdingActionId === 'console_execute' ? '继续按住' : '按住执行' }}</button>
        </div>
        <div>
          <div class="mb-2 flex items-center justify-between">
            <h2 class="text-sm font-semibold text-gray-200">手动 JSON</h2>
            <button
              :disabled="!isConnected || pending.manual_json || !manualJson.trim()"
              class="rounded bg-red-800 px-3 py-1.5 text-xs text-white disabled:opacity-50"
              @pointerdown.prevent="beginManualJsonHold"
              @pointerup.prevent="cancelHeldAction"
              @pointercancel="cancelHeldAction"
              @pointerleave="cancelHeldAction"
            >{{ pending.manual_json ? '等待回包' : holdingActionId === 'manual_json' ? '继续按住' : '按住发送' }}</button>
          </div>
          <textarea v-model="manualJson" rows="3" class="mobile-textarea" />
        </div>
        <div class="flex gap-2">
          <button @click="copyLogs" class="mobile-button gray flex-1">复制日志</button>
          <button @click="shareLogs" class="mobile-button gray flex-1">分享日志</button>
          <button @click="clearLogs" class="mobile-button gray flex-1">清空</button>
        </div>
      </section>

      <section class="flex min-h-0 flex-1 flex-col rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="mb-2 flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-gray-200">日志</h2>
          <span class="text-xs text-gray-500">{{ logs.length }} 行</span>
        </div>
        <div class="max-h-64 flex-1 overflow-y-auto rounded bg-gray-950 p-2">
          <p v-if="logs.length === 0" class="text-xs text-gray-600">暂无日志</p>
          <p
            v-for="(line, index) in logs"
            :key="index"
            class="select-text break-all font-mono text-[11px] leading-5"
            :class="line.includes('→') ? 'text-green-400' : line.includes('←') ? 'text-blue-300' : 'text-gray-400'"
          >
            {{ line }}
          </p>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.mobile-input {
  @apply min-h-11 w-full rounded-lg border border-gray-800 bg-gray-950 px-3 py-2 text-sm text-gray-100 outline-none focus:border-blue-600;
}

.mobile-textarea {
  @apply w-full resize-none rounded-lg border border-gray-800 bg-gray-950 p-3 font-mono text-xs text-gray-100 outline-none focus:border-blue-600;
}

.mobile-button {
  @apply min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-50;
}

.mobile-button.blue {
  @apply bg-blue-700 active:bg-blue-800;
}

.mobile-button.green {
  @apply bg-emerald-700 active:bg-emerald-800;
}

.mobile-button.red {
  @apply bg-red-800 active:bg-red-900;
}

.mobile-button.warn {
  @apply bg-amber-700 active:bg-amber-800;
}

.mobile-button.gray {
  @apply bg-gray-800 text-gray-200 active:bg-gray-700;
}
</style>
