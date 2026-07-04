/**
 * 游戏状态管理 Composable
 * 职责：
 *   - 解析 WebSocket 消息，维护植物/僵尸列表与战斗状态
 *   - 提供类型安全的命令发送方法
 */
import { ref, reactive } from 'vue'
import { useWebSocket } from './useWebSocket'

// ─── 类型定义 ─────────────────────────────────────────────────────────────────
export interface CardInfo {
    name: string
    display: string
    cost: number
}

export interface SlotInfo {
    slot: number
    name: string
    display: string
    cost: number
    cooldown: number
    ready: boolean
}

export interface GameStatus {
    in_battle: boolean
    sun: number
    coins: number
    crystal: number
    no_fail: boolean
    no_cost: boolean
    no_cooldown: boolean
    free_place: boolean
    conveyor_full: boolean
    seed_rain_fast: boolean
    keep_disposable_plants: boolean
    cannon_no_cooldown: boolean
    no_craters: boolean
    no_thunder_flash: boolean
    plant_invincible: boolean
    zombie_invincible: boolean
    pause_spawn: boolean
    time_stopped: boolean
    fog_vision: boolean
    vase_vision: boolean
    plant_column: boolean
    free_seedbank: boolean
    slots: SlotInfo[]
}

// ─── 场上实体类型 ─────────────────────────────────────────────────────────────
/** 摘要类型：无 filter 时的轻量列表项 */
export interface FieldEntitySummary {
    iid: number
    name: string
}

export interface ArmorInfo {
    name: string
    hp: number
    maxHp: number
}

export interface FieldPlantEntity {
    iid: number
    index: number
    name: string
    display: string
    gridPos: { x: number; y: number }
    die: boolean
    // instance
    hitpoints: number
    hitpointsSave: number
    hitpointsBase: number
    hitpointsNearDeath: number
    height: number
    impactAudio: string
    hitpointScale: number
    dealHurtScale: number
    isChests: boolean
    invincible: boolean
    invincibleHurt: boolean
    invincibleSmash: boolean
    sleep: boolean
    wakeUp: boolean
    hypnoses: boolean
    hologram: boolean
    keepArmor: boolean
    keepAlive: boolean
    canCollection: boolean
    canBeCollection: boolean
    explosionHurt: number
    smashHurt: number
    dragHurt: number
    spikeHurt: number
    biteHurt: number
    collisionFlags: number
    maskFlags: number
    unUseBuffFlags: number
    physiqueTypeFlags: number
    elementFlags: number
    // character
    timeScale: number
    timeScaleInit: number
    timeScaleSave: number
    camp: number
    invisible: boolean
    inWater: boolean
    iceSpeedDown: boolean
    canProjectileCheck: boolean
    canCarry: boolean
    canCarray: boolean
    isUnlimitedFire: boolean
    allLineCheck: boolean
    canMowerMove: boolean
    isRise: boolean
    isShovel: boolean
    isSmash: boolean
    isExplode: boolean
    isChomp: boolean
    armor: ArmorInfo[]
    [key: string]: unknown
}

export interface FieldZombieEntity {
    iid: number
    index: number
    name: string
    display: string
    gridPos: { x: number; y: number }
    globalPos: { x: number; y: number }
    die: boolean
    line: number
    config_attack: number
    config_smashAttack: number
    config_physique: number
    // instance (same as plant)
    hitpoints: number
    hitpointsSave: number
    hitpointsBase: number
    hitpointsNearDeath: number
    height: number
    impactAudio: string
    zombiePhysique: number
    hitpointScale: number
    dealHurtScale: number
    isChests: boolean
    invincible: boolean
    invincibleHurt: boolean
    invincibleSmash: boolean
    sleep: boolean
    wakeUp: boolean
    hypnoses: boolean
    hologram: boolean
    keepArmor: boolean
    keepAlive: boolean
    canCollection: boolean
    canBeCollection: boolean
    explosionHurt: number
    smashHurt: number
    dragHurt: number
    spikeHurt: number
    biteHurt: number
    collisionFlags: number
    maskFlags: number
    unUseBuffFlags: number
    physiqueTypeFlags: number
    elementFlags: number
    // character
    timeScale: number
    timeScaleInit: number
    timeScaleSave: number
    camp: number
    invisible: boolean
    inWater: boolean
    iceSpeedDown: boolean
    canProjectileCheck: boolean
    canCarry: boolean
    canCarray: boolean
    isUnlimitedFire: boolean
    allLineCheck: boolean
    canMowerMove: boolean
    isRise: boolean
    isShovel: boolean
    isSmash: boolean
    isExplode: boolean
    isChomp: boolean
    // zombie unique
    isPause: boolean
    walkSpeedScale: number
    armor: ArmorInfo[]
    [key: string]: unknown
}

