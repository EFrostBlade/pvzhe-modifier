export interface FireRateProfileBlock {
  interval?: number
  scale?: number
}

export interface BulletProfileBlock {
  bullet?: string
  random?: boolean
  random_pool?: string[]
  check_id: number
}

export interface IndexedPropsProfileBlock {
  id: number
  props: Record<string, unknown>
}

export interface BaseFireProfileDraft {
  continuous: boolean
  fireRate: FireRateProfileBlock | null
  bullet: BulletProfileBlock | null
  fireProps: Record<string, unknown> | null
  fireProjectile: IndexedPropsProfileBlock | null
  check: IndexedPropsProfileBlock | null
}

export interface BaseFireProfileTarget {
  name: string
  fireComponentId: number | null
}

export interface BuiltBaseFireProfile {
  params: Record<string, unknown>
  changed: string[]
}

export function buildBaseFireProfileParams(
  target: BaseFireProfileTarget,
  draft: BaseFireProfileDraft
): BuiltBaseFireProfile {
  const params: Record<string, unknown> = {
    name: target.name.trim() || '*',
    continuous: draft.continuous
  }
  const changed: string[] = []
  const component = target.fireComponentId

  if (draft.fireRate) {
    params.fire_rate = withComponent(draft.fireRate, component)
    changed.push('fire_rate')
  }
  if (draft.bullet) {
    params.bullet = withComponent(draft.bullet, component)
    changed.push('bullet')
  }
  if (draft.fireProps && Object.keys(draft.fireProps).length > 0) {
    params.fire_props = { ...draft.fireProps }
    changed.push('fire_props')
  }
  if (draft.fireProjectile && Object.keys(draft.fireProjectile.props).length > 0) {
    params.fire_projectile_props = { ...draft.fireProjectile.props }
    params.fp_id = draft.fireProjectile.id
    changed.push('fire_projectile_props')
  }
  if (draft.check && Object.keys(draft.check.props).length > 0) {
    params.check_props = { ...draft.check.props }
    params.check_id = draft.check.id
    changed.push('check_props')
  }
  if (component !== null) params.fire_component_id = component

  return { params, changed }
}

function withComponent<T extends object>(value: T, component: number | null): T & { fire_component_id?: number } {
  return component === null ? { ...value } : { ...value, fire_component_id: component }
}
