import type {
  ApkInstallPermissionStatus,
  AppInfo,
  GamePackageInfo,
  ModStatus,
  NativeResult,
  OverlayPermissionStatus,
  OverlaySettings,
  PlatformBridge,
  StoragePermissionStatus
} from './bridge'

interface AndroidNativeResponse<T> {
  id?: string
  ok: boolean
  data?: T
  error?: string
}

type AndroidNative = {
  invoke(requestJson: string): string
}

declare global {
  interface Window {
    AndroidWsCheat?: AndroidNative
  }
}

let nextId = 1

function invokeAndroid<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const native = window.AndroidWsCheat
  if (!native) return Promise.reject(new Error('Android NativeBridge 不可用'))

  const id = String(nextId++)
  const raw = native.invoke(JSON.stringify({ id, method, params }))
  const response = JSON.parse(raw) as AndroidNativeResponse<T>
  if (!response.ok) {
    throw new Error(response.error || 'NativeBridge 调用失败')
  }
  return Promise.resolve(response.data as T)
}

export const androidBridge: PlatformBridge = {
  platform: 'android',
  getAppInfo: () => invokeAndroid<AppInfo>('getAppInfo'),
  getModStatus: () => invokeAndroid<ModStatus>('getModStatus'),
  installOrUpdateMod: () => invokeAndroid<NativeResult>('installOrUpdateMod'),
  checkStoragePermission: () => invokeAndroid<StoragePermissionStatus>('checkStoragePermission'),
  openStoragePermissionSettings: () => invokeAndroid<void>('openStoragePermissionSettings'),
  checkApkInstallPermission: () => invokeAndroid<ApkInstallPermissionStatus>('checkApkInstallPermission'),
  openApkInstallPermissionSettings: () => invokeAndroid<void>('openApkInstallPermissionSettings'),
  checkOverlayPermission: () => invokeAndroid<OverlayPermissionStatus>('checkOverlayPermission'),
  getOverlaySettings: () => invokeAndroid<OverlaySettings>('getOverlaySettings'),
  updateOverlaySettings: settings => invokeAndroid<NativeResult>('updateOverlaySettings', settings),
  openOverlayPermissionSettings: () => invokeAndroid<void>('openOverlayPermissionSettings'),
  startOverlay: () => invokeAndroid<NativeResult>('startOverlay'),
  stopOverlay: () => invokeAndroid<NativeResult>('stopOverlay'),
  launchGame: () => invokeAndroid<NativeResult>('launchGame'),
  copyText: text => invokeAndroid<void>('copyText', { text }),
  shareText: text => invokeAndroid<void>('shareText', { text }),
  listGamePackages: () => invokeAndroid<GamePackageInfo[]>('listGamePackages')
}
