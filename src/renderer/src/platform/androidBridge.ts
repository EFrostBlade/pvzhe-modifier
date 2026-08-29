import type {
  ApkInstallPermissionStatus,
  AppInfo,
  GamePackageInfo,
  LocalModSourceStatus,
  ModBackupStatus,
  ModDownloadResumeStatus,
  ModExportStatus,
  ModInstallProgress,
  ModCompatibility,
  ModStatus,
  NativeResult,
  NotificationPermissionStatus,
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
  invoke?(requestJson: string): string
  invokeAsync?(requestJson: string): void
  cancelModInstall?(): boolean
}

declare global {
  interface Window {
    AndroidWsCheat?: AndroidNative
    __wscheatAndroidNativeResponse?: (requestId: string, responseJson: string) => void
    __wscheatAndroidNativeProgress?: (requestId: string, progressJson: string) => void
  }
}

let nextId = 1
const ASYNC_TIMEOUT_MS = 10 * 60 * 1000
const pendingRequests = new Map<string, {
  resolve(value: unknown): void
  reject(reason: unknown): void
  timer: ReturnType<typeof setTimeout>
  onProgress?: (progress: ModInstallProgress) => void
}>()

function parseResponse<T>(raw: string): T {
  const response = JSON.parse(raw) as AndroidNativeResponse<T>
  if (!response.ok) throw new Error(response.error || 'NativeBridge 调用失败')
  return response.data as T
}

window.__wscheatAndroidNativeResponse = (requestId, responseJson) => {
  const pending = pendingRequests.get(requestId)
  if (!pending) return
  pendingRequests.delete(requestId)
  clearTimeout(pending.timer)
  try {
    pending.resolve(parseResponse<unknown>(responseJson))
  } catch (error) {
    pending.reject(error)
  }
}

window.__wscheatAndroidNativeProgress = (requestId, progressJson) => {
  const pending = pendingRequests.get(requestId)
  if (!pending?.onProgress) return
  try {
    pending.onProgress(JSON.parse(progressJson) as ModInstallProgress)
  } catch {
    // Ignore malformed progress; the final native response remains authoritative.
  }
}

function invokeAndroid<T>(
  method: string,
  params: Record<string, unknown> = {},
  onProgress?: (progress: ModInstallProgress) => void
): Promise<T> {
  const native = window.AndroidWsCheat
  if (!native) return Promise.reject(new Error('Android NativeBridge 不可用'))

  const id = String(nextId++)
  const requestJson = JSON.stringify({ id, method, params })
  if (native.invokeAsync) {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(id)
        reject(new Error(`NativeBridge 调用超时: ${method}`))
      }, ASYNC_TIMEOUT_MS)
      pendingRequests.set(id, {
        resolve: value => resolve(value as T),
        reject,
        timer,
        onProgress
      })
      try {
        native.invokeAsync?.(requestJson)
      } catch (error) {
        pendingRequests.delete(id)
        clearTimeout(timer)
        reject(error)
      }
    })
  }
  if (!native.invoke) return Promise.reject(new Error('Android NativeBridge 没有可用调用入口'))
  return Promise.resolve(parseResponse<T>(native.invoke(requestJson)))
}

export const androidBridge: PlatformBridge = {
  platform: 'android',
  getAppInfo: () => invokeAndroid<AppInfo>('getAppInfo'),
  installOrUpdateApp: onProgress => invokeAndroid<NativeResult>('installOrUpdateApp', {}, onProgress),
  getModStatus: () => invokeAndroid<ModStatus>('getModStatus'),
  getModBackupStatus: () => invokeAndroid<ModBackupStatus>('getModBackupStatus'),
  getModDownloadResumeStatus: () => invokeAndroid<ModDownloadResumeStatus>('getModDownloadResumeStatus'),
  getModExportStatus: () => invokeAndroid<ModExportStatus>('getModExportStatus'),
  checkModCompatibility: source => invokeAndroid<ModCompatibility>('checkModCompatibility', { source }),
  installOrUpdateMod: (onProgress, compatibilityOverride = {}) => invokeAndroid<NativeResult>(
    'installOrUpdateMod',
    { ...compatibilityOverride },
    onProgress
  ),
  cancelModInstall: () => {
    const native = window.AndroidWsCheat
    if (!native?.cancelModInstall) return Promise.resolve(false)
    try {
      return Promise.resolve(native.cancelModInstall())
    } catch (error) {
      return Promise.reject(error)
    }
  },
  getLocalModSource: () => invokeAndroid<LocalModSourceStatus>('getLocalModSource'),
  openLocalModFilePicker: () => invokeAndroid<void>('openLocalModFilePicker'),
  installLocalMod: (onProgress, compatibilityOverride = {}) => invokeAndroid<NativeResult>(
    'installLocalMod',
    { ...compatibilityOverride },
    onProgress
  ),
  restoreModBackup: () => invokeAndroid<NativeResult>('restoreModBackup'),
  openModExportFilePicker: () => invokeAndroid<void>('openModExportFilePicker'),
  checkStoragePermission: () => invokeAndroid<StoragePermissionStatus>('checkStoragePermission'),
  openStoragePermissionSettings: () => invokeAndroid<void>('openStoragePermissionSettings'),
  openModStorageDirectoryPicker: () => invokeAndroid<void>('openModStorageDirectoryPicker'),
  checkApkInstallPermission: () => invokeAndroid<ApkInstallPermissionStatus>('checkApkInstallPermission'),
  openApkInstallPermissionSettings: () => invokeAndroid<void>('openApkInstallPermissionSettings'),
  checkNotificationPermission: () => invokeAndroid<NotificationPermissionStatus>('checkNotificationPermission'),
  requestNotificationPermission: () => invokeAndroid<NativeResult>('requestNotificationPermission'),
  checkOverlayPermission: () => invokeAndroid<OverlayPermissionStatus>('checkOverlayPermission'),
  getOverlaySettings: () => invokeAndroid<OverlaySettings>('getOverlaySettings'),
  updateOverlaySettings: settings => invokeAndroid<NativeResult>('updateOverlaySettings', { ...settings }),
  openOverlayPermissionSettings: () => invokeAndroid<void>('openOverlayPermissionSettings'),
  startOverlay: () => invokeAndroid<NativeResult>('startOverlay'),
  stopOverlay: () => invokeAndroid<NativeResult>('stopOverlay'),
  requestQuickSettingsTile: () => invokeAndroid<NativeResult>('requestQuickSettingsTile'),
  launchGame: () => invokeAndroid<NativeResult>('launchGame'),
  copyText: text => invokeAndroid<void>('copyText', { text }),
  shareText: text => invokeAndroid<void>('shareText', { text }),
  listGamePackages: () => invokeAndroid<GamePackageInfo[]>('listGamePackages')
}
