export type PlatformKind = 'desktop' | 'android' | 'web'

export interface AppInfo {
  appVersion: string
  appVersionCode?: number
  latestVersion?: string
  latestVersionCode?: number
  needsUpdate?: boolean
  updateCheckError?: string
  modVersion?: string
}

export interface ModStatus {
  installed: boolean
  active: boolean
  path: string
  version?: string
  activeVersion?: string
  sha256?: string
  needsUpdate: boolean
  message: string
}

export interface NativeResult {
  success: boolean
  message: string
  sha256?: string
}

export type ModInstallStage = 'preparing' | 'downloading' | 'verifying' | 'installing' | 'complete'

export interface ModInstallProgress {
  stage: ModInstallStage
  completedBytes: number
  totalBytes: number
  message: string
}

export interface StoragePermissionStatus {
  granted: boolean
  mode: 'manage_all_files' | 'saf' | 'none'
}

export interface ApkInstallPermissionStatus {
  granted: boolean
}

export interface OverlayPermissionStatus {
  granted: boolean
  running: boolean
}

export interface OverlaySettings {
  size: 'compact' | 'normal' | 'large'
  opacity: number
}

export interface GamePackageInfo {
  packageName: string
  label: string
  installed: boolean
}

export interface PlatformBridge {
  platform: PlatformKind

  getAppInfo(): Promise<AppInfo>
  installOrUpdateApp(onProgress?: (progress: ModInstallProgress) => void): Promise<NativeResult>
  getModStatus(): Promise<ModStatus>
  installOrUpdateMod(onProgress?: (progress: ModInstallProgress) => void): Promise<NativeResult>

  checkStoragePermission(): Promise<StoragePermissionStatus>
  openStoragePermissionSettings(): Promise<void>

  checkApkInstallPermission(): Promise<ApkInstallPermissionStatus>
  openApkInstallPermissionSettings(): Promise<void>

  checkOverlayPermission(): Promise<OverlayPermissionStatus>
  getOverlaySettings(): Promise<OverlaySettings>
  updateOverlaySettings(settings: OverlaySettings): Promise<NativeResult>
  openOverlayPermissionSettings(): Promise<void>
  startOverlay(): Promise<NativeResult>
  stopOverlay(): Promise<NativeResult>

  launchGame(): Promise<NativeResult>
  copyText(text: string): Promise<void>
  shareText(text: string): Promise<void>
  listGamePackages(): Promise<GamePackageInfo[]>
}
