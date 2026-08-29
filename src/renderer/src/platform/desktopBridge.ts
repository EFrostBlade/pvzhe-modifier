import type { PlatformBridge } from './bridge'

export const desktopBridge: PlatformBridge = {
  platform: 'desktop',
  async getAppInfo() {
    const appVersion = window.api ? await window.api.getAppVersion() : 'desktop'
    return { appVersion }
  },
  async installOrUpdateApp() {
    return { success: false, message: '桌面端由 Electron 更新器负责应用更新' }
  },
  async getModStatus() {
    return {
      installed: false,
      active: false,
      path: '',
      needsUpdate: false,
      message: '桌面端使用原生 pmod 管理面板'
    }
  },
  async getModBackupStatus() {
    return { available: false, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async getModDownloadResumeStatus() {
    return { available: false, downloadedBytes: 0, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async getModExportStatus() {
    return { state: 'idle' as const, displayName: '', size: 0, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async checkModCompatibility() {
    return { compatible: true, gameVersion: '', supportedGameVersions: [], source: 'unknown' as const, packageSha256: '' }
  },
  async installOrUpdateMod() {
    return { success: false, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async cancelModInstall() {
    return false
  },
  async getLocalModSource() {
    return { selected: false, displayName: '', size: 0, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async openLocalModFilePicker() {},
  async installLocalMod() {
    return { success: false, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async restoreModBackup() {
    return { success: false, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async openModExportFilePicker() {},
  async checkStoragePermission() {
    return { granted: true, mode: 'none' }
  },
  async openStoragePermissionSettings() {},
  async openModStorageDirectoryPicker() {},
  async checkApkInstallPermission() {
    return { granted: false }
  },
  async openApkInstallPermissionSettings() {},
  async checkNotificationPermission() {
    return { supported: false, granted: true }
  },
  async requestNotificationPermission() {
    return { success: false, message: '桌面端不使用 Android 通知授权' }
  },
  async checkOverlayPermission() {
    return { granted: false, running: false }
  },
  async getOverlaySettings() {
    return { size: 'normal' as const, opacity: 0.92 }
  },
  async updateOverlaySettings() {
    return { success: false, message: '桌面端不使用 Android 悬浮窗' }
  },
  async openOverlayPermissionSettings() {},
  async startOverlay() {
    return { success: false, message: '桌面端不使用 Android 悬浮窗' }
  },
  async stopOverlay() {
    return { success: false, message: '桌面端不使用 Android 悬浮窗' }
  },
  async requestQuickSettingsTile() {
    return { success: false, message: '桌面端不使用 Android 系统快捷开关' }
  },
  async launchGame() {
    return { success: false, message: '桌面端请使用启动游戏面板' }
  },
  async copyText(text: string) {
    await navigator.clipboard.writeText(text)
  },
  async shareText(text: string) {
    await navigator.clipboard.writeText(text)
  },
  async listGamePackages() {
    return []
  }
}
