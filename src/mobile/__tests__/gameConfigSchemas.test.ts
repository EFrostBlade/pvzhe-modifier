import { describe, expect, it } from 'vitest'
import {
  GAME_CONFIG_SCHEMAS,
  normalizeConfigValue,
  serializeConfigValue,
  type ConfigFieldSchema
} from '../../renderer/src/config/gameConfigSchemas'

function field(kind: keyof typeof GAME_CONFIG_SCHEMAS, key: string): ConfigFieldSchema {
  const result = GAME_CONFIG_SCHEMAS[kind].fields.find(item => item.key === key)
  if (!result) throw new Error(`missing schema field ${kind}.${key}`)
  return result
}

describe('game config schemas', () => {
  it('normalizes and serializes nullable overrides', () => {
    const schema = field('plant', 'overrideCost')
    expect(normalizeConfigValue(schema, null)).toEqual({ enabled: false, value: 0 })
    expect(normalizeConfigValue(schema, 125)).toEqual({ enabled: true, value: 125 })
    expect(serializeConfigValue(schema, { enabled: false, value: 75 })).toBeNull()
    expect(serializeConfigValue(schema, { enabled: true, value: 75 })).toBe(75)
  })

  it('uses structured vectors instead of JSON text', () => {
    const vector = field('projectile', 'rangeSize')
    const vectors = field('plant', 'extendGrid')
    expect(normalizeConfigValue(vector, '(3.5, 4)')).toEqual({ x: 3.5, y: 4 })
    expect(normalizeConfigValue(vectors, [[1, 2], { x: 3, y: 4 }])).toEqual([
      { x: 1, y: 2 },
      { x: 3, y: 4 }
    ])
  })

  it('serializes vector dictionary rows for the mod command caster', () => {
    const schema = field('plant', 'extendCoverDictionary')
    expect(normalizeConfigValue(schema, { '(1, 2)': 'PlantWallnut' })).toEqual([
      { x: 1, y: 2, value: 'PlantWallnut' }
    ])
    expect(serializeConfigValue(schema, [{ x: 5, y: 6, value: 'PlantPot' }])).toEqual([
      { x: 5, y: 6, value: 'PlantPot' }
    ])
  })
})
