/**
 * PC C# DLL patch flow.
 *
 * The game PCK is never rewritten here. The editor installs the versioned
 * payload/PCK, patches the game assembly in an isolated temporary file, and
 * replaces the assembly only after the output hash matches the server manifest.
 */
import { app, net, type BrowserWindow } from 'electron'
import { createHash, randomBytes } from 'crypto'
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
import {
    basename,
    dirname,
    isAbsolute,
    join,
    relative,
    resolve,
    sep
} from 'path'
import { spawn } from 'child_process'

declare const __PVZHE_UPDATE_SERVER__: string

const DEFAULT_UPDATE_SERVER = typeof __PVZHE_UPDATE_SERVER__ === 'string'
    ? __PVZHE_UPDATE_SERVER__
    : 'http://127.0.0.1:13669'
const UPDATE_SERVER = (process.env['PVZHE_UPDATE_SERVER'] || DEFAULT_UPDATE_SERVER).replace(/\/$/, '')
const VERSION_FILE = 'version.json'
const CACHE_ROOT = 'dll-patch-cache'
const BACKUP_ROOT = '.ws-cheat-dll-backups'
const PATCHER_DIR_NAME = 'dll-patcher'
const PATCH_TIMEOUT_MS = 5 * 60 * 1000

export type DllPatchStatus =
    | 'ready'
    | 'needs_patch'
    | 'repairable'
    | 'unsupported'
    | 'missing'
    | 'error'

export interface DllPatchProgress {
    phase: string
    percent?: number
    message: string
}

export interface DllPatchProbeResult {
    status: DllPatchStatus
    message: string
    canPatch: boolean
    canRestore: boolean
    gameDir: string
    dllPath?: string
    modPath?: string
    payloadPath?: string
    currentHash?: string
    targetHash?: string
    patchedHash?: string
    patchVersion?: string
    gameVersion?: string
    modVersion?: string
    backupPath?: string
    toolAvailable?: boolean
    payloadReady?: boolean
    modReady?: boolean
}

export interface DllPatchEnsureResult {
    success: boolean
    status: DllPatchStatus
    message: string
    patched: boolean
    payloadInstalled: boolean
    modInstalled: boolean
    dllPath?: string
    modPath?: string
    payloadPath?: string
    backupPath?: string
    currentHash?: string
}

export interface DllPatchRestoreResult {
    success: boolean
    message: string
    dllPath?: string
    backupPath?: string
    restoredHash?: string
}

interface ArtifactInfo {
    url: string
    sha256: string
    version?: string
}

interface ModInfo {
    version: string
    download_url: string
    sha256: string
}

interface DllPatchManifest {
    enabled: boolean
    version: string
    game_version: string
    dll_relative_path: string
    target_dll_sha256: string
    patched_dll_sha256: string
    repairable_hashes?: string[]
    payload_relative_path: string
    entry_type: string
    entry_method: string
    module_init: boolean
    files: {
        payload_dll: ArtifactInfo
        patch_profile: ArtifactInfo
    }
}

interface CheckUpdateResponse {
    mod: ModInfo
    dll_patch?: DllPatchManifest | null
}

type ResponseHeaders = Record<string, string | string[] | undefined>

interface RuntimeManifest {
    mod: ModInfo
    patch: DllPatchManifest
}

interface PatcherTools {
    patcherPath: string
    referencePath: string
}

interface FileReplacement {
    targetPath: string
    previousPath?: string
}

function normalizeHash(hash: string | undefined): string {
    return (hash ?? '').trim().toUpperCase()
}

function uniqueStamp(): string {
    return `${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}`
}

function requireHash(hash: string | undefined, label: string): string {
    const normalized = normalizeHash(hash)
    if (!/^[0-9A-F]{64}$/.test(normalized)) {
        throw new Error(`${label} 不是有效的 SHA256: ${hash ?? ''}`)
    }
    return normalized
}

