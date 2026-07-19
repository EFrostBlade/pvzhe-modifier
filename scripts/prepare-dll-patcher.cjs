/*
 * Build the self-contained PC DLL patcher used by the packaged editor.
 * The source project lives in the private ws-cheat-mod workspace; only the
 * executable and the small runtime reference assembly are staged locally.
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { spawnSync } = require('child_process')

const editorRoot = path.resolve(__dirname, '..')
const modRoot = path.resolve(
  process.env.PVZHE_WSCHEAT_MOD || path.join(editorRoot, '..', 'ws-cheat-mod')
)
const patcherProject = path.join(modRoot, 'tools', 'dll_patch_probe', 'WsCheat.DllPatcher.csproj')
const referenceProject = path.join(modRoot, 'tools', 'dll_patch_probe', 'WsCheat.RuntimeReference.csproj')
const staging = path.join(editorRoot, '.cache', 'dll-patcher')
const referenceStaging = path.join(editorRoot, '.cache', 'dll-patcher-reference')
const fingerprintPath = path.join(staging, '.source-fingerprint')

function listSourceFiles(root) {
  const files = []
  const ignoredDirectories = new Set(['bin', 'obj', 'publish', 'releases', 'test-runs'])

  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) visit(entryPath)
        continue
      }
      if (/\.(cs|csproj|props|targets)$/i.test(entry.name)) files.push(entryPath)
    }
  }

  visit(root)
  return files.sort()
}

function sourceFingerprint() {
  const hash = crypto.createHash('sha256')
  for (const filePath of listSourceFiles(path.join(modRoot, 'tools', 'dll_patch_probe'))) {
    hash.update(path.relative(modRoot, filePath).replaceAll(path.sep, '/'))
    hash.update('\0')
    hash.update(fs.readFileSync(filePath))
    hash.update('\0')
  }
  return hash.digest('hex')
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', windowsHide: true })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} 退出码 ${result.status}`)
  }
}

if (!fs.existsSync(patcherProject) || !fs.existsSync(referenceProject)) {
  throw new Error(`未找到 ws-cheat-mod DLL patch 项目: ${modRoot}`)
}

const fingerprint = sourceFingerprint()

if (
  !process.env.PVZHE_FORCE_DLL_PATCHER &&
  fs.existsSync(path.join(staging, 'WsCheat.DllPatcher.exe')) &&
  fs.existsSync(path.join(staging, 'WsCheat.RuntimeReference.dll')) &&
  fs.existsSync(fingerprintPath) &&
  fs.readFileSync(fingerprintPath, 'utf8').trim() === fingerprint
) {
  console.log(`[prepare-dll-patcher] 使用已有 staging: ${staging}`)
  process.exit(0)
}

fs.rmSync(staging, { recursive: true, force: true })
fs.rmSync(referenceStaging, { recursive: true, force: true })
fs.mkdirSync(staging, { recursive: true })
fs.mkdirSync(referenceStaging, { recursive: true })

run('dotnet', [
  'publish', patcherProject,
  '-c', 'Release',
  '-r', 'win-x64',
  '--self-contained', 'true',
  '-p:PublishSingleFile=true',
  '-p:IncludeNativeLibrariesForSelfExtract=true',
  '-o', staging
])

run('dotnet', [
  'publish', referenceProject,
  '-c', 'Release',
  '-f', 'net9.0',
  '--no-self-contained',
  '-o', referenceStaging
])

const patcherPath = path.join(staging, 'WsCheat.DllPatcher.exe')
const referencePath = path.join(referenceStaging, 'WsCheat.RuntimeReference.dll')
if (!fs.existsSync(patcherPath) || !fs.existsSync(referencePath)) {
  throw new Error('DLL patcher 发布完成但必要产物缺失')
}

fs.copyFileSync(referencePath, path.join(staging, 'WsCheat.RuntimeReference.dll'))
for (const entry of fs.readdirSync(staging)) {
  if (!['WsCheat.DllPatcher.exe', 'WsCheat.RuntimeReference.dll'].includes(entry)) {
    fs.rmSync(path.join(staging, entry), { recursive: true, force: true })
  }
}
fs.rmSync(referenceStaging, { recursive: true, force: true })
fs.writeFileSync(fingerprintPath, `${fingerprint}\n`, 'utf8')

console.log(`[prepare-dll-patcher] ready: ${staging}`)
