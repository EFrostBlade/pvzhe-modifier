<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { RefreshCw } from 'lucide-vue-next'
import {
  getPlatformBridge,
  type AppInfo,
  type LocalModSourceStatus,
  type ModBackupStatus,
  type ModDownloadResumeStatus,
  type ModExportStatus,
  type ModInstallProgress,
  type ModStatus,
  type NotificationPermissionStatus,
  type OverlayPermissionStatus,
  type OverlaySettings,
  type StoragePermissionStatus
} from '@/platform'
import { useWebSocket } from '@/composables/useWebSocket'
import { rememberVasePreviewOverlayPreference, useGameState, type CardInfo, type SlotInfo } from '@/composables/useGameState'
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
import { discoverLanWsEndpoint, listLanScanHosts, normalizeLanScanTargets } from './lanDiscovery'
import OverlayCardPicker from './OverlayCardPicker.vue'
import { clampPlacementCoordinate } from './placementCoordinates'
import {
  isBattleProbeCommand,
  resolveProbeAvailability,
  type BattleProbeCommand,
  type ProbeAvailability
} from './capabilityProbes'

type MobileTab = 'home' | 'resources' | 'battle' | 'slots' | 'place' | 'unlock' | 'config' | 'console'

type ToggleAction = {
  id: string
  label: string
  statusKey: BooleanStatusKey
  command: (enabled: boolean) => Record<string, unknown>
  experimental?: boolean
  note?: string
  probe?: BattleProbeCommand
}

type SlotProbeState = {
  checked: boolean
  pending: boolean
  replaceAvailable: boolean
  countAvailable: boolean
  reason: string
}

type SlotProbeTarget = { slot: number; name: string }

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
const notificationPermission = ref<NotificationPermissionStatus>({ supported: false, granted: true })
const overlaySettings = ref<OverlaySettings>({ size: 'normal', opacity: 0.92 })
const modStatus = ref<ModStatus>({
  installed: false,
  active: false,
  path: '/sdcard/PVZHybridR/Mods/WsCheat.pck',
  needsUpdate: false,
  message: '正在检查...'
})
const localModSource = ref<LocalModSourceStatus>({
  selected: false,
  displayName: '',
  size: 0,
  message: '未选择本地 PCK'
})
const modBackup = ref<ModBackupStatus>({
  available: false,
  message: '正在检查回退版本...'
})
const modDownloadResume = ref<ModDownloadResumeStatus>({
  available: false,
  downloadedBytes: 0,
  message: '正在检查下载续传状态...'
})
const modExport = ref<ModExportStatus>({
  state: 'idle',
  displayName: '',
  size: 0,
  message: '尚未导出 PCK'
})
const nativeBusy = ref(false)
const installProgress = ref<ModInstallProgress | null>(null)
const installOperation = ref<'mod' | 'local_mod' | 'app' | null>(null)
const awaitingApkInstallPermission = ref(false)
const nativeMessage = ref('')
const nativeMessageType = ref<'ok' | 'error' | 'info'>('info')
const targetUrlDraft = ref(targetUrl.value)
const targetUrlError = ref('')
const isScanningLan = ref(false)
const lanScanMessage = ref('')
const lanScanCount = ref(0)
const lanScanTotal = ref(0)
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
const probeStates = reactive<Partial<Record<BattleProbeCommand, ProbeAvailability>>>({})
const slotProbe = reactive<SlotProbeState>({
  checked: false,
  pending: false,
  replaceAvailable: false,
  countAvailable: false,
  reason: '打开卡槽页后探测卡槽能力'
})
const battleProbeTimers = new Map<BattleProbeCommand, ReturnType<typeof setTimeout>>()
const battleProbePending = new Set<BattleProbeCommand>()
const battleProbeRefreshQueued = new Set<BattleProbeCommand>()
let activeProbeTimer: ReturnType<typeof setTimeout> | null = null
let holdActionTimer: ReturnType<typeof setTimeout> | null = null
let slotProbeTimer: ReturnType<typeof setTimeout> | null = null
let slotProbeDebounce: ReturnType<typeof setTimeout> | null = null
let slotProbeInFlight: SlotProbeTarget | null = null
let slotProbeResolvedTarget: SlotProbeTarget | null = null
let lanScanGeneration = 0
let modExportPollTimer: ReturnType<typeof setTimeout> | null = null
let lanScanController: AbortController | null = null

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
  { id: 'no_fail', label: '不会失败', statusKey: 'no_fail', command: enabled => ({ cmd: 'set_no_fail', enabled }), probe: 'no_fail_probe' },
  { id: 'no_cost', label: '免费种植', statusKey: 'no_cost', command: enabled => ({ cmd: 'set_no_cost', enabled }) },
  { id: 'no_cooldown', label: '卡牌无冷却', statusKey: 'no_cooldown', command: enabled => ({ cmd: 'set_no_cooldown', enabled }) },
  { id: 'free_place', label: '自由放置', statusKey: 'free_place', command: enabled => ({ cmd: 'set_free_place', enabled }) },
  { id: 'conveyor_full', label: '传送带填满', statusKey: 'conveyor_full', command: enabled => ({ cmd: 'set_conveyor_full', enabled }), probe: 'conveyor_probe' },
  { id: 'seed_rain_fast', label: '种子雨极速', statusKey: 'seed_rain_fast', command: enabled => ({ cmd: 'set_seed_rain_fast', enabled }), probe: 'seed_rain_probe' },
  { id: 'cannon_no_cooldown', label: '炮类无冷却', statusKey: 'cannon_no_cooldown', command: enabled => ({ cmd: 'set_cannon_no_cooldown', enabled }), probe: 'cannon_probe' },
  { id: 'pause_spawn', label: '暂停刷怪', statusKey: 'pause_spawn', command: enabled => ({ cmd: 'pause_spawn', enabled }), probe: 'pause_spawn_probe' },
  { id: 'fog_vision', label: '浓雾透视', statusKey: 'fog_vision', command: enabled => ({ cmd: 'set_fog_vision', enabled }) },
  { id: 'vase_preview_overlay', label: '固定内容花瓶预览', statusKey: 'vase_preview_overlay', command: enabled => ({ cmd: 'set_vase_preview_overlay', enabled }), experimental: true, note: '仅固定内容花瓶', probe: 'vase_preview_overlay_probe' },
  { id: 'plant_column', label: '竖排种植', statusKey: 'plant_column', command: enabled => ({ cmd: 'set_plant_column', enabled }) },
  { id: 'free_seedbank', label: '自由选卡', statusKey: 'free_seedbank', command: enabled => ({ cmd: 'set_free_seedbank', enabled }), probe: 'free_seedbank_probe' },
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
const slotPanelActive = computed(() => selectedTab.value === 'slots')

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
  if (modExport.value.state === 'selecting') return '选择备份位置...'
  if (modExport.value.state === 'exporting') return '正在导出 PCK...'
  if (!storage.value.granted) return '选择 Mod 目录'
  if (!modStatus.value.installed) return modDownloadResume.value.available ? '继续下载 Mod' : '安装 Mod'
  if (modStatus.value.needsUpdate) return modDownloadResume.value.available ? '继续更新 Mod' : '更新 Mod'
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

