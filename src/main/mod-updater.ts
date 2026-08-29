import { createWriteStream, existsSync, mkdirSync, unlinkSync } from 'fs'
import { join } from 'path'
import { net, type BrowserWindow } from 'electron'
import {
    MAX_PMOD_BYTES,
    assertGameClosed,
    assertSupportedGameVersion,
    getGodotModsDir,
    getInstalledPmodPath,
    installValidatedPmod,
    validatePmod
} from './pmod-package'

declare const __PVZHE_UPDATE_SERVER__: string

const DEFAULT_UPDATE_SERVER = typeof __PVZHE_UPDATE_SERVER__ === 'string'
    ? __PVZHE_UPDATE_SERVER__
    : 'http://127.0.0.1:13669'
const UPDATE_SERVER = (process.env['PVZHE_UPDATE_SERVER'] || DEFAULT_UPDATE_SERVER).replace(/\/$/, '')
const MAX_UPDATE_METADATA_BYTES = 1024 * 1024

interface PmodUpdateInfo {
    version: string
    mod_id: string
    file_name: string
    download_url: string
    sha256: string
    supported_game_versions: string[]
    runtime_api_version: number
    bridge_protocol: number
}

interface CheckUpdateResponse {
    pmod: PmodUpdateInfo
}

type ResponseHeaders = Record<string, string | string[] | undefined>

function getHeader(headers: ResponseHeaders, name: string): string | undefined {
    const value = headers[name.toLowerCase()] ?? headers[name]
    return Array.isArray(value) ? value[0] : value
}

function getJson<T>(url: string, timeoutMs: number): Promise<T> {
    return new Promise((resolve, reject) => {
        const request = net.request({ method: 'GET', url })
        request.on('redirect', () => request.followRedirect())
        let finished = false
        const timer = setTimeout(() => {
            finished = true
            request.abort()
            reject(new Error(`请求超时 (${timeoutMs} ms): ${url}`))
        }, timeoutMs)
        const fail = (error: Error): void => {
            if (finished) return
            finished = true
            clearTimeout(timer)
            reject(error)
        }
        request.setHeader('Accept', 'application/json')
        request.on('response', response => {
            const chunks: Buffer[] = []
            const contentLengthText = getHeader(response.headers as ResponseHeaders, 'content-length')
            const contentLength = contentLengthText ? Number.parseInt(contentLengthText, 10) : 0
            if ((contentLengthText && (!Number.isFinite(contentLength) || contentLength < 0))
                || contentLength > MAX_UPDATE_METADATA_BYTES) {
                request.abort()
                fail(new Error('更新响应大小无效或超过 1 MiB 限制'))
                return
            }
            let received = 0
            response.on('data', (chunk: Buffer) => {
                if (finished) return
                received += chunk.length
                if (received > MAX_UPDATE_METADATA_BYTES) {
                    request.abort()
                    fail(new Error('更新响应数据超过 1 MiB 限制'))
                    return
                }
                chunks.push(Buffer.from(chunk))
            })
            response.on('end', () => {
                if (finished) return
                finished = true
                clearTimeout(timer)
                const statusCode = response.statusCode ?? 0
                if (statusCode < 200 || statusCode >= 300) {
                    reject(new Error(`更新服务返回 HTTP ${statusCode}`))
                    return
                }
                try {
                    resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as T)
                } catch (error) {
                    reject(new Error(`更新响应不是有效 JSON: ${error instanceof Error ? error.message : String(error)}`))
                }
            })
            response.on('error', fail)
        })
        request.on('error', fail)
        request.end()
    })
}

function validateUpdateInfo(info: PmodUpdateInfo): void {
    if (info.mod_id !== 'frostblade.wscheat') throw new Error('更新服务返回了不受支持的 Mod ID')
    if (info.file_name !== 'WsCheat.pmod') throw new Error('更新服务返回了不受支持的 pmod 文件名')
    if (!info.version || !info.download_url || !/^[A-Fa-f0-9]{64}$/.test(info.sha256)) {
        throw new Error('更新服务缺少可验证的 pmod 版本、地址或 SHA256')
    }
    if (info.runtime_api_version !== 1 || info.bridge_protocol !== 2) {
        throw new Error(`pmod 协议不兼容 (runtime API ${info.runtime_api_version}, bridge ${info.bridge_protocol})`)
    }
    if (!Array.isArray(info.supported_game_versions) || info.supported_game_versions.length === 0) {
        throw new Error('更新服务缺少 pmod 支持的游戏版本')
    }
    const downloadUrl = new URL(info.download_url)
    if (!['http:', 'https:'].includes(downloadUrl.protocol) || downloadUrl.username || downloadUrl.password || downloadUrl.hash) {
        throw new Error('pmod 下载地址必须是无凭据和片段的 HTTP(S) URL')
    }
}

async function latestPmod(): Promise<PmodUpdateInfo> {
    const response = await getJson<CheckUpdateResponse>(`${UPDATE_SERVER}/api/check-update`, 8000)
    if (!response.pmod) throw new Error('更新响应缺少 pmod 字段')
    validateUpdateInfo(response.pmod)
    return response.pmod
}

