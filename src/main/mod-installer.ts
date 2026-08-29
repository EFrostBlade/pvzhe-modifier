import { existsSync } from 'fs'
import {
    assertGameClosed,
    assertSupportedGameVersion,
    getBuiltinPmodPath,
    installValidatedPmod,
    validatePmod
} from './pmod-package'

export async function installMod(gameDir: string): Promise<{ success: boolean; message: string }> {
    if (!existsSync(gameDir)) return { success: false, message: `游戏目录不存在: ${gameDir}` }
    try {
        await assertGameClosed(gameDir)
        const sourcePath = getBuiltinPmodPath()
        const candidate = await validatePmod(sourcePath)
        assertSupportedGameVersion(gameDir, candidate.manifest.supportedGameVersions)
        const result = await installValidatedPmod(sourcePath, candidate.sha256)
        return {
            success: true,
            message: `WsCheat pmod v${result.manifest.version} 已安装并启用；下次冷启动游戏时加载`
        }
    } catch (error) {
        return { success: false, message: error instanceof Error ? error.message : String(error) }
    }
}
