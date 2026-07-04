/**
 * Bootstrap patcher
 *
 * Installs the tiny PCK bootstrap needed by C# game builds before the normal
 * WsCheat.pck can be mounted from Mods/.
 */
import { app, net, type BrowserWindow } from 'electron'
import { createHash } from 'crypto'
import {
    copyFileSync,
    createReadStream,
    createWriteStream,
    existsSync,
    mkdirSync,
    readdirSync,
    renameSync,
    statSync,
    unlinkSync,
    writeFileSync
} from 'fs'
import { basename, extname, join, parse } from 'path'
import { spawn } from 'child_process'

declare const __PVZHE_UPDATE_SERVER__: string

const DEFAULT_UPDATE_SERVER = typeof __PVZHE_UPDATE_SERVER__ === 'string'
    ? __PVZHE_UPDATE_SERVER__
    : 'http://127.0.0.1:13669'
const UPDATE_SERVER = (process.env['PVZHE_UPDATE_SERVER'] || DEFAULT_UPDATE_SERVER).replace(/\/$/, '')
const GDRE_VERSION_DIR = 'GDRE_tools-v2.6.0-beta.3-windows'
const VERSION_FILE = 'version.json'

export type BootstrapStatus =
    | 'ready'
    | 'needs_patch'
    | 'repairable'
    | 'unsupported'
    | 'missing'
    | 'error'

export interface BootstrapProgress {
    phase: string
    percent?: number
    message: string
}

export interface BootstrapProbeResult {
    status: BootstrapStatus
    message: string
    canPatch: boolean
    gameDir: string
    pckPath?: string
    currentHash?: string
    targetHash?: string
    patchedHash?: string
    bootstrapVersion?: string
    gameVersion?: string
    modVersion?: string
    backupPath?: string
}

export interface BootstrapEnsureResult {
    success: boolean
    status: BootstrapStatus
    message: string
    patched: boolean
    modInstalled: boolean
    pckPath?: string
    backupPath?: string
    currentHash?: string
}

interface BootstrapFileInfo {
    url: string
    sha256: string
    version?: string
}

interface BootstrapManifest {
    enabled: boolean
    version: string
    game_version: string
    target_pck_sha256: string
    patched_pck_sha256: string
    repairable_hashes?: string[]
    files: {
        project_binary: BootstrapFileInfo
        bootstrap_gd: BootstrapFileInfo
        ws_cheat_pck: BootstrapFileInfo
    }
}

interface CheckUpdateResponse {
    bootstrap?: BootstrapManifest | null
}

type ResponseHeaders = Record<string, string | string[] | undefined>

function normalizeHash(hash: string | undefined): string {
    return (hash ?? '').trim().toUpperCase()
}

function sendProgress(mainWindow: BrowserWindow | undefined, progress: BootstrapProgress): void {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send('bootstrap:progress', progress)
}

