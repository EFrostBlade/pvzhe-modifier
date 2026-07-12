<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import {
  getPlatformBridge,
  type ModStatus,
  type OverlayPermissionStatus,
  type OverlaySettings,
  type StoragePermissionStatus
} from '@/platform'
import { useWebSocket } from '@/composables/useWebSocket'
import { useGameState, type CardInfo, type GameStatus, type SlotInfo } from '@/composables/useGameState'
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

type MobileTab = 'home' | 'resources' | 'battle' | 'slots' | 'place' | 'unlock' | 'config' | 'console'

type ToggleAction = {
  id: string
  label: string
  statusKey: BooleanStatusKey
  command: (enabled: boolean) => Record<string, unknown>
  disabled?: boolean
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
  sendMessage,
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
  queryPlants,
  queryZombies,
  queryConfigPlants,
  queryConfigZombies,
  queryConfigProjectiles
} = game

const appVersion = ref('')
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
const nativeMessage = ref('')
const nativeMessageType = ref<'ok' | 'error' | 'info'>('info')
const lastSyncAt = ref('')
const activeProbePending = ref(false)
const activeProbeMessage = ref('尚未探测')
const manualJson = ref('{"cmd":"get_status"}')
const consoleInput = ref('/fps')
const pending = reactive<Record<string, boolean>>({})
const pendingCmd = reactive<Record<string, string>>({})
const feedback = reactive<Record<string, string>>({})
const editingQuickActions = ref(false)
const quickActionIds = ref(loadQuickActionIds())
const recentCards = ref(loadRecentCards())
let activeProbeTimer: ReturnType<typeof setTimeout> | null = null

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

const disabledFieldEditNote = '0.23.5 C# 暂不适配场上对象实时批量修改'
const disabledParkedNote = '当前实测无效，暂时搁置'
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
  { id: 'plant_column', label: '竖排种植', statusKey: 'plant_column', command: enabled => ({ cmd: 'set_plant_column', enabled }) },
  { id: 'free_seedbank', label: '自由选卡', statusKey: 'free_seedbank', command: enabled => ({ cmd: 'set_free_seedbank', enabled }) },
  { id: 'no_thunder_flash', label: '屏蔽雷电', statusKey: 'no_thunder_flash', command: enabled => ({ cmd: 'set_no_thunder_flash', enabled }) },
  { id: 'keep_disposable_plants', label: '一次性植物保留', statusKey: 'keep_disposable_plants', command: enabled => ({ cmd: 'set_keep_disposable_plants', enabled }) },
  { id: 'plant_invincible', label: '植物无敌', statusKey: 'plant_invincible', command: enabled => ({ cmd: 'set_plant_invincible', enabled }), disabled: true, note: disabledFieldEditNote },
  { id: 'zombie_invincible', label: '僵尸无敌', statusKey: 'zombie_invincible', command: enabled => ({ cmd: 'set_zombie_invincible', enabled }), disabled: true, note: disabledFieldEditNote },
  { id: 'time_stopped', label: '时停', statusKey: 'time_stopped', command: enabled => ({ cmd: 'set_time_stop', enabled }), disabled: true, note: disabledParkedNote },
  { id: 'no_craters', label: '无弹坑', statusKey: 'no_craters', command: enabled => ({ cmd: 'set_no_craters', enabled }), disabled: true, note: disabledParkedNote },
  { id: 'vase_vision', label: '罐子透视', statusKey: 'vase_vision', command: enabled => ({ cmd: 'set_vase_vision', enabled }), disabled: true, note: '实机会显示空白卡片并导致卡顿' }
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
    if (plants.value.length === 0) queryPlants()
    if (zombies.value.length === 0) queryZombies()
  } else {
    setRuntimeInactive('WS 未连接')
  }
})

onMounted(async () => {
  setTargetUrl('ws://127.0.0.1:19826')
  await refreshNativeState()
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('storage', onSharedStorageChanged)
})

onUnmounted(() => {
  cleanupMessage()
  clearActiveProbeTimer()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('storage', onSharedStorageChanged)
})

