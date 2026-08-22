<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Maximize2, Trash2 } from 'lucide-vue-next'
import { rememberVasePreviewOverlayPreference, useGameState, type SlotInfo } from '@/composables/useGameState'
import { useSavedGameConfig } from '@/composables/useSavedGameConfig'
import { useWebSocket } from '@/composables/useWebSocket'
import OverlayPlacementPanel from './OverlayPlacementPanel.vue'
import OverlaySlotPanel from './OverlaySlotPanel.vue'
import OverlayConsolePanel from './OverlayConsolePanel.vue'
import OverlayFieldQuery from './OverlayFieldQuery.vue'
import OverlayAttributeEditor from './OverlayAttributeEditor.vue'
import OverlayFireWorkspace from './OverlayFireWorkspace.vue'
import OverlayUnlockPanel from './OverlayUnlockPanel.vue'
import OverlayDiagnosticsPanel from './OverlayDiagnosticsPanel.vue'
import OverlayWorkspaceHome from './OverlayWorkspaceHome.vue'
import OverlayWorkspaceShell from './OverlayWorkspaceShell.vue'
import { readNativeWindowState, type OverlaySize, type OverlayWindowState } from './overlayNative'
import { clampPlacementCoordinate } from './placementCoordinates'
import { discoverLanWsEndpoint, listLanScanHosts, normalizeLanScanTargets } from './lanDiscovery'
import { useMobileCardCatalog } from './useMobileCardCatalog'
import { useOverlayNavigation, WORKSPACE_ROUTES, type WorkspaceRouteId } from './useOverlayNavigation'
import {
  isBattleProbeCommand,
  resolveProbeAvailability,
  type BattleProbeCommand,
  type ProbeAvailability
} from './capabilityProbes'
import {
  buildQuickActionCommand,
  appendResourcePreset,
  loadQuickActionIds,
  loadRecentCards,
  loadResourcePresets,
  isNotificationSafeResourcePreset,
  mobileQuickActionCatalog,
  QUICK_ACTIONS_STORAGE_KEY,
  RECENT_CARDS_STORAGE_KEY,
  RESOURCE_PRESET_LIMIT,
  RESOURCE_PRESETS_STORAGE_KEY,
  rememberRecentCard,
  removeResourcePreset,
  resourcePresetIdFromNotificationId,
  resourcePresetLabel,
  resourcePresetNotificationId,
  resolveQuickActions,
  saveQuickActionIds,
  type BooleanStatusKey,
  type MobileQuickActionDefinition,
  type RecentCard,
  type ResourcePreset,
  type ResourcePresetCommand
} from './mobilePreferences'

