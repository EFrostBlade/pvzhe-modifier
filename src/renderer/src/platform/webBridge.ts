import type { PlatformBridge } from './bridge'

const MOD_PATH = '游戏 user://Mods/WsCheat.pmod'

export const webBridge: PlatformBridge = {
  platform: 'web',
  async getAppInfo() {
    return { appVersion: 'web-preview' }
  },
  async installOrUpdateApp() {
    return { success: false, message: '浏览器预览模式不支持安装 Android APK' }
  },
  async getModStatus() {
    return {
      installed: false,
      active: false,
      path: MOD_PATH,
      needsUpdate: false,
      message: '当前是浏览器预览模式，不能安装 Android Mod'
    }
  },
  async getModBackupStatus() {
    return { available: false, message: '浏览器预览模式不支持 pmod 回退' }
  },
  async getModDownloadResumeStatus() {
    return { available: false, downloadedBytes: 0, message: '浏览器预览模式不支持 pmod 续传' }
  },
  async getModExportStatus() {
    return { state: 'idle' as const, displayName: '', size: 0, message: '浏览器预览模式不支持 pmod 导出' }
  },
  async checkModCompatibility() {
    return { compatible: true, gameVersion: '', supportedGameVersions: [], source: 'unknown' as const, packageSha256: '' }
  },
  async installOrUpdateMod() {
    return { success: false, message: '浏览器预览模式不支持安装 Mod' }
  },
  async cancelModInstall() {
    return false
  },
  async getLocalModSource() {
    return { selected: false, displayName: '', size: 0, message: '浏览器预览模式不支持本地 pmod' }
  },
  async openLocalModFilePicker() {
    window.alert('请在 Android App 中选择本地 WsCheat.pmod')
  },
  async installLocalMod() {
    return { success: false, message: '浏览器预览模式不支持安装本地 pmod' }
  },
  async restoreModBackup() {
    return { success: false, message: '浏览器预览模式不支持 pmod 回退' }
  },
  async openModExportFilePicker() {
    window.alert('pmod 回退和导出由游戏内 Mod 管理器处理')
  },
  async checkStoragePermission() {
    return { granted: false, mode: 'none' }
  },
  async openStoragePermissionSettings() {
    window.alert('请在 Android App 中打开存储权限设置')
  },
  async openModStorageDirectoryPicker() {
    window.alert('请在 Android App 中选择 PVZHybridR/Mods 目录')
  },
  async checkApkInstallPermission() {
    return { granted: false }
  },
  async openApkInstallPermissionSettings() {
    window.alert('请在 Android App 中打开安装权限设置')
  },
  async checkNotificationPermission() {
    return { supported: false, granted: true }
  },
  async requestNotificationPermission() {
    return { success: false, message: '浏览器预览模式不支持系统通知授权' }
  },
  async checkOverlayPermission() {
    return { granted: false, running: false }
  },
  async getOverlaySettings() {
    return { size: 'normal' as const, opacity: 0.92 }
  },
  async updateOverlaySettings() {
    return { success: false, message: '浏览器预览模式不支持悬浮窗设置' }
  },
  async openOverlayPermissionSettings() {
    window.alert('请在 Android App 中打开悬浮窗权限设置')
  },
  async startOverlay() {
    return { success: false, message: '浏览器预览模式不支持悬浮窗' }
  },
  async stopOverlay() {
    return { success: false, message: '浏览器预览模式不支持悬浮窗' }
  },
  async requestQuickSettingsTile() {
    return { success: false, message: '浏览器预览模式不支持系统快捷开关' }
  },
  async launchGame() {
    return { success: false, message: '浏览器预览模式不能启动游戏' }
  },
  async copyText(text: string) {
    await navigator.clipboard?.writeText(text)
  },
  async shareText(text: string) {
    if (navigator.share) await navigator.share({ text })
    else await navigator.clipboard?.writeText(text)
  },
  async listGamePackages() {
    return []
  }
}
