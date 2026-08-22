export type OverlayWindowMode = 'compact' | 'workspace'
export type OverlaySize = 'compact' | 'normal' | 'large'

export interface OverlayWindowState {
  mode: OverlayWindowMode
  collapsed: boolean
  size?: OverlaySize
  opacity?: number
  width?: number
  height?: number
  x?: number
  y?: number
}

export interface OverlayNativeApi {
  collapse(): void
  close(): void
  getSettings(): string
  updateSettings(size: string, opacity: number): void
  getNotificationQuickAction(): string
  updateNotificationQuickAction(actionId: string, label: string): void
  takeNotificationQuickActions(): string
  reportNotificationQuickAction(text: string): void
  setInputFocus(enabled: boolean): void
  setWindowMode(mode: OverlayWindowMode): void
  getWindowState(): string
  getLanScanTargets(): string
  copyText(text: string): void
  shareText(text: string): void
}

declare global {
  interface Window {
    OverlayWsCheat?: OverlayNativeApi
    __wscheatRequestCompact?: () => boolean
    __wscheatRequestClose?: () => boolean
  }

  interface WindowEventMap {
    'wscheat:window-mode': CustomEvent<OverlayWindowState>
    'wscheat:notification-action-pending': Event
  }
}

export function readNativeWindowState(): OverlayWindowState | null {
  try {
    const raw = window.OverlayWsCheat?.getWindowState()
    if (!raw) return null
    const state = JSON.parse(raw) as Partial<OverlayWindowState>
    if (state.mode !== 'compact' && state.mode !== 'workspace') return null
    return {
      ...state,
      mode: state.mode,
      collapsed: Boolean(state.collapsed)
    }
  } catch {
    return null
  }
}
