#!/usr/bin/env node
/**
 * Copy electron-builder update artifacts to the local server/public directory.
 *
 * Important for electron-updater differential downloads:
 * - keep versioned installer filenames from latest.yml
 * - upload the matching .blockmap file
 * - never delete old installers/blockmaps, because clients may need the old
 *   blockmap when updating from older versions
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Usage: npm run publish:server-update -- [publicDir]

Copies release/latest.yml, the versioned installer, its .blockmap, WsCheat.pck,
  the configured DLL patch payload, and its gameplay profile to publicDir.
If server/config.toml contains [download].public_base_url, installer URLs in
latest.yml are rewritten to that Caddy download base.

Default publicDir: server/public`)
  process.exit(0)
}

const root = path.resolve(__dirname, '..')
const releaseDir = path.join(root, 'release')
const publicDir = path.resolve(process.argv[2] || path.join(root, 'server', 'public'))
const latestPath = path.join(releaseDir, 'latest.yml')
const configPath = path.join(root, 'server', 'config.toml')
const modRoot = path.resolve(
  process.env.PVZHE_WSCHEAT_MOD || path.join(root, '..', 'ws-cheat-mod')
)

function fail(message) {
  console.error(`[publish-server-update] ${message}`)
  process.exit(1)
}

function copyFile(src, dest) {
  if (!fs.existsSync(src)) fail(`missing source file: ${src}`)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
  console.log(`copied ${path.relative(root, src)} -> ${path.relative(root, dest)}`)
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').toUpperCase()
}

function copyVerified(src, dest, expectedHash, label) {
  if (!fs.existsSync(src)) fail(`missing ${label} source file: ${src}`)
  const actualHash = sha256File(src)
  if (expectedHash && actualHash !== expectedHash.trim().toUpperCase()) {
    fail(`${label} SHA256 mismatch: expected ${expectedHash}, actual ${actualHash}`)
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
  console.log(`copied ${path.relative(root, src)} -> ${path.relative(root, dest)} (${actualHash})`)
}

function readConfigSectionValue(section, key) {
  if (!fs.existsSync(configPath)) return ''
  const lines = fs.readFileSync(configPath, 'utf8').split(/\r?\n/)
  let currentSection = ''
  for (const line of lines) {
    const sectionMatch = /^\s*\[([^\]]+)\]\s*$/.exec(line)
    if (sectionMatch) {
      currentSection = sectionMatch[1]
      continue
    }
    if (currentSection !== section) continue
    const valueMatch = new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`).exec(line)
    if (valueMatch) return valueMatch[1]
  }
  return ''
}

function resolvePublicPath(url) {
  if (!url) return ''
  try {
    const pathname = new URL(url, 'http://localhost').pathname
    const marker = '/public/'
    const markerIndex = pathname.indexOf(marker)
    if (markerIndex >= 0) return decodeURIComponent(pathname.slice(markerIndex + marker.length))
    return decodeURIComponent(pathname.replace(/^\/+/, ''))
  } catch {
    return ''
  }
}

function syncRuntimeArtifacts() {
  const modSource = process.env.PVZHE_WSCHEAT_PCK || path.join(modRoot, 'WsCheat.pck')
  const expectedModHash = readConfigSectionValue('mod', 'sha256')
  const modPublicPath = resolvePublicPath(readConfigSectionValue('mod', 'download_url')) || 'WsCheat.pck'
  copyVerified(modSource, path.join(publicDir, modPublicPath), expectedModHash, 'WsCheat.pck')

  const payloadUrl = readConfigSectionValue('dll_patch.files.payload_dll', 'url')
  const payloadPublicPath = resolvePublicPath(payloadUrl)
  const payloadVersion = readConfigSectionValue('dll_patch', 'version') || 'current'
  const payloadRelativePath = payloadPublicPath || `dll-patch/${payloadVersion}/WsCheat.Patches.dll`
  const payloadReleaseVersion = path.basename(path.dirname(payloadRelativePath))
  const payloadCandidates = [
    process.env.PVZHE_WSCHEAT_PAYLOAD,
    path.join(modRoot, 'tools', 'dll_patch_probe', 'releases', payloadReleaseVersion, 'WsCheat.Patches.dll'),
    path.join(modRoot, 'tools', 'dll_patch_probe', 'releases', payloadVersion, 'WsCheat.Patches.dll'),
    path.join(modRoot, 'tools', 'dll_patch_probe', 'bin', 'Release', 'net9.0', 'WsCheat.Patches.dll')
  ].filter(Boolean)
  const payloadSource = payloadCandidates.find(candidate => fs.existsSync(candidate))
  const expectedPayloadHash = readConfigSectionValue('dll_patch.files.payload_dll', 'sha256')
  if (!payloadSource) fail(`missing DLL payload source file (version ${payloadVersion})`)
  copyVerified(
    payloadSource,
    path.join(publicDir, payloadRelativePath),
    expectedPayloadHash,
    'WsCheat.Patches.dll'
  )

  const profileUrl = readConfigSectionValue('dll_patch.files.patch_profile', 'url')
  const profilePublicPath = resolvePublicPath(profileUrl) || `dll-patch/${payloadVersion}/WsCheat.GameplayPatchProfile.json`
  const profileCandidates = [
    process.env.PVZHE_WSCHEAT_PATCH_PROFILE,
    path.join(
      modRoot,
      'tools',
      'dll_patch_probe',
      'releases',
      payloadReleaseVersion,
      'WsCheat.GameplayPatchProfile.json'
    ),
    path.join(modRoot, 'tools', 'dll_patch_probe', 'profiles', `${payloadReleaseVersion}.json`),
    path.join(
      modRoot,
      'tools',
      'dll_patch_probe',
      'releases',
      payloadVersion,
      'WsCheat.GameplayPatchProfile.json'
    )
  ].filter(Boolean)
  const profileSource = profileCandidates.find(candidate => fs.existsSync(candidate))
  if (!profileSource) fail(`missing gameplay patch profile source file (version ${payloadVersion})`)
  copyVerified(
    profileSource,
    path.join(publicDir, profilePublicPath),
    readConfigSectionValue('dll_patch.files.patch_profile', 'sha256'),
    'WsCheat.GameplayPatchProfile.json'
  )
}

function readLatest() {
  if (!fs.existsSync(latestPath)) {
    fail('release/latest.yml not found; run npm run electron:build first')
  }
  return fs.readFileSync(latestPath, 'utf8')
}

function readConfiguredDownloadBaseUrl() {
  if (!fs.existsSync(configPath)) return ''
  const configText = fs.readFileSync(configPath, 'utf8')
  const match = /\[download\][\s\S]*?public_base_url\s*=\s*"([^"]+)"/m.exec(configText)
  return match ? match[1].replace(/\/$/, '') : ''
}

function extractVersion(latestText) {
  const match = /^version:\s*['"]?([^'"\r\n]+)['"]?/m.exec(latestText)
  if (!match) fail('cannot read version from release/latest.yml')
  return match[1].trim()
}

function extractUrls(latestText) {
  const urls = new Set()
  for (const match of latestText.matchAll(/^\s*(?:-\s*)?url:\s*(.+?)\s*$/gm)) {
    urls.add(match[1].trim().replace(/^['"]|['"]$/g, ''))
  }
  const pathMatch = /^path:\s*(.+?)\s*$/m.exec(latestText)
  if (pathMatch) urls.add(pathMatch[1].trim().replace(/^['"]|['"]$/g, ''))
  return [...urls]
}

function toDownloadUrl(fileName, baseUrl) {
  if (!baseUrl) return fileName
  return `${baseUrl}/${encodeURIComponent(fileName)}`
}

function rewriteLatestForDownloadBase(latestText, urls, baseUrl) {
  if (!baseUrl) {
    console.warn('[publish-server-update] download.public_base_url is not configured; latest.yml keeps relative URLs')
    return latestText
  }

  let rewritten = latestText
  for (const url of urls) {
    const fileName = path.basename(decodeURIComponent(url))
    const downloadUrl = toDownloadUrl(fileName, baseUrl)
    const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    rewritten = rewritten.replace(new RegExp(escaped, 'g'), downloadUrl)
  }
  return rewritten
}

const latestText = readLatest()
const version = extractVersion(latestText)
const urls = extractUrls(latestText).filter(url => url.toLowerCase().endsWith('.exe'))
const downloadBaseUrl = process.env.PVZHE_DOWNLOAD_BASE_URL?.replace(/\/$/, '') || readConfiguredDownloadBaseUrl()

if (urls.length === 0) fail('no .exe update artifact found in release/latest.yml')

for (const url of urls) {
  if (!url.includes(version)) {
    fail(`latest.yml must use a versioned installer filename for differential updates: ${url}`)
  }
}

const serverLatestText = rewriteLatestForDownloadBase(latestText, urls, downloadBaseUrl)
fs.mkdirSync(publicDir, { recursive: true })
fs.writeFileSync(path.join(publicDir, 'latest.yml'), serverLatestText, 'utf8')
console.log(`wrote ${path.relative(root, path.join(publicDir, 'latest.yml'))}`)

syncRuntimeArtifacts()

for (const url of urls) {
  const fileName = path.basename(decodeURIComponent(url))
  const sourceExe = path.join(releaseDir, fileName)
  const targetExe = path.join(publicDir, fileName)
  copyFile(sourceExe, targetExe)

  const sourceBlockmap = `${sourceExe}.blockmap`
  if (!fs.existsSync(sourceBlockmap)) {
    fail(`missing blockmap for differential update: ${sourceBlockmap}`)
  }
  copyFile(sourceBlockmap, `${targetExe}.blockmap`)
}

console.log('server update artifacts are ready')