export async function checkModUpdate(gameDir?: string): Promise<{
    hasUpdate: boolean
    latestVersion: string
    downloadUrl: string
    sha256: string
    localVersion: string
}> {
    const remote = await latestPmod()
    if (gameDir) assertSupportedGameVersion(gameDir, remote.supported_game_versions)
    const installedPath = getInstalledPmodPath()
    if (!existsSync(installedPath)) {
        return {
            hasUpdate: true,
            latestVersion: remote.version,
            downloadUrl: remote.download_url,
            sha256: remote.sha256,
            localVersion: 'not-installed'
        }
    }
    try {
        const local = await validatePmod(installedPath)
        return {
            hasUpdate: local.manifest.version !== remote.version || local.sha256 !== remote.sha256.toUpperCase(),
            latestVersion: remote.version,
            downloadUrl: remote.download_url,
            sha256: remote.sha256,
            localVersion: local.manifest.version
        }
    } catch {
        return {
            hasUpdate: true,
            latestVersion: remote.version,
            downloadUrl: remote.download_url,
            sha256: remote.sha256,
            localVersion: 'invalid'
        }
    }
}

export async function downloadMod(
    gameDir: string,
    mainWindow: BrowserWindow
): Promise<{ success: boolean; message: string }> {
    try {
        await assertGameClosed(gameDir)
    } catch (error) {
        return { success: false, message: error instanceof Error ? error.message : String(error) }
    }
    let remote: PmodUpdateInfo
    try {
        remote = await latestPmod()
        assertSupportedGameVersion(gameDir, remote.supported_game_versions)
    } catch (error) {
        return { success: false, message: error instanceof Error ? error.message : String(error) }
    }
    const downloadUrl = remote.download_url
    const expectedSha256 = remote.sha256
    mkdirSync(getGodotModsDir(), { recursive: true })
    const tempPath = join(getGodotModsDir(), `WsCheat.${process.pid}.${Date.now()}.pmod.part`)

    return new Promise(resolve => {
        const request = net.request({ method: 'GET', url: downloadUrl })
        request.on('redirect', () => request.followRedirect())
        let finished = false
        let writer: ReturnType<typeof createWriteStream> | null = null
        let timeout: NodeJS.Timeout | null = null

        const cleanup = (): void => {
            if (timeout) clearTimeout(timeout)
            timeout = null
        }
        const finish = (result: { success: boolean; message: string }): void => {
            if (finished) return
            finished = true
            cleanup()
            resolve(result)
        }
        const fail = (message: string): void => {
            if (finished) return
            writer?.destroy()
            try { unlinkSync(tempPath) } catch { /* ignore */ }
            finish({ success: false, message })
        }
        const armTimeout = (): void => {
            cleanup()
            timeout = setTimeout(() => {
                request.abort()
                fail('pmod 下载超时')
            }, 60_000)
        }

        armTimeout()
        request.on('response', response => {
            const flowResponse = response as typeof response & { pause(): void; resume(): void }
            const statusCode = response.statusCode ?? 0
            if (statusCode < 200 || statusCode >= 300) {
                fail(`pmod 下载失败: HTTP ${statusCode}`)
                return
            }
            const totalText = getHeader(response.headers as ResponseHeaders, 'content-length')
            const total = totalText ? Number.parseInt(totalText, 10) : 0
            if ((totalText && (!Number.isFinite(total) || total < 0)) || total > MAX_PMOD_BYTES) {
                request.abort()
                fail('pmod 下载大小无效或超过 512 MiB 限制')
                return
            }
            let downloaded = 0
            writer = createWriteStream(tempPath)
            response.on('data', (chunk: Buffer) => {
                if (finished) return
                armTimeout()
                downloaded += chunk.length
                if (downloaded > MAX_PMOD_BYTES) {
                    request.abort()
                    fail('pmod 下载数据超过 512 MiB 限制')
                    return
                }
                if (writer && !writer.write(chunk)) {
                    flowResponse.pause()
                    writer.once('drain', () => flowResponse.resume())
                }
                if (!mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('mod:downloadProgress', {
                        percent: total > 0 ? Math.round(downloaded / total * 100) : 0,
                        transferred: downloaded,
                        total
                    })
                }
            })
            response.on('end', () => writer?.end())
            response.on('error', error => fail(`pmod 下载失败: ${error.message}`))
            writer.on('error', error => fail(`pmod 写入失败: ${error.message}`))
            writer.on('finish', async () => {
                if (finished) return
                cleanup()
                try {
                    const candidate = await validatePmod(tempPath, expectedSha256)
                    if (candidate.manifest.version !== remote.version
                        || candidate.manifest.runtimeApiVersion !== remote.runtime_api_version) {
                        throw new Error('pmod 包内版本或运行时 API 与更新元数据不一致')
                    }
                    const packageVersions = [...candidate.manifest.supportedGameVersions].sort()
                    const remoteVersions = [...remote.supported_game_versions].sort()
                    if (JSON.stringify(packageVersions) !== JSON.stringify(remoteVersions)) {
                        throw new Error('pmod 包内兼容版本与更新元数据不一致')
                    }
                    const installed = await installValidatedPmod(tempPath, candidate.sha256)
                    try { unlinkSync(tempPath) } catch { /* ignore */ }
                    if (!mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('mod:downloadProgress', {
                            percent: 100,
                            transferred: total || downloaded,
                            total: total || downloaded
                        })
                    }
                    finish({
                        success: true,
                        message: `WsCheat pmod v${installed.manifest.version} 已安装并启用；下次冷启动游戏时加载`
                    })
                } catch (error) {
                    fail(error instanceof Error ? error.message : String(error))
                }
            })
        })
        request.on('error', error => fail(`pmod 下载失败: ${error.message}`))
        request.end()
    })
}