function resolveDownloadUrl(url: string): string {
    return new URL(url, `${UPDATE_SERVER}/`).toString()
}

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
        request.on('response', response => {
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

function downloadFile(url: string, targetPath: string, onProgress?: (percent: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
        const request = net.request({ method: 'GET', url })
        let finished = false
        let writer: ReturnType<typeof createWriteStream> | null = null
        let timeout: NodeJS.Timeout | null = null

        const clearDownloadTimeout = (): void => {
            if (timeout) {
                clearTimeout(timeout)
                timeout = null
            }
        }

        const armTimeout = (): void => {
            clearDownloadTimeout()
            timeout = setTimeout(() => {
                request.abort()
                fail(new Error(`download timeout after 60000ms: ${url}`))
            }, 60000)
        }

        const fail = (err: Error): void => {
            if (finished) return
            finished = true
            clearDownloadTimeout()
            writer?.destroy()
            try { unlinkSync(targetPath) } catch { /* ignore */ }
            reject(err)
        }

        armTimeout()
        request.on('response', response => {
            const statusCode = response.statusCode ?? 0
            if (statusCode < 200 || statusCode >= 300) {
                fail(new Error(`download failed with HTTP ${statusCode}: ${url}`))
                return
            }

            const totalText = getHeader(response.headers as ResponseHeaders, 'content-length')
            const total = totalText ? parseInt(totalText, 10) : 0
            let downloaded = 0
            writer = createWriteStream(targetPath)

            response.on('data', (chunk: Buffer) => {
                if (finished) return
                armTimeout()
                downloaded += chunk.length
                writer?.write(chunk)
                if (total > 0) onProgress?.(Math.round((downloaded / total) * 100))
            })

            response.on('end', () => {
                if (finished) return
                writer?.end()
            })

            response.on('error', fail)

            writer.on('finish', () => {
                if (finished) return
                finished = true
                clearDownloadTimeout()
                resolve()
            })
            writer.on('error', fail)
        })
        request.on('error', fail)
        request.end()
    })
}

function sha256File(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const hash = createHash('sha256')
        const stream = createReadStream(filePath)
        stream.on('data', chunk => hash.update(chunk))
        stream.on('error', reject)
        stream.on('end', () => resolve(hash.digest('hex').toUpperCase()))
    })
}

function findGamePck(gameDir: string): string | null {
    if (!existsSync(gameDir)) return null

    const entries = readdirSync(gameDir, { withFileTypes: true })
    const pcks = entries
        .filter(entry => entry.isFile() && extname(entry.name).toLowerCase() === '.pck')
        .map(entry => join(gameDir, entry.name))

    if (pcks.length === 0) return null

    const exeNames = new Set(
        entries
            .filter(entry => entry.isFile() && extname(entry.name).toLowerCase() === '.exe')
            .map(entry => parse(entry.name).name.toLowerCase())
    )
    const matched = pcks.find(pck => exeNames.has(parse(pck).name.toLowerCase()))
    if (matched) return matched

    return pcks.sort((a, b) => statSync(b).size - statSync(a).size)[0]
}

async function fetchBootstrapManifest(): Promise<BootstrapManifest> {
    const response = await getJson<CheckUpdateResponse>(`${UPDATE_SERVER}/api/check-update`, 8000)
    const manifest = response.bootstrap
    if (!manifest || manifest.enabled !== true) {
        throw new Error('服务端未启用 bootstrap 补丁信息')
    }
    if (!manifest.version || !manifest.target_pck_sha256 || !manifest.patched_pck_sha256) {
        throw new Error('服务端 bootstrap manifest 不完整')
    }
    if (!manifest.files?.project_binary?.url || !manifest.files?.bootstrap_gd?.url || !manifest.files?.ws_cheat_pck?.url) {
        throw new Error('服务端 bootstrap 资源地址不完整')
    }
    return manifest
}

async function probeWithManifest(gameDir: string, manifest: BootstrapManifest): Promise<BootstrapProbeResult> {
    const base: BootstrapProbeResult = {
        status: 'missing',
        message: '',
        canPatch: false,
        gameDir,
        targetHash: normalizeHash(manifest.target_pck_sha256),
        patchedHash: normalizeHash(manifest.patched_pck_sha256),
        bootstrapVersion: manifest.version,
        gameVersion: manifest.game_version,
        modVersion: manifest.files.ws_cheat_pck.version
    }

    if (!existsSync(gameDir)) {
        return { ...base, message: `游戏目录不存在: ${gameDir}` }
    }

    const pckPath = findGamePck(gameDir)
    if (!pckPath) {
        return { ...base, message: `未在游戏目录找到主 PCK: ${gameDir}` }
    }

    const currentHash = await sha256File(pckPath)
    const targetHash = normalizeHash(manifest.target_pck_sha256)
    const patchedHash = normalizeHash(manifest.patched_pck_sha256)
    const repairableHashes = (manifest.repairable_hashes ?? []).map(normalizeHash)

    if (currentHash === patchedHash) {
        return {
            ...base,
            status: 'ready',
            message: '启动补丁已安装',
            canPatch: false,
            pckPath,
            currentHash
        }
    }

    if (currentHash === targetHash) {
        return {
            ...base,
            status: 'needs_patch',
            message: '检测到原版 PCK，需要安装启动补丁',
            canPatch: true,
            pckPath,
            currentHash
        }
    }

    if (repairableHashes.includes(currentHash)) {
        return {
            ...base,
            status: 'repairable',
            message: '检测到可修复的旧启动补丁，需要重新安装',
            canPatch: true,
            pckPath,
            currentHash
        }
    }

    return {
        ...base,
        status: 'unsupported',
        message: `当前游戏 PCK 版本暂不支持: ${currentHash}`,
        canPatch: false,
        pckPath,
        currentHash
    }
}