type OverlayTab = 'quick' | 'battle' | 'resource' | 'slots' | 'place'
type CardType = 'plant' | 'zombie'
type ToggleItem = {
  id: string
  label: string
  key: BooleanStatusKey
  cmd: string
  experimental?: boolean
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
type WorkspaceAction =
  | { type: 'route'; route: WorkspaceRouteId }
  | { type: 'back' }
  | { type: 'home' }
  | { type: 'compact' }
  | { type: 'close' }

type NotificationQuickActionOption = {
  id: string
  label: string
  action?: MobileQuickActionDefinition
  preset?: ResourcePreset
}

const notificationQuickActionIds = new Set([
  'sun_50',
  'sun_500',
  'sun_5000',
  'sun_max',
  'coin_5000',
  'crystal_10',
  'no_cooldown',
  'no_cost',
  'free_place',
  'clear_craters'
])

const { status, isConnected, targetUrl, connect, disconnect, sendJSON, setTargetUrl, onMessage } = useWebSocket()
const {
  gameStatus,
  plants,
  zombies,
  getStatus
} = useGameState()
const cardCatalog = useMobileCardCatalog()
const navigation = useOverlayNavigation()
const {
  savedCommands,
  savedConfigCount,
  autoApplySavedConfig,
  clearSavedGameConfig
} = useSavedGameConfig()

const selectedTab = ref<OverlayTab>('quick')
const workspaceCardsTab = ref<'slots' | 'place'>('slots')
const compactScroller = ref<HTMLElement | null>(null)
const compactScrollTop = ref(0)
const pending = reactive<Record<string, boolean>>({})
const pendingCmd = reactive<Record<string, string>>({})
const pendingStarted = new Map<string, number>()
const savedApplyBatch = reactive({ active: false, total: 0, completed: 0, failed: 0 })
const feedback = ref('等待连接游戏')
const feedbackTone = ref<'normal' | 'ok' | 'error'>('normal')
const probeOk = ref(false)
const runtimeBuildId = ref('')
const compatProbeConfirmed = ref(false)
const quickActionIds = ref(loadQuickActionIds())
const recentCards = ref(loadRecentCards())
const resourcePresets = ref(loadResourcePresets())
const notificationQuickActionId = ref('sun_500')
const selectedSlot = ref(0)
const slotCardType = ref<CardType>('plant')
const slotCardName = ref('PlantPeaShooter')
const placeCardType = ref<CardType>('plant')
const placeCardName = ref('PlantPeaShooter')
const plantX = ref(3)
const plantY = ref(2)
const zombieLine = ref(3)
const overlaySize = ref<OverlaySize>('normal')
const overlayOpacity = ref(0.92)
const targetUrlDraft = ref(targetUrl.value)
const targetUrlError = ref('')
const isScanningLan = ref(false)
const lanScanMessage = ref('')
const lanScanCount = ref(0)
const lanScanTotal = ref(0)
const autoCollapse = ref(localStorage.getItem('pvzhe.overlay.autoCollapse') === 'true')
const resourceForm = reactive({ sunAdd: 500, sunSet: 9999, coinAdd: 5000, crystalAdd: 10, crystalSet: 100 })
const resourcePresetDraft = reactive<{ command: ResourcePresetCommand; value: number }>({
  command: 'add_sun',
  value: 500
})
const resourcePresetCommands: Array<{ value: ResourcePresetCommand; label: string }> = [
  { value: 'add_sun', label: '增加阳光' },
  { value: 'set_sun', label: '设定阳光' },
  { value: 'add_coin', label: '增加金币' },
  { value: 'add_crystal', label: '增加水晶' },
  { value: 'set_crystal', label: '设定水晶' }
]
const probeStates = reactive<Partial<Record<BattleProbeCommand, ProbeAvailability>>>({})
const slotProbe = reactive<SlotProbeState>({
  checked: false,
  pending: false,
  replaceAvailable: false,
  countAvailable: false,
  reason: '进入战斗后探测卡槽能力'
})
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let appliedSavedThisConnection = false
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()
const battleProbeTimers = new Map<BattleProbeCommand, ReturnType<typeof setTimeout>>()
const battleProbePending = new Set<BattleProbeCommand>()
const battleProbeRefreshQueued = new Set<BattleProbeCommand>()
const notificationQuickPendingActions = new Map<string, string>()
const savedApplyPendingIds = new Set<string>()
let savedApplySequence = 0
const holdingActionId = ref('')
const dirtyRoutes = reactive<Partial<Record<WorkspaceRouteId, boolean>>>({})
const discardAction = ref<WorkspaceAction | null>(null)
let holdActionTimer: ReturnType<typeof setTimeout> | null = null
let slotProbeTimer: ReturnType<typeof setTimeout> | null = null
let slotProbeDebounce: ReturnType<typeof setTimeout> | null = null
let slotProbeInFlight: SlotProbeTarget | null = null
let lanScanController: AbortController | null = null
let notificationQuickActionSequence = 0

const tabs: Array<{ id: OverlayTab; label: string }> = [
  { id: 'quick', label: '常用' },
  { id: 'battle', label: '战斗' },
  { id: 'resource', label: '资源' },
  { id: 'slots', label: '卡槽' },
  { id: 'place', label: '放置' }
]

const toggles: ToggleItem[] = [
  { id: 'no_cooldown', label: '无冷却', key: 'no_cooldown', cmd: 'set_no_cooldown' },
  { id: 'no_cost', label: '免费种植', key: 'no_cost', cmd: 'set_no_cost' },
  { id: 'no_fail', label: '不会失败', key: 'no_fail', cmd: 'set_no_fail', probe: 'no_fail_probe' },
  { id: 'free_place', label: '自由放置', key: 'free_place', cmd: 'set_free_place' },
  { id: 'pause_spawn', label: '暂停刷怪', key: 'pause_spawn', cmd: 'pause_spawn', probe: 'pause_spawn_probe' },
  { id: 'conveyor_full', label: '传送带填满', key: 'conveyor_full', cmd: 'set_conveyor_full', probe: 'conveyor_probe' },
  { id: 'seed_rain_fast', label: '种子雨极速', key: 'seed_rain_fast', cmd: 'set_seed_rain_fast', probe: 'seed_rain_probe' },
  { id: 'cannon_no_cooldown', label: '炮类无冷却', key: 'cannon_no_cooldown', cmd: 'set_cannon_no_cooldown', probe: 'cannon_probe' },
  { id: 'free_seedbank', label: '自由选卡', key: 'free_seedbank', cmd: 'set_free_seedbank', probe: 'free_seedbank_probe' },
  { id: 'fog_vision', label: '浓雾透视', key: 'fog_vision', cmd: 'set_fog_vision' },
  { id: 'vase_preview_overlay', label: '固定内容花瓶预览', key: 'vase_preview_overlay', cmd: 'set_vase_preview_overlay', experimental: true, probe: 'vase_preview_overlay_probe' },
  { id: 'plant_column', label: '竖排种植', key: 'plant_column', cmd: 'set_plant_column' },
  { id: 'no_thunder_flash', label: '屏蔽雷电', key: 'no_thunder_flash', cmd: 'set_no_thunder_flash' }
]

const quickActions = computed(() => resolveQuickActions(quickActionIds.value))
const quickActionCategories = computed(() => Array.from(new Set(mobileQuickActionCatalog.map(action => action.category))))
const notificationQuickActions = computed(() => mobileQuickActionCatalog.filter(action => notificationQuickActionIds.has(action.id)))
const notificationQuickActionOptions = computed<NotificationQuickActionOption[]>(() => [
  ...notificationQuickActions.value.map(action => ({ id: action.id, label: action.label, action })),
  ...resourcePresets.value
    .filter(isNotificationSafeResourcePreset)
    .map(preset => ({
      id: resourcePresetNotificationId(preset),
      label: resourcePresetLabel(preset),
      preset
    }))
])
const slotCards = computed(() => slotCardType.value === 'plant' ? plants.value : zombies.value)
const placeCards = computed(() => placeCardType.value === 'plant' ? plants.value : zombies.value)
const slotPanelPending = computed(() => ({
  replace: Boolean(pending.set_slot),
  cost: hasPendingPrefix('slot_cost_'),
  cooldown: hasPendingPrefix('slot_cooldown_'),
  bulkCost: hasPendingPrefix('bulk_cost_'),
  bulkCooldown: hasPendingPrefix('bulk_cooldown_'),
  count: hasPendingPrefix('slot_count_')
}))
const slotCapabilities = computed(() => ({ ...slotProbe }))
const placementPending = computed(() => (
  hasPendingPrefix('place_plant_')
  || hasPendingPrefix('bulk_place_plant_')
  || hasPendingPrefix('place_zombie_')
  || hasPendingPrefix('bulk_place_zombie_')
))
const connectionLabel = computed(() => {
  if (isConnected.value && probeOk.value) return gameStatus.in_battle ? 'Mod 已生效 · 战斗中' : 'Mod 已生效 · 非战斗'
  if (isConnected.value && compatProbeConfirmed.value && !runtimeBuildId.value) return 'WS 已连接 · Mod 版本未知'
  if (isConnected.value) return 'WS 已连接 · 探测中'
  if (status.value === 'connecting') return '连接中…'
  return '未连接'
})
const workspaceRouteId = navigation.currentRouteId
const workspaceBreadcrumbs = navigation.breadcrumbs
const windowMode = navigation.mode
const hasUnsavedWorkspaceChanges = computed(() => Object.values(dirtyRoutes).some(Boolean))
const dirtyWorkspaceCount = computed(() => Object.values(dirtyRoutes).filter(Boolean).length)
const slotPanelActive = computed(() => windowMode.value === 'compact'
  ? selectedTab.value === 'slots'
  : workspaceRouteId.value === 'cards' && workspaceCardsTab.value === 'slots')

const cleanup = onMessage(data => {
  const msg = data as Record<string, unknown>
  if (msg.event === 'connected' && isRecord(msg.data)) {
    runtimeBuildId.value = String(msg.data.mod_build_id ?? '').trim()
    if (compatProbeConfirmed.value) updateRuntimeProbeState()
    return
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
    compatProbeConfirmed.value = msg.status === 'ok'
    if (msg.status === 'ok') updateRuntimeProbeState()
    else {
      probeOk.value = false
      feedback.value = String(msg.message || 'Mod 探测失败')
      feedbackTone.value = 'error'
    }
    return
  }


  if (typeof msg.cmd !== 'string' || (msg.status !== 'ok' && msg.status !== 'error')) return
  const matchedId = Object.keys(pendingCmd)
    .filter(id => pending[id] && pendingCmd[id] === msg.cmd)
    .sort((left, right) => (pendingStarted.get(left) ?? 0) - (pendingStarted.get(right) ?? 0))[0]
  const matchedPending = Boolean(matchedId)
  const notificationQuickActionLabel = matchedId
    ? notificationQuickPendingActions.get(matchedId)
    : undefined
  if (matchedId) {
    pending[matchedId] = false
    delete pendingCmd[matchedId]
    pendingStarted.delete(matchedId)
    clearPendingTimer(matchedId)
  }

  if (msg.cmd === 'get_status' || msg.cmd === 'query_plants' || msg.cmd === 'query_zombies') return
  feedback.value = msg.status === 'ok'
    ? String(msg.message || `${msg.cmd} 已生效`)
    : String(msg.message || `${msg.cmd} 执行失败`)
  feedbackTone.value = msg.status === 'ok' ? 'ok' : 'error'
  if (notificationQuickActionLabel && matchedId) {
    notificationQuickPendingActions.delete(matchedId)
    reportNotificationQuickAction(`${notificationQuickActionLabel}：${msg.status === 'ok' ? '已生效' : '执行失败'}`)
  }
  if (matchedId?.startsWith('saved_apply_')) settleSavedApplyCommand(matchedId, msg.status === 'ok')
  if (msg.status === 'ok' && ['set_slot', 'set_packet_cost', 'set_packet_cooldown', 'set_slot_count'].includes(msg.cmd)) {
    setTimeout(() => getStatus(), 120)
  }
  if (msg.status === 'ok' && matchedPending && matchedId && !matchedId.startsWith('bulk_') && !matchedId.startsWith('saved_apply_') && !matchedId.startsWith('notification_quick_') && autoCollapse.value && windowMode.value === 'compact') {
    setTimeout(() => window.OverlayWsCheat?.collapse(), 350)
  }
})

watch(isConnected, connected => {
  clearReconnectTimer()
  if (connected) {
    probeOk.value = false
    compatProbeConfirmed.value = false
    runtimeBuildId.value = ''
    feedback.value = '连接成功，正在确认 Mod'
    feedbackTone.value = 'normal'
    sendJSON({ cmd: 'compat_probe' })
    getStatus()
    resetBattleProbes('正在探测当前流程')
    runBattleProbes()
    if (!appliedSavedThisConnection && autoApplySavedConfig.value && savedConfigCount.value > 0) {
      appliedSavedThisConnection = true
      setTimeout(() => applySavedConfigCommands(true), 350)
    }
  } else {
    clearAllPending()
    abortSavedApplyBatch()
    resetBattleProbes('连接游戏后探测')
    resetSlotProbe('连接已断开')
    appliedSavedThisConnection = false
    probeOk.value = false
    compatProbeConfirmed.value = false
    runtimeBuildId.value = ''
    feedback.value = '连接已断开，等待重连'
    feedbackTone.value = 'normal'
  }
})

function updateRuntimeProbeState() {
  probeOk.value = compatProbeConfirmed.value && runtimeBuildId.value.length > 0
  feedback.value = probeOk.value
    ? `Mod 运行态已确认 · ${runtimeBuildId.value}`
    : 'compat_probe 已回包，但连接事件缺少 mod_build_id'
  feedbackTone.value = probeOk.value ? 'ok' : 'error'
}

watch(status, value => {
  if (value === 'failed') scheduleReconnect()
})

watch(selectedTab, () => {
  quickActionIds.value = loadQuickActionIds()
  recentCards.value = loadRecentCards()
  if (selectedTab.value === 'battle') runBattleProbes()
  if (selectedTab.value === 'slots') scheduleSlotProbe()
})

watch(workspaceRouteId, route => {
  if (route === 'battle') runBattleProbes()
  if (route === 'cards') scheduleSlotProbe()
})

watch(workspaceCardsTab, tab => {
  if (tab === 'slots') scheduleSlotProbe()
})

watch([slotPanelActive, isConnected, () => gameStatus.slots.length, selectedSlot, slotCardName], ([active]) => {
  if (active) scheduleSlotProbe()
  else resetSlotProbe('打开卡槽页后探测卡槽能力')
})

watch(() => gameStatus.in_battle, () => runBattleProbes(true))

watch(autoCollapse, value => {
  localStorage.setItem('pvzhe.overlay.autoCollapse', String(value))
})

watch(windowMode, async (mode, previousMode) => {
  if (previousMode === 'compact' && mode === 'workspace') {
    compactScrollTop.value = compactScroller.value?.scrollTop ?? 0
  }
  if (mode === 'compact') {
    await nextTick()
    if (compactScroller.value) compactScroller.value.scrollTop = compactScrollTop.value
  }
})

watch(slotCardType, () => {
  if (!slotCards.value.some(card => card.name === slotCardName.value)) {
    slotCardName.value = slotCards.value[0]?.name || ''
  }
})

watch(placeCardType, () => {
  if (!placeCards.value.some(card => card.name === placeCardName.value)) {
    placeCardName.value = placeCards.value[0]?.name || ''
  }
})

watch([plants, zombies], () => {
  if (!slotCards.value.some(card => card.name === slotCardName.value)) {
    slotCardName.value = slotCards.value[0]?.name || ''
  }
  if (!placeCards.value.some(card => card.name === placeCardName.value)) {
    placeCardName.value = placeCards.value[0]?.name || ''
  }
})

onMounted(() => {
  loadNativeSettings()
  loadNativeNotificationQuickAction()
  const nativeState = readNativeWindowState()
  if (nativeState) navigation.syncWindowState(nativeState)
  window.addEventListener('storage', onSharedStorageChanged)
  window.addEventListener('wscheat:window-mode', onWindowModeChanged)
  window.addEventListener('wscheat:notification-action-pending', onNotificationQuickActionPending)
  window.__wscheatRequestCompact = onNativeCompactRequest
  window.__wscheatRequestClose = onNativeCloseRequest
  document.addEventListener('focusin', onDocumentFocusIn)
  document.addEventListener('focusout', onDocumentFocusOut)
  consumeNotificationQuickActions()
  connect()
})

onUnmounted(() => {
  lanScanController?.abort()
  lanScanController = null
  cleanup()
  clearReconnectTimer()
  clearAllPending()
  abortSavedApplyBatch()
  clearBattleProbeTimers()
  clearSlotProbeTimers()
  cancelHeldAction()
  window.removeEventListener('storage', onSharedStorageChanged)
  window.removeEventListener('wscheat:window-mode', onWindowModeChanged)
  window.removeEventListener('wscheat:notification-action-pending', onNotificationQuickActionPending)
  delete window.__wscheatRequestCompact
  delete window.__wscheatRequestClose
  document.removeEventListener('focusin', onDocumentFocusIn)
  document.removeEventListener('focusout', onDocumentFocusOut)
})

function run(id: string, payload: Record<string, unknown>) {
  if (!isConnected.value) {
    feedback.value = '游戏未连接，正在重连'
    feedbackTone.value = 'error'
    connect()
    return false
  }
  if (pending[id] || !sendJSON(payload)) return false
  pending[id] = true
  pendingCmd[id] = String(payload.cmd || '')
  pendingStarted.set(id, Date.now())
  clearPendingTimer(id)
  pendingTimers.set(id, setTimeout(() => {
    if (!pending[id]) return
    pending[id] = false
    delete pendingCmd[id]
    pendingStarted.delete(id)
    pendingTimers.delete(id)
    feedback.value = '指令等待超时，可重试'
    feedbackTone.value = 'error'
    const notificationLabel = notificationQuickPendingActions.get(id)
    if (notificationLabel) {
      notificationQuickPendingActions.delete(id)
      reportNotificationQuickAction(`${notificationLabel}：等待回包超时`)
    }
    if (id.startsWith('saved_apply_')) settleSavedApplyCommand(id, false)
  }, 8000))
  feedback.value = '已发送，等待游戏回包'
  feedbackTone.value = 'normal'
  try { navigator.vibrate?.(18) } catch { /* ignore */ }
  return true
}

function applyOverlayTarget(): boolean {
  const ok = setTargetUrl(targetUrlDraft.value)
  if (!ok) {
    targetUrlError.value = '地址格式无效，仅支持 ws:// 或 wss://'
    return false
  }
  targetUrlDraft.value = targetUrl.value
  targetUrlError.value = ''
  return true
}

function connectOverlayTarget() {
  if (!applyOverlayTarget()) return
  if (isConnected.value || status.value === 'connecting') disconnect()
  connect()
}

function connectLocalOverlayTarget() {
  targetUrlDraft.value = 'ws://127.0.0.1:19826'
  connectOverlayTarget()
}

async function scanOverlayLanAndConnect() {
  if (isScanningLan.value || status.value === 'connecting' || isConnected.value) return

  const controller = new AbortController()
  lanScanController?.abort()
  lanScanController = controller
  isScanningLan.value = true
  lanScanMessage.value = '正在获取局域网网段…'
  lanScanCount.value = 0
  lanScanTotal.value = 0

  try {
    const raw = window.OverlayWsCheat?.getLanScanTargets()
    if (!raw) throw new Error('悬浮窗原生扫描接口不可用')
    const targets = normalizeLanScanTargets(JSON.parse(raw))
    const hosts = listLanScanHosts(targets)
    lanScanTotal.value = hosts.length
    if (hosts.length === 0) {
      lanScanMessage.value = '未发现可扫描的局域网 IPv4 网段'
      return
    }

    const networkText = targets.networks
      .map(network => isRecord(network) ? `${String(network.address || '')}/${String(network.scanPrefix || '')}` : '')
      .filter(Boolean)
      .join(', ')
    lanScanMessage.value = `正在扫描 ${networkText || '局域网'} 的 19826 端口…`
    const found = await discoverLanWsEndpoint(targets, {
      signal: controller.signal,
      onProgress: progress => {
        lanScanCount.value = progress.scanned
      }
    })
    if (controller.signal.aborted) return
    if (!found) {
      lanScanMessage.value = `扫描完成，未发现 WsCheat 服务（${lanScanCount.value}/${lanScanTotal.value}）`
      return
    }

    targetUrlDraft.value = `ws://${found}:19826/`
    if (applyOverlayTarget()) {
      lanScanMessage.value = `已发现 WsCheat: ${targetUrl.value}，正在连接…`
      connect()
    }
  } catch (err) {
    if (!controller.signal.aborted) lanScanMessage.value = `扫描失败: ${messageOf(err)}`
  } finally {
    if (lanScanController === controller) {
      lanScanController = null
      isScanningLan.value = false
    }
  }
}

function cancelOverlayLanScan() {
  if (!isScanningLan.value) return
  lanScanController?.abort()
  lanScanController = null
  isScanningLan.value = false
  lanScanMessage.value = '已取消局域网扫描'
}

function applySavedConfigCommands(automatic = false) {
  if (savedApplyBatch.active || !isConnected.value) return
  const commands = savedCommands.value.filter(entry => isRecord(entry.command) && typeof entry.command.cmd === 'string')
  if (commands.length === 0) {
    feedback.value = '没有可应用的保存配置'
    feedbackTone.value = 'error'
    return
  }

  savedApplyBatch.active = true
  savedApplyBatch.total = commands.length
  savedApplyBatch.completed = 0
  savedApplyBatch.failed = 0
  const batchId = ++savedApplySequence
  commands.forEach((entry, index) => {
    const id = `saved_apply_${batchId}_${index}`
    savedApplyPendingIds.add(id)
    if (!run(id, { ...entry.command })) settleSavedApplyCommand(id, false)
  })
  if (savedApplyBatch.active) {
    feedback.value = `${automatic ? '自动应用' : '应用保存配置'}：等待 0/${savedApplyBatch.total}`
    feedbackTone.value = 'normal'
  }
}

function settleSavedApplyCommand(id: string, ok: boolean) {
  if (!savedApplyPendingIds.delete(id)) return
  savedApplyBatch.completed += 1
  if (!ok) savedApplyBatch.failed += 1
  if (savedApplyBatch.completed < savedApplyBatch.total) {
    feedback.value = `应用保存配置：已回包 ${savedApplyBatch.completed}/${savedApplyBatch.total}`
    feedbackTone.value = savedApplyBatch.failed > 0 ? 'error' : 'normal'
    return
  }

  const failed = savedApplyBatch.failed
  const succeeded = savedApplyBatch.total - failed
  savedApplyBatch.active = false
  feedback.value = failed === 0
    ? `保存配置已全部应用（${succeeded} 条）`
    : `保存配置应用完成：成功 ${succeeded}，失败或超时 ${failed}`
  feedbackTone.value = failed === 0 ? 'ok' : 'error'
}

function abortSavedApplyBatch() {
  savedApplyPendingIds.clear()
  savedApplyBatch.active = false
  savedApplyBatch.total = 0
  savedApplyBatch.completed = 0
  savedApplyBatch.failed = 0
}

function toggle(item: ToggleItem) {
  if (toggleUnavailable(item)) return
  const enabled = !Boolean(gameStatus[item.key])
  if (item.id === 'vase_preview_overlay') rememberVasePreviewOverlayPreference(enabled)
  run(item.id, { cmd: item.cmd, enabled })
}

function runQuick(action: MobileQuickActionDefinition) {
  if (quickActionUnavailable(action)) return
  const payload = buildQuickActionCommand(action, gameStatus)
  if (payload.cmd === 'set_vase_preview_overlay') rememberVasePreviewOverlayPreference(Boolean(payload.enabled))
  run(action.id, payload)
}

function runQuickClick(action: MobileQuickActionDefinition) {
  if (action.tone !== 'danger') runQuick(action)
}

function beginQuickHold(action: MobileQuickActionDefinition) {
  if (action.tone !== 'danger' || quickActionUnavailable(action)) return
  beginHeldAction(action.id, () => runQuick(action))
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
  // A response received after disconnect, timeout, or a context reset belongs
  // to an obsolete request and must not unlock the current controls.
  if (!battleProbePending.has(probe)) return
  clearBattleProbeTimer(probe)
  battleProbePending.delete(probe)
  if (battleProbeRefreshQueued.delete(probe)) {
    startBattleProbe(probe)
    return
  }
  probeStates[probe] = resolveProbeAvailability(probe, msg)
}

function toggleUnavailable(item: ToggleItem) {
  if (!item.probe) return false
  // A stale/unsupported feature must still be switchable off so a context
  // change cannot strand an already-enabled override.
  if (Boolean(gameStatus[item.key])) return false
  const probe = probeStates[item.probe]
  return probe?.checked !== true || probe.available === false
}

function toggleStateText(item: ToggleItem) {
  if (pending[item.id]) return '等待回包'
  const probe = item.probe ? probeStates[item.probe] : undefined
  if (item.probe && probe?.checked !== true) return probe?.reason || '正在探测当前流程'
  if (probe?.checked && !probe.available) return probe.reason
  return Boolean(gameStatus[item.key]) ? 'ON' : 'OFF'
}

function quickActionUnavailable(action: MobileQuickActionDefinition) {
  const toggleItem = toggles.find(item => item.id === action.id)
  if (toggleItem) return toggleUnavailable(toggleItem)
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
    if (!instantWinUnavailable()) run('instant_win', { cmd: 'instant_win' })
  })
}

