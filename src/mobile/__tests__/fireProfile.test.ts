import { describe, expect, it } from 'vitest'
import { buildBaseFireProfileParams } from '../../renderer/src/config/fireProfile'

describe('base FireComponent profile parameters', () => {
  it('places component and entry selectors where the mod API expects them', () => {
    const result = buildBaseFireProfileParams(
      { name: 'PlantPeaShooter', fireComponentId: 2 },
      {
        continuous: true,
        fireRate: { interval: 0.05 },
        bullet: { random_pool: ['Pea', 'FirePea'], check_id: 1 },
        fireProps: { checkUse: false },
        fireProjectile: { id: 3, props: { speed: 900 } },
        check: { id: 4, props: { collisionFlags: 7 } }
      }
    )

    expect(result.params).toEqual({
      name: 'PlantPeaShooter',
      continuous: true,
      fire_rate: { interval: 0.05, fire_component_id: 2 },
      bullet: { random_pool: ['Pea', 'FirePea'], check_id: 1, fire_component_id: 2 },
      fire_props: { checkUse: false },
      fire_projectile_props: { speed: 900 },
      fp_id: 3,
      check_props: { collisionFlags: 7 },
      check_id: 4,
      fire_component_id: 2
    })
    expect(result.changed).toEqual([
      'fire_rate', 'bullet', 'fire_props', 'fire_projectile_props', 'check_props'
    ])
  })

  it('uses the global target and rejects no blocks at the UI boundary', () => {
    const result = buildBaseFireProfileParams(
      { name: '', fireComponentId: null },
      {
        continuous: false,
        fireRate: null,
        bullet: null,
        fireProps: null,
        fireProjectile: null,
        check: null
      }
    )

    expect(result.params).toEqual({ name: '*', continuous: false })
    expect(result.changed).toEqual([])
  })
})
