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
  filePresent?: boolean
  integrity?: 'missing' | 'valid' | 'invalid' | 'unreadable'
  active: boolean
  path: string
  version?: string
  activeVersion?: string
  sha256?: string
  storageMode?: 'manage_all_files' | 'saf' | 'none'
  needsUpdate: boolean
  message: string
}

export interface NativeResult {
  success: boolean
  message: string
  sha256?: string
}

export type ModInstallSource = 'mod' | 'local_mod'

export interface ModCompatibility {
  compatible: boolean
  gameVersion: string
  supportedGameVersions: string[]
  source: 'remote' | 'local' | 'bundled' | 'unknown'
  packageSha256: string
  warning?: string
}

export interface ModInstallCompatibilityOverride {
  allowUnsupportedGameVersion?: boolean
  confirmedGameVersion?: string
  confirmedPackageSha256?: string
}

export interface LocalModSourceStatus {
  selected: boolean
  displayName: string
  size: number
  message: string
}

export interface ModBackupStatus {
  available: boolean
  message: string
}

export interface ModDownloadResumeStatus {
  available: boolean
  downloadedBytes: number
  version?: string
  message: string
}

export interface ModExportStatus {
  state: 'idle' | 'selecting' | 'exporting' | 'complete' | 'error'
  displayName: string
  size: number
  sha256?: string
  message: string
}

export type ModInstallStage = 'preparing' | 'downloading' | 'copying' | 'verifying' | 'installing' | 'complete'

export interface ModInstallProgress {
  stage: ModInstallStage
  completedBytes: number
  totalBytes: number
  message: string
}

export interface StoragePermissionStatus {
  granted: boolean
  mode: 'manage_all_files' | 'saf' | 'none'
  message?: string
}

export interface ApkInstallPermissionStatus {
  granted: boolean
}

export interface NotificationPermissionStatus {
  supported: boolean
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
  getModBackupStatus(): Promise<ModBackupStatus>
  getModDownloadResumeStatus(): Promise<ModDownloadResumeStatus>
  getModExportStatus(): Promise<ModExportStatus>
  checkModCompatibility(source: ModInstallSource): Promise<ModCompatibility>
  installOrUpdateMod(
    onProgress?: (progress: ModInstallProgress) => void,
    compatibilityOverride?: ModInstallCompatibilityOverride
  ): Promise<NativeResult>
  cancelModInstall(): Promise<boolean>
  getLocalModSource(): Promise<LocalModSourceStatus>
  openLocalModFilePicker(): Promise<void>
  installLocalMod(
    onProgress?: (progress: ModInstallProgress) => void,
    compatibilityOverride?: ModInstallCompatibilityOverride
  ): Promise<NativeResult>
  restoreModBackup(): Promise<NativeResult>
  openModExportFilePicker(): Promise<void>

  checkStoragePermission(): Promise<StoragePermissionStatus>
  openStoragePermissionSettings(): Promise<void>
  openModStorageDirectoryPicker(): Promise<void>

  checkApkInstallPermission(): Promise<ApkInstallPermissionStatus>
  openApkInstallPermissionSettings(): Promise<void>

  checkNotificationPermission(): Promise<NotificationPermissionStatus>
  requestNotificationPermission(): Promise<NativeResult>

  checkOverlayPermission(): Promise<OverlayPermissionStatus>
  getOverlaySettings(): Promise<OverlaySettings>
  updateOverlaySettings(settings: OverlaySettings): Promise<NativeResult>
  openOverlayPermissionSettings(): Promise<void>
  startOverlay(): Promise<NativeResult>
  stopOverlay(): Promise<NativeResult>
  requestQuickSettingsTile(): Promise<NativeResult>

  launchGame(): Promise<NativeResult>
  copyText(text: string): Promise<void>
  shareText(text: string): Promise<void>
  listGamePackages(): Promise<GamePackageInfo[]>
}