function battleProbeCommands(): BattleProbeCommand[] {
  const commands = toggles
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

function quickActionsInCategory(category: MobileQuickActionDefinition['category']) {
  return mobileQuickActionCatalog.filter(action => action.category === category)
}

function toggleQuickActionSetting(id: string) {
  const selected = quickActionIds.value.includes(id)
  const next = selected ? quickActionIds.value.filter(item => item !== id) : [...quickActionIds.value, id]
  quickActionIds.value = saveQuickActionIds(next)
}

function moveQuickAction(id: string, direction: -1 | 1) {
  const next = [...quickActionIds.value]
  const currentIndex = next.indexOf(id)
  const targetIndex = currentIndex + direction
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= next.length) return
  ;[next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]]
  quickActionIds.value = saveQuickActionIds(next)
}

function addResourcePreset() {
  const next = appendResourcePreset(
    resourcePresets.value,
    resourcePresetDraft.command,
    Number(resourcePresetDraft.value)
  )
  if (next === resourcePresets.value) {
    feedback.value = '资源预设数值无效：请使用符合游戏范围的整数'
    feedbackTone.value = 'error'
    return
  }
  const created = next[next.length - 1]
  resourcePresets.value = next
  feedback.value = created
    ? `已保存资源预设：${resourcePresetLabel(created)}`
    : '资源预设已更新'
  feedbackTone.value = 'ok'
}

