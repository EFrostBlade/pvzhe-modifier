import type { PlatformBridge } from './bridge'
import { androidBridge } from './androidBridge'
import { desktopBridge } from './desktopBridge'
import { webBridge } from './webBridge'

let cachedBridge: PlatformBridge | null = null

export function getPlatformBridge(): PlatformBridge {
  if (cachedBridge) return cachedBridge

  if (window.AndroidWsCheat) {
    cachedBridge = androidBridge
  } else if (window.api) {
    cachedBridge = desktopBridge
  } else {
    cachedBridge = webBridge
  }

  return cachedBridge
}

export type {
  ApkInstallPermissionStatus,
  AppInfo,
  GamePackageInfo,
  LocalModSourceStatus,
  ModBackupStatus,
  ModDownloadResumeStatus,
  ModExportStatus,
  ModInstallProgress,
  ModInstallCompatibilityOverride,
  ModCompatibility,
  ModInstallSource,
  ModInstallStage,
  ModStatus,
  NativeResult,
  NotificationPermissionStatus,
  OverlayPermissionStatus,
  OverlaySettings,
  PlatformBridge,
  PlatformKind,
  StoragePermissionStatus
} from './bridge'
