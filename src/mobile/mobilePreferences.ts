import type { GameStatus } from '@/composables/useGameState'

export type QuickActionTone = 'normal' | 'good' | 'warn' | 'danger'
export type QuickActionCategory = '资源' | '战斗' | '特殊'
export type BooleanStatusKey = {
  [K in keyof GameStatus]: GameStatus[K] extends boolean ? K : never
}[keyof GameStatus]

export interface MobileQuickActionDefinition {
  id: string
  label: string
  category: QuickActionCategory
  tone: QuickActionTone
  cmd: string
  payload?: Record<string, unknown>
  statusKey?: BooleanStatusKey
  experimental?: boolean
}

export interface RecentCard {
  name: string
  type: 'plant' | 'zombie'
  display: string
  usedAt: number
}

export const QUICK_ACTIONS_STORAGE_KEY = 'pvzhe.mobile.quickActions'
export const RECENT_CARDS_STORAGE_KEY = 'pvzhe.mobile.recentCards'

export const mobileQuickActionCatalog: MobileQuickActionDefinition[] = [
  { id: 'sun_50', label: '+50 阳光', category: '资源', tone: 'normal', cmd: 'add_sun', payload: { value: 50 } },
  { id: 'sun_500', label: '+500 阳光', category: '资源', tone: 'normal', cmd: 'add_sun', payload: { value: 500 } },
  { id: 'sun_5000', label: '+5000 阳光', category: '资源', tone: 'normal', cmd: 'add_sun', payload: { value: 5000 } },
  { id: 'sun_max', label: '阳光拉满', category: '资源', tone: 'normal', cmd: 'set_sun', payload: { value: 9999 } },
  { id: 'coin_5000', label: '+5000 金币', category: '资源', tone: 'good', cmd: 'add_coin', payload: { value: 5000 } },
  { id: 'crystal_10', label: '+10 水晶', category: '资源', tone: 'good', cmd: 'add_crystal', payload: { value: 10 } },
  { id: 'no_cooldown', label: '无冷却', category: '战斗', tone: 'good', cmd: 'set_no_cooldown', statusKey: 'no_cooldown' },
  { id: 'no_cost', label: '免费种植', category: '战斗', tone: 'good', cmd: 'set_no_cost', statusKey: 'no_cost' },
  { id: 'no_fail', label: '不会失败', category: '战斗', tone: 'good', cmd: 'set_no_fail', statusKey: 'no_fail' },
  { id: 'free_place', label: '自由放置', category: '战斗', tone: 'warn', cmd: 'set_free_place', statusKey: 'free_place' },
  { id: 'pause_spawn', label: '暂停刷怪', category: '战斗', tone: 'warn', cmd: 'pause_spawn', statusKey: 'pause_spawn' },
  { id: 'cannon_no_cooldown', label: '炮类无冷却', category: '战斗', tone: 'good', cmd: 'set_cannon_no_cooldown', statusKey: 'cannon_no_cooldown' },
  { id: 'conveyor_full', label: '传送带填满', category: '战斗', tone: 'warn', cmd: 'set_conveyor_full', statusKey: 'conveyor_full' },
  { id: 'seed_rain_fast', label: '种子雨极速', category: '战斗', tone: 'warn', cmd: 'set_seed_rain_fast', statusKey: 'seed_rain_fast' },
  { id: 'free_seedbank', label: '自由选卡', category: '特殊', tone: 'warn', cmd: 'set_free_seedbank', statusKey: 'free_seedbank' },
  { id: 'fog_vision', label: '浓雾透视', category: '特殊', tone: 'warn', cmd: 'set_fog_vision', statusKey: 'fog_vision' },
  { id: 'vase_preview_overlay', label: '固定内容花瓶预览', category: '特殊', tone: 'warn', cmd: 'set_vase_preview_overlay', statusKey: 'vase_preview_overlay', experimental: true },
  { id: 'plant_column', label: '竖排种植', category: '特殊', tone: 'warn', cmd: 'set_plant_column', statusKey: 'plant_column' },
  { id: 'no_thunder_flash', label: '屏蔽雷电', category: '特殊', tone: 'warn', cmd: 'set_no_thunder_flash', statusKey: 'no_thunder_flash' },
  { id: 'clear_craters', label: '清除弹坑', category: '战斗', tone: 'warn', cmd: 'clear_craters' },
  { id: 'instant_win', label: '直接胜利', category: '战斗', tone: 'danger', cmd: 'instant_win' }
]

export const defaultQuickActionIds = [
  'sun_500',
  'coin_5000',
  'no_cooldown',
  'no_cost',
  'free_place',
  'pause_spawn',
  'cannon_no_cooldown',
  'instant_win'
]

const quickActionMap = new Map(mobileQuickActionCatalog.map(action => [action.id, action]))

export function loadQuickActionIds(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(QUICK_ACTIONS_STORAGE_KEY) || '[]') as unknown
    if (!Array.isArray(parsed)) return [...defaultQuickActionIds]
    const valid = uniqueStrings(parsed).filter(id => quickActionMap.has(id)).slice(0, 12)
    return valid.length > 0 ? valid : [...defaultQuickActionIds]
  } catch {
    return [...defaultQuickActionIds]
  }
}

export function saveQuickActionIds(ids: string[]): string[] {
  const valid = uniqueStrings(ids).filter(id => quickActionMap.has(id)).slice(0, 12)
  const result = valid.length > 0 ? valid : [...defaultQuickActionIds]
  localStorage.setItem(QUICK_ACTIONS_STORAGE_KEY, JSON.stringify(result))
  return result
}

export function resolveQuickActions(ids: string[]): MobileQuickActionDefinition[] {
  return ids.map(id => quickActionMap.get(id)).filter((item): item is MobileQuickActionDefinition => Boolean(item))
}

export function buildQuickActionCommand(action: MobileQuickActionDefinition, gameStatus: GameStatus) {
  const command: Record<string, unknown> = { cmd: action.cmd, ...(action.payload || {}) }
  if (action.statusKey) command.enabled = !Boolean(gameStatus[action.statusKey])
  return command
}

export function loadRecentCards(): RecentCard[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_CARDS_STORAGE_KEY) || '[]') as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.map(normalizeRecentCard).filter((item): item is RecentCard => item !== null).slice(0, 12)
  } catch {
    return []
  }
}

export function rememberRecentCard(card: Omit<RecentCard, 'usedAt'>): RecentCard[] {
  const current = loadRecentCards().filter(item => item.name !== card.name)
  const result = [{ ...card, usedAt: Date.now() }, ...current].slice(0, 12)
  localStorage.setItem(RECENT_CARDS_STORAGE_KEY, JSON.stringify(result))
  return result
}

function uniqueStrings(values: unknown[]) {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    if (typeof value !== 'string' || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function normalizeRecentCard(value: unknown): RecentCard | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const item = value as Record<string, unknown>
  if (typeof item.name !== 'string' || !item.name) return null
  const type = item.type === 'zombie' ? 'zombie' : 'plant'
  return {
    name: item.name,
    type,
    display: typeof item.display === 'string' ? item.display : item.name,
    usedAt: typeof item.usedAt === 'number' ? item.usedAt : 0
  }
}