function deleteResourcePreset(id: string) {
  const existing = resourcePresets.value.find(preset => preset.id === id)
  resourcePresets.value = removeResourcePreset(resourcePresets.value, id)
  if (!existing) return
  if (notificationQuickActionId.value === resourcePresetNotificationId(existing)) {
    setNotificationQuickAction('sun_500')
  }
  feedback.value = `已移除资源预设：${resourcePresetLabel(existing)}`
  feedbackTone.value = 'normal'
}

function runResourcePreset(id: string) {
  const preset = resourcePresets.value.find(item => item.id === id)
  if (!preset) return
  run(`resource_preset_${preset.id}`, { cmd: preset.command, value: preset.value })
}

function onSharedStorageChanged(event: StorageEvent) {
  if (event.key === QUICK_ACTIONS_STORAGE_KEY) quickActionIds.value = loadQuickActionIds()
  if (event.key === RECENT_CARDS_STORAGE_KEY) recentCards.value = loadRecentCards()
  if (event.key === RESOURCE_PRESETS_STORAGE_KEY) {
    resourcePresets.value = loadResourcePresets()
    ensureNotificationQuickActionIsAvailable()
  }
  if (event.key === 'pvzhe.wsUrl' && status.value !== 'connecting' && !isConnected.value && event.newValue) {
    setTargetUrl(event.newValue)
    targetUrlDraft.value = targetUrl.value
  }
  cardCatalog.handleStorageEvent(event)
}

function onWindowModeChanged(event: CustomEvent<OverlayWindowState>) {
  const previousMode = windowMode.value
  if (event.detail.mode === 'compact' && previousMode === 'workspace' && hasUnsavedWorkspaceChanges.value) {
    navigation.requestMode('workspace')
    requestWorkspaceAction({ type: 'compact' })
    return
  }
  navigation.syncWindowState(event.detail)
  if (event.detail.mode === 'workspace' && previousMode === 'compact' && workspaceRouteId.value === 'home') {
    const route = relatedWorkspaceRoute()
    if (route !== 'home') navigation.openRoute(route)
  }
}

function onDocumentFocusIn(event: FocusEvent) {
  if (isTextInput(event.target)) setOverlayInputFocus(true)
}

function onDocumentFocusOut() {
  setTimeout(() => {
    if (!isTextInput(document.activeElement)) setOverlayInputFocus(false)
  }, 0)
}

function refreshBattleState() {
  if (!isConnected.value) {
    feedback.value = status.value === 'connecting' ? '正在连接游戏' : '游戏未连接，正在连接'
    feedbackTone.value = 'normal'
    if (status.value !== 'connecting') connect()
    return
  }
  feedback.value = '正在刷新战斗状态与可用能力'
  feedbackTone.value = 'normal'
  getStatus()
  runBattleProbes(true)
}

function reconnect() {
  if (status.value === 'connecting') {
    clearReconnectTimer()
    disconnect()
    clearAllPending()
    abortSavedApplyBatch()
    probeOk.value = false
    compatProbeConfirmed.value = false
    runtimeBuildId.value = ''
    feedback.value = '已取消连接'
    feedbackTone.value = 'normal'
    return
  }
  if (isConnected.value) {
    sendJSON({ cmd: 'compat_probe' })
    refreshBattleState()
  } else {
    connect()
  }
}

function scheduleReconnect() {
  clearReconnectTimer()
  reconnectTimer = setTimeout(() => connect(), 5000)
}

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

function clearPendingTimer(id: string) {
  const timer = pendingTimers.get(id)
  if (timer) clearTimeout(timer)
  pendingTimers.delete(id)
  if (!pending[id]) pendingStarted.delete(id)
}

function clearAllPending() {
  for (const timer of pendingTimers.values()) clearTimeout(timer)
  pendingTimers.clear()
  for (const id of Object.keys(pending)) pending[id] = false
  for (const id of Object.keys(pendingCmd)) delete pendingCmd[id]
  pendingStarted.clear()
  if (notificationQuickPendingActions.size > 0) {
    notificationQuickPendingActions.clear()
    reportNotificationQuickAction('游戏连接已断开')
  }
}

function hasPendingPrefix(prefix: string) {
  return Object.keys(pending).some(id => pending[id] && id.startsWith(prefix))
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
  if (!slotPanelActive.value || !isConnected.value || gameStatus.slots.length === 0 || !slotCardName.value) return null
  return { slot: selectedSlot.value, name: slotCardName.value }
}

function sameSlotProbeTarget(left: SlotProbeTarget, right: SlotProbeTarget) {
  return left.slot === right.slot && left.name === right.name
}

function startSlotProbe(target: SlotProbeTarget) {
  slotProbeInFlight = target
  slotProbe.pending = true
  slotProbe.checked = false
  slotProbe.replaceAvailable = false
  slotProbe.countAvailable = false
  slotProbe.reason = '正在探测卡槽能力'
  if (slotProbeTimer) clearTimeout(slotProbeTimer)
  slotProbeTimer = setTimeout(() => {
    slotProbeTimer = null
    slotProbeInFlight = null
    slotProbe.pending = false
    slotProbe.checked = true
    slotProbe.replaceAvailable = false
    slotProbe.countAvailable = false
    slotProbe.reason = '卡槽能力探测超时，可切换槽位重试'
  }, 8000)
  if (!sendJSON({ cmd: 'slot_mutation_probe', slot: target.slot, name: target.name })) {
    if (slotProbeTimer) clearTimeout(slotProbeTimer)
    slotProbeTimer = null
    slotProbeInFlight = null
    slotProbe.pending = false
    slotProbe.reason = '卡槽能力探针发送失败，可刷新重试'
    return
  }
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
}

function loadNativeSettings() {
  try {
    const raw = window.OverlayWsCheat?.getSettings()
    if (!raw) return
    const settings = JSON.parse(raw) as { size?: string; opacity?: number }
    if (settings.size === 'compact' || settings.size === 'normal' || settings.size === 'large') {
      overlaySize.value = settings.size
    }
    if (typeof settings.opacity === 'number') {
      overlayOpacity.value = Math.max(0.55, Math.min(1, settings.opacity))
    }
  } catch {
    // Keep defaults when native settings are unavailable.
  }
}

function loadNativeNotificationQuickAction() {
  try {
    const raw = window.OverlayWsCheat?.getNotificationQuickAction()
    if (!raw) return
    const settings = JSON.parse(raw) as { id?: string }
    if (typeof settings.id === 'string' && notificationQuickActionOptions.value.some(action => action.id === settings.id)) {
      notificationQuickActionId.value = settings.id
    } else if (typeof settings.id === 'string' && resourcePresetIdFromNotificationId(settings.id)) {
      setNotificationQuickAction('sun_500')
    }
  } catch {
    // Keep the default when the native settings are unavailable.
  }
}

function setNotificationQuickAction(actionId: string) {
  const action = notificationQuickActionOptions.value.find(item => item.id === actionId)
  if (!action) return
  notificationQuickActionId.value = actionId
  window.OverlayWsCheat?.updateNotificationQuickAction(action.id, action.label)
}

