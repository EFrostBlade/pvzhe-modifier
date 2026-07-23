import { computed, ref } from 'vue'
import type { OverlayWindowMode, OverlayWindowState } from './overlayNative'

export type WorkspaceRouteId =
  | 'home'
  | 'resources'
  | 'battle'
  | 'cards'
  | 'unlock'
  | 'attributes'
  | 'fire'
  | 'field'
  | 'console'
  | 'diagnostics'
  | 'settings'

export type WorkspaceRouteTone = 'blue' | 'green' | 'amber' | 'red' | 'cyan' | 'slate'

export interface WorkspaceRouteDefinition {
  id: Exclude<WorkspaceRouteId, 'home'>
  title: string
  icon: string
  tone: WorkspaceRouteTone
}

export const WORKSPACE_ROUTES: WorkspaceRouteDefinition[] = [
  { id: 'resources', title: '资源', icon: 'resources', tone: 'amber' },
  { id: 'battle', title: '战斗', icon: 'battle', tone: 'red' },
  { id: 'cards', title: '卡槽与场地', icon: 'cards', tone: 'green' },
  { id: 'unlock', title: '存档与解锁', icon: 'unlock', tone: 'blue' },
  { id: 'attributes', title: '基础属性', icon: 'attributes', tone: 'cyan' },
  { id: 'fire', title: '开火组件', icon: 'fire', tone: 'amber' },
  { id: 'field', title: '场上查询', icon: 'field', tone: 'green' },
  { id: 'console', title: '游戏控制台', icon: 'console', tone: 'slate' },
  { id: 'diagnostics', title: '诊断与日志', icon: 'diagnostics', tone: 'blue' },
  { id: 'settings', title: '悬浮窗设置', icon: 'settings', tone: 'slate' }
]

export function useOverlayNavigation() {
  const mode = ref<OverlayWindowMode>('compact')
  const currentRouteId = ref<WorkspaceRouteId>('home')
  const history = ref<WorkspaceRouteId[]>([])

  const currentRoute = computed(() => {
    if (currentRouteId.value === 'home') return null
    return WORKSPACE_ROUTES.find(route => route.id === currentRouteId.value) ?? null
  })
  const breadcrumbs = computed(() => currentRoute.value
    ? [{ id: 'home' as const, title: '工作台' }, { id: currentRoute.value.id, title: currentRoute.value.title }]
    : [{ id: 'home' as const, title: '工作台' }]
  )

  function openRoute(id: WorkspaceRouteId) {
    if (id === currentRouteId.value) return
    history.value.push(currentRouteId.value)
    currentRouteId.value = id
  }

  function goBack() {
    currentRouteId.value = history.value.pop() ?? 'home'
  }

  function goHome() {
    if (currentRouteId.value !== 'home') history.value.push(currentRouteId.value)
    currentRouteId.value = 'home'
  }

  function syncWindowState(state: OverlayWindowState) {
    mode.value = state.mode
  }

  function requestMode(nextMode: OverlayWindowMode) {
    if (window.OverlayWsCheat) {
      window.OverlayWsCheat.setWindowMode(nextMode)
      return
    }
    mode.value = nextMode
  }

  return {
    mode,
    currentRouteId,
    currentRoute,
    breadcrumbs,
    openRoute,
    goBack,
    goHome,
    syncWindowState,
    requestMode
  }
}
