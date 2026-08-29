import { createHash, randomBytes } from 'crypto'
import { execFile } from 'child_process'
import {
    copyFileSync,
    createReadStream,
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    renameSync,
    statSync,
    unlinkSync,
    writeFileSync
} from 'fs'
import { join } from 'path'
import { promisify } from 'util'
import { app } from 'electron'
import yauzl, { type Entry, type ZipFile } from 'yauzl'

export const WSCHEAT_MOD_ID = 'frostblade.wscheat'
export const PMOD_FILE_NAME = 'WsCheat.pmod'
const ENABLED_MODS_FILE = 'enabled_mods.json'
export const MAX_PMOD_BYTES = 512 * 1024 * 1024
const MAX_MANIFEST_BYTES = 1024 * 1024
const ALLOWED_ENTRIES = new Set([
    'mod.json',
    'Runtime/ModAssembly.dll',
    'Runtime/ModAssembly.pdb'
])
const execFileAsync = promisify(execFile)

export interface PmodManifest {
    schemaVersion: number
    id: string
    name: string
    version: string
    runtimeAssembly: string
    runtimeEntryType: string
    runtimeApiVersion: number
    supportedGameVersions: string[]
}

export interface ValidatedPmod {
    manifest: PmodManifest
    sha256: string
}

export function getGodotModsDir(): string {
    return join(app.getPath('appData'), 'Godot', 'app_userdata', '植物大战僵尸杂交版', 'Mods')
}

export function getInstalledPmodPath(): string {
    return join(getGodotModsDir(), PMOD_FILE_NAME)
}

export function getBuiltinPmodPath(): string {
    if (process.env['ELECTRON_RENDERER_URL']) {
        return join(app.getAppPath(), '..', 'ws-cheat-mod', PMOD_FILE_NAME)
    }
    return join(process.resourcesPath, 'pmod', PMOD_FILE_NAME)
}

export function sha256File(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const hash = createHash('sha256')
        const input = createReadStream(filePath)
        input.on('data', chunk => hash.update(chunk))
        input.on('error', reject)
        input.on('end', () => resolve(hash.digest('hex').toUpperCase()))
    })
}

function uniqueStamp(): string {
    return `${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}`
}

function safeUnlink(filePath: string): void {
    try { unlinkSync(filePath) } catch { /* ignore cleanup failures */ }
}

function openZip(filePath: string): Promise<ZipFile> {
    return new Promise((resolve, reject) => {
        yauzl.open(filePath, { lazyEntries: true, autoClose: false }, (error, zip) => {
            if (error || !zip) reject(error ?? new Error('无法打开 pmod ZIP'))
            else resolve(zip)
        })
    })
}

function readEntry(zip: ZipFile, entry: Entry): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        zip.openReadStream(entry, (error, stream) => {
            if (error || !stream) {
                reject(error ?? new Error(`无法读取 ${entry.fileName}`))
                return
            }
            const chunks: Buffer[] = []
            stream.on('data', chunk => chunks.push(Buffer.from(chunk)))
            stream.on('error', reject)
            stream.on('end', () => resolve(Buffer.concat(chunks)))
        })
    })
}