export type EntityFilter = Record<string, unknown>

// ─── 基础配置类型 ──────────────────────────────────────────────────
export interface ConfigPlantItem {
    packetName: string
    configName: string
    display: string
    [key: string]: unknown
}

export interface ConfigZombieItem {
    packetName: string
    configName: string
    display: string
    [key: string]: unknown
}

export interface ConfigProjectileItem {
    name: string
    [key: string]: unknown
}

// ─── FireComponent 相关类型 ────────────────────────────────────────────────────
export interface FCProjectileRef {
    type: 'single' | 'weight' | 'base'
    bullet?: string
    bullets?: Array<{ name?: string; bullet?: string; weight?: number }>
}

export interface FCCheckItem {
    check_id: number
    projectile: FCProjectileRef
    useParentCollision: boolean
    collisionFlags: number
}

export interface FCProjectileItem {
    fp_id: number
    checkProjectileId: number
    firePosId: number
    speed: number
    dir: number
    offsetLine: number
    fireNumSkip: number
    fireEventNeed: string
    projectileFlip: boolean
}

export interface FireComponentData {
    fire_component_id: number
    fireAudioName: string
    fireEventName: string
    fireOverEventName: string
    fireAnimeClips: string
    restoreAnimeClips: string
    restoreTime: number
    spliceIdleAnimeClips: string
    spliceIdleAnimeTimeScale: number
    isSpliceSprite: boolean
    onlyEmitSignal: boolean
    fireInterval: number
    fireIntervalBase: number
    fireIntervalOffset: number
    fireNum: number
    fireLength: number
    fireDirect: boolean
    useCollisionEveryPos: boolean
    readyConfirmProjectile: boolean
    checkAllLine: boolean
    checkLength: number
    checkIntervalMax: number
    checkHeight: boolean
    airFirst: boolean
    catapultFirstFar: boolean
    randomChoose: boolean
    canTargetGargantuar: boolean
    checkUse: boolean
    fireAnimeTimeScale: number
    checks: FCCheckItem[]
    fire_projectile_list: FCProjectileItem[]
}

export interface FieldFCEntity {
    index: number
    name: string
    display: string
    gridPos: { x: number; y: number }
    fire_components: FireComponentData[]
}

export interface ConfigFCItem {
    packetName: string
    configName: string
    display: string
    fc_count?: number
    fire_components?: FireComponentData[]
}

// ─── 模块级全局单例 ──────────────────────────────────────────────────────────
const plants = ref<CardInfo[]>([])
const zombies = ref<CardInfo[]>([])
const gameStatus = reactive<GameStatus>({
    in_battle: false,
    sun: 0,
    coins: 0,
    crystal: 0,
    no_fail: false,
    no_cost: false,
    no_cooldown: false,
    free_place: false,
    conveyor_full: false,
    seed_rain_fast: false,
    keep_disposable_plants: false,
    cannon_no_cooldown: false,
    no_craters: false,
    no_thunder_flash: false,
    plant_invincible: false,
    zombie_invincible: false,
    pause_spawn: false,
    time_stopped: false,
    fog_vision: false,
    vase_vision: false,
    plant_column: false,
    free_seedbank: false,
    slots: []
})

/** 场上实体摘要列表（左侧面板用） */
const fieldPlants = ref<FieldEntitySummary[]>([])
const fieldZombies = ref<FieldEntitySummary[]>([])
/** 当前选中实体的完整数据（点击后通过 iid 单独查询） */
const selectedFieldPlant = ref<FieldPlantEntity | null>(null)
const selectedFieldZombie = ref<FieldZombieEntity | null>(null)

