export type PlatformKind = 'desktop' | 'android' | 'web'

export interface AppInfo {
  appVersion: string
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

export interface StoragePermissionStatus {
  granted: boolean
  mode: 'manage_all_files' | 'saf' | 'none'
}

export interface ApkInstallPermissionStatus {
  granted: boolean
}

export interface GamePackageInfo {
  packageName: string
  label: string
  installed: boolean
}

export interface PlatformBridge {
  platform: PlatformKind

  getAppInfo(): Promise<AppInfo>
  getModStatus(): Promise<ModStatus>
  installOrUpdateMod(): Promise<NativeResult>

  checkStoragePermission(): Promise<StoragePermissionStatus>
  openStoragePermissionSettings(): Promise<void>

  checkApkInstallPermission(): Promise<ApkInstallPermissionStatus>
  openApkInstallPermissionSettings(): Promise<void>

  launchGame(): Promise<NativeResult>
  copyText(text: string): Promise<void>
  shareText(text: string): Promise<void>
  listGamePackages(): Promise<GamePackageInfo[]>
}
