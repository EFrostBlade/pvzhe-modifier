/**
 * Mod 热更新模块
 * 职责：
 *   1. checkModUpdate  — 请求服务端比对版本号，判断是否需要更新
 *   2. downloadMod     — 流式下载 .pck 并实时推送进度，完成后覆盖安装并写入 version.json
 *
 * 版本检测设计：
 *   服务端 /api/check-update 返回 { mod: { version, download_url }, app: { version, download_url } }
 *   客户端将服务端 mod.version 与本地 Mods/version.json 中记录的 modVersion 进行比对。
 *   版本号不同则触发更新下载；安装完成后将服务端版本号写入 version.json。
 */
import {
    existsSync, mkdirSync, createWriteStream,
    copyFileSync, unlinkSync, writeFileSync, readFileSync
} from 'fs'
import { join } from 'path'
import { net, type BrowserWindow } from 'electron'

declare const __PVZHE_UPDATE_SERVER__: string

const DEFAULT_UPDATE_SERVER = typeof __PVZHE_UPDATE_SERVER__ === 'string'
    ? __PVZHE_UPDATE_SERVER__
    : 'http://127.0.0.1:13669'
const UPDATE_SERVER = (process.env['PVZHE_UPDATE_SERVER'] || DEFAULT_UPDATE_SERVER).replace(/\/$/, '')
const VERSION_FILE = 'version.json'

interface VersionRecord {
    modVersion: string
}

interface CheckUpdateResponse {
    mod: {
        version: string
        download_url: string
    }
    app: {
        version: string
        download_url: string
    }
}

type ResponseHeaders = Record<string, string | string[] | undefined>

function getHeader(headers: ResponseHeaders, name: string): string | undefined {
    const value = headers[name.toLowerCase()] ?? headers[name]
    if (Array.isArray(value)) return value[0]
    return value
}

function getJson<T>(url: string, timeoutMs: number): Promise<T> {
    return new Promise((resolve, reject) => {
        const request = net.request({ method: 'GET', url })
        let finished = false
        const timer = setTimeout(() => {
            finished = true
            request.abort()
            reject(new Error(`request timeout after ${timeoutMs}ms: ${url}`))
        }, timeoutMs)

        const fail = (err: Error): void => {
            if (finished) return
            finished = true
            clearTimeout(timer)
            reject(err)
        }

        request.setHeader('Accept', 'application/json')
        request.on('response', (response) => {
            const chunks: Buffer[] = []
            response.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
            response.on('end', () => {
                if (finished) return
                finished = true
                clearTimeout(timer)

                const body = Buffer.concat(chunks).toString('utf-8')
                const statusCode = response.statusCode ?? 0
                if (statusCode < 200 || statusCode >= 300) {
                    reject(new Error(`request failed with HTTP ${statusCode}: ${url}`))
                    return
                }

                try {
                    resolve(JSON.parse(body) as T)
                } catch (err) {
                    const msg = err instanceof Error ? err.message : String(err)
                    reject(new Error(`invalid JSON from ${url}: ${msg}`))
                }
            })
            response.on('error', fail)
        })
        request.on('error', fail)
        request.end()
    })
}

function readVersionRecord(gameDir: string): VersionRecord {
    try {
        const versionPath = join(gameDir, 'Mods', VERSION_FILE)
        if (!existsSync(versionPath)) return { modVersion: '0.0.0' }
        return JSON.parse(readFileSync(versionPath, 'utf-8')) as VersionRecord
    } catch {
        return { modVersion: '0.0.0' }
    }
}

function writeVersionRecord(gameDir: string, record: VersionRecord): void {
    const modsDir = join(gameDir, 'Mods')
    if (!existsSync(modsDir)) mkdirSync(modsDir, { recursive: true })
    writeFileSync(join(modsDir, VERSION_FILE), JSON.stringify(record, null, 2), 'utf-8')
}

export async function checkModUpdate(gameDir?: string): Promise<{
    hasUpdate: boolean
    latestVersion: string
    downloadUrl: string
    localVersion: string
}> {
    const response = await getJson<CheckUpdateResponse>(`${UPDATE_SERVER}/api/check-update`, 8000)
    const { mod } = response
    const remoteVersion = mod.version
    const downloadUrl = mod.download_url

    if (!gameDir) {
        return { hasUpdate: false, latestVersion: remoteVersion, downloadUrl, localVersion: '0.0.0' }
    }

    const pckPath = join(gameDir, 'Mods', 'WsCheat.pck')
    if (!existsSync(pckPath)) {
        return { hasUpdate: true, latestVersion: remoteVersion, downloadUrl, localVersion: 'not-installed' }
    }

    const localRecord = readVersionRecord(gameDir)
    const hasUpdate = localRecord.modVersion !== remoteVersion
    return { hasUpdate, latestVersion: remoteVersion, downloadUrl, localVersion: localRecord.modVersion }
}