async function refreshNativeState() {
  try {
    const info = await bridge.getAppInfo()
    appVersion.value = info.appVersion
  } catch {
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

function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return
  quickActionIds.value = loadQuickActionIds()
  recentCards.value = loadRecentCards()
  refreshNativeState()
  if (modStatus.value.installed && !isConnected.value && status.value !== 'connecting') connect()
  if (isConnected.value) {
    probeModActive()
    getStatus()
  }
}

async function runMainAction() {
  if (nativeBusy.value) return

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
  setNativeMessage('正在安装 Mod...', 'info')
  try {
    const result = await bridge.installOrUpdateMod()
    setNativeMessage(result.message, result.success ? 'ok' : 'error')
    await refreshNativeState()
  } catch (err) {
    setNativeMessage(`安装失败: ${messageOf(err)}`, 'error')
  } finally {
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
  } catch (err) {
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
}

function probeModActive() {
  if (!isConnected.value || activeProbePending.value) return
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
    const data = isRecord(msg.data) ? msg.data : {}
    const version = data.mod_version ?? data.version ?? data.probe_version ?? ''
    modStatus.value = {
      ...modStatus.value,
      active: true,
      activeVersion: String(version || ''),
      message: 'Mod 文件已安装，运行态已确认'
    }
    activeProbeMessage.value = version ? `compat_probe ok: ${version}` : 'compat_probe ok'
  } else {
    setRuntimeInactive(String(msg.message ?? 'compat_probe 返回错误'))
  }
}

function clearActiveProbeTimer() {
  if (activeProbeTimer !== null) {
    clearTimeout(activeProbeTimer)
    activeProbeTimer = null
  }
}

function setRuntimeInactive(message: string) {
  clearActiveProbeTimer()
  activeProbePending.value = false
  modStatus.value = {
    ...modStatus.value,
    active: false,
    activeVersion: ''
  }
  activeProbeMessage.value = message
}

function runQuick(action: MobileQuickActionDefinition) {
  if (pending[action.id]) return
  runCommand(action.id, buildQuickActionCommand(action, gameStatus))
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
  if (action.disabled || pending[action.id]) return
  runCommand(action.id, action.command(!Boolean(gameStatus[action.statusKey])))
}

function runCommand(id: string, payload: Record<string, unknown>) {
  if (!isConnected.value) {
    setFeedback(id, '未连接')
    return false
  }

  const ok = sendJSON(payload)
  if (!ok) return false

  pending[id] = true
  pendingCmd[id] = String(payload.cmd ?? '')
  feedback[id] = '已排队'
  vibrate(20)
  return true
}

function resolvePending(cmd: string, result: 'ok' | 'error') {
  for (const id of Object.keys(pendingCmd)) {
    if (!pending[id] || pendingCmd[id] !== cmd) continue
    pending[id] = false
    feedback[id] = result === 'ok' ? '已生效' : '失败'
    delete pendingCmd[id]
    setTimeout(() => {
      if (!pending[id]) feedback[id] = ''
    }, 1800)
  }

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
  feedback[id] = text
  setTimeout(() => { feedback[id] = '' }, 1400)
}

function sendManualJson() {
  const text = manualJson.value.trim()
  if (!text) return
  try {
    JSON.parse(text)
    if (sendMessage(text)) vibrate(15)
  } catch {
    setNativeMessage('手动指令不是有效 JSON', 'error')
  }
}

function runConsoleInput() {
  const input = consoleInput.value.trim()
  if (!input) return
  runCommand('console_execute', { cmd: 'console_execute', input })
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
  runCommand('set_slot_count', {
    cmd: 'set_slot_count',
    count: clamp(toInt(slotForm.count, 7), 1, 16)
  })
}

function placePlant() {
  const sent = runCommand('place_plant', {
    cmd: 'place_plant',
    name: placeForm.plantName.trim(),
    x: toInt(placeForm.plantX, 3),
    y: toInt(placeForm.plantY, 2)
  })
  if (sent) rememberCard(placeForm.plantName.trim(), 'plant')
}

function placeZombie() {
  const payload: Record<string, unknown> = {
    cmd: 'place_zombie',
    name: placeForm.zombieName.trim(),
    line: toInt(placeForm.zombieLine, 3)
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

function cardLabel(card: CardInfo) {
  return card.display ? `${card.display} / ${card.name}` : card.name
}

function actionClass(tone: QuickActionTone) {
  if (tone === 'danger') return 'border-red-700 bg-red-950 text-red-100'
  if (tone === 'warn') return 'border-amber-700 bg-amber-950 text-amber-100'
  if (tone === 'good') return 'border-emerald-700 bg-emerald-950 text-emerald-100'
  return 'border-blue-700 bg-blue-950 text-blue-100'
}

function buttonFeedback(id: string) {
  return pending[id] ? '已排队' : feedback[id] || '点按发送'
}

function vibrate(ms: number) {
  try { navigator.vibrate?.(ms) } catch { /* ignore */ }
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
            @click="runMainAction"
            :disabled="nativeBusy"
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
            @click="runQuick(action)"
            :disabled="pending[action.id]"
            class="min-h-14 rounded-lg border px-3 py-2 text-left text-sm font-medium disabled:opacity-60"
            :class="actionClass(action.tone)"
          >
            <span>{{ action.label }}</span>
            <span class="mt-1 block text-xs opacity-70">{{ buttonFeedback(action.id) }}</span>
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
            <button class="mobile-button blue" @click="runResource('add_sun_custom', { cmd: 'add_sun', value: toInt(resources.sunAdd, 0) })">增加</button>
            <button class="mobile-button blue" @click="runResource('set_sun_custom', { cmd: 'set_sun', value: toInt(resources.sun, 9999) })">设为</button>
          </div>
          <input v-model="resources.sun" inputmode="numeric" class="mobile-input" placeholder="目标阳光" />
          <div class="grid grid-cols-[1fr_auto] gap-2">
            <input v-model="resources.coinAdd" inputmode="numeric" class="mobile-input" placeholder="增加金币" />
            <button class="mobile-button green" @click="runResource('add_coin_custom', { cmd: 'add_coin', value: toInt(resources.coinAdd, 0) })">增加金币</button>
          </div>
          <div class="grid grid-cols-[1fr_auto_auto] gap-2">
            <input v-model="resources.crystalAdd" inputmode="numeric" class="mobile-input" placeholder="增加水晶" />
            <button class="mobile-button green" @click="runResource('add_crystal_custom', { cmd: 'add_crystal', value: toInt(resources.crystalAdd, 0) })">增加</button>
            <button class="mobile-button green" @click="runResource('set_crystal_custom', { cmd: 'set_crystal', value: toInt(resources.crystal, 0) })">设为</button>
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
            :disabled="pending[action.id] || action.disabled"
            class="min-h-16 rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-45"
            :class="action.disabled
              ? 'border-gray-800 bg-gray-950 text-gray-500'
              : Boolean(gameStatus[action.statusKey])
              ? 'border-emerald-600 bg-emerald-950 text-emerald-100'
              : 'border-gray-700 bg-gray-950 text-gray-200'"
          >
            <span class="font-medium">{{ action.label }}</span>
            <span class="mt-1 block text-xs opacity-70">
              {{ action.note || (pending[action.id] ? '已排队' : Boolean(gameStatus[action.statusKey]) ? 'ON' : 'OFF') }}
            </span>
          </button>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2">
          <button class="mobile-button red" @click="runCommand('instant_win', { cmd: 'instant_win' })">直接胜利</button>
          <button class="mobile-button gray" @click="runCommand('get_status_battle', { cmd: 'get_status' })">刷新状态</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'slots'" class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="flex gap-2">
          <button class="mobile-button gray flex-1" @click="runCommand('get_status_slots', { cmd: 'get_status' })">刷新卡槽</button>
          <button class="mobile-button gray flex-1" @click="queryPlants(); queryZombies()">加载卡牌</button>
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
          <input v-model="slotForm.count" inputmode="numeric" class="mobile-input" placeholder="卡槽数 1-16" />
          <input v-model="slotForm.name" class="mobile-input col-span-2" list="card-list" placeholder="卡牌名" />
          <input v-model="slotForm.cost" inputmode="numeric" class="mobile-input" placeholder="费用" />
          <input v-model="slotForm.cooldown" inputmode="decimal" class="mobile-input" placeholder="冷却秒" />
        </div>
        <datalist id="card-list">
          <option v-for="card in knownCards" :key="card.name" :value="card.name">{{ cardLabel(card) }}</option>
        </datalist>
        <div class="grid grid-cols-2 gap-2">
          <button class="mobile-button blue" @click="applySlotReplace">替换卡槽</button>
          <button class="mobile-button blue" @click="applySlotCost">改费用</button>
          <button class="mobile-button blue" @click="applySlotCooldown">改冷却</button>
          <button class="mobile-button warn" @click="applySlotCount">改格数</button>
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
          <input v-model="placeForm.plantName" class="mobile-input" list="card-list" placeholder="植物名" />
          <div class="mt-2 grid grid-cols-2 gap-2">
            <input v-model="placeForm.plantX" inputmode="numeric" class="mobile-input" placeholder="列 x" />
            <input v-model="placeForm.plantY" inputmode="numeric" class="mobile-input" placeholder="行 y" />
          </div>
          <button class="mobile-button green mt-2 w-full" @click="placePlant">放置植物</button>
        </div>
        <div class="rounded border border-gray-800 bg-gray-950 p-3">
          <h2 class="mb-2 text-sm font-semibold">生成僵尸</h2>
          <input v-model="placeForm.zombieName" class="mobile-input" list="card-list" placeholder="僵尸名" />
          <div class="mt-2 grid grid-cols-2 gap-2">
            <input v-model="placeForm.zombieLine" inputmode="numeric" class="mobile-input" placeholder="行 line" />
            <input v-model="placeForm.zombieOffset" inputmode="decimal" class="mobile-input" placeholder="偏移 可空" />
          </div>
          <button class="mobile-button red mt-2 w-full" @click="placeZombie">生成僵尸</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'unlock'" class="rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="grid grid-cols-2 gap-2">
          <button class="mobile-button blue" @click="runCommand('unlock_cards', { cmd: 'unlock_all_cards' })">解锁卡片</button>
          <button class="mobile-button blue" @click="runCommand('unlock_costumes', { cmd: 'unlock_all_costumes' })">解锁装扮</button>
          <button class="mobile-button blue" @click="runCommand('unlock_levels', { cmd: 'unlock_all_levels' })">解锁关卡</button>
          <button class="mobile-button warn" @click="runCommand('daily_done', { cmd: 'complete_all_daily_challenges' })">每日挑战</button>
        </div>
      </section>

      <section v-else-if="selectedTab === 'config'" class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="grid grid-cols-[1fr_auto] gap-2">
          <select v-model="configForm.target" class="mobile-input">
            <option value="plants">植物配置</option>
            <option value="zombies">僵尸配置</option>
            <option value="projectiles">射弹配置</option>
          </select>
          <button class="mobile-button gray" @click="queryConfig">查询 {{ configCount }}</button>
        </div>
        <input v-model="configForm.name" class="mobile-input" placeholder="目标 name；留空则批量" />
        <textarea v-model="configForm.props" rows="4" class="mobile-textarea" placeholder='{"cost":1}' />
        <button class="mobile-button warn w-full" @click="applyConfigModify">应用基础属性修改</button>
      </section>

      <section v-else class="space-y-3 rounded-lg border border-gray-800 bg-gray-900 p-3">
        <div class="grid grid-cols-[1fr_auto] gap-2">
          <input v-model="consoleInput" class="mobile-input" placeholder="/fps" />
          <button class="mobile-button blue" @click="runConsoleInput">执行</button>
        </div>
        <div>
          <div class="mb-2 flex items-center justify-between">
            <h2 class="text-sm font-semibold text-gray-200">手动 JSON</h2>
            <button @click="sendManualJson" class="rounded bg-blue-700 px-3 py-1.5 text-xs text-white">发送</button>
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