function ensureNotificationQuickActionIsAvailable() {
  if (notificationQuickActionOptions.value.some(action => action.id === notificationQuickActionId.value)) return
  setNotificationQuickAction('sun_500')
}

function onNotificationQuickActionPending() {
  consumeNotificationQuickActions()
}

function consumeNotificationQuickActions() {
  try {
    const raw = window.OverlayWsCheat?.takeNotificationQuickActions()
    if (!raw) return
    const actionIds = JSON.parse(raw) as unknown
    if (!Array.isArray(actionIds)) return
    for (const actionId of actionIds) {
      if (typeof actionId === 'string') runNotificationQuickAction(actionId)
    }
  } catch {
    // The overlay remains usable even when the native queue is unavailable.
  }
}

function runNotificationQuickAction(actionId: string) {
  const action = notificationQuickActions.value.find(item => item.id === actionId)
  const presetId = resourcePresetIdFromNotificationId(actionId)
  const preset = presetId ? resourcePresets.value.find(item => item.id === presetId) : undefined
  if (!action && (!preset || !isNotificationSafeResourcePreset(preset))) {
    reportNotificationQuickAction('通知快捷操作不可用')
    return
  }
  if (action && quickActionUnavailable(action)) {
    reportNotificationQuickAction(`${action.label}：当前流程不适用`)
    return
  }
  const id = `notification_quick_${++notificationQuickActionSequence}`
  const label = action ? action.label : resourcePresetLabel(preset!)
  const payload = action
    ? buildQuickActionCommand(action, gameStatus)
    : { cmd: preset!.command, value: preset!.value }
  if (!run(id, payload)) {
    reportNotificationQuickAction(`${label}：游戏未连接`)
    return
  }
  notificationQuickPendingActions.set(id, label)
  reportNotificationQuickAction(`${label}：已发送，等待回包`)
}

function reportNotificationQuickAction(text: string) {
  window.OverlayWsCheat?.reportNotificationQuickAction(text)
}

function applyOverlayDisplaySettings() {
  window.OverlayWsCheat?.updateSettings(overlaySize.value, overlayOpacity.value)
}

function setOverlaySize(size: OverlaySize) {
  overlaySize.value = size
  applyOverlayDisplaySettings()
}

function collapseOverlay() {
  window.OverlayWsCheat?.collapse()
}

function setOverlayInputFocus(enabled: boolean) {
  window.OverlayWsCheat?.setInputFocus(enabled)
}

function openWorkspace(route: typeof workspaceRouteId.value = 'home') {
  if (route === 'home') navigation.goHome()
  else navigation.openRoute(route)
  navigation.requestMode('workspace')
}

function openRelatedWorkspace() {
  const route = relatedWorkspaceRoute()
  if (route === 'cards') workspaceCardsTab.value = selectedTab.value === 'place' ? 'place' : 'slots'
  openWorkspace(route)
}

function relatedWorkspaceRoute(): WorkspaceRouteId {
  if (selectedTab.value === 'battle') return 'battle'
  if (selectedTab.value === 'resource') return 'resources'
  if (selectedTab.value === 'slots' || selectedTab.value === 'place') return 'cards'
  return 'home'
}

function setRouteDirty(route: WorkspaceRouteId, dirty: boolean) {
  dirtyRoutes[route] = dirty
}

function requestWorkspaceRoute(route: WorkspaceRouteId) {
  if (route === workspaceRouteId.value) return
  requestWorkspaceAction({ type: 'route', route })
}

function requestWorkspaceAction(action: WorkspaceAction) {
  if (hasUnsavedWorkspaceChanges.value) {
    discardAction.value = action
    return
  }
  executeWorkspaceAction(action)
}

function executeWorkspaceAction(action: WorkspaceAction) {
  if (action.type === 'route') navigation.openRoute(action.route)
  else if (action.type === 'back') navigation.goBack()
  else if (action.type === 'home') navigation.goHome()
  else if (action.type === 'compact') navigation.requestMode('compact')
  else closeOverlayNow()
}

function confirmDiscardChanges() {
  const action = discardAction.value
  discardAction.value = null
  for (const route of Object.keys(dirtyRoutes) as WorkspaceRouteId[]) dirtyRoutes[route] = false
  if (action) executeWorkspaceAction(action)
}

function cancelDiscardChanges() {
  discardAction.value = null
}

function onNativeCompactRequest() {
  requestWorkspaceAction({ type: 'compact' })
  return true
}

function onNativeCloseRequest() {
  requestWorkspaceAction({ type: 'close' })
  return true
}

function requestCloseOverlay() {
  requestWorkspaceAction({ type: 'close' })
}

function closeOverlayNow() {
  window.OverlayWsCheat?.close()
}


function selectSlot(slot: SlotInfo) {
  selectedSlot.value = slot.slot
  slotCardName.value = slot.name
  slotCardType.value = slot.name.toLowerCase().startsWith('zombie') ? 'zombie' : 'plant'
}

function replaceSlot() {
  if (!slotCardName.value) return
  if (run('set_slot', { cmd: 'set_slot', slot: selectedSlot.value, name: slotCardName.value })) {
    rememberCard(slotCardName.value, slotCardType.value)
  }
}

function setSlotCost(cost: number) {
  const safeCost = Math.trunc(cost)
  run(`slot_cost_${selectedSlot.value}_${safeCost}`, { cmd: 'set_packet_cost', slot: selectedSlot.value, cost: safeCost })
}

function setSlotCooldown(cooldown: number) {
  run(`slot_cooldown_${selectedSlot.value}_${cooldown}`, { cmd: 'set_packet_cooldown', slot: selectedSlot.value, cooldown })
}

function setAllSlotCosts(cost: number) {
  for (const slot of gameStatus.slots) {
    run(`bulk_cost_${slot.slot}`, { cmd: 'set_packet_cost', slot: slot.slot, cost })
  }
}

function setAllSlotCooldowns(cooldown: number) {
  for (const slot of gameStatus.slots) {
    run(`bulk_cooldown_${slot.slot}`, { cmd: 'set_packet_cooldown', slot: slot.slot, cooldown })
  }
}

function setSlotCount(count: number) {
  const safeCount = Math.trunc(count)
  if (gameStatus.slots.length === 0 || safeCount <= gameStatus.slots.length || safeCount > 16) {
    feedback.value = '仅支持扩展现有卡槽'
    feedbackTone.value = 'error'
    return
  }
  run(`slot_count_${safeCount}`, { cmd: 'set_slot_count', count: safeCount })
}

function placeSelected(options: { cells?: Array<{ x: number; y: number }>; lines?: number[]; xOffset?: number } = {}) {
  if (!placeCardName.value) return
  if (placeCardType.value === 'plant') {
    const cells = (options.cells?.length ? options.cells : [{ x: plantX.value, y: plantY.value }]).map(cell => ({
      x: clampPlacementCoordinate(cell.x, 1, 16),
      y: clampPlacementCoordinate(cell.y, 1, 9)
    }))
    const batch = cells.length > 1
    let sent = false
    for (const cell of cells) {
      sent = run(`${batch ? 'bulk_' : ''}place_plant_${cell.x}_${cell.y}`, {
        cmd: 'place_plant', name: placeCardName.value, x: cell.x, y: cell.y
      }) || sent
    }
    if (sent) rememberCard(placeCardName.value, 'plant')
  } else {
    const lines = (options.lines?.length ? options.lines : [zombieLine.value])
      .map(line => clampPlacementCoordinate(line, 1, 9))
    const batch = lines.length > 1
    let sent = false
    for (const line of lines) {
      sent = run(`${batch ? 'bulk_' : ''}place_zombie_${line}`, {
        cmd: 'place_zombie', name: placeCardName.value, line, x_offset: options.xOffset ?? 0
      }) || sent
    }
    if (sent) rememberCard(placeCardName.value, 'zombie')
  }
}

function rememberCard(name: string, type: RecentCard['type']) {
  const source = type === 'plant' ? plants.value : zombies.value
  const card = source.find(item => item.name === name)
  recentCards.value = rememberRecentCard({ name, type, display: card?.display || name })
}

function selectRecentCard(card: RecentCard, target: 'slot' | 'place') {
  if (target === 'slot') {
    slotCardType.value = card.type
    slotCardName.value = card.name
  } else {
    placeCardType.value = card.type
    placeCardName.value = card.name
  }
}

function quickActionClass(action: MobileQuickActionDefinition) {
  if (action.statusKey && Boolean(gameStatus[action.statusKey])) return 'enabled'
  if (action.tone === 'danger') return 'danger'
  if (action.tone === 'good') return 'good'
  if (action.tone === 'warn') return 'warn'
  return ''
}

function quickActionState(action: MobileQuickActionDefinition) {
  if (holdingActionId.value === action.id) return '继续按住'
  const toggleItem = toggles.find(item => item.id === action.id)
  if (toggleItem && toggleUnavailable(toggleItem)) return toggleStateText(toggleItem)
  if (action.id === 'instant_win') return instantWinStateText()
  if (pending[action.id]) return '等待回包'
  if (action.statusKey) return `${action.experimental ? 'Experimental · ' : ''}${Boolean(gameStatus[action.statusKey]) ? 'ON' : 'OFF'}`
  return action.category
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function messageOf(value: unknown): string {
  return value instanceof Error ? value.message : String(value)
}

function isTextInput(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(target.type)
  }
  return target instanceof HTMLTextAreaElement
    || (target instanceof HTMLElement && target.isContentEditable)
}
</script>

