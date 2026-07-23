import type { PlatformBridge } from './bridge'

const MOD_PATH = '/sdcard/PVZHybridR/Mods/WsCheat.pck'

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
  async installOrUpdateMod() {
    return { success: false, message: '浏览器预览模式不支持安装 Mod' }
  },
  async checkStoragePermission() {
    return { granted: false, mode: 'none' }
  },
  async openStoragePermissionSettings() {
    window.alert('请在 Android App 中打开存储权限设置')
  },
  async checkApkInstallPermission() {
    return { granted: false }
  },
  async openApkInstallPermissionSettings() {
    window.alert('请在 Android App 中打开安装权限设置')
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
