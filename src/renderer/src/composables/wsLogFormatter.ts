export const MAX_WS_LOG_LINE_CHARS = 2048
const RAW_PREVIEW_CHARS = 1200

const LIST_KEYS: Record<string, string[]> = {
  query_plants: ['plants', 'items', 'list'],
  query_zombies: ['zombies', 'items', 'list'],
  query_config_plants: ['plants', 'configs', 'packets', 'items'],
  query_config_zombies: ['zombies', 'configs', 'packets', 'items'],
  query_config_projectiles: ['projectiles', 'configs', 'items'],
  query_config_fire_components: ['plants', 'configs', 'fire_components', 'items'],
  query_plants_field: ['plants', 'entities', 'items'],
  query_zombies_field: ['zombies', 'entities', 'items'],
  query_fire_components: ['plants', 'entities', 'fire_components', 'items'],
  console_list_commands: ['commands', 'items', 'list']
}

export function formatIncomingWsLog(raw: string, message: Record<string, unknown>): string | null {
  if (message.cmd === 'get_status') return null

  if (message.event === 'connected') {
    const data = asRecord(message.data)
    const buildId = String(data.mod_build_id || 'unknown')
    const plants = arrayLength(data.plants)
    const zombies = arrayLength(data.zombies)
    const catalog = data.catalog_ready === true ? 'ready' : 'loading'
    return `← connected · build=${buildId} · plants=${plants} · zombies=${zombies} · catalog=${catalog}`
  }

  if (message.event === 'catalog_status') {
    const data = asRecord(message.data)
    const state = data.catalog_ready === true ? 'ready' : data.timeout === true ? 'timeout' : 'loading'
    return `← catalog_status · ${state}`
  }

  const cmd = typeof message.cmd === 'string' ? message.cmd : ''
  const keys = LIST_KEYS[cmd]
  if (keys) {
    const count = findListCount(message.data, keys)
    const status = typeof message.status === 'string' ? message.status : 'response'
    return `← ${cmd} · ${status}${count === null ? '' : ` · ${count} items`}`
  }

  if (raw.length > RAW_PREVIEW_CHARS) {
    return `← ${raw.slice(0, RAW_PREVIEW_CHARS)}… [raw ${raw.length} chars, truncated]`
  }
  return `← ${raw}`
}

export function boundWsLogLine(value: string, maxLength = MAX_WS_LOG_LINE_CHARS): string {
  const safeMax = Math.max(32, Math.trunc(maxLength))
  if (value.length <= safeMax) return value
  const suffix = `… [${value.length} chars]`
  return `${value.slice(0, Math.max(0, safeMax - suffix.length))}${suffix}`
}

function findListCount(value: unknown, keys: string[]): number | null {
  if (Array.isArray(value)) return value.length
  const record = asRecord(value)
  for (const key of keys) {
    const candidate = record[key]
    if (Array.isArray(candidate)) return candidate.length
  }
  return null
}

function arrayLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