export async function probeBootstrap(gameDir: string): Promise<BootstrapProbeResult> {
    try {
        const manifest = await fetchBootstrapManifest()
        return await probeWithManifest(gameDir, manifest)
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return {
            status: 'error',
            message: `启动补丁检查失败: ${msg}`,
            canPatch: false,
            gameDir
        }
    }
}

function getCacheDir(manifest: BootstrapManifest): string {
    const safeVersion = manifest.version.replace(/[^a-zA-Z0-9._-]/g, '_')
    return join(app.getPath('userData'), 'bootstrap-cache', safeVersion)
}

async function ensureCachedFile(
    info: BootstrapFileInfo,
    fileName: string,
    cacheDir: string,
    mainWindow: BrowserWindow,
    phase: string
): Promise<string> {
    mkdirSync(cacheDir, { recursive: true })
    const targetPath = join(cacheDir, fileName)
    const expectedHash = normalizeHash(info.sha256)

    if (existsSync(targetPath) && await sha256File(targetPath) === expectedHash) {
        sendProgress(mainWindow, { phase, percent: 100, message: `${fileName} 已缓存` })
        return targetPath
    }

    const tempPath = `${targetPath}.tmp`
    try { unlinkSync(tempPath) } catch { /* ignore */ }

    sendProgress(mainWindow, { phase, percent: 0, message: `正在下载 ${fileName}` })
    await downloadFile(resolveDownloadUrl(info.url), tempPath, percent => {
        sendProgress(mainWindow, { phase, percent, message: `正在下载 ${fileName} ${percent}%` })
    })

    const actualHash = await sha256File(tempPath)
    if (actualHash !== expectedHash) {
        try { unlinkSync(tempPath) } catch { /* ignore */ }
        throw new Error(`${fileName} hash 校验失败: ${actualHash}`)
    }

    try { unlinkSync(targetPath) } catch { /* ignore */ }
    renameSync(tempPath, targetPath)
    sendProgress(mainWindow, { phase, percent: 100, message: `${fileName} 下载完成` })
    return targetPath
}

function findGdreExecutable(): string {
    const candidates = [
        process.env['PVZHE_GDRE_DIR'],
        join(process.resourcesPath, 'gdre'),
        join(app.getAppPath(), 'resources', 'gdre'),
        join(process.cwd(), 'resources', 'gdre'),
        join(process.cwd(), '..', GDRE_VERSION_DIR),
        join(app.getAppPath(), '..', GDRE_VERSION_DIR)
    ].filter(Boolean) as string[]

    for (const dir of candidates) {
        const lower = join(dir, 'gdre_tools.exe')
        if (existsSync(lower)) return lower
        const upper = join(dir, 'GDRE_Tools.exe')
        if (existsSync(upper)) return upper
    }

    throw new Error('未找到 GDRE 工具，请确认 editor 已打包 gdre 或设置 PVZHE_GDRE_DIR')
}

