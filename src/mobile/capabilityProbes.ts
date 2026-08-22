export type BattleProbeCommand =
  | 'no_fail_probe'
  | 'conveyor_probe'
  | 'seed_rain_probe'
  | 'pause_spawn_probe'
  | 'cannon_probe'
  | 'free_seedbank_probe'
  | 'vase_preview_overlay_probe'
  | 'instant_win_probe'

export type ProbeAvailability = {
  checked: boolean
  available: boolean
  reason: string
}

export const BATTLE_PROBE_COMMANDS: readonly BattleProbeCommand[] = [
  'no_fail_probe',
  'conveyor_probe',
  'seed_rain_probe',
  'pause_spawn_probe',
  'cannon_probe',
  'free_seedbank_probe',
  'vase_preview_overlay_probe',
  'instant_win_probe'
]

export function isBattleProbeCommand(value: unknown): value is BattleProbeCommand {
  return typeof value === 'string' && BATTLE_PROBE_COMMANDS.includes(value as BattleProbeCommand)
}

export function resolveProbeAvailability(
  cmd: BattleProbeCommand,
  msg: Record<string, unknown>
): ProbeAvailability {
  if (msg.status !== 'ok' || !isRecord(msg.data)) {
    return { checked: true, available: false, reason: String(msg.message || '探针失败') }
  }

  const data = msg.data
  if (cmd === 'no_fail_probe') {
    const available = nestedBoolean(data, 'fail_area', 'exists')
      || nestedBoolean(data, 'native_debug', 'command_manager_exists')
    return { checked: true, available, reason: available ? '' : '未找到失败保护入口' }
  }
  if (cmd === 'conveyor_probe') {
    const available = nestedBoolean(data, 'feature', 'exists')
      && nestedBoolean(data, 'feature', 'running')
      && nestedBoolean(data, 'feature', 'has_spawn')
      && nestedBoolean(data, 'manager', 'exists')
    return { checked: true, available, reason: available ? '' : '当前无传送带' }
  }
  if (cmd === 'seed_rain_probe') {
    const available = nestedBoolean(data, 'feature', 'exists') && nestedBoolean(data, 'config', 'exists')
    return { checked: true, available, reason: available ? '' : '当前无种子雨' }
  }
  if (cmd === 'pause_spawn_probe') {
    const available = data.controller_exists === true
    return { checked: true, available, reason: available ? '' : '当前非 Wave 刷怪' }
  }
  if (cmd === 'cannon_probe') {
    const available = Number(data.count || 0) > 0 || Number(data.definition_count || 0) > 0
    return { checked: true, available, reason: available ? '' : '未找到炮类代理' }
  }
  if (cmd === 'instant_win_probe') {
    const supported = data.supported === true
    const canFinish = data.can_finish === true
    const alreadyAwarded = data.award_create === true
    const available = supported && canFinish && !alreadyAwarded
    const reason = !supported
      ? String(data.unsupported_reason || '当前流程不支持')
      : alreadyAwarded
        ? '关卡已进入奖励结算'
        : !canFinish
          ? '当前仍有待处理战斗操作'
          : ''
    return { checked: true, available, reason }
  }
  if (cmd === 'vase_preview_overlay_probe') {
    const available = data.native_path_used === true && data.mode === 'native_plantern_light'
    return { checked: true, available, reason: available ? '' : '原生花瓶预览路径不可用' }
  }
  if (cmd === 'free_seedbank_probe') {
    const configAvailable = nestedBoolean(data, 'config', 'exists')
    const seedBankAvailable = nestedBoolean(data, 'seed_bank', 'exists')
    const nativeDebugAvailable = nestedBoolean(data, 'native_debug', 'command_manager_exists')
    const available = configAvailable || seedBankAvailable || nativeDebugAvailable
    return { checked: true, available, reason: available ? '' : '未找到关卡选卡配置或 SeedBank' }
  }
  return { checked: true, available: false, reason: '当前流程不可用' }
}

function nestedBoolean(value: Record<string, unknown>, key: string, childKey: string) {
  const child = value[key]
  return isRecord(child) && child[childKey] === true
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