/** 基础配置数据 */
const configPlants = ref<ConfigPlantItem[]>([])
const configZombies = ref<ConfigZombieItem[]>([])
const configProjectiles = ref<ConfigProjectileItem[]>([])

/** 开火组件数据 */
const fieldFCPlants = ref<FieldFCEntity[]>([])
const configFireComponents = ref<ConfigFCItem[]>([])
const baseOverrides = ref<unknown>(null)

/** 最近命令执行的反馈消息 */
const lastMessage = ref('')
const lastMessageType = ref<'ok' | 'error' | ''>('')

/** 是否已初始化消息监听（防止重复注册） */
let initialized = false
/** 基础配置查询模式（list=名称列表, detail/full=合并详情） */
let _configPlantsMode: 'list' | 'detail' | 'full' = 'list'
let _configZombiesMode: 'list' | 'detail' | 'full' = 'list'
let _configProjectilesMode: 'list' | 'detail' | 'full' = 'list'
let _configFCMode: 'list' | 'detail' | 'full' = 'list'
/** 缓存的 sendJSON，供定时器闭包使用 */
let _sendJSON: ((obj: Record<string, unknown>) => boolean) | null = null
/** 连接状态引用，供定时器闭包使用 */
let _isConnected: ReturnType<typeof import('./useWebSocket').useWebSocket>['isConnected'] | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function extractArray(payload: unknown, keys: string[] = []): unknown[] {
    if (Array.isArray(payload)) return payload
    if (!isRecord(payload)) return []

    for (const key of keys) {
        const value = payload[key]
        if (Array.isArray(value)) return value
    }

    for (const key of ['data', 'items', 'list', 'results', 'commands', 'plants', 'zombies', 'projectiles', 'packets']) {
        const value = payload[key]
        if (Array.isArray(value)) return value
    }

    if (['name', 'packetName', 'saveKey', 'configName', 'iid', 'fire_components'].some(key => key in payload)) {
        return [payload]
    }

    return []
}

function normalizeCardList(payload: unknown, keys: string[]): CardInfo[] {
    return extractArray(payload, keys).map(item => {
        const source = isRecord(item) ? item : { name: String(item) }
        const name = String(source.name ?? source.packetName ?? source.saveKey ?? '')
        return {
            name,
            display: String(source.display ?? source.displayName ?? source.nameCn ?? ''),
            cost: Number(source.cost ?? source.itemCost ?? 0),
        }
    }).filter(item => item.name.length > 0)
}

function normalizePacketConfigList<T extends Record<string, unknown>>(payload: unknown, keys: string[]): T[] {
    return extractArray(payload, keys).map(item => {
        const source = isRecord(item) ? { ...item } : { packetName: String(item) }
        if (source.packetName === undefined) source.packetName = source.name ?? source.saveKey ?? source.configName ?? ''
        if (source.display === undefined) source.display = source.displayName ?? source.nameCn ?? ''
        return source as T
    }).filter(item => String(item.packetName ?? item.name ?? '').length > 0)
}

function normalizeProjectileConfigList(payload: unknown): ConfigProjectileItem[] {
    return extractArray(payload, ['projectiles']).map(item => {
        const source = isRecord(item) ? { ...item } : { name: String(item) }
        if (source.name === undefined) source.name = source.packetName ?? source.saveKey ?? ''
        return source as ConfigProjectileItem
    }).filter(item => String(item.name ?? '').length > 0)
}

