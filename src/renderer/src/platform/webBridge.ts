import type { PlatformBridge } from './bridge'

const MOD_PATH = '/sdcard/PVZHybridR/Mods/WsCheat.pck'

export const webBridge: PlatformBridge = {
  platform: 'web',
  async getAppInfo() {
    return { appVersion: 'web-preview' }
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