export async function downloadMod(
    gameDir: string,
    downloadUrl: string,
    mainWindow: BrowserWindow
): Promise<{ success: boolean; message: string }> {

    if (!existsSync(gameDir)) {
        return { success: false, message: `game dir not found: ${gameDir}` }
    }

    const modsDir = join(gameDir, 'Mods')
    if (!existsSync(modsDir)) mkdirSync(modsDir, { recursive: true })

    const tempPath = join(modsDir, `WsCheat_${Date.now()}.pck.tmp`)
    const targetPath = join(modsDir, 'WsCheat.pck')

    return new Promise((resolve) => {
        const request = net.request({ method: 'GET', url: downloadUrl })
        let finished = false
        let timeout: NodeJS.Timeout | null = null
        let writer: ReturnType<typeof createWriteStream> | null = null

        const clearDownloadTimeout = (): void => {
            if (timeout) {
                clearTimeout(timeout)
                timeout = null
            }
        }

        const finish = (result: { success: boolean; message: string }): void => {
            if (finished) return
            finished = true
            clearDownloadTimeout()
            resolve(result)
        }

        const fail = (message: string): void => {
            if (finished) return
            finished = true
            clearDownloadTimeout()
            writer?.destroy()
            try { unlinkSync(tempPath) } catch { /* ignore */ }
            resolve({ success: false, message })
        }

        const armDownloadTimeout = (): void => {
            clearDownloadTimeout()
            timeout = setTimeout(() => {
                request.abort()
                fail(`request failed: timeout after 60000ms`)
            }, 60000)
        }

        armDownloadTimeout()
        request.on('response', (response) => {
            const statusCode = response.statusCode ?? 0
            if (statusCode < 200 || statusCode >= 300) {
                const chunks: Buffer[] = []
                response.on('data', (chunk: Buffer) => {
                    if (!finished) chunks.push(Buffer.from(chunk))
                })
                response.on('end', () => {
                    if (finished) return
                    const body = Buffer.concat(chunks).toString('utf-8').slice(0, 200)
                    fail(`request failed: HTTP ${statusCode}${body ? ` ${body}` : ''}`)
                })
                response.on('error', (err: Error) => fail(`download error: ${err.message}`))
                return
            }

            const totalStr = getHeader(response.headers as ResponseHeaders, 'content-length')
            const total = totalStr ? parseInt(totalStr, 10) : 0
            let downloaded = 0
            writer = createWriteStream(tempPath)

            response.on('data', (chunk: Buffer) => {
                if (finished) return
                armDownloadTimeout()
                downloaded += chunk.length
                writer?.write(chunk)
                const percent = total > 0 ? Math.round((downloaded / total) * 100) : 0
                if (!mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('mod:downloadProgress', { percent, transferred: downloaded, total })
                }
            })

            response.on('end', () => {
                if (finished) return
                writer?.end()
            })

            response.on('error', (err: Error) => fail(`download error: ${err.message}`))

            writer.on('finish', async () => {
                if (finished) return
                clearDownloadTimeout()
                try {
                    try {
                        const { renameSync } = await import('fs')
                        renameSync(tempPath, targetPath)
                    } catch {
                        copyFileSync(tempPath, targetPath)
                        unlinkSync(tempPath)
                    }

                    const installedVersion = getHeader(response.headers as ResponseHeaders, 'x-mod-version')
                        ?? new URL(downloadUrl).searchParams.get('v')
                        ?? 'unknown'
                    writeVersionRecord(gameDir, { modVersion: installedVersion })

                    if (!mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('mod:downloadProgress', {
                            percent: 100,
                            transferred: total || downloaded,
                            total: total || downloaded
                        })
                    }
                    finish({ success: true, message: `Mod v${installedVersion} installed` })
                } catch (err) {
                    try { unlinkSync(tempPath) } catch { /* ignore */ }
                    const msg = err instanceof Error ? err.message : String(err)
                    finish({ success: false, message: `replace failed: ${msg}` })
                }
            })

            writer.on('error', (err: Error) => {
                fail(`write error: ${err.message}`)
            })

        })
        request.on('error', (err: Error) => {
            fail(`request failed: ${err.message}`)
        })
        request.end()
    })
}