export function useGameState() {
    const { sendJSON, onMessage, isConnected } = useWebSocket()

    // ── 初始化消息监听（仅首次调用时注册） ──────────────────────────────────────
    if (!initialized) {
        initialized = true
        _sendJSON = sendJSON
        _isConnected = isConnected

        // 每秒自动刷新游戏状态（仅在连接时发送）
        setInterval(() => {
            if (_isConnected?.value && _sendJSON) {
                _sendJSON({ cmd: 'get_status' })
            }
        }, 1000)

        onMessage((data: unknown) => {
            const msg = data as Record<string, unknown>

            // ── connected 事件：获取植物/僵尸列表 ─────────────────────────────
            if (msg.event === 'connected') {
                const d = msg.data as Record<string, unknown>
                const incomingPlants = normalizeCardList(d, ['plants'])
                const incomingZombies = normalizeCardList(d, ['zombies'])
                if (incomingPlants.length > 0) plants.value = incomingPlants
                if (incomingZombies.length > 0) zombies.value = incomingZombies
                return
            }

            // ── 命令响应 ──────────────────────────────────────────────────────
            if (msg.status === 'ok' || msg.status === 'error') {
                lastMessage.value = (msg.message as string) || ''
                lastMessageType.value = msg.status as 'ok' | 'error'

                // get_status 响应：更新完整状态
                if (msg.cmd === 'get_status' && msg.status === 'ok') {
                    const d = msg.data as GameStatus
                    Object.assign(gameStatus, d)
                }

                if ((msg.cmd === 'set_crystal' || msg.cmd === 'add_crystal') && msg.status === 'ok' && msg.data) {
                    const d = msg.data as { value?: number }
                    if (typeof d.value === 'number') gameStatus.crystal = d.value
                }

                // query 响应：更新列表
                if (msg.cmd === 'query_plants' && msg.data) {
                    plants.value = normalizeCardList(msg.data, ['plants'])
                }
                if (msg.cmd === 'query_zombies' && msg.data) {
                    zombies.value = normalizeCardList(msg.data, ['zombies'])
                }

                // 场上实体查询响应
                // 无 filter 时返回摘要列表 {iid, name}；有 filter 时返回完整数据
                if (msg.cmd === 'query_plants_field' && msg.status === 'ok' && msg.data) {
                    const data = extractArray(msg.data, ['plants', 'entities']) as any[]
                    if (data.length === 0 || 'gridPos' in data[0]) {
                        // 完整数据（iid 查询返回）
                        if (data.length > 0) selectedFieldPlant.value = data[0] as FieldPlantEntity
                    } else {
                        // 摘要列表
                        fieldPlants.value = data as FieldEntitySummary[]
                        if (selectedFieldPlant.value && !data.some((s: any) => s.iid === selectedFieldPlant.value?.iid)) {
                            selectedFieldPlant.value = null
                        }
                    }
                }
                if (msg.cmd === 'query_zombies_field' && msg.status === 'ok' && msg.data) {
                    const data = extractArray(msg.data, ['zombies', 'entities']) as any[]
                    if (data.length === 0 || 'gridPos' in data[0]) {
                        if (data.length > 0) selectedFieldZombie.value = data[0] as FieldZombieEntity
                    } else {
                        fieldZombies.value = data as FieldEntitySummary[]
                        if (selectedFieldZombie.value && !data.some((s: any) => s.iid === selectedFieldZombie.value?.iid)) {
                            selectedFieldZombie.value = null
                        }
                    }
                }
                // 基础配置查询响应
                if (msg.cmd === 'query_config_plants' && msg.status === 'ok' && msg.data) {
                    const incoming = normalizePacketConfigList<ConfigPlantItem>(msg.data, ['plants', 'configs', 'packets'])
                    if (_configPlantsMode === 'list') {
                        configPlants.value = incoming
                    } else {
                        for (const item of incoming) {
                            const idx = configPlants.value.findIndex(c => c.packetName === item.packetName)
                            if (idx >= 0) configPlants.value[idx] = { ...configPlants.value[idx], ...item }
                            else configPlants.value.push(item)
                        }
                    }
                }
                if (msg.cmd === 'query_config_zombies' && msg.status === 'ok' && msg.data) {
                    const incoming = normalizePacketConfigList<ConfigZombieItem>(msg.data, ['zombies', 'configs', 'packets'])
                    if (_configZombiesMode === 'list') {
                        configZombies.value = incoming
                    } else {
                        for (const item of incoming) {
                            const idx = configZombies.value.findIndex(c => c.packetName === item.packetName)
                            if (idx >= 0) configZombies.value[idx] = { ...configZombies.value[idx], ...item }
                            else configZombies.value.push(item)
                        }
                    }
                }
                if (msg.cmd === 'query_config_projectiles' && msg.status === 'ok' && msg.data) {
                    const incoming = normalizeProjectileConfigList(msg.data)
                    if (_configProjectilesMode === 'list') {
                        configProjectiles.value = incoming
                    } else {
                        for (const item of incoming) {
                            const idx = configProjectiles.value.findIndex(c => c.name === item.name)
                            if (idx >= 0) configProjectiles.value[idx] = { ...configProjectiles.value[idx], ...item }
                            else configProjectiles.value.push(item)
                        }
                    }
                }

                // 开火组件查询响应
                if (msg.cmd === 'query_fire_components' && msg.status === 'ok' && msg.data) {
                    fieldFCPlants.value = extractArray(msg.data, ['plants', 'entities', 'fire_components']) as FieldFCEntity[]
                }
                if (msg.cmd === 'query_config_fire_components' && msg.status === 'ok' && msg.data) {
                    const incoming = normalizePacketConfigList<ConfigFCItem>(msg.data, ['plants', 'configs', 'fire_components', 'packets'])
                    if (_configFCMode === 'list') {
                        configFireComponents.value = incoming
                    } else {
                        for (const item of incoming) {
                            const idx = configFireComponents.value.findIndex(c => c.packetName === item.packetName)
                            if (idx >= 0) configFireComponents.value[idx] = { ...configFireComponents.value[idx], ...item }
                            else configFireComponents.value.push(item)
                        }
                    }
                }
                if (msg.cmd === 'query_base_overrides' && msg.status === 'ok' && msg.data) {
                    baseOverrides.value = msg.data
                }

                // 自动清除成功消息
                if (msg.status === 'ok') {
                    setTimeout(() => { lastMessage.value = '' }, 2000)
                }
            }
        })
    }

    // ─── 通用命令发送 ─────────────────────────────────────────────────────────
    function cmd(obj: Record<string, unknown>): boolean {
        return sendJSON(obj)
    }

    // ─── 阳光 / 金币 / 水晶 ─────────────────────────────────────────────────
    function addSun(value: number) { cmd({ cmd: 'add_sun', value }) }
    function setSun(value: number) { cmd({ cmd: 'set_sun', value }) }
    function addCoin(value: number) { cmd({ cmd: 'add_coin', value }) }
    function addCrystal(value: number) { cmd({ cmd: 'add_crystal', value }) }
    function setCrystal(value: number) { cmd({ cmd: 'set_crystal', value }) }

    // ─── 解锁 ────────────────────────────────────────────────────────────────
    function unlockAllCards() { cmd({ cmd: 'unlock_all_cards' }) }
    function unlockAllCostumes() { cmd({ cmd: 'unlock_all_costumes' }) }
    function unlockAllLevels() { cmd({ cmd: 'unlock_all_levels' }) }
    function completeAllDailyChallenges() { cmd({ cmd: 'complete_all_daily_challenges' }) }

    // ─── 战斗修改开关 ────────────────────────────────────────────────────────
    function setNoFail(enabled: boolean) { cmd({ cmd: 'set_no_fail', enabled }) }
    function setNoCost(enabled: boolean) { cmd({ cmd: 'set_no_cost', enabled }) }
    function setNoCooldown(enabled: boolean) { cmd({ cmd: 'set_no_cooldown', enabled }) }
    function setFreePlace(enabled: boolean) { cmd({ cmd: 'set_free_place', enabled }) }
    function setConveyorFull(enabled: boolean) { cmd({ cmd: 'set_conveyor_full', enabled }) }
    function setSeedRainFast(enabled: boolean) { cmd({ cmd: 'set_seed_rain_fast', enabled }) }
    function setKeepDisposablePlants(enabled: boolean) { cmd({ cmd: 'set_keep_disposable_plants', enabled }) }
    function setCannonNoCooldown(enabled: boolean) { cmd({ cmd: 'set_cannon_no_cooldown', enabled }) }
    function clearCraters() { cmd({ cmd: 'clear_craters' }) }
    function setNoCraters(enabled: boolean) { cmd({ cmd: 'set_no_craters', enabled }) }
    function setNoThunderFlash(enabled: boolean) { cmd({ cmd: 'set_no_thunder_flash', enabled }) }
    function setPlantInvincible(enabled: boolean) { cmd({ cmd: 'set_plant_invincible', enabled }) }
    function setZombieInvincible(enabled: boolean) { cmd({ cmd: 'set_zombie_invincible', enabled }) }
    function pauseSpawn(enabled: boolean) { cmd({ cmd: 'pause_spawn', enabled }) }
    function setTimeStop(enabled: boolean) { cmd({ cmd: 'set_time_stop', enabled }) }
    function setFogVision(enabled: boolean) { cmd({ cmd: 'set_fog_vision', enabled }) }
    function setVaseVision(enabled: boolean) { cmd({ cmd: 'set_vase_vision', enabled }) }
    function setPlantColumn(enabled: boolean) { cmd({ cmd: 'set_plant_column', enabled }) }
    function setFreeSeedbank(enabled: boolean) { cmd({ cmd: 'set_free_seedbank', enabled }) }
    function instantWin() { cmd({ cmd: 'instant_win' }) }

    // ─── 放置植物/僵尸 ───────────────────────────────────────────────────────
    function placePlant(name: string, x: number, y: number) {
        cmd({ cmd: 'place_plant', name, x, y })
    }
    function placeZombie(name: string, line: number, xOffset?: number) {
        const o: Record<string, unknown> = { cmd: 'place_zombie', name, line }
        if (xOffset !== undefined) o.x_offset = xOffset
        cmd(o)
    }

    // ─── 卡槽修改 ────────────────────────────────────────────────────────────
    function setSlot(slot: number, name: string) { cmd({ cmd: 'set_slot', slot, name }) }
    function setPacketCost(slot: number, cost: number) { cmd({ cmd: 'set_packet_cost', slot, cost }) }
    function setPacketCooldown(slot: number, cooldown: number) { cmd({ cmd: 'set_packet_cooldown', slot, cooldown }) }
    function setSlotCount(count: number) { cmd({ cmd: 'set_slot_count', count }) }

    // ─── 查询 ────────────────────────────────────────────────────────────────
    function getStatus() { cmd({ cmd: 'get_status' }) }
    function queryPlants() { cmd({ cmd: 'query_plants' }) }
    function queryZombies() { cmd({ cmd: 'query_zombies' }) }

    // ─── 场上实体查询 ────────────────────────────────────────────────────────
    function queryPlantsField(filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'query_plants_field' }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function queryZombiesField(filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'query_zombies_field' }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    // ─── 场上实体修改 ────────────────────────────────────────────────────────
    function modifyPlants(props: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'modify_plants', props }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function modifyZombies(props: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'modify_zombies', props }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    // ─── 场上实体动作 ────────────────────────────────────────────────────────
    function plantAction(action: string, args?: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'plant_action', action }
        if (args && Object.keys(args).length > 0) o.args = args
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function zombieAction(action: string, args?: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'zombie_action', action }
        if (args && Object.keys(args).length > 0) o.args = args
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    // ─── 基础配置查询/修改 ──────────────────────────────────────────────────────────────────
    function queryConfigPlants(filter?: EntityFilter, full?: boolean) {
        const o: Record<string, unknown> = { cmd: 'query_config_plants' }
        if (full) { o.full = true; _configPlantsMode = 'full' }
        else if (filter && Object.keys(filter).length > 0) { o.filter = filter; _configPlantsMode = 'detail' }
        else { _configPlantsMode = 'list' }
        cmd(o)
    }
    function queryConfigZombies(filter?: EntityFilter, full?: boolean) {
        const o: Record<string, unknown> = { cmd: 'query_config_zombies' }
        if (full) { o.full = true; _configZombiesMode = 'full' }
        else if (filter && Object.keys(filter).length > 0) { o.filter = filter; _configZombiesMode = 'detail' }
        else { _configZombiesMode = 'list' }
        cmd(o)
    }
    function queryConfigProjectiles(filter?: EntityFilter, full?: boolean) {
        const o: Record<string, unknown> = { cmd: 'query_config_projectiles' }
        if (full) { o.full = true; _configProjectilesMode = 'full' }
        else if (filter && Object.keys(filter).length > 0) { o.filter = filter; _configProjectilesMode = 'detail' }
        else { _configProjectilesMode = 'list' }
        cmd(o)
    }
    function modifyConfigPlants(props: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'modify_config_plants', props }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function modifyConfigZombies(props: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'modify_config_zombies', props }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function modifyConfigProjectiles(props: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'modify_config_projectiles', props }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }

    // ─── 开火组件命令 ────────────────────────────────────────────────────────
    function queryFireComponents(filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'query_fire_components' }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function queryConfigFireComponents(filter?: EntityFilter, full?: boolean) {
        const o: Record<string, unknown> = { cmd: 'query_config_fire_components' }
        if (full) { o.full = true; _configFCMode = 'full' }
        else if (filter && Object.keys(filter).length > 0) { o.filter = filter; _configFCMode = 'detail' }
        else { _configFCMode = 'list' }
        cmd(o)
    }
    function setFireRate(params: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'set_fire_rate', params }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function resetFireRate(filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'reset_fire_rate' }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function setBulletType(params: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'set_bullet_type', params }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function setFireProps(params: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'set_fire_props', params }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function setFireProjectileProps(params: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'set_fire_projectile_props', params }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function setCheckProps(params: Record<string, unknown>, filter?: EntityFilter) {
        const o: Record<string, unknown> = { cmd: 'set_check_props', params }
        if (filter && Object.keys(filter).length > 0) o.filter = filter
        cmd(o)
    }
    function setBaseFireRate(params: Record<string, unknown>) { cmd({ cmd: 'set_base_fire_rate', params }) }
    function setBaseBulletType(params: Record<string, unknown>) { cmd({ cmd: 'set_base_bullet_type', params }) }
    function setBaseFireProps(params: Record<string, unknown>) { cmd({ cmd: 'set_base_fire_props', params }) }
    function setBaseFireProjectileProps(params: Record<string, unknown>) { cmd({ cmd: 'set_base_fire_projectile_props', params }) }
    function setBaseCheckProps(params: Record<string, unknown>) { cmd({ cmd: 'set_base_check_props', params }) }
    function clearBaseOverrides(params?: Record<string, unknown>) {
        const o: Record<string, unknown> = { cmd: 'clear_base_overrides' }
        if (params && Object.keys(params).length > 0) o.params = params
        cmd(o)
    }
    function queryBaseOverrides() { cmd({ cmd: 'query_base_overrides' }) }

    return {
        // 状态
        plants,
        zombies,
        gameStatus,
        isConnected,
        lastMessage,
        lastMessageType,
        // 场上实体（摘要列表 + 选中实体详情）
        fieldPlants,
        fieldZombies,
        selectedFieldPlant,
        selectedFieldZombie,
        // 基础配置
        configPlants,
        configZombies,
        configProjectiles,
        // 阳光/金币/水晶
        addSun, setSun, addCoin, addCrystal, setCrystal,
        // 解锁
        unlockAllCards, unlockAllCostumes, unlockAllLevels, completeAllDailyChallenges,
        // 战斗
        setNoFail, setNoCost, setNoCooldown, setFreePlace, pauseSpawn, setTimeStop,
        setConveyorFull, setSeedRainFast, setKeepDisposablePlants,
        setCannonNoCooldown, clearCraters, setNoCraters, setNoThunderFlash,
        setPlantInvincible, setZombieInvincible,
        setFogVision, setVaseVision, setPlantColumn, setFreeSeedbank, instantWin,
        // 放置
        placePlant, placeZombie,
        // 卡槽
        setSlot, setPacketCost, setPacketCooldown, setSlotCount,
        // 查询
        getStatus, queryPlants, queryZombies,
        // 场上实体查询/修改/动作
        queryPlantsField, queryZombiesField,
        modifyPlants, modifyZombies,
        plantAction, zombieAction,
        // 基础配置查询/修改
        queryConfigPlants, queryConfigZombies, queryConfigProjectiles,
        modifyConfigPlants, modifyConfigZombies, modifyConfigProjectiles,
        // 开火组件
        fieldFCPlants, configFireComponents, baseOverrides,
        queryFireComponents, queryConfigFireComponents,
        setFireRate, resetFireRate, setBulletType,
        setFireProps, setFireProjectileProps, setCheckProps,
        setBaseFireRate, setBaseBulletType, setBaseFireProps,
        setBaseFireProjectileProps, setBaseCheckProps,
        clearBaseOverrides, queryBaseOverrides,
        // 通用命令
        cmd
    }
}