function runGdrePatch(
    pckPath: string,
    outputPath: string,
    projectBinaryPath: string,
    bootstrapGdPath: string,
    mainWindow: BrowserWindow
): Promise<void> {
    const gdreExe = findGdreExecutable()
    const args = [
        '--headless',
        `--pck-patch=${pckPath}`,
        `--output=${outputPath}`,
        `--patch-file=${projectBinaryPath}=res://project.binary`,
        `--patch-file=${bootstrapGdPath}=res://WsCheatBootstrap.gd`
    ]

    return new Promise((resolve, reject) => {
        sendProgress(mainWindow, { phase: 'patch', percent: 0, message: '正在生成补丁 PCK' })
        const child = spawn(gdreExe, args, { cwd: parse(gdreExe).dir, windowsHide: true })
        let output = ''
        const timer = setTimeout(() => {
            child.kill()
            reject(new Error('GDRE patch 超时'))
        }, 5 * 60 * 1000)

        child.stdout.on('data', chunk => { output += Buffer.from(chunk).toString('utf-8') })
        child.stderr.on('data', chunk => { output += Buffer.from(chunk).toString('utf-8') })
        child.on('error', err => {
            clearTimeout(timer)
            reject(err)
        })
        child.on('close', code => {
            clearTimeout(timer)
            if (code === 0) {
                sendProgress(mainWindow, { phase: 'patch', percent: 100, message: '补丁 PCK 生成完成' })
                resolve()
                return
            }
            reject(new Error(`GDRE patch 失败，退出码 ${code}: ${output.slice(-1000)}`))
        })
    })
}