export async function validatePmod(filePath: string, expectedSha256?: string): Promise<ValidatedPmod> {
    if (!existsSync(filePath)) throw new Error(`pmod 文件不存在: ${filePath}`)
    const archiveSize = statSync(filePath).size
    if (archiveSize <= 0 || archiveSize > MAX_PMOD_BYTES) {
        throw new Error('pmod 文件为空或超过 512 MiB 限制')
    }
    const sha256 = await sha256File(filePath)
    if (expectedSha256 && sha256 !== expectedSha256.trim().toUpperCase()) {
        throw new Error(`pmod SHA256 校验失败，期望 ${expectedSha256}，实际 ${sha256}`)
    }

    const zip = await openZip(filePath)
    let manifestBuffer: Buffer | null = null
    const names = new Set<string>()
    let totalUncompressed = 0

    try {
        await new Promise<void>((resolve, reject) => {
            zip.on('entry', (entry: Entry) => {
                const name = entry.fileName.replace(/\\/g, '/')
                const key = name.toLowerCase()
                if (name.startsWith('/') || name.includes('../') || name.includes('/./')) {
                    reject(new Error(`pmod 包含不安全路径: ${name}`))
                    return
                }
                if (names.has(key)) {
                    reject(new Error(`pmod 包含重复条目: ${name}`))
                    return
                }
                names.add(key)
                if (!ALLOWED_ENTRIES.has(name)) {
                    reject(new Error(`pmod 包含未允许的外层条目: ${name}`))
                    return
                }
                totalUncompressed += entry.uncompressedSize
                if (totalUncompressed > MAX_PMOD_BYTES) {
                    reject(new Error('pmod 解压后大小超过 512 MiB 限制'))
                    return
                }
                if (name === 'mod.json') {
                    if (entry.uncompressedSize > MAX_MANIFEST_BYTES) {
                        reject(new Error('mod.json 超过 1 MiB 限制'))
                        return
                    }
                    readEntry(zip, entry).then(buffer => {
                        manifestBuffer = buffer
                        zip.readEntry()
                    }, reject)
                    return
                }
                zip.readEntry()
            })
            zip.on('end', resolve)
            zip.on('error', reject)
            zip.readEntry()
        })
    } finally {
        zip.close()
    }

    const manifestBytes = manifestBuffer as Buffer | null
    if (!manifestBytes) throw new Error('pmod 缺少根目录 mod.json')
    if (!names.has('runtime/modassembly.dll')) throw new Error('pmod 缺少 Runtime/ModAssembly.dll')

    let manifest: PmodManifest
    try {
        manifest = JSON.parse(manifestBytes.toString('utf8')) as PmodManifest
    } catch (error) {
        throw new Error(`mod.json 解析失败: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (manifest.id !== WSCHEAT_MOD_ID) throw new Error(`不支持的 Mod ID: ${manifest.id || '<missing>'}`)
    if (manifest.schemaVersion !== 2) throw new Error(`不支持的 pmod schemaVersion: ${manifest.schemaVersion}`)
    if (!manifest.version || typeof manifest.version !== 'string') throw new Error('mod.json 缺少版本号')
    if (manifest.runtimeAssembly !== 'Runtime/ModAssembly.dll') throw new Error('runtimeAssembly 路径不受支持')
    if (manifest.runtimeEntryType !== 'WsCheat.ModRuntime.EntryPoint' || manifest.runtimeApiVersion !== 1) {
        throw new Error('mod.json 的运行时入口或 API 版本不受支持')
    }
    if (!Array.isArray(manifest.supportedGameVersions)
        || manifest.supportedGameVersions.length === 0
        || manifest.supportedGameVersions.some(version => typeof version !== 'string' || !version.trim())) {
        throw new Error('mod.json 缺少有效的 supportedGameVersions')
    }
    return { manifest, sha256 }
}

function normalizeGameVersion(version: string): string {
    const parts = version.trim().split('.')
    while (parts.length > 2 && parts.at(-1) === '0') parts.pop()
    return parts.join('.')
}

export function detectGameVersion(gameDir: string): string | null {
    if (!gameDir || !existsSync(gameDir)) return null
    const versions = new Set<string>()
    for (const entry of readdirSync(gameDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.exe')) continue
        if (!entry.name.includes('植物大战僵尸')) continue
        const match = entry.name.match(/(?:^|[^0-9])(\d+\.\d+(?:\.\d+)?)(?:[^0-9]|$)/)
        if (match) versions.add(normalizeGameVersion(match[1]))
    }
    return versions.size === 1 ? [...versions][0] : null
}

export function assertSupportedGameVersion(gameDir: string, supportedVersions: string[]): string {
    const detected = detectGameVersion(gameDir)
    if (!detected) throw new Error('无法从所选正式游戏 EXE 识别版本，已拒绝安装 pmod')
    const normalizedSupported = supportedVersions.map(normalizeGameVersion)
    if (!normalizedSupported.includes(detected)) {
        throw new Error(`pmod 不支持游戏 ${detected}，支持版本: ${supportedVersions.join(', ')}`)
    }
    return detected
}

export async function assertGameClosed(gameDir: string): Promise<void> {
    if (process.platform !== 'win32' || !gameDir || !existsSync(gameDir)) return
    const executableNames = readdirSync(gameDir, { withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.exe'))
        .map(entry => entry.name)
        .filter(name => !/^(createdump|crash|unins)/i.test(name))
    if (executableNames.length === 0) return

    let stdout: string
    try {
        const result = await execFileAsync('tasklist.exe', ['/FO', 'CSV', '/NH'])
        stdout = result.stdout
    } catch (error) {
        throw new Error(`无法确认游戏是否已关闭: ${error instanceof Error ? error.message : String(error)}`)
    }
    const running = executableNames.find(name => stdout.toLowerCase().includes(`\"${name.toLowerCase()}\"`))
    if (running) throw new Error(`请先关闭游戏再安装 Mod（检测到 ${running} 正在运行）`)
}

interface PendingReplacement {
    targetPath: string
    previousPath?: string
}

function beginFileReplacement(sourcePath: string, targetPath: string): PendingReplacement {
    const previousPath = `${targetPath}.${uniqueStamp()}.previous`
    const hadPrevious = existsSync(targetPath)
    try {
        if (hadPrevious) renameSync(targetPath, previousPath)
        renameSync(sourcePath, targetPath)
    } catch (error) {
        safeUnlink(targetPath)
        if (hadPrevious && existsSync(previousPath)) renameSync(previousPath, targetPath)
        throw error
    }
    return { targetPath, previousPath: hadPrevious ? previousPath : undefined }
}

function commitFileReplacement(replacement: PendingReplacement): void {
    if (replacement.previousPath) safeUnlink(replacement.previousPath)
}

function rollbackFileReplacement(replacement: PendingReplacement): void {
    safeUnlink(replacement.targetPath)
    if (replacement.previousPath && existsSync(replacement.previousPath)) {
        renameSync(replacement.previousPath, replacement.targetPath)
    }
}

export function enableWsCheat(): void {
    const modsDir = getGodotModsDir()
    mkdirSync(modsDir, { recursive: true })
    const enabledPath = join(modsDir, ENABLED_MODS_FILE)
    let enabled: string[] = []
    if (existsSync(enabledPath)) {
        const parsed = JSON.parse(readFileSync(enabledPath, 'utf8')) as unknown
        if (!Array.isArray(parsed) || parsed.some(value => typeof value !== 'string')) {
            throw new Error(`${ENABLED_MODS_FILE} 格式无效，未覆盖原文件`)
        }
        enabled = parsed
    }
    if (enabled.includes(WSCHEAT_MOD_ID)) return
    const tempPath = `${enabledPath}.${uniqueStamp()}.tmp`
    writeFileSync(tempPath, `${JSON.stringify([...enabled, WSCHEAT_MOD_ID], null, 2)}\n`, 'utf8')
    commitFileReplacement(beginFileReplacement(tempPath, enabledPath))
}

export async function installValidatedPmod(sourcePath: string, expectedSha256?: string): Promise<ValidatedPmod> {
    const validated = await validatePmod(sourcePath, expectedSha256)
    const modsDir = getGodotModsDir()
    mkdirSync(modsDir, { recursive: true })
    const targetPath = getInstalledPmodPath()
    const tempPath = join(modsDir, `${PMOD_FILE_NAME}.${uniqueStamp()}.tmp`)
    copyFileSync(sourcePath, tempPath)
    let replacement: PendingReplacement | null = null
    try {
        await validatePmod(tempPath, validated.sha256)
        replacement = beginFileReplacement(tempPath, targetPath)
        enableWsCheat()
        commitFileReplacement(replacement)
    } catch (error) {
        if (replacement) rollbackFileReplacement(replacement)
        safeUnlink(tempPath)
        throw error
    }
    return validated
}
