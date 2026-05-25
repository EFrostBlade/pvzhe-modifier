/**
 * Mod 本地安装模块
 * 职责：将内置的 WsCheat.pck 复制到游戏目录下的 Mods/ 文件夹
 */
import { existsSync, mkdirSync, copyFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'

/**
 * 内置 Mod 文件的路径
 * 开发模式：位于项目 server/public/ 下（方便本地测试）
 * 生产模式：位于应用资源目录 resources/ 下（由 electron-builder 的 extraResources 打包）
 */
function getBuiltinModPath(): string {
    if (process.env['ELECTRON_RENDERER_URL']) {
        // 开发模式：从 server/public/ 读取
        return join(app.getAppPath(), 'server', 'public', 'WsCheat.pck')
    }
    // 生产模式：electron-builder 会将 extraResources 放在 resources/ 目录
    return join(process.resourcesPath, 'WsCheat.pck')
}

/**
 * 安装 Mod 到游戏目录
 * @param gameDir 游戏安装目录的绝对路径
 * @returns 操作结果
 */
export async function installMod(
    gameDir: string
): Promise<{ success: boolean; message: string }> {

    // 1. 验证游戏目录是否存在
    if (!existsSync(gameDir)) {
        return { success: false, message: `游戏目录不存在: ${gameDir}` }
    }

    // 2. 确保 Mods/ 子目录存在（不存在则创建）
    const modsDir = join(gameDir, 'Mods')
    if (!existsSync(modsDir)) {
        try {
            mkdirSync(modsDir, { recursive: true })
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err)
            return { success: false, message: `无法创建 Mods 目录: ${msg}` }
        }
    }

    // 3. 验证内置 Mod 源文件是否存在
    const sourcePath = getBuiltinModPath()
    if (!existsSync(sourcePath)) {
        return { success: false, message: `内置 Mod 文件未找到: ${sourcePath}` }
    }

    // 4. 复制 WsCheat.pck 到 Mods/ 目录（覆盖已有文件）
    const targetPath = join(modsDir, 'WsCheat.pck')
    try {
        copyFileSync(sourcePath, targetPath)
        return { success: true, message: `Mod 已成功安装到: ${targetPath}` }
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return { success: false, message: `复制文件失败: ${msg}` }
    }
}