<template>
  <OverlayWorkspaceShell
    v-if="windowMode === 'workspace'"
    :route-id="workspaceRouteId"
    :breadcrumbs="workspaceBreadcrumbs"
    :dirty-count="dirtyWorkspaceCount"
    :connected="isConnected && probeOk"
    :connecting="status === 'connecting'"
    :probing="status === 'connecting' || (isConnected && !probeOk)"
    :connection-label="connectionLabel"
    :sun="gameStatus.sun"
    :coins="gameStatus.coins"
    :feedback="feedback"
    :feedback-tone="feedbackTone"
    @back="requestWorkspaceAction({ type: 'back' })"
    @home="requestWorkspaceAction({ type: 'home' })"
    @compact="requestWorkspaceAction({ type: 'compact' })"
    @reconnect="reconnect"
  >
    <OverlayWorkspaceHome
      v-if="workspaceRouteId === 'home'"
      :routes="WORKSPACE_ROUTES"
      @open="requestWorkspaceRoute"
    />

    <div v-else-if="workspaceRouteId === 'resources'" class="workspace-page">
      <div class="workspace-stat-grid">
        <div><span>阳光</span><b class="text-yellow-200">{{ gameStatus.sun }}</b></div>
        <div><span>金币</span><b class="text-amber-200">{{ gameStatus.coins }}</b></div>
        <div><span>水晶</span><b class="text-cyan-200">{{ gameStatus.crystal }}</b></div>
      </div>
      <section class="workspace-band">
        <h2>阳光</h2>
        <div class="workspace-command-row">
          <input v-model.number="resourceForm.sunAdd" type="number" inputmode="numeric" class="workspace-input" />
          <button class="overlay-action blue" :disabled="!isConnected || pending.workspace_add_sun" @click="run('workspace_add_sun', { cmd: 'add_sun', value: resourceForm.sunAdd })">{{ pending.workspace_add_sun ? '等待回包' : '增加' }}</button>
          <input v-model.number="resourceForm.sunSet" type="number" inputmode="numeric" class="workspace-input" />
          <button class="overlay-action blue" :disabled="!isConnected || pending.workspace_set_sun" @click="run('workspace_set_sun', { cmd: 'set_sun', value: resourceForm.sunSet })">{{ pending.workspace_set_sun ? '等待回包' : '设定' }}</button>
        </div>
      </section>
      <section class="workspace-band">
        <h2>金币与水晶</h2>
        <div class="workspace-command-row">
          <input v-model.number="resourceForm.coinAdd" type="number" inputmode="numeric" class="workspace-input" />
          <button class="overlay-action green" :disabled="!isConnected || pending.workspace_add_coin" @click="run('workspace_add_coin', { cmd: 'add_coin', value: resourceForm.coinAdd })">{{ pending.workspace_add_coin ? '等待回包' : '增加金币' }}</button>
          <input v-model.number="resourceForm.crystalAdd" type="number" inputmode="numeric" class="workspace-input" />
          <button class="overlay-action green" :disabled="!isConnected || pending.workspace_add_crystal" @click="run('workspace_add_crystal', { cmd: 'add_crystal', value: resourceForm.crystalAdd })">{{ pending.workspace_add_crystal ? '等待回包' : '增加水晶' }}</button>
          <input v-model.number="resourceForm.crystalSet" type="number" inputmode="numeric" class="workspace-input" />
          <button class="overlay-action green" :disabled="!isConnected || pending.workspace_set_crystal" @click="run('workspace_set_crystal', { cmd: 'set_crystal', value: resourceForm.crystalSet })">{{ pending.workspace_set_crystal ? '等待回包' : '设定水晶' }}</button>
        </div>
      </section>
    </div>

    <div v-else-if="workspaceRouteId === 'battle'" class="workspace-page">
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <button
          v-for="item in toggles"
          :key="item.id"
          class="overlay-toggle"
          :class="Boolean(gameStatus[item.key]) ? 'enabled' : ''"
          :disabled="!isConnected || pending[item.id] || toggleUnavailable(item)"
          @click="toggle(item)"
        >
          <span>{{ item.label }}</span>
          <small>{{ toggleStateText(item) }}</small>
        </button>
      </div>
      <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <button class="overlay-action amber" :disabled="!isConnected || pending.clear_craters" @click="run('clear_craters', { cmd: 'clear_craters' })">{{ pending.clear_craters ? '等待回包' : '清除弹坑' }}</button>
        <button
          class="overlay-action red"
          :disabled="!isConnected || pending.instant_win || instantWinUnavailable()"
          @pointerdown.prevent="beginInstantWinHold"
          @pointerup.prevent="cancelHeldAction"
          @pointercancel="cancelHeldAction"
          @pointerleave="cancelHeldAction"
        >{{ instantWinStateText() }}</button>
        <button class="overlay-action slate" @click="refreshBattleState">刷新状态与能力</button>
      </div>
    </div>

    <div v-else-if="workspaceRouteId === 'cards'" class="workspace-page">
      <div class="mb-3 grid grid-cols-2 gap-2">
        <button class="segment" :class="workspaceCardsTab === 'slots' ? 'active' : ''" @click="workspaceCardsTab = 'slots'">卡槽</button>
        <button class="segment" :class="workspaceCardsTab === 'place' ? 'active' : ''" @click="workspaceCardsTab = 'place'">场地放置</button>
      </div>
      <OverlaySlotPanel
        v-if="workspaceCardsTab === 'slots'"
        :slots="gameStatus.slots"
        :cards="slotCards"
        :recent-cards="recentCards"
        :selected-slot="selectedSlot"
        :card-type="slotCardType"
        :card-name="slotCardName"
        :catalog-message="cardCatalog.message.value"
        :catalog-loading="cardCatalog.loading.value"
        :connected="isConnected"
        :pending="slotPanelPending"
        :capabilities="slotCapabilities"
        @update:card-type="slotCardType = $event"
        @update:card-name="slotCardName = $event"
        @select-slot="selectSlot"
        @select-recent="selectRecentCard($event, 'slot')"
        @refresh="cardCatalog.refresh"
        @probe="refreshSlotProbe"
        @focus-change="setOverlayInputFocus"
        @replace="replaceSlot"
        @cost="setSlotCost"
        @cooldown="setSlotCooldown"
        @bulk-cost="setAllSlotCosts"
        @bulk-cooldown="setAllSlotCooldowns"
        @count="setSlotCount"
      />
      <OverlayPlacementPanel
        v-else
        :cards="placeCards"
        :recent-cards="recentCards"
        :card-type="placeCardType"
        :card-name="placeCardName"
        :plant-x="plantX"
        :plant-y="plantY"
        :zombie-line="zombieLine"
        :catalog-message="cardCatalog.message.value"
        :catalog-loading="cardCatalog.loading.value"
        :connected="isConnected"
        :pending="placementPending"
        @update:card-type="placeCardType = $event"
        @update:card-name="placeCardName = $event"
        @update:plant-x="plantX = $event"
        @update:plant-y="plantY = $event"
        @update:zombie-line="zombieLine = $event"
        @select-recent="selectRecentCard($event, 'place')"
        @refresh="cardCatalog.refresh"
        @focus-change="setOverlayInputFocus"
        @place="placeSelected"
      />
    </div>

    <OverlayUnlockPanel v-else-if="workspaceRouteId === 'unlock'" />

    <OverlayConsolePanel
      v-else-if="workspaceRouteId === 'console'"
      @focus-change="setOverlayInputFocus"
    />

    <OverlayFieldQuery
      v-else-if="workspaceRouteId === 'field'"
      @focus-change="setOverlayInputFocus"
    />

    <OverlayAttributeEditor
      v-else-if="workspaceRouteId === 'attributes'"
      @focus-change="setOverlayInputFocus"
      @dirty-change="setRouteDirty('attributes', $event)"
    />

    <OverlayFireWorkspace
      v-else-if="workspaceRouteId === 'fire'"
      @dirty-change="setRouteDirty('fire', $event)"
    />

    <OverlayDiagnosticsPanel v-else-if="workspaceRouteId === 'diagnostics'" />

    <div v-else-if="workspaceRouteId === 'settings'" class="workspace-page">
      <section class="workspace-band">
        <h2>WS 连接目标</h2>
        <div class="workspace-command-row">
          <input
            v-model="targetUrlDraft"
            type="text"
            inputmode="url"
            autocomplete="off"
            class="workspace-input min-w-0 flex-1 font-mono"
            placeholder="ws://127.0.0.1:19826 或 手机IP:19826"
            @keydown.enter.prevent="connectOverlayTarget"
          />
          <button class="overlay-action blue" :disabled="isScanningLan" @click="connectOverlayTarget">应用并连接</button>
          <button class="overlay-action slate" :disabled="isScanningLan" @click="connectLocalOverlayTarget">本机</button>
        </div>
        <div class="mt-2 grid grid-cols-2 gap-2">
          <button class="overlay-action green" :disabled="isScanningLan || status === 'connecting' || isConnected" @click="scanOverlayLanAndConnect">{{ isScanningLan ? '扫描中…' : '扫描局域网' }}</button>
          <button v-if="isScanningLan" class="overlay-action amber" @click="cancelOverlayLanScan">取消扫描</button>
          <button v-else class="overlay-action slate" :disabled="!isConnected && status !== 'connecting'" @click="reconnect">{{ status === 'connecting' ? '取消连接' : '刷新连接' }}</button>
        </div>
        <p v-if="targetUrlError" class="mt-1 text-[10px] text-red-300">{{ targetUrlError }}</p>
        <p v-else-if="lanScanMessage" class="mt-1 text-[10px] text-emerald-300">
          {{ lanScanMessage }}
          <span v-if="isScanningLan && lanScanTotal > 0" class="font-mono text-emerald-400">{{ lanScanCount }}/{{ lanScanTotal }}</span>
        </p>
      </section>
      <section class="workspace-band">
        <h2>紧凑窗口尺寸</h2>
        <div class="grid grid-cols-3 gap-2">
          <button class="segment" :class="overlaySize === 'compact' ? 'active' : ''" @click="setOverlaySize('compact')">小</button>
          <button class="segment" :class="overlaySize === 'normal' ? 'active' : ''" @click="setOverlaySize('normal')">中</button>
          <button class="segment" :class="overlaySize === 'large' ? 'active' : ''" @click="setOverlaySize('large')">大</button>
        </div>
      </section>
      <section class="workspace-band">
        <div class="mb-2 flex items-center justify-between text-xs">
          <h2 class="m-0">透明度</h2>
          <span>{{ Math.round(overlayOpacity * 100) }}%</span>
        </div>
        <input v-model.number="overlayOpacity" type="range" min="0.55" max="1" step="0.05" class="w-full accent-blue-500" @change="applyOverlayDisplaySettings" />
      </section>
      <label class="workspace-switch-row">
        <span>执行成功后自动收起</span>
        <input v-model="autoCollapse" type="checkbox" class="h-5 w-5 accent-emerald-500" />
      </label>
      <section class="workspace-band">
        <h2>通知快捷操作</h2>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <button
            v-for="action in notificationQuickActionOptions"
            :key="action.id"
            class="segment min-h-10 text-xs"
            :class="notificationQuickActionId === action.id ? 'active' : ''"
            :title="`通知操作：${action.label}`"
            @click="setNotificationQuickAction(action.id)"
          >{{ action.label }}</button>
        </div>
      </section>
      <section class="workspace-band">
        <div class="mb-2 flex items-center justify-between text-xs">
          <h2 class="m-0">已保存配置</h2>
          <span class="text-slate-500">{{ savedConfigCount }}</span>
        </div>
        <label class="workspace-switch-row mb-2">
          <span>连接后自动应用</span>
          <input v-model="autoApplySavedConfig" type="checkbox" class="h-5 w-5 accent-emerald-500" />
        </label>
        <div class="grid grid-cols-2 gap-2">
          <button class="overlay-action green" :disabled="!isConnected || savedConfigCount === 0 || savedApplyBatch.active" @click="applySavedConfigCommands(false)">{{ savedApplyBatch.active ? `等待 ${savedApplyBatch.completed}/${savedApplyBatch.total}` : '立即应用' }}</button>
          <button
            class="overlay-action red"
            :disabled="savedConfigCount === 0 || savedApplyBatch.active"
            @pointerdown.prevent="beginHeldAction('clear_saved', clearSavedGameConfig)"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ holdingActionId === 'clear_saved' ? '继续按住' : '清空保存' }}</button>
        </div>
      </section>
      <section class="workspace-band">
        <div class="mb-2 flex items-center justify-between text-xs">
          <h2 class="m-0">自定义资源预设</h2>
          <span class="text-slate-500">{{ resourcePresets.length }}/{{ RESOURCE_PRESET_LIMIT }}</span>
        </div>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select v-model="resourcePresetDraft.command" class="workspace-input" aria-label="资源预设命令">
            <option v-for="option in resourcePresetCommands" :key="option.value" :value="option.value">{{ option.label }}</option>
          </select>
          <input v-model.number="resourcePresetDraft.value" type="number" inputmode="numeric" class="workspace-input" aria-label="资源预设数值" />
          <button
            data-testid="resource-preset-add"
            class="overlay-action blue"
            :disabled="resourcePresets.length >= RESOURCE_PRESET_LIMIT"
            @click="addResourcePreset"
          >保存预设</button>
        </div>
        <div v-if="resourcePresets.length" class="quick-order-list mt-3">
          <div v-for="preset in resourcePresets" :key="preset.id" class="quick-order-item">
            <span class="min-w-0 flex-1 truncate">{{ resourcePresetLabel(preset) }}</span>
            <button
              type="button"
              :title="`移除 ${resourcePresetLabel(preset)}`"
              :aria-label="`移除 ${resourcePresetLabel(preset)}`"
              @click="deleteResourcePreset(preset.id)"
            ><Trash2 :size="16" /></button>
          </div>
        </div>
      </section>
      <section class="workspace-band">
        <div class="mb-2 flex items-center justify-between text-xs">
          <h2 class="m-0">常用按钮</h2>
          <span class="text-slate-500">{{ quickActionIds.length }}/12</span>
        </div>
        <div class="quick-order-list">
          <div v-for="(action, index) in quickActions" :key="action.id" class="quick-order-item">
            <span class="min-w-0 flex-1 truncate"><b>{{ index + 1 }}</b>{{ action.label }}</span>
            <button
              type="button"
              :title="`上移 ${action.label}`"
              :disabled="index === 0"
              @click="moveQuickAction(action.id, -1)"
            ><ArrowUp :size="16" /></button>
            <button
              type="button"
              :title="`下移 ${action.label}`"
              :disabled="index === quickActions.length - 1"
              @click="moveQuickAction(action.id, 1)"
            ><ArrowDown :size="16" /></button>
          </div>
        </div>
        <div v-for="category in quickActionCategories" :key="category" class="quick-settings-group">
          <h3>{{ category }}</h3>
          <div>
            <button
              v-for="action in quickActionsInCategory(category)"
              :key="action.id"
              :class="quickActionIds.includes(action.id) ? 'selected' : ''"
              :disabled="!quickActionIds.includes(action.id) && quickActionIds.length >= 12"
              @click="toggleQuickActionSetting(action.id)"
            >{{ action.label }}</button>
          </div>
        </div>
      </section>
      <div class="grid grid-cols-2 gap-2">
        <button class="overlay-action blue" @click="collapseOverlay">收起悬浮窗</button>
        <button class="overlay-action red" @click="requestCloseOverlay">关闭悬浮窗</button>
      </div>
    </div>

  </OverlayWorkspaceShell>

  <main v-else class="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
    <section class="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-2">
      <button
        class="flex min-w-0 items-center gap-2 text-left"
        :title="status === 'connecting' ? '取消连接' : '刷新连接状态'"
        @click="reconnect"
      >
        <span class="h-2.5 w-2.5 shrink-0 rounded-full" :class="probeOk ? 'bg-emerald-400' : status === 'connecting' || isConnected ? 'bg-amber-400' : 'bg-red-500'" />
        <span class="truncate text-xs font-medium">{{ connectionLabel }}</span>
      </button>
      <div class="flex gap-3 text-xs">
        <span class="text-yellow-200">☀ {{ gameStatus.sun }}</span>
        <span class="text-amber-200">● {{ gameStatus.coins }}</span>
        <button class="text-slate-400" title="打开工作台" @click="openRelatedWorkspace"><Maximize2 :size="15" /></button>
      </div>
    </section>

    <nav class="flex gap-1 overflow-x-auto border-b border-slate-800 bg-slate-900 px-2 py-1.5">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        class="overlay-tab"
        :class="selectedTab === tab.id ? 'active' : ''"
        @click="selectedTab = tab.id"
      >{{ tab.label }}</button>
    </nav>

    <section ref="compactScroller" class="min-h-0 flex-1 overflow-y-auto p-2.5">
      <div v-if="selectedTab === 'quick'" class="grid grid-cols-2 gap-2">
        <p v-if="quickActions.length === 0" class="col-span-2 rounded-md bg-slate-900 p-3 text-center text-xs text-slate-500">
          未配置常用按钮
        </p>
        <button
          v-for="action in quickActions"
          :key="action.id"
          class="overlay-toggle"
          :class="quickActionClass(action)"
          :disabled="!isConnected || pending[action.id] || quickActionUnavailable(action)"
          @click="runQuickClick(action)"
          @pointerdown="beginQuickHold(action)"
          @pointerup="cancelHeldAction"
          @pointercancel="cancelHeldAction"
          @pointerleave="cancelHeldAction"
        >
          <span>{{ action.label }}</span>
          <small>{{ quickActionState(action) }}</small>
        </button>
      </div>

      <div v-else-if="selectedTab === 'battle'" class="space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <button
            data-testid="compact-instant-win"
            class="overlay-action red"
            :disabled="!isConnected || pending.instant_win || instantWinUnavailable()"
            @pointerdown.prevent="beginInstantWinHold"
            @pointerup.prevent="cancelHeldAction"
            @pointercancel="cancelHeldAction"
            @pointerleave="cancelHeldAction"
          >{{ instantWinStateText() }}</button>
          <button class="overlay-action amber" :disabled="!isConnected || pending.clear_craters" @click="run('clear_craters', { cmd: 'clear_craters' })">{{ pending.clear_craters ? '等待回包' : '清除弹坑' }}</button>
          <button class="overlay-action slate col-span-2" @click="refreshBattleState">刷新状态与能力</button>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="item in toggles"
            :key="item.id"
            class="overlay-toggle"
            :class="Boolean(gameStatus[item.key]) ? 'enabled' : ''"
            :disabled="!isConnected || pending[item.id] || toggleUnavailable(item)"
            @click="toggle(item)"
          >
            <span>{{ item.label }}</span>
            <small>{{ item.experimental ? 'Experimental · ' : '' }}{{ toggleStateText(item) }}</small>
          </button>
        </div>
      </div>

      <div v-else-if="selectedTab === 'resource'" class="grid grid-cols-2 gap-2">
        <button class="overlay-action blue" :disabled="!isConnected || pending.sun_50" @click="run('sun_50', { cmd: 'add_sun', value: 50 })">{{ pending.sun_50 ? '等待回包' : '+50 阳光' }}</button>
        <button class="overlay-action blue" :disabled="!isConnected || pending.sun_500" @click="run('sun_500', { cmd: 'add_sun', value: 500 })">{{ pending.sun_500 ? '等待回包' : '+500 阳光' }}</button>
        <button class="overlay-action blue" :disabled="!isConnected || pending.sun_5000" @click="run('sun_5000', { cmd: 'add_sun', value: 5000 })">{{ pending.sun_5000 ? '等待回包' : '+5000 阳光' }}</button>
        <button class="overlay-action blue" :disabled="!isConnected || pending.sun_max" @click="run('sun_max', { cmd: 'set_sun', value: 9999 })">{{ pending.sun_max ? '等待回包' : '阳光拉满' }}</button>
        <button class="overlay-action green" :disabled="!isConnected || pending.coin_5000" @click="run('coin_5000', { cmd: 'add_coin', value: 5000 })">{{ pending.coin_5000 ? '等待回包' : '+5000 金币' }}</button>
        <button class="overlay-action green" :disabled="!isConnected || pending.crystal_10" @click="run('crystal_10', { cmd: 'add_crystal', value: 10 })">{{ pending.crystal_10 ? '等待回包' : '+10 水晶' }}</button>
        <button
          v-for="preset in resourcePresets"
          :key="preset.id"
          :data-testid="`resource-preset-run-${preset.id}`"
          class="overlay-action blue"
          :disabled="!isConnected || pending[`resource_preset_${preset.id}`]"
          @click="runResourcePreset(preset.id)"
        >{{ pending[`resource_preset_${preset.id}`] ? '等待回包' : resourcePresetLabel(preset) }}</button>
      </div>

      <OverlaySlotPanel
        v-else-if="selectedTab === 'slots'"
        :slots="gameStatus.slots"
        :cards="slotCards"
        :recent-cards="recentCards"
        :selected-slot="selectedSlot"
        :card-type="slotCardType"
        :card-name="slotCardName"
        :catalog-message="cardCatalog.message.value"
        :catalog-loading="cardCatalog.loading.value"
        :connected="isConnected"
        :pending="slotPanelPending"
        :capabilities="slotCapabilities"
        @update:card-type="slotCardType = $event"
        @update:card-name="slotCardName = $event"
        @select-slot="selectSlot"
        @select-recent="selectRecentCard($event, 'slot')"
        @refresh="cardCatalog.refresh"
        @probe="refreshSlotProbe"
        @focus-change="setOverlayInputFocus"
        @replace="replaceSlot"
        @cost="setSlotCost"
        @cooldown="setSlotCooldown"
        @bulk-cost="setAllSlotCosts"
        @bulk-cooldown="setAllSlotCooldowns"
        @count="setSlotCount"
      />

      <OverlayPlacementPanel
        v-else-if="selectedTab === 'place'"
        :cards="placeCards"
        :recent-cards="recentCards"
        :card-type="placeCardType"
        :card-name="placeCardName"
        :plant-x="plantX"
        :plant-y="plantY"
        :zombie-line="zombieLine"
        :catalog-message="cardCatalog.message.value"
        :catalog-loading="cardCatalog.loading.value"
        :connected="isConnected"
        :pending="placementPending"
        @update:card-type="placeCardType = $event"
        @update:card-name="placeCardName = $event"
        @update:plant-x="plantX = $event"
        @update:plant-y="plantY = $event"
        @update:zombie-line="zombieLine = $event"
        @select-recent="selectRecentCard($event, 'place')"
        @refresh="cardCatalog.refresh"
        @focus-change="setOverlayInputFocus"
        @place="placeSelected"
      />

    </section>

    <footer
      class="truncate border-t border-slate-800 px-3 py-2 text-[11px]"
      :class="feedbackTone === 'ok' ? 'bg-emerald-950 text-emerald-200' : feedbackTone === 'error' ? 'bg-red-950 text-red-200' : 'bg-slate-900 text-slate-400'"
    >{{ feedback }}</footer>
  </main>

  <div v-if="discardAction" class="discard-dialog" role="dialog" aria-modal="true" aria-labelledby="discard-dialog-title">
    <section>
      <h2 id="discard-dialog-title">放弃未提交修改？</h2>
      <p>基础属性或 Fire Profile 仍有未应用内容。</p>
      <div>
        <button class="cancel" @click="cancelDiscardChanges">继续编辑</button>
        <button class="discard" @click="confirmDiscardChanges">放弃修改</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.discard-dialog {
  @apply fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center;
}