const modExportBusy = computed(() =>
  modExport.value.state === 'selecting' || modExport.value.state === 'exporting'
)

const modFileOperationBusy = computed(() => nativeBusy.value || modExportBusy.value)

const canCancelRemoteModInstall = computed(() =>
  bridge.platform === 'android'
  && installOperation.value === 'mod'
  && installProgress.value?.stage === 'downloading'
)

const installProgressAriaLabel = computed(() =>
  installOperation.value === 'app'
    ? 'Android 修改器更新进度'
    : installOperation.value === 'local_mod'
      ? '本地 Mod 安装进度'
      : 'Mod 安装进度'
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
      : modStatus.value.integrity === 'invalid' || modStatus.value.integrity === 'unreadable'
        ? 'PCK 异常'
      : modStatus.value.installed
        ? (modStatus.value.needsUpdate ? '可更新' : '已安装')
        : storage.value.mode === 'saf'
          ? '目录已授权'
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

  if (isBattleProbeCommand(msg.cmd)) {
    resolveBattleProbe(msg.cmd, msg)
    return
  }

  if (msg.cmd === 'slot_mutation_probe') {
    resolveSlotProbe(msg)
    return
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
    resetBattleProbes('正在探测当前流程')
    runBattleProbes()
  } else {
    cancelHeldAction()
    clearAllPending('连接已断开')
    resetBattleProbes('连接游戏后探测')
    resetSlotProbe('连接已断开')
    setRuntimeInactive('WS 未连接', true)
  }
})

watch(selectedTab, tab => {
  if (tab === 'battle') runBattleProbes()
  if (tab === 'slots') scheduleSlotProbe()
})

watch(targetUrl, value => {
  targetUrlDraft.value = value
})

watch([slotPanelActive, isConnected, () => gameStatus.slots.length, () => slotForm.slot, () => slotForm.name], ([active]) => {
  if (!active) {
    resetSlotProbe('打开卡槽页后探测卡槽能力')
    return
  }
  const target = getSlotProbeTarget()
  if (!target) {
    resetSlotProbe(isConnected.value ? '进入战斗后探测卡槽能力' : '连接游戏后探测卡槽能力')
    return
  }
  if (!slotProbeResolvedTarget || !sameSlotProbeTarget(slotProbeResolvedTarget, target)) {
    slotProbe.pending = true
    slotProbe.checked = false
    slotProbe.replaceAvailable = false
    slotProbe.countAvailable = false
    slotProbe.reason = slotProbeInFlight ? '目标已变化，正在重新探测' : '目标已变化，正在探测卡槽能力'
  }
  scheduleSlotProbe()
})

watch(() => gameStatus.in_battle, () => runBattleProbes(true))

onMounted(async () => {
  await refreshNativeState()
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('wscheat-native-state', refreshNativeState)
  window.addEventListener('storage', onSharedStorageChanged)
  if (modStatus.value.installed && !isConnected.value && status.value !== 'connecting') connect()
})