function createBackup(pckPath: string, currentHash: string): string {
    const backupDir = join(parse(pckPath).dir, '.ws-cheat-backups')
    mkdirSync(backupDir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const backupPath = join(backupDir, `${basename(pckPath)}.${stamp}.${currentHash.slice(0, 8)}.bak`)
    copyFileSync(pckPath, backupPath)
    return backupPath
}

async function installWsCheatMod(
    gameDir: string,
    sourcePath: string,
    expectedHash: string,
    modVersion: string | undefined
): Promise<boolean> {
    const modsDir = join(gameDir, 'Mods')
    mkdirSync(modsDir, { recursive: true })

    const targetPath = join(modsDir, 'WsCheat.pck')
    const normalizedExpectedHash = normalizeHash(expectedHash)
    if (existsSync(targetPath) && await sha256File(targetPath) === normalizedExpectedHash) {
        if (modVersion) writeVersionRecord(gameDir, modVersion)
        return false
    }

    copyFileSync(sourcePath, targetPath)
    if (modVersion) writeVersionRecord(gameDir, modVersion)
    return true
}

function writeVersionRecord(gameDir: string, modVersion: string): void {
    const modsDir = join(gameDir, 'Mods')
    mkdirSync(modsDir, { recursive: true })
    writeFileSync(join(modsDir, VERSION_FILE), JSON.stringify({ modVersion }, null, 2), 'utf-8')
}

export async function ensureBootstrap(gameDir: string, mainWindow: BrowserWindow): Promise<BootstrapEnsureResult> {
    let backupPath: string | undefined
    try {
        sendProgress(mainWindow, { phase: 'manifest', percent: 0, message: '正在检查启动补丁信息' })
        const manifest = await fetchBootstrapManifest()
        const probe = await probeWithManifest(gameDir, manifest)
        const cacheDir = getCacheDir(manifest)

        if (probe.status === 'unsupported' || probe.status === 'missing' || probe.status === 'error') {
            return {
                success: false,
                status: probe.status,
                message: probe.message,
                patched: false,
                modInstalled: false,
                pckPath: probe.pckPath,
                currentHash: probe.currentHash
            }
        }

        const modPath = await ensureCachedFile(
            manifest.files.ws_cheat_pck,
            'WsCheat.pck',
            cacheDir,
            mainWindow,
            'mod'
        )

        let patched = false
        if (probe.status !== 'ready') {
            if (!probe.pckPath || !probe.currentHash) {
                throw new Error('启动补丁状态异常，未找到 PCK 路径或 hash')
            }

            const projectBinaryPath = await ensureCachedFile(
                manifest.files.project_binary,
                'project.binary',
                cacheDir,
                mainWindow,
                'payload'
            )
            const bootstrapGdPath = await ensureCachedFile(
                manifest.files.bootstrap_gd,
                'WsCheatBootstrap.gd',
                cacheDir,
                mainWindow,
                'payload'
            )

            sendProgress(mainWindow, { phase: 'backup', percent: 0, message: '正在备份原始 PCK' })
            backupPath = createBackup(probe.pckPath, probe.currentHash)
            sendProgress(mainWindow, { phase: 'backup', percent: 100, message: '原始 PCK 已备份' })

            const tempPckPath = `${probe.pckPath}.wscheat.tmp`
            try { unlinkSync(tempPckPath) } catch { /* ignore */ }
            await runGdrePatch(probe.pckPath, tempPckPath, projectBinaryPath, bootstrapGdPath, mainWindow)

            const outputHash = await sha256File(tempPckPath)
            const expectedPatchedHash = normalizeHash(manifest.patched_pck_sha256)
            if (outputHash !== expectedPatchedHash) {
                try { unlinkSync(tempPckPath) } catch { /* ignore */ }
                throw new Error(`补丁 PCK hash 校验失败: ${outputHash}`)
            }

            sendProgress(mainWindow, { phase: 'replace', percent: 0, message: '正在替换游戏 PCK' })
            copyFileSync(tempPckPath, probe.pckPath)
            try { unlinkSync(tempPckPath) } catch { /* ignore */ }
            sendProgress(mainWindow, { phase: 'replace', percent: 100, message: '游戏 PCK 替换完成' })
            patched = true
        }

        const modInstalled = await installWsCheatMod(
            gameDir,
            modPath,
            manifest.files.ws_cheat_pck.sha256,
            manifest.files.ws_cheat_pck.version
        )

        sendProgress(mainWindow, { phase: 'done', percent: 100, message: '启动补丁和 Mod 已就绪' })
        return {
            success: true,
            status: 'ready',
            message: patched
                ? '启动补丁已安装，Mod 已就绪'
                : (modInstalled ? '启动补丁已存在，Mod 已安装' : '启动补丁和 Mod 已就绪'),
            patched,
            modInstalled,
            pckPath: probe.pckPath,
            backupPath,
            currentHash: normalizeHash(manifest.patched_pck_sha256)
        }
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        sendProgress(mainWindow, { phase: 'error', message: `启动补丁失败: ${msg}` })
        return {
            success: false,
            status: 'error',
            message: `启动补丁失败: ${msg}`,
            patched: false,
            modInstalled: false,
            backupPath
        }
    }
}

function findLatestBackup(gameDir: string, pckPath: string): string | null {
    const backupDir = join(gameDir, '.ws-cheat-backups')
    if (!existsSync(backupDir)) return null

    const pckName = basename(pckPath)
    const backups = readdirSync(backupDir, { withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.startsWith(`${pckName}.`) && entry.name.endsWith('.bak'))
        .map(entry => join(backupDir, entry.name))
        .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)

    return backups[0] ?? null
}

export async function restoreBootstrap(gameDir: string): Promise<{ success: boolean; message: string }> {
    try {
        if (!existsSync(gameDir)) return { success: false, message: `游戏目录不存在: ${gameDir}` }
        const pckPath = findGamePck(gameDir)
        if (!pckPath) return { success: false, message: `未在游戏目录找到主 PCK: ${gameDir}` }

        const backupPath = findLatestBackup(gameDir, pckPath)
        if (!backupPath) return { success: false, message: '未找到启动补丁备份' }

        const before = existsSync(pckPath) ? await sha256File(pckPath) : ''
        copyFileSync(backupPath, pckPath)
        const after = await sha256File(pckPath)
        return {
            success: true,
            message: `已恢复备份: ${basename(backupPath)}\n恢复前: ${before}\n恢复后: ${after}`
        }
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return { success: false, message: `恢复失败: ${msg}` }
    }
}
