import { describe, expect, it } from 'vitest'
import { WORKSPACE_ROUTES, useOverlayNavigation } from '../useOverlayNavigation'

describe('overlay navigation', () => {
  it('contains every planned workspace category', () => {
    expect(WORKSPACE_ROUTES.map(route => route.id)).toEqual([
      'resources', 'battle', 'cards', 'unlock', 'attributes',
      'fire', 'field', 'console', 'diagnostics', 'settings'
    ])
  })

  it('keeps route history and breadcrumbs', () => {
    const navigation = useOverlayNavigation()
    navigation.openRoute('attributes')
    expect(navigation.currentRouteId.value).toBe('attributes')
    expect(navigation.breadcrumbs.value.map(item => item.title)).toEqual(['工作台', '基础属性'])

    navigation.openRoute('fire')
    navigation.goBack()
    expect(navigation.currentRouteId.value).toBe('attributes')

    navigation.goHome()
    expect(navigation.currentRouteId.value).toBe('home')
  })
})