.discard-dialog > section {
  @apply w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-4 text-slate-100 shadow-2xl;
}

.discard-dialog h2 {
  @apply text-base font-semibold;
}

.discard-dialog p {
  @apply mt-2 text-xs text-slate-400;
}

.discard-dialog section > div {
  @apply mt-4 grid grid-cols-2 gap-2;
}

.discard-dialog button {
  @apply min-h-11 rounded-md text-sm font-semibold;
}

.discard-dialog .cancel {
  @apply bg-slate-700 text-slate-100;
}

.discard-dialog .discard {
  @apply bg-red-800 text-white;
}

.overlay-tab {
  @apply shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-400;
}

.overlay-tab.active {
  @apply bg-blue-600 text-white;
}

.overlay-toggle {
  @apply flex min-h-14 flex-col items-start justify-center rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-left text-sm text-slate-100 disabled:opacity-60;
}

.overlay-toggle small {
  @apply mt-0.5 text-[10px] text-slate-500;
}

.overlay-toggle.enabled {
  @apply border-emerald-600 bg-emerald-950 text-emerald-100;
}

.overlay-toggle.enabled small {
  @apply text-emerald-400;
}

.overlay-toggle.good {
  @apply border-emerald-800 bg-emerald-950/60;
}

.overlay-toggle.warn {
  @apply border-amber-800 bg-amber-950/60;
}

