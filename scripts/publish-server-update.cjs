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

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Usage: npm run publish:server-update -- [publicDir]

Copies release/latest.yml, the versioned installer, and its .blockmap to publicDir.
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
