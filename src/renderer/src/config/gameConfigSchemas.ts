export type GameConfigKind = 'plant' | 'zombie' | 'projectile'
export type ConfigFieldType =
  | 'number'
  | 'boolean'
  | 'text'
  | 'nullable-number'
  | 'string-array'
  | 'int-array'
  | 'vector2'
  | 'vector-array'
  | 'vector-dictionary'

export interface ConfigFieldSchema {
  key: string
  label: string
  group: string
  type: ConfigFieldType
  integer?: boolean
  step?: number
}

export interface GameConfigSchema {
  kind: GameConfigKind
  label: string
  queryCommand: 'query_config_plants' | 'query_config_zombies' | 'query_config_projectiles'
  modifyCommand: 'modify_config_plants' | 'modify_config_zombies' | 'modify_config_projectiles'
  keyField: 'packetName' | 'name'
  detailSentinel: string
  fields: ConfigFieldSchema[]
}

const commonCharacterNumbers: ConfigFieldSchema[] = [
  number('hitpoints', '生命值', '基础'),
  number('hitpointsNearDeath', '濒死生命', '基础'),
  number('height', '高度', '基础', true),
  number('homeWorld', '所属世界', '基础', true),
  number('cost', '费用', '卡片', true),
  number('costNight', '夜晚费用', '卡片', true),
  number('costRise', '费用增量', '卡片', true),
  number('costMultiple', '费用倍率', '卡片'),
  number('packetCooldown', '冷却时间', '卡片'),
  number('startingCooldown', '初始冷却', '卡片'),
  number('collisionFlags', '碰撞标志', '标志', true),
  number('maskFlags', '遮罩标志', '标志', true),
  number('unUseBuffFlags', '未使用 Buff', '标志', true),
  number('physiqueTypeFlags', '体质标志', '标志', true),
  number('elementFlags', '元素标志', '标志', true),
  number('explosionHurt', '爆炸伤害', '伤害'),
  number('smashHurt', '碾压伤害', '伤害'),
  number('dragHurt', '拖动伤害', '伤害'),
  number('spikeHurt', '尖刺伤害', '伤害'),
  number('biteHurt', '咬伤', '伤害')
]

const commonCharacterFields: ConfigFieldSchema[] = [
  ...commonCharacterNumbers,
  text('sleepTime', '睡眠时间', '基础'),
  bool('warnningLineFliter', '警戒行过滤', '行为'),
  bool('canDragIntoWater', '可拖入水', '行为'),
  bool('canImitate', '可模仿', '行为'),
  bool('canCopy', '可复制', '行为'),
  nullableNumber('overrideCost', '覆盖费用', '覆盖', true),
  nullableNumber('overridePacketCooldown', '覆盖冷却', '覆盖'),
  nullableNumber('overrideStartingCooldown', '覆盖初始冷却', '覆盖'),
  nullableNumber('overrideCostRise', '覆盖费用增量', '覆盖', true)
]

const plantFields: ConfigFieldSchema[] = [
  ...commonCharacterFields,
  number('plantGridOverrideType', '格子覆盖类型', '种植', true),
  bool('plantCoverAll', '覆盖全部', '种植'),
  bool('plantCoverSelf', '自我覆盖', '种植'),
  bool('plantCanHasSurround', '可被围绕', '种植'),
  bool('plantSurroundCanPlantWater', '周围可水种', '种植'),
  bool('plantSurroundCanHasSlot', '周围可有卡槽', '种植'),
  bool('canUsePlantfood', '可使用植物食品', '行为'),
  bool('izm2Fliter', 'IZM2 过滤', '行为'),
  arrayField('plantCover', '植物覆盖', '种植', 'string-array'),
  arrayField('plantCoverRecycle', '覆盖回收', '种植', 'int-array'),
  arrayField('plantGridType', '植物格子类型', '种植', 'int-array'),
  arrayField('extendGrid', '扩展格子', '种植', 'vector-array'),
  arrayField('extendCoverDictionary', '扩展覆盖字典', '种植', 'vector-dictionary')
]

const zombieFields: ConfigFieldSchema[] = [
  ...commonCharacterFields,
  number('physique', '体质', '僵尸', true),
  number('attack', '攻击力', '僵尸'),
  number('smashAttack', '碾压攻击', '僵尸'),
  number('weight', '重量', '僵尸', true),
  number('wavePointCost', '波次消耗点', '僵尸', true),
  text('impactAudio', '受击音效', '僵尸'),
  bool('canSpawnPlantfood', '触发植物食品', '僵尸'),
  bool('preview', '预览生成', '僵尸'),
  nullableNumber('overrideWeight', '覆盖重量', '覆盖', true),
  nullableNumber('overrideWavePointCost', '覆盖波次消耗', '覆盖', true),
  arrayField('excludeLineGridType', '排除行格类型', '生成', 'int-array'),
  arrayField('spawnLineNeed', '生成行需求', '生成', 'int-array')
]