.overlay-toggle.danger {
  @apply border-red-700 bg-red-950 text-red-100;
}

.overlay-action {
  @apply min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-40;
}

.overlay-action.blue { @apply bg-blue-700; }
.overlay-action.green { @apply bg-emerald-700; }
.overlay-action.red { @apply bg-red-800; }
.overlay-action.slate { @apply bg-slate-700; }
.overlay-action.amber { @apply bg-amber-700; }

.segment {
  @apply rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-400;
}

.segment.active {
  @apply border-emerald-600 bg-emerald-950 text-emerald-100;
}

.segment.active.red {
  @apply border-red-700 bg-red-950 text-red-100;
}

.workspace-page {
  @apply mx-auto w-full max-w-5xl p-3;
}

.workspace-stat-grid {
  @apply mb-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800;
}

.workspace-stat-grid div {
  @apply flex min-h-16 flex-col items-center justify-center bg-slate-900 text-xs text-slate-500;
}

.workspace-stat-grid b {
  @apply mt-1 text-lg;
}

.workspace-band {
  @apply border-b border-slate-800 py-3 first:pt-0 last:border-b-0;
}

.workspace-band h2 {
  @apply mb-2 text-sm font-semibold text-slate-200;
}

.workspace-command-row {
  @apply grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto];
}

.workspace-input {
  @apply min-h-11 min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 outline-none focus:border-blue-500;
}

.workspace-switch-row {
  @apply mb-3 flex min-h-12 items-center justify-between border-b border-slate-800 py-2 text-sm text-slate-200;
}

.quick-order-list {
  @apply mb-3 space-y-1.5;
}

.quick-order-item {
  @apply flex min-h-10 items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950 px-2 text-xs text-slate-200;
}

.quick-order-item span b {
  @apply mr-2 text-slate-600;
}

.quick-order-item button {
  @apply flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 active:bg-slate-800 active:text-white disabled:opacity-30;
}

.quick-settings-group { @apply border-b border-slate-800 py-2 last:border-b-0; }
.quick-settings-group h3 { @apply mb-1.5 text-[10px] font-medium text-slate-500; }
.quick-settings-group > div { @apply grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4; }
.quick-settings-group button { @apply min-h-10 rounded-md border border-slate-800 bg-slate-900 px-2 text-left text-xs text-slate-500 disabled:opacity-30; }
.quick-settings-group button.selected { @apply border-blue-600 bg-blue-950 text-blue-100; }

</style>