function sendProgress(mainWindow: BrowserWindow | undefined, progress: DllPatchProgress): void {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send('dllPatch:progress', progress)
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
        request.on('redirect', () => request.followRedirect())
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
        request.on('redirect', () => request.followRedirect())
        let finished = false
        let writer: ReturnType<typeof createWriteStream> | null = null
        let timeout: NodeJS.Timeout | null = null

        const clearDownloadTimeout = (): void => {
            if (timeout) {
                clearTimeout(timeout)
                timeout = null
            }
        }

        const fail = (err: Error): void => {
            if (finished) return
            finished = true
            clearDownloadTimeout()
            writer?.destroy()
            try { unlinkSync(targetPath) } catch { /* ignore */ }
            reject(err)
        }

        const armTimeout = (): void => {
            clearDownloadTimeout()
            timeout = setTimeout(() => {
                request.abort()
                fail(new Error(`download timeout after 60000ms: ${url}`))
            }, 60000)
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
                if (!finished) writer?.end()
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

function safeUnlink(filePath: string): void {
    try { unlinkSync(filePath) } catch { /* ignore */ }
}

function getCacheDir(manifest: DllPatchManifest): string {
    const safeVersion = manifest.version.replace(/[^a-zA-Z0-9._-]/g, '_')
    return join(app.getPath('userData'), CACHE_ROOT, safeVersion)
}

async function ensureCachedFile(
    info: ArtifactInfo,
    fileName: string,
    cacheDir: string,
    mainWindow: BrowserWindow,
    phase: string
): Promise<string> {
    const expectedHash = requireHash(info.sha256, `${fileName} SHA256`)
    mkdirSync(cacheDir, { recursive: true })
    const targetPath = join(cacheDir, fileName)

    if (existsSync(targetPath) && await sha256File(targetPath) === expectedHash) {
        sendProgress(mainWindow, { phase, percent: 100, message: `${fileName} 已缓存` })
        return targetPath
    }

    const tempPath = `${targetPath}.tmp`
    safeUnlink(tempPath)
    sendProgress(mainWindow, { phase, percent: 0, message: `正在下载 ${fileName}` })
    await downloadFile(resolveDownloadUrl(info.url), tempPath, percent => {
        sendProgress(mainWindow, { phase, percent, message: `正在下载 ${fileName} ${percent}%` })
    })

    const actualHash = await sha256File(tempPath)
    if (actualHash !== expectedHash) {
        safeUnlink(tempPath)
        throw new Error(`${fileName} hash 校验失败: ${actualHash}`)
    }

    safeUnlink(targetPath)
    renameSync(tempPath, targetPath)
    sendProgress(mainWindow, { phase, percent: 100, message: `${fileName} 下载完成` })
    return targetPath
}

function resolveInside(rootPath: string, relativePath: string, label: string): string {
    if (!relativePath || isAbsolute(relativePath)) {
        throw new Error(`${label} 必须是相对路径`)
    }

    const root = resolve(rootPath)
    const target = resolve(root, relativePath)
    const escaped = relative(root, target)
    if (escaped === '..' || escaped.startsWith(`..${sep}`) || isAbsolute(escaped)) {
        throw new Error(`${label} 超出游戏目录: ${relativePath}`)
    }
    return target
}

function resolveDllPath(gameDir: string, manifest: DllPatchManifest): string {
    return resolveInside(gameDir, manifest.dll_relative_path, 'DLL 路径')
}

function getModPath(gameDir: string): string {
    return join(resolve(gameDir), 'Mods', 'WsCheat.pck')
}

function getPayloadPath(gameDir: string): string {
    return join(resolve(gameDir), 'Mods', 'WsCheat.Patches.dll')
}

function getBackupDir(dllPath: string): string {
    return join(dirname(dllPath), BACKUP_ROOT)
}

function createDllBackup(dllPath: string, currentHash: string): string {
    const backupDir = getBackupDir(dllPath)
    mkdirSync(backupDir, { recursive: true })
    const stamp = uniqueStamp()
    const backupPath = join(
        backupDir,
        `${basename(dllPath)}.${stamp}.${currentHash.slice(0, 8)}.bak`
    )
    copyFileSync(dllPath, backupPath)
    return backupPath
}

function findBackups(dllPath: string): string[] {
    const backupDir = getBackupDir(dllPath)
    if (!existsSync(backupDir)) return []

    const prefix = `${basename(dllPath)}.`
    return readdirSync(backupDir, { withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.startsWith(prefix) && entry.name.endsWith('.bak'))
        .map(entry => join(backupDir, entry.name))
        .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
}

async function hasValidBackup(dllPath: string, hash: string): Promise<string | null> {
    const expected = normalizeHash(hash)
    for (const backupPath of findBackups(dllPath)) {
        if (await sha256File(backupPath) === expected) return backupPath
    }
    return null
}

async function replaceFileAtomically(
    sourcePath: string,
    targetPath: string,
    expectedHash: string
): Promise<FileReplacement> {
    const tempPath = `${targetPath}.${uniqueStamp()}.tmp`
    safeUnlink(tempPath)

    try {
        copyFileSync(sourcePath, tempPath)
        if (await sha256File(tempPath) !== expectedHash) {
            throw new Error(`临时文件 hash 校验失败: ${basename(targetPath)}`)
        }
        return moveFileAtomically(tempPath, targetPath)
    } catch (err) {
        safeUnlink(tempPath)
        throw err
    }
}

/**
 * Move a prepared file into place while retaining the old file until the
 * caller commits the replacement. Windows rename() refuses to overwrite an
 * existing file, so the old path is moved aside first and restored on error.
 */
function moveFileAtomically(sourcePath: string, targetPath: string): FileReplacement {
    const previousPath = `${targetPath}.${uniqueStamp()}.previous`
    const hadPrevious = existsSync(targetPath)
    let previousMoved = false

    try {
        if (hadPrevious) {
            renameSync(targetPath, previousPath)
            previousMoved = true
        }
        renameSync(sourcePath, targetPath)
    } catch (err) {
        if (previousMoved && existsSync(previousPath)) {
            safeUnlink(targetPath)
            try { renameSync(previousPath, targetPath) } catch { /* preserve original error */ }
        }
        throw err
    }

    return { targetPath, previousPath: previousMoved ? previousPath : undefined }
}

function commitReplacement(replacement: FileReplacement): void {
    if (replacement.previousPath) safeUnlink(replacement.previousPath)
}

function rollbackReplacement(replacement: FileReplacement): void {
    safeUnlink(replacement.targetPath)
    if (replacement.previousPath && existsSync(replacement.previousPath)) {
        try { renameSync(replacement.previousPath, replacement.targetPath) } catch { /* report through final status */ }
    }
}

function findPatcherTools(): PatcherTools {
    const candidates = [
        process.env['PVZHE_DLL_PATCHER_DIR'],
        join(process.resourcesPath, PATCHER_DIR_NAME),
        join(app.getAppPath(), '.cache', PATCHER_DIR_NAME),
        join(process.cwd(), '.cache', PATCHER_DIR_NAME),
        join(process.cwd(), '..', 'ws-cheat-mod', 'tools', 'dll_patch_probe', 'publish', 'editor-win-x64'),
        join(process.cwd(), '..', 'ws-cheat-mod', 'tools', 'dll_patch_probe', 'bin', 'DllPatcher', 'Release', 'net10.0')
    ].filter(Boolean) as string[]

    const referenceCandidates = [
        process.env['PVZHE_RUNTIME_REFERENCE_PATH'],
        join(process.cwd(), '..', 'ws-cheat-mod', 'tools', 'dll_patch_probe', 'bin', 'RuntimeReference', 'Release', 'net9.0')
    ].filter(Boolean) as string[]

    for (const directory of candidates) {
        const patcherPath = join(directory, 'WsCheat.DllPatcher.exe')
        if (!existsSync(patcherPath)) continue

        const references = [
            join(directory, 'WsCheat.RuntimeReference.dll'),
            ...referenceCandidates.map(reference => join(reference, 'WsCheat.RuntimeReference.dll'))
        ]
        const referencePath = references.find(path => existsSync(path))
        if (referencePath) return { patcherPath, referencePath }
    }

    throw new Error('未找到内置 DLL patcher，请先运行 prepare:dll-patcher')
}

function runDllPatcher(
    inputPath: string,
    outputPath: string,
    payloadPath: string,
    profilePath: string,
    manifest: DllPatchManifest,
    mainWindow: BrowserWindow
): Promise<void> {
    const tools = findPatcherTools()
    const args = [
        inputPath,
        outputPath,
        payloadPath,
        '--reference', tools.referencePath,
        '--profile', profilePath,
        '--entry-type', manifest.entry_type,
        '--entry-method', manifest.entry_method,
        '--payload-relative', manifest.payload_relative_path
    ]
    if (manifest.module_init) args.push('--module-init')
    args.push('--force')

    return new Promise((resolvePromise, rejectPromise) => {
        sendProgress(mainWindow, { phase: 'patch', percent: 0, message: '正在执行 DLL patch' })
        const child = spawn(tools.patcherPath, args, {
            cwd: dirname(tools.patcherPath),
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe']
        })
        let output = ''
        let settled = false
        const timer = setTimeout(() => {
            if (settled) return
            settled = true
            child.kill()
            rejectPromise(new Error('DLL patch 超时'))
        }, PATCH_TIMEOUT_MS)

        const append = (chunk: Buffer): void => {
            output = `${output}${chunk.toString('utf-8')}`.slice(-4000)
        }
        child.stdout?.on('data', append)
        child.stderr?.on('data', append)
        child.on('error', err => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            rejectPromise(err)
        })
        child.on('close', code => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            if (code === 0 && output.includes('PATCH_OK')) {
                sendProgress(mainWindow, { phase: 'patch', percent: 100, message: 'DLL patch 完成' })
                resolvePromise()
                return
            }
            rejectPromise(new Error(`DLL patch 失败，退出码 ${code}: ${output.trim()}`))
        })
    })
}

async function fetchRuntimeManifest(): Promise<RuntimeManifest> {
    const response = await getJson<CheckUpdateResponse>(`${UPDATE_SERVER}/api/check-update`, 8000)
    const patch = response.dll_patch
    if (!patch || patch.enabled !== true) {
        throw new Error('服务端未启用 PC DLL patch')
    }
    if (!patch.version || !patch.game_version || !patch.dll_relative_path ||
        !patch.payload_relative_path || !patch.entry_type || !patch.entry_method) {
        throw new Error('DLL patch manifest 不完整')
    }
    requireHash(patch.target_dll_sha256, '目标 DLL SHA256')
    requireHash(patch.patched_dll_sha256, 'patched DLL SHA256')
    requireHash(patch.files?.payload_dll?.sha256, 'payload DLL SHA256')
    requireHash(patch.files?.patch_profile?.sha256, 'patch profile SHA256')
    if (!patch.files?.payload_dll?.url || !patch.files?.patch_profile?.url) {
        throw new Error('DLL patch 文件 manifest 不完整')
    }
    requireHash(response.mod?.sha256, 'WsCheat.pck SHA256')
    if (!response.mod.download_url || !response.mod.version) {
        throw new Error('服务端 Mod manifest 不完整')
    }
    return { mod: response.mod, patch }
}

async function probeWithManifest(gameDir: string, runtime: RuntimeManifest): Promise<DllPatchProbeResult> {
    const { mod, patch } = runtime
    const targetHash = normalizeHash(patch.target_dll_sha256)
    const patchedHash = normalizeHash(patch.patched_dll_sha256)
    const base: DllPatchProbeResult = {
        status: 'missing',
        message: '',
        canPatch: false,
        canRestore: false,
        gameDir,
        targetHash,
        patchedHash,
        patchVersion: patch.version,
        gameVersion: patch.game_version,
        modVersion: mod.version
    }

    if (!existsSync(gameDir)) return { ...base, message: `游戏目录不存在: ${gameDir}` }

    let dllPath: string
    try {
        dllPath = resolveDllPath(gameDir, patch)
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return { ...base, status: 'error', message: msg }
    }

    const modPath = getModPath(gameDir)
    const payloadPath = getPayloadPath(gameDir)
    const common = { ...base, dllPath, modPath, payloadPath }
    if (!existsSync(dllPath)) return { ...common, message: `未找到游戏逻辑 DLL: ${dllPath}` }

    const currentHash = await sha256File(dllPath)
    const payloadHash = normalizeHash(patch.files.payload_dll.sha256)
    const modHash = normalizeHash(mod.sha256)
    const payloadReady = existsSync(payloadPath) && await sha256File(payloadPath) === payloadHash
    const modReady = existsSync(modPath) && await sha256File(modPath) === modHash
    const artifactsReady = payloadReady && modReady
    const backups = findBackups(dllPath)
    const originalBackup = await hasValidBackup(dllPath, targetHash)
    const canRestore = currentHash !== targetHash && originalBackup !== null
    if (currentHash === patchedHash) {
        if (!artifactsReady) {
            const missing = [
                payloadReady ? '' : 'WsCheat.Patches.dll',
                modReady ? '' : 'WsCheat.pck'
            ].filter(Boolean).join('、')
            return {
                ...common,
                status: 'repairable',
                message: `DLL patch 已安装，但运行时文件不完整: ${missing}`,
                canPatch: true,
                canRestore,
                currentHash,
                backupPath: originalBackup ?? backups[0],
                payloadReady,
                modReady
            }
        }
        return {
            ...common,
            status: 'ready',
            message: 'DLL patch 已安装',
            canPatch: false,
            canRestore,
            currentHash,
            backupPath: originalBackup ?? backups[0],
            payloadReady,
            modReady
        }
    }
    if (currentHash === targetHash) {
        let toolAvailable = true
        try { findPatcherTools() } catch { toolAvailable = false }
        return {
            ...common,
            status: toolAvailable ? 'needs_patch' : 'error',
            message: toolAvailable ? '检测到原始 DLL，需要安装 DLL patch' : '未找到内置 DLL patcher',
            canPatch: toolAvailable,
            canRestore,
            currentHash,
            toolAvailable,
            backupPath: originalBackup ?? backups[0],
            payloadReady,
            modReady
        }
    }

    const repairable = (patch.repairable_hashes ?? []).map(normalizeHash)
    if (repairable.includes(currentHash)) {
        return {
            ...common,
            status: 'repairable',
            message: originalBackup
                ? '检测到可修复的旧 DLL patch'
                : '检测到旧 DLL patch，但未找到原始 DLL 备份',
            canPatch: originalBackup !== null,
            canRestore,
            currentHash,
            backupPath: originalBackup ?? backups[0],
            payloadReady,
            modReady
        }
    }

    return {
        ...common,
        status: 'unsupported',
        message: `当前游戏 DLL 版本暂不支持: ${currentHash}`,
        canPatch: false,
        canRestore,
        currentHash,
        backupPath: originalBackup ?? backups[0],
        payloadReady,
        modReady
    }
}

export async function probeDllPatch(gameDir: string): Promise<DllPatchProbeResult> {
    try {
        const runtime = await fetchRuntimeManifest()
        return await probeWithManifest(gameDir, runtime)
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return {
            status: 'error',
            message: `DLL patch 检查失败: ${msg}`,
            canPatch: false,
            canRestore: false,
            gameDir
        }
    }
}

function writeVersionRecord(gameDir: string, modVersion: string): void {
    const modsDir = join(gameDir, 'Mods')
    mkdirSync(modsDir, { recursive: true })
    const versionPath = join(modsDir, VERSION_FILE)
    const record = { modVersion }
    const tempPath = `${versionPath}.${uniqueStamp()}.tmp`
    writeFileSync(tempPath, JSON.stringify(record, null, 2), 'utf-8')
    try {
        const replacement = moveFileAtomically(tempPath, versionPath)
        commitReplacement(replacement)
    } catch (err) {
        safeUnlink(tempPath)
        throw err
    }
}

async function installModArtifacts(
    gameDir: string,
    runtime: RuntimeManifest,
    payloadCachePath: string,
    modCachePath: string
): Promise<{
    payload: FileReplacement | null
    mod: FileReplacement | null
    payloadPath: string
    modPath: string
    payloadInstalled: boolean
    modInstalled: boolean
}> {
    const modsDir = join(gameDir, 'Mods')
    mkdirSync(modsDir, { recursive: true })
    const payloadPath = getPayloadPath(gameDir)
    const modPath = getModPath(gameDir)
    const payloadHash = requireHash(runtime.patch.files.payload_dll.sha256, 'payload DLL SHA256')
    const modHash = requireHash(runtime.mod.sha256, 'WsCheat.pck SHA256')
    const payloadAlreadyInstalled = existsSync(payloadPath) && await sha256File(payloadPath) === payloadHash
    const modAlreadyInstalled = existsSync(modPath) && await sha256File(modPath) === modHash
    let payloadReplacement: FileReplacement | null = null
    let modReplacement: FileReplacement | null = null

    if (!payloadAlreadyInstalled) {
        payloadReplacement = await replaceFileAtomically(payloadCachePath, payloadPath, payloadHash)
    }
    try {
        if (!modAlreadyInstalled) {
            modReplacement = await replaceFileAtomically(modCachePath, modPath, modHash)
        }
        return {
            payload: payloadReplacement,
            mod: modReplacement,
            payloadPath,
            modPath,
            payloadInstalled: !payloadAlreadyInstalled,
            modInstalled: !modAlreadyInstalled
        }
    } catch (err) {
        if (payloadReplacement) rollbackReplacement(payloadReplacement)
        throw err
    }
}

export async function ensureDllPatch(
    gameDir: string,
    mainWindow: BrowserWindow
): Promise<DllPatchEnsureResult> {
    let dllPath = ''
    let backupPath: string | undefined
    const replacements: FileReplacement[] = []
    try {
        sendProgress(mainWindow, { phase: 'manifest', percent: 0, message: '正在检查 DLL patch 信息' })
        const runtime = await fetchRuntimeManifest()
        const probe = await probeWithManifest(gameDir, runtime)
        if (probe.status === 'unsupported' || probe.status === 'missing' || probe.status === 'error') {
            return {
                success: false,
                status: probe.status,
                message: probe.message,
                patched: false,
                payloadInstalled: false,
                modInstalled: false,
                dllPath: probe.dllPath,
                modPath: probe.modPath,
                payloadPath: probe.payloadPath,
                currentHash: probe.currentHash
            }
        }
        if (!probe.dllPath || !probe.modPath || !probe.payloadPath || !probe.currentHash) {
            throw new Error('DLL patch 状态异常，未找到目标路径或 hash')
        }
        dllPath = probe.dllPath

        const cacheDir = getCacheDir(runtime.patch)
        const payloadCachePath = await ensureCachedFile(
            runtime.patch.files.payload_dll,
            'WsCheat.Patches.dll',
            cacheDir,
            mainWindow,
            'payload'
        )
        const profileCachePath = await ensureCachedFile(
            runtime.patch.files.patch_profile,
            'WsCheat.GameplayPatchProfile.json',
            cacheDir,
            mainWindow,
            'profile'
        )
        const modCachePath = await ensureCachedFile(
            { url: runtime.mod.download_url, sha256: runtime.mod.sha256, version: runtime.mod.version },
            'WsCheat.pck',
            cacheDir,
            mainWindow,
            'mod'
        )

        let patched = false
        const patchedHash = normalizeHash(runtime.patch.patched_dll_sha256)
        if (probe.currentHash !== patchedHash) {
            const targetHash = normalizeHash(runtime.patch.target_dll_sha256)
            let originalBackup = await hasValidBackup(probe.dllPath, targetHash)
            if (!originalBackup && probe.currentHash === targetHash) {
                sendProgress(mainWindow, { phase: 'backup', percent: 0, message: '正在备份原始 DLL' })
                originalBackup = createDllBackup(probe.dllPath, probe.currentHash)
                if (await sha256File(originalBackup) !== targetHash) {
                    safeUnlink(originalBackup)
                    throw new Error('原始 DLL 备份校验失败')
                }
                sendProgress(mainWindow, { phase: 'backup', percent: 100, message: '原始 DLL 已备份' })
            }
            if (!originalBackup) throw new Error('无法执行 DLL patch：缺少 hash 匹配的原始 DLL 备份')
            backupPath = originalBackup

            const outputPath = `${probe.dllPath}.${uniqueStamp()}.patched.tmp`
            safeUnlink(outputPath)
            await runDllPatcher(originalBackup, outputPath, payloadCachePath, profileCachePath, runtime.patch, mainWindow)
            const expectedPatchedHash = requireHash(runtime.patch.patched_dll_sha256, 'patched DLL SHA256')
            const actualPatchedHash = await sha256File(outputPath)
            if (actualPatchedHash !== expectedPatchedHash) {
                safeUnlink(outputPath)
                throw new Error(`patched DLL hash 校验失败: ${actualPatchedHash}`)
            }

            const dllReplacement = await replaceFileAtomically(
                outputPath,
                probe.dllPath,
                expectedPatchedHash
            )
            replacements.push(dllReplacement)
            if (await sha256File(probe.dllPath) !== expectedPatchedHash) {
                throw new Error('patched DLL 替换后校验失败')
            }
            patched = true
        }

        const artifacts = await installModArtifacts(gameDir, runtime, payloadCachePath, modCachePath)
        if (artifacts.payload) replacements.push(artifacts.payload)
        if (artifacts.mod) replacements.push(artifacts.mod)
        // Keep the version record aligned with the hash-verified artifact even
        // when the user supplied an already-current PCK manually.
        writeVersionRecord(gameDir, runtime.mod.version)
        for (const replacement of replacements) commitReplacement(replacement)

        sendProgress(mainWindow, { phase: 'done', percent: 100, message: 'DLL patch 和 Mod 已就绪' })
        return {
            success: true,
            status: 'ready',
            message: patched ? 'DLL patch 已安装，Mod 已就绪' : 'DLL patch 和 Mod 已就绪',
            patched,
            payloadInstalled: artifacts.payloadInstalled,
            modInstalled: artifacts.modInstalled,
            dllPath: probe.dllPath,
            modPath: artifacts.modPath,
            payloadPath: artifacts.payloadPath,
            backupPath,
            currentHash: normalizeHash(runtime.patch.patched_dll_sha256)
        }
    } catch (err) {
        for (const replacement of replacements.reverse()) rollbackReplacement(replacement)
        const msg = err instanceof Error ? err.message : String(err)
        sendProgress(mainWindow, { phase: 'error', message: `DLL patch 失败: ${msg}` })
        return {
            success: false,
            status: 'error',
            message: `DLL patch 失败: ${msg}`,
            patched: false,
            payloadInstalled: false,
            modInstalled: false,
            dllPath: dllPath || undefined,
            backupPath
        }
    }
}

export async function restoreDllPatch(gameDir: string): Promise<DllPatchRestoreResult> {
    try {
        const runtime = await fetchRuntimeManifest()
        const dllPath = resolveDllPath(gameDir, runtime.patch)
        if (!existsSync(dllPath)) return { success: false, message: `未找到游戏逻辑 DLL: ${dllPath}` }

        const backupPath = await hasValidBackup(dllPath, runtime.patch.target_dll_sha256)
        if (!backupPath) return { success: false, message: '未找到可恢复的原始 DLL 备份', dllPath }

        const replacement = await replaceFileAtomically(
            backupPath,
            dllPath,
            requireHash(runtime.patch.target_dll_sha256, '目标 DLL SHA256')
        )
        commitReplacement(replacement)
        const restoredHash = await sha256File(dllPath)
        return {
            success: true,
            message: `已恢复原始 DLL: ${basename(backupPath)}\n恢复后 SHA256: ${restoredHash}\nMods/WsCheat.pck 未删除`,
            dllPath,
            backupPath,
            restoredHash
        }
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        return { success: false, message: `恢复 DLL 失败: ${msg}` }
    }
}