onUnmounted(() => {
  cleanupMessage()
  cancelHeldAction()
  clearActiveProbeTimer()
  clearBattleProbeTimers()
  clearSlotProbeTimers()
  cancelLanScan(false)
  clearModExportPoll()
  clearAllPending()
  for (const timer of feedbackTimers.values()) clearTimeout(timer)
  feedbackTimers.clear()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('wscheat-native-state', refreshNativeState)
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
    notificationPermission.value = await bridge.checkNotificationPermission()
    overlayStatus.value = await bridge.checkOverlayPermission()
    overlaySettings.value = await bridge.getOverlaySettings()
    localModSource.value = await bridge.getLocalModSource()
    modBackup.value = await bridge.getModBackupStatus()
    modDownloadResume.value = await bridge.getModDownloadResumeStatus()
    modExport.value = await bridge.getModExportStatus()
    scheduleModExportPoll()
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
  if (modFileOperationBusy.value || status.value === 'connecting' || activeProbePending.value) return

  if (!storage.value.granted) {
    await requestModStorageDirectory()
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

async function requestModStorageDirectory() {
  try {
    setNativeMessage('请选择内部存储/PVZHybridR/Mods 目录', 'info')
    await bridge.openModStorageDirectoryPicker()
  } catch (err) {
    setNativeMessage(`打开 Mod 目录选择失败: ${messageOf(err)}`, 'error')
  }
}

async function requestAllFilesStoragePermission() {
  try {
    setNativeMessage('正在打开所有文件访问设置', 'info')
    await bridge.openStoragePermissionSettings()
  } catch (err) {
    setNativeMessage(`打开存储权限设置失败: ${messageOf(err)}`, 'error')
  }
}

async function requestLocalModFile() {
  try {
    setNativeMessage('请选择本地 WsCheat.pck', 'info')
    await bridge.openLocalModFilePicker()
  } catch (err) {
    setNativeMessage(`打开本地 PCK 选择失败: ${messageOf(err)}`, 'error')
  }
}

async function requestModExport() {
  if (!modStatus.value.installed) {
    setNativeMessage('当前没有可导出的有效 PCK', 'error')
    return
  }
  try {
    setNativeMessage('请选择 PCK 备份位置', 'info')
    await bridge.openModExportFilePicker()
    await refreshModExportStatus()
  } catch (err) {
    setNativeMessage(`打开 PCK 导出失败: ${messageOf(err)}`, 'error')
  }
}

async function refreshModExportStatus() {
  try {
    modExport.value = await bridge.getModExportStatus()
    if (modExport.value.state === 'complete' || modExport.value.state === 'error') {
      setNativeMessage(modExport.value.message, modExport.value.state === 'complete' ? 'ok' : 'error')
    }
  } catch (err) {
    setNativeMessage(`读取 PCK 导出状态失败: ${messageOf(err)}`, 'error')
  } finally {
    scheduleModExportPoll()
  }
}

function clearModExportPoll() {
  if (modExportPollTimer) clearTimeout(modExportPollTimer)
  modExportPollTimer = null
}

function scheduleModExportPoll() {
  clearModExportPoll()
  if (!modExportBusy.value) return
  modExportPollTimer = setTimeout(() => {
    modExportPollTimer = null
    refreshModExportStatus()
  }, 700)
}

async function installOrUpdateMod() {
  await runModInstall('mod')
}

async function installLocalMod() {
  if (!localModSource.value.selected) {
    setNativeMessage(localModSource.value.message || '请先选择本地 PCK', 'error')
    return
  }
  await runModInstall('local_mod')
}

async function cancelModInstall() {
  try {
    const accepted = await bridge.cancelModInstall()
    setNativeMessage(
      accepted ? '正在取消 Mod 下载，已下载部分会保留' : '当前没有可取消的 Mod 下载',
      accepted ? 'info' : 'error'
    )
  } catch (err) {
    setNativeMessage(`取消 Mod 下载失败: ${messageOf(err)}`, 'error')
  }
}

function beginModBackupRestore() {
  if (!modBackup.value.available || nativeBusy.value) return
  beginHeldAction('restore_mod_backup', restoreModBackup)
}

async function restoreModBackup() {
  nativeBusy.value = true
  setNativeMessage('正在恢复上一版本 PCK...', 'info')
  try {
    const result = await bridge.restoreModBackup()
    const cancelled = origin === 'mod' && !result.success && result.message.startsWith('已取消 Mod 下载')
    setNativeMessage(result.message, result.success ? 'ok' : cancelled ? 'info' : 'error')
    await refreshNativeState()
  } catch (err) {
    setNativeMessage(`恢复上一版本失败: ${messageOf(err)}`, 'error')
  } finally {
    nativeBusy.value = false
  }
}

async function runModInstall(origin: 'mod' | 'local_mod') {
  nativeBusy.value = true
  installOperation.value = origin
  installProgress.value = {
    stage: 'preparing',
    completedBytes: 0,
    totalBytes: -1,
    message: origin === 'local_mod' ? '正在准备安装本地 PCK' : '正在准备安装 Mod'
  }
  setNativeMessage(origin === 'local_mod' ? '正在安装本地 PCK...' : '正在安装 Mod...', 'info')
  try {
    const install = origin === 'local_mod' ? bridge.installLocalMod : bridge.installOrUpdateMod
    const result = await install(progress => {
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
  nativeBusy.value = true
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
  } finally {
    if (installOperation.value === null) nativeBusy.value = false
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
  else connectWithTarget()
}

function applyTargetUrl(): boolean {
  const ok = setTargetUrl(targetUrlDraft.value)
  if (!ok) {
    targetUrlError.value = '地址格式无效，仅支持 ws:// 或 wss://'
    return false
  }
  targetUrlDraft.value = targetUrl.value
  targetUrlError.value = ''
  return true
}

function connectWithTarget() {
  if (!applyTargetUrl()) return
  connect()
}

async function scanLanAndConnect() {
  if (isScanningLan.value || isConnected.value || status.value === 'connecting') return

  const generation = ++lanScanGeneration
  lanScanController?.abort()
  lanScanController = new AbortController()
  isScanningLan.value = true
  lanScanMessage.value = '正在获取本机局域网网段…'
  lanScanCount.value = 0
  lanScanTotal.value = 0

  try {
    const targets = normalizeLanScanTargets(await bridge.getLanScanTargets())
    if (generation !== lanScanGeneration) return

    const hosts = listLanScanHosts(targets)
    lanScanTotal.value = hosts.length
    if (hosts.length === 0) {
      lanScanMessage.value = '未发现可扫描的局域网 IPv4 网段'
      return
    }

    const networkText = targets.networks
      .map(network => `${network.address}/${network.scanPrefix}`)
      .join(', ')
    lanScanMessage.value = `正在扫描 ${networkText || '局域网'} 的 19826 端口…`
    const found = await discoverLanWsEndpoint(targets, {
      signal: lanScanController.signal,
      onProgress: progress => {
        if (generation === lanScanGeneration) lanScanCount.value = progress.scanned
      }
    })
    if (generation !== lanScanGeneration) return
    if (!found) {
      lanScanMessage.value = `扫描完成，未发现 WsCheat 服务（${lanScanCount.value}/${lanScanTotal.value}）`
      return
    }

    const url = `ws://${found}:19826/`
    targetUrlDraft.value = url
    if (applyTargetUrl()) {
      lanScanMessage.value = `已发现 WsCheat: ${url}，正在连接…`
      connect()
    }
  } catch (err) {
    if (generation === lanScanGeneration) {
      lanScanMessage.value = `扫描失败: ${messageOf(err)}`
    }
  } finally {
    if (generation === lanScanGeneration) isScanningLan.value = false
    if (generation === lanScanGeneration) lanScanController = null
  }
}

function cancelLanScan(showMessage = true) {
  lanScanGeneration++
  lanScanController?.abort()
  lanScanController = null
  const wasScanning = isScanningLan.value
  isScanningLan.value = false
  if (showMessage && wasScanning) lanScanMessage.value = '已取消局域网扫描'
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

async function requestQuickSettingsTile() {
  if (nativeBusy.value) return
  nativeBusy.value = true
  try {
    const result = await bridge.requestQuickSettingsTile()
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
  } catch (err) {
    setNativeMessage(`添加系统快捷开关失败: ${messageOf(err)}`, 'error')
  } finally {
    nativeBusy.value = false
  }
}

async function requestNotificationPermission() {
  if (nativeBusy.value || !notificationPermission.value.supported || notificationPermission.value.granted) return
  nativeBusy.value = true
  try {
    const result = await bridge.requestNotificationPermission()
    setNativeMessage(result.message, result.success ? 'info' : 'error')
  } catch (err) {
    setNativeMessage(`请求通知授权失败: ${messageOf(err)}`, 'error')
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

function runBattleProbes(forceRefresh = false) {
  if (!isConnected.value) return
  for (const probe of battleProbeCommands()) {
    if (battleProbePending.has(probe)) {
      if (forceRefresh) {
        battleProbeRefreshQueued.add(probe)
        probeStates[probe] = { checked: false, available: false, reason: '正在重新探测当前流程' }
      }
      continue
    }
    startBattleProbe(probe)
  }
}

function startBattleProbe(probe: BattleProbeCommand) {
  clearBattleProbeTimer(probe)
  battleProbePending.add(probe)
  probeStates[probe] = { checked: false, available: false, reason: '正在探测当前流程' }
  battleProbeTimers.set(probe, setTimeout(() => {
    battleProbeTimers.delete(probe)
    battleProbePending.delete(probe)
    battleProbeRefreshQueued.delete(probe)
    probeStates[probe] = { checked: true, available: false, reason: '探针等待超时，可刷新重试' }
  }, 8000))
  if (sendJSON({ cmd: probe })) return

  clearBattleProbeTimer(probe)
  battleProbePending.delete(probe)
  battleProbeRefreshQueued.delete(probe)
  probeStates[probe] = { checked: true, available: false, reason: '探针发送失败，可刷新重试' }
}

function resolveBattleProbe(probe: BattleProbeCommand, msg: Record<string, unknown>) {
  // Do not let an expired or disconnected request unlock a new battle context.
  if (!battleProbePending.has(probe)) return
  clearBattleProbeTimer(probe)
  battleProbePending.delete(probe)
  if (battleProbeRefreshQueued.delete(probe)) {
    startBattleProbe(probe)
    return
  }
  probeStates[probe] = resolveProbeAvailability(probe, msg)
}

function battleProbeCommands(): BattleProbeCommand[] {
  const commands = battleToggles
    .map(item => item.probe)
    .filter((probe): probe is BattleProbeCommand => Boolean(probe))
  return Array.from(new Set<BattleProbeCommand>([...commands, 'instant_win_probe']))
}

function resetBattleProbes(reason: string) {
  clearBattleProbeTimers()
  for (const probe of battleProbeCommands()) {
    probeStates[probe] = { checked: false, available: false, reason }
  }
}

function clearBattleProbeTimer(probe: BattleProbeCommand) {
  const timer = battleProbeTimers.get(probe)
  if (timer) clearTimeout(timer)
  battleProbeTimers.delete(probe)
}

function clearBattleProbeTimers() {
  for (const timer of battleProbeTimers.values()) clearTimeout(timer)
  battleProbeTimers.clear()
  battleProbePending.clear()
  battleProbeRefreshQueued.clear()
}

function toggleUnavailable(action: ToggleAction) {
  if (!action.probe) return false
  // Preserve the off path after a level/context change so an active override
  // cannot become permanently stuck behind an unavailable probe.
  if (Boolean(gameStatus[action.statusKey])) return false
  const probe = probeStates[action.probe]
  return probe?.checked !== true || probe.available === false
}

function toggleStateText(action: ToggleAction) {
  if (pending[action.id]) return '等待回包'
  const probe = action.probe ? probeStates[action.probe] : undefined
  if (action.probe && probe?.checked !== true) return probe?.reason || '正在探测当前流程'
  if (probe?.checked && !probe.available) return probe.reason
  return Boolean(gameStatus[action.statusKey]) ? 'ON' : 'OFF'
}

function quickActionUnavailable(action: MobileQuickActionDefinition) {
  const toggle = battleToggles.find(item => item.id === action.id)
  if (toggle) return toggleUnavailable(toggle)
  return action.id === 'instant_win' && instantWinUnavailable()
}

function instantWinUnavailable() {
  const probe = probeStates.instant_win_probe
  return probe?.checked !== true || probe.available === false
}

function instantWinStateText() {
  if (pending.instant_win) return '等待回包'
  if (holdingActionId.value === 'instant_win') return '继续按住'
  const probe = probeStates.instant_win_probe
  if (probe?.checked !== true) return probe?.reason || '正在探测当前流程'
  if (!probe.available) return probe.reason
  return '按住直接胜利'
}

function beginInstantWinHold() {
  if (!isConnected.value || pending.instant_win || instantWinUnavailable()) return
  beginHeldAction('instant_win', () => {
    if (!instantWinUnavailable()) runCommand('instant_win', { cmd: 'instant_win' })
  })
}

function battleToggleStateText(action: ToggleAction) {
  const state = toggleStateText(action)
  const prefix = action.experimental ? 'Experimental · ' : ''
  return `${prefix}${action.note ? `${action.note} · ` : ''}${state}`
}

function quickActionState(action: MobileQuickActionDefinition) {
  const toggle = battleToggles.find(item => item.id === action.id)
  if (toggle) return battleToggleStateText(toggle)
  if (action.id === 'instant_win') return instantWinStateText()
  return buttonFeedback(action.id, action.experimental)
}

function runQuick(action: MobileQuickActionDefinition) {
  if (pending[action.id] || quickActionUnavailable(action)) return
  const payload = buildQuickActionCommand(action, gameStatus)
  if (payload.cmd === 'set_vase_preview_overlay') rememberVasePreviewOverlayPreference(Boolean(payload.enabled))
  runCommand(action.id, payload)
}

function runQuickClick(action: MobileQuickActionDefinition) {
  if (action.tone !== 'danger') runQuick(action)
}

function beginQuickHold(action: MobileQuickActionDefinition) {
  if (action.tone === 'danger' && !pending[action.id] && !quickActionUnavailable(action)) {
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
  if (pending[action.id] || toggleUnavailable(action)) return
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

function refreshBattleState() {
  if (!isConnected.value) return
  runCommand('get_status_battle', { cmd: 'get_status' })
  runBattleProbes(true)
}

function scheduleSlotProbe() {
  if (slotProbeDebounce) clearTimeout(slotProbeDebounce)
  slotProbeDebounce = setTimeout(() => {
    slotProbeDebounce = null
    runSlotProbe()
  }, 100)
}

function runSlotProbe() {
  const target = getSlotProbeTarget()
  if (!target) {
    resetSlotProbe(isConnected.value ? '进入战斗后探测卡槽能力' : '连接游戏后探测卡槽能力')
    return
  }
  if (slotProbeInFlight) {
    if (!sameSlotProbeTarget(slotProbeInFlight, target)) {
      slotProbe.pending = true
      slotProbe.checked = false
      slotProbe.replaceAvailable = false
      slotProbe.countAvailable = false
      slotProbe.reason = '目标已变化，正在重新探测'
    }
    return
  }
  startSlotProbe(target)
}

function refreshSlotProbe() {
  if (!slotPanelActive.value || slotProbe.pending) return
  runSlotProbe()
}

function getSlotProbeTarget(): SlotProbeTarget | null {
  const name = slotForm.name.trim()
  if (!slotPanelActive.value || !isConnected.value || gameStatus.slots.length === 0 || !name) return null
  return { slot: toInt(slotForm.slot, 0), name }
}

function sameSlotProbeTarget(left: SlotProbeTarget, right: SlotProbeTarget) {
  return left.slot === right.slot && left.name === right.name
}

function startSlotProbe(target: SlotProbeTarget) {
  slotProbeInFlight = target
  slotProbeResolvedTarget = null
  slotProbe.pending = true
  slotProbe.checked = false
  slotProbe.replaceAvailable = false
  slotProbe.countAvailable = false
  slotProbe.reason = '正在探测卡槽能力'
  if (slotProbeTimer) clearTimeout(slotProbeTimer)
  slotProbeTimer = setTimeout(() => {
    slotProbeTimer = null
    slotProbeInFlight = null
    slotProbeResolvedTarget = null
    slotProbe.pending = false
    slotProbe.checked = true
    slotProbe.replaceAvailable = false
    slotProbe.countAvailable = false
    slotProbe.reason = '卡槽能力探测超时，可重新探测'
  }, 8000)
  if (sendJSON({ cmd: 'slot_mutation_probe', slot: target.slot, name: target.name })) return

  if (slotProbeTimer) clearTimeout(slotProbeTimer)
  slotProbeTimer = null
  slotProbeInFlight = null
  slotProbeResolvedTarget = null
  slotProbe.pending = false
  slotProbe.checked = true
  slotProbe.replaceAvailable = false
  slotProbe.countAvailable = false
  slotProbe.reason = '卡槽能力探针发送失败，可重新探测'
}

function resolveSlotProbe(msg: Record<string, unknown>) {
  const inFlight = slotProbeInFlight
  if (!inFlight) return
  const data = isRecord(msg.data) ? msg.data : null
  const requested = data && isRecord(data.requested) ? data.requested : null
  if (requested) {
    const requestedTarget = { slot: Number(requested.slot), name: String(requested.name || '') }
    if (!sameSlotProbeTarget(inFlight, requestedTarget)) return
  }
  if (slotProbeTimer) clearTimeout(slotProbeTimer)
  slotProbeTimer = null
  slotProbeInFlight = null
  slotProbe.pending = false

  const currentTarget = getSlotProbeTarget()
  if (!currentTarget || !sameSlotProbeTarget(inFlight, currentTarget)) {
    if (currentTarget) startSlotProbe(currentTarget)
    else resetSlotProbe('打开卡槽页后探测卡槽能力')
    return
  }
  if (msg.status !== 'ok' || !data) {
    slotProbeResolvedTarget = inFlight
    slotProbe.checked = true
    slotProbe.replaceAvailable = false
    slotProbe.countAvailable = false
    slotProbe.reason = String(msg.message || '卡槽能力探测失败')
    return
  }

  const feasibility = isRecord(data.feasibility) ? data.feasibility : {}
  const replace = isRecord(feasibility.set_slot_replace_via_reinit)
    && feasibility.set_slot_replace_via_reinit.possible === true
  const count = isRecord(feasibility.set_slot_count_runtime)
    && feasibility.set_slot_count_runtime.possible === true
  slotProbeResolvedTarget = inFlight
  slotProbe.checked = true
  slotProbe.replaceAvailable = replace
  slotProbe.countAvailable = count
  slotProbe.reason = replace && count
    ? '原生替换与运行时扩槽可用'
    : !replace && !count
      ? '当前流程不支持卡槽替换或扩槽'
      : !replace
        ? '当前槽位或目标卡不支持原生替换'
        : '当前 SeedBank 不支持运行时扩槽'
}

function resetSlotProbe(reason: string) {
  if (slotProbeTimer) clearTimeout(slotProbeTimer)
  if (slotProbeDebounce) clearTimeout(slotProbeDebounce)
  slotProbeTimer = null
  slotProbeDebounce = null
  slotProbeInFlight = null
  slotProbeResolvedTarget = null
  slotProbe.pending = false
  slotProbe.checked = false
  slotProbe.replaceAvailable = false
  slotProbe.countAvailable = false
  slotProbe.reason = reason
}

function clearSlotProbeTimers() {
  if (slotProbeTimer) clearTimeout(slotProbeTimer)
  if (slotProbeDebounce) clearTimeout(slotProbeDebounce)
  slotProbeTimer = null
  slotProbeDebounce = null
  slotProbeInFlight = null
  slotProbeResolvedTarget = null
}

function applySlot(slot: SlotInfo) {
  slotForm.slot = String(slot.slot)
  slotForm.name = slot.name
  slotForm.cost = String(slot.cost)
  slotForm.cooldown = String(slot.cooldown)
}

function applySlotReplace() {
  if (slotProbe.pending || !slotProbe.checked || !slotProbe.replaceAvailable) {
    setFeedback('set_slot', slotProbe.reason || '卡槽能力尚未确认')
    return
  }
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
  if (slotProbe.pending || !slotProbe.checked || !slotProbe.countAvailable) {
    setFeedback('set_slot_count', slotProbe.reason || '卡槽能力尚未确认')
    return
  }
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
            :disabled="modFileOperationBusy || status === 'connecting' || activeProbePending"
            class="min-h-12 flex-1 rounded-lg bg-blue-600 px-4 py-3 text-base font-semibold text-white active:bg-blue-700 disabled:opacity-50"
          >
            {{ mainActionLabel }}
          </button>
          <button
            v-if="!storage.granted"
            data-testid="storage-all-files"
            type="button"
            class="min-h-12 shrink-0 rounded-lg bg-gray-800 px-3 py-2 text-xs font-medium text-gray-200 active:bg-gray-700"
            @click="requestAllFilesStoragePermission"
          >所有文件</button>
          <button
            v-if="storage.granted && bridge.platform === 'android'"
            data-testid="local-mod-select"
            type="button"
            class="min-h-12 shrink-0 rounded-lg bg-gray-800 px-3 py-2 text-xs font-medium text-gray-200 active:bg-gray-700 disabled:opacity-50"
            :disabled="modFileOperationBusy"
            @click="requestLocalModFile"
          >本地 PCK</button>
          <button
            @click="toggleConnection"
            class="min-h-12 rounded-lg px-4 py-3 text-sm font-medium text-white"
            :class="isConnected || status === 'connecting' ? 'bg-red-700' : 'bg-emerald-700'"
          >
            {{ isConnected || status === 'connecting' ? '断开' : '连接' }}
          </button>
        </div>
        <div
          v-if="storage.granted && bridge.platform === 'android' && localModSource.selected"
          class="mt-2 flex items-center gap-2 border-t border-gray-800 pt-2"
        >
          <p class="min-w-0 flex-1 truncate text-xs text-gray-400" :title="localModSource.message">
            {{ localModSource.displayName }} · {{ formatBytes(localModSource.size) }}
          </p>
          <button
            data-testid="local-mod-install"
            type="button"
            class="mobile-button blue shrink-0"
            :disabled="modFileOperationBusy"
            @click="installLocalMod"
          >安装本地</button>
        </div>
        <div
          v-if="storage.granted && bridge.platform === 'android' && modDownloadResume.available"
          class="mt-2 flex items-center gap-2 border-t border-gray-800 pt-2"
        >
          <p class="min-w-0 flex-1 truncate text-xs text-cyan-300" :title="modDownloadResume.message">
            {{ modDownloadResume.message }} · {{ formatBytes(modDownloadResume.downloadedBytes) }}
          </p>
          <span class="shrink-0 text-xs text-cyan-400">{{ modDownloadResume.version || '当前版本' }}</span>
        </div>
        <div
          v-if="storage.granted && bridge.platform === 'android' && modStatus.installed"
          class="mt-2 flex items-center gap-2 border-t border-gray-800 pt-2"
        >
          <p class="min-w-0 flex-1 truncate text-xs text-gray-400" :title="modExport.message">
            <template v-if="modExport.state === 'complete'">
              {{ modExport.displayName }} · {{ formatBytes(modExport.size) }} · 已校验
            </template>
            <template v-else>{{ modExport.message }}</template>
          </p>
          <button
            data-testid="mod-export"
            type="button"
            class="mobile-button gray shrink-0"
            :disabled="modFileOperationBusy"
            @click="requestModExport"
          >{{ modExport.state === 'selecting' ? '选择中' : modExport.state === 'exporting' ? '导出中' : '导出当前 PCK' }}</button>
        </div>
        <div
          v-if="storage.granted && bridge.platform === 'android' && modBackup.available"
          class="mt-2 flex items-center gap-2 border-t border-gray-800 pt-2"
        >
          <p class="min-w-0 flex-1 truncate text-xs text-amber-300" :title="modBackup.message">
            {{ modBackup.message }}
          </p>
          <button
            data-testid="mod-backup-restore"
            type="button"
            class="mobile-button warn shrink-0"
            :disabled="modFileOperationBusy"
            @pointerdown.prevent="beginModBackupRestore"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ holdingActionId === 'restore_mod_backup' ? '继续按住' : '按住恢复上一版' }}</button>
        </div>
        <div class="mt-3 space-y-2 rounded border border-gray-800 bg-gray-950 p-3">
          <div class="flex items-center gap-2">
            <label for="mobile-ws-target" class="shrink-0 text-xs text-gray-500">WS</label>
            <input
              id="mobile-ws-target"
              v-model="targetUrlDraft"
              data-testid="ws-target-input"
              type="text"
              inputmode="url"
              autocomplete="off"
              :disabled="isConnected || status === 'connecting' || isScanningLan"
              placeholder="ws://127.0.0.1:19826"
              class="min-w-0 flex-1 rounded border border-gray-800 bg-gray-900 px-2 py-2 font-mono text-xs text-gray-200 outline-none focus:border-blue-600 disabled:opacity-50"
              @keydown.enter.prevent="connectWithTarget"
            />
            <button
              data-testid="ws-target-apply"
              class="mobile-button blue shrink-0"
              :disabled="isConnected || status === 'connecting' || isScanningLan || !targetUrlDraft.trim()"
              @click="connectWithTarget"
            >连接地址</button>
          </div>
          <div class="flex items-center gap-2">
            <p class="min-w-0 flex-1 break-all font-mono text-[11px] text-gray-500">当前：{{ targetUrl }}</p>
            <button
              data-testid="lan-scan"
              class="mobile-button green shrink-0"
              :disabled="isConnected || status === 'connecting' || isScanningLan"
              @click="scanLanAndConnect"
            >{{ isScanningLan ? '扫描中…' : '扫描局域网' }}</button>
            <button
              v-if="isScanningLan"
              data-testid="lan-scan-cancel"
              class="mobile-button red shrink-0"
              @click="cancelLanScan()"
            >取消</button>
          </div>
          <p v-if="targetUrlError" class="text-[11px] text-red-400">{{ targetUrlError }}</p>
          <p v-else-if="lanScanMessage" class="text-[11px] text-emerald-300">
            {{ lanScanMessage }}
            <span v-if="isScanningLan && lanScanTotal > 0" class="font-mono text-emerald-400">
              {{ lanScanCount }}/{{ lanScanTotal }}
            </span>
          </p>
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
          <div v-if="notificationPermission.supported && !notificationPermission.granted" class="flex items-center gap-2 rounded border border-amber-900 bg-amber-950/40 p-2">
            <span class="min-w-0 flex-1 text-xs text-amber-200">通知操作未授权</span>
            <button
              data-testid="notification-permission"
              class="mobile-button warn shrink-0"
              :disabled="nativeBusy"
              @click="requestNotificationPermission"
            >允许通知</button>
          </div>
          <button
            v-if="bridge.platform === 'android'"
            data-testid="quick-settings-tile"
            class="mobile-button gray w-full"
            :disabled="nativeBusy"
            @click="requestQuickSettingsTile"
          >添加系统快捷开关</button>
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
            <div class="flex shrink-0 items-center gap-2">
              <span class="tabular-nums text-gray-400">
                {{ installProgressPercent === null ? installProgressDetail : `${installProgressPercent}%` }}
              </span>
              <button
                v-if="canCancelRemoteModInstall"
                data-testid="mod-install-cancel"
                type="button"
                class="rounded bg-red-800 px-2 py-1 text-[11px] font-semibold text-white active:bg-red-900"
                @click="cancelModInstall"
              >取消下载</button>
            </div>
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
            :disabled="!isConnected || pending[action.id] || quickActionUnavailable(action)"
            class="min-h-14 rounded-lg border px-3 py-2 text-left text-sm font-medium disabled:opacity-60"
            :class="actionClass(action.tone)"
          >
            <span>{{ action.label }}</span>
            <span class="mt-1 block text-xs opacity-70">{{ quickActionState(action) }}</span>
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
            :disabled="!isConnected || pending[action.id] || toggleUnavailable(action)"
            class="min-h-16 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-45"
            :class="Boolean(gameStatus[action.statusKey])
              ? 'border-emerald-600 bg-emerald-950 text-emerald-100'
              : 'border-gray-700 bg-gray-950 text-gray-200'"
          >
            <span class="font-medium">{{ action.label }}</span>
            <span class="mt-1 block text-xs opacity-70">
              {{ battleToggleStateText(action) }}
            </span>
          </button>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2">
          <button
            class="mobile-button red"
            :disabled="!isConnected || pending.instant_win || instantWinUnavailable()"
            @pointerdown.prevent="beginInstantWinHold"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ instantWinStateText() }}</button>
          <button class="mobile-button warn" :disabled="!isConnected || pending.clear_craters" @click="runCommand('clear_craters', { cmd: 'clear_craters' })">{{ pending.clear_craters ? '等待回包' : '清除弹坑' }}</button>
          <button class="mobile-button gray" :disabled="!isConnected || pending.get_status_battle" @click="refreshBattleState">{{ pending.get_status_battle ? '等待回包' : '刷新状态与能力' }}</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'slots'" class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="flex gap-2">
          <button class="mobile-button gray flex-1" :disabled="!isConnected || pending.get_status_slots" @click="runCommand('get_status_slots', { cmd: 'get_status' })">{{ pending.get_status_slots ? '等待回包' : '刷新卡槽' }}</button>
          <button class="mobile-button gray flex-1" :disabled="!isConnected || cardCatalog.loading.value" @click="cardCatalog.refresh">{{ cardCatalog.loading.value ? '加载中' : '刷新卡牌' }}</button>
        </div>
        <p class="rounded bg-gray-950 px-3 py-2 text-xs text-gray-500">{{ cardCatalog.message.value }}</p>
        <div class="flex min-w-0 items-stretch gap-2">
          <p
            class="min-w-0 flex-1 rounded bg-gray-950 px-3 py-2 text-xs text-emerald-300"
            :class="slotProbe.checked && (!slotProbe.replaceAvailable || !slotProbe.countAvailable) ? 'text-amber-300' : ''"
          >{{ slotProbe.reason }}</p>
          <button
            type="button"
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-gray-800 text-gray-300 disabled:opacity-40"
            title="重新探测卡槽能力"
            aria-label="重新探测卡槽能力"
            :disabled="!isConnected || slotProbe.pending"
            @click="refreshSlotProbe"
          ><RefreshCw :size="16" /></button>
        </div>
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
          <button class="mobile-button blue" :disabled="!isConnected || pending.set_slot || slotProbe.pending || !slotProbe.checked || !slotProbe.replaceAvailable" @click="applySlotReplace">{{ pending.set_slot ? '等待回包' : slotProbe.pending || !slotProbe.checked ? '探测中' : '替换卡槽' }}</button>
          <button class="mobile-button blue" :disabled="!isConnected || pending.set_packet_cost" @click="applySlotCost">{{ pending.set_packet_cost ? '等待回包' : '改费用' }}</button>
          <button class="mobile-button blue" :disabled="!isConnected || pending.set_packet_cooldown" @click="applySlotCooldown">{{ pending.set_packet_cooldown ? '等待回包' : '改冷却' }}</button>
          <button class="mobile-button warn" :disabled="!isConnected || pending.set_slot_count || gameStatus.slots.length === 0 || slotProbe.pending || !slotProbe.checked || !slotProbe.countAvailable" @click="applySlotCount">{{ pending.set_slot_count ? '等待回包' : slotProbe.pending || !slotProbe.checked ? '探测中' : '扩展格数' }}</button>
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