const projectileFields: ConfigFieldSchema[] = [
  number('baseDamage', '基础伤害', '伤害'),
  number('hitChestsScale', '箱子伤害倍率', '伤害'),
  number('hitNutScale', '坚果伤害倍率', '伤害'),
  number('hitFrozenScale', '冰冻伤害倍率', '伤害'),
  number('hitPesontage', '百分比伤害', '伤害'),
  number('blockHurt', '阻挡伤害', '伤害'),
  number('catapultHeight', '弹射高度', '运动'),
  number('backDuration', '击退持续时间', '运动'),
  number('penetrateNum', '穿透数', '行为', true),
  number('damageFlags', '伤害标志', '标志', true),
  number('fireMethodFlags', '射击方法标志', '标志', true),
  number('collisionFlags', '碰撞标志', '标志', true),
  number('rotateScale', '旋转缩放', '运动'),
  bool('rotateFollowVelocity', '旋转跟随速度', '运动'),
  bool('hitBody', '击中身体', '行为'),
  bool('useRange', '使用范围', '行为'),
  bool('penetrateOverBack', '穿透后击退', '行为'),
  bool('backOutGround', '击退出地', '行为'),
  text('skinName', '皮肤名', '资源'),
  text('splatAudio', '命中音效', '资源'),
  text('rangeType', '范围类型', '行为'),
  arrayField('size', '尺寸', '几何', 'vector2'),
  arrayField('scale', '缩放', '几何', 'vector2'),
  arrayField('rangeSize', '范围大小', '几何', 'vector2')
]

export const GAME_CONFIG_SCHEMAS: Record<GameConfigKind, GameConfigSchema> = {
  plant: {
    kind: 'plant', label: '植物', queryCommand: 'query_config_plants', modifyCommand: 'modify_config_plants',
    keyField: 'packetName', detailSentinel: 'hitpoints', fields: plantFields
  },
  zombie: {
    kind: 'zombie', label: '僵尸', queryCommand: 'query_config_zombies', modifyCommand: 'modify_config_zombies',
    keyField: 'packetName', detailSentinel: 'hitpoints', fields: zombieFields
  },
  projectile: {
    kind: 'projectile', label: '射弹', queryCommand: 'query_config_projectiles', modifyCommand: 'modify_config_projectiles',
    keyField: 'name', detailSentinel: 'baseDamage', fields: projectileFields
  }
}

function number(key: string, label: string, group: string, integer = false): ConfigFieldSchema {
  return { key, label, group, type: 'number', integer, step: integer ? 1 : 0.1 }
}

function nullableNumber(key: string, label: string, group: string, integer = false): ConfigFieldSchema {
  return { key, label, group, type: 'nullable-number', integer, step: integer ? 1 : 0.1 }
}

function bool(key: string, label: string, group: string): ConfigFieldSchema {
  return { key, label, group, type: 'boolean' }
}

function text(key: string, label: string, group: string): ConfigFieldSchema {
  return { key, label, group, type: 'text' }
}

function arrayField(key: string, label: string, group: string, type: ConfigFieldType): ConfigFieldSchema {
  return { key, label, group, type }
}

export function normalizeConfigValue(field: ConfigFieldSchema, raw: unknown): unknown {
  switch (field.type) {
    case 'number': return Number(raw ?? 0)
    case 'boolean': return Boolean(raw)
    case 'text': return String(raw ?? '')
    case 'nullable-number': return { enabled: raw !== null && raw !== undefined, value: Number(raw ?? 0) }
    case 'string-array': return asArray(raw).map(String)
    case 'int-array': return asArray(raw).map(value => Number(value) || 0)
    case 'vector2': return normalizeVector(raw)
    case 'vector-array': return asArray(raw).map(normalizeVector)
    case 'vector-dictionary': return normalizeVectorDictionary(raw)
  }
}

export function serializeConfigValue(field: ConfigFieldSchema, value: unknown): unknown {
  if (field.type === 'nullable-number') {
    const model = isRecord(value) ? value : {}
    return model.enabled ? Number(model.value ?? 0) : null
  }
  if (field.type === 'number') return Number(value)
  if (field.type === 'boolean') return Boolean(value)
  if (field.type === 'text') return String(value ?? '')
  if (field.type === 'int-array') return asArray(value).map(item => Number(item) || 0)
  if (field.type === 'string-array') return asArray(value).map(String)
  if (field.type === 'vector2') return normalizeVector(value)
  if (field.type === 'vector-array') return asArray(value).map(normalizeVector)
  if (field.type === 'vector-dictionary') {
    return asArray(value).map(item => {
      const row = isRecord(item) ? item : {}
      return { x: Number(row.x) || 0, y: Number(row.y) || 0, value: String(row.value ?? '') }
    })
  }
  return value
}

function normalizeVector(raw: unknown): { x: number; y: number } {
  if (Array.isArray(raw)) return { x: Number(raw[0]) || 0, y: Number(raw[1]) || 0 }
  if (isRecord(raw)) return { x: Number(raw.x) || 0, y: Number(raw.y) || 0 }
  const parts = String(raw ?? '').replace(/[()]/g, '').split(',')
  return { x: Number(parts[0]) || 0, y: Number(parts[1]) || 0 }
}

function normalizeVectorDictionary(raw: unknown): Array<{ x: number; y: number; value: string }> {
  if (Array.isArray(raw)) {
    return raw.map(item => {
      const row = isRecord(item) ? item : {}
      return { ...normalizeVector(row), value: String(row.value ?? row.name ?? row.cover ?? '') }
    })
  }
  if (!isRecord(raw)) return []
  return Object.entries(raw).map(([key, value]) => ({ ...normalizeVector(key), value: String(value ?? '') }))
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value === null || value === undefined ? [] : [value]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
