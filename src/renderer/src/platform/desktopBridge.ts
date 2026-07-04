import type { PlatformBridge } from './bridge'

export const desktopBridge: PlatformBridge = {
  platform: 'desktop',
  async getAppInfo() {
    const appVersion = window.api ? await window.api.getAppVersion() : 'desktop'
    return { appVersion }
  },
  async getModStatus() {
    return {
      installed: false,
      active: false,
      path: '',
      needsUpdate: false,
      message: '桌面端仍使用现有 Mod 管理面板'
    }
  },
  async installOrUpdateMod() {
    return { success: false, message: '桌面端请使用左侧 Mod 管理面板' }
  },
  async checkStoragePermission() {
    return { granted: true, mode: 'none' }
  },
  async openStoragePermissionSettings() {},
  async checkApkInstallPermission() {
    return { granted: false }
  },
  async openApkInstallPermissionSettings() {},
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
