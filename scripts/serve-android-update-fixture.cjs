const crypto = require('crypto')
const fs = require('fs')
const http = require('http')
const path = require('path')

const APK_ROUTE = '/WsCheat-Editor-update.apk'

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').toUpperCase()
}

function validateOptions(options) {
  const apkPath = path.resolve(String(options.apkPath || ''))
  if (!fs.existsSync(apkPath) || !fs.statSync(apkPath).isFile()) {
    throw new Error(`候选 APK 不存在: ${apkPath}`)
  }

  const version = String(options.version || '').trim()
  if (!version || version.length > 64 || /[\u0000-\u001f\u007f]/.test(version)) {
    throw new Error('version 必须是 1-64 个无控制字符的文本')
  }

  const versionCode = Number(options.versionCode)
  if (!Number.isSafeInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
    throw new Error(`versionCode 必须是 1-2100000000 的整数: ${options.versionCode}`)
  }

  const publicUrl = new URL(String(options.publicUrl || ''))
  if (!['http:', 'https:'].includes(publicUrl.protocol)
    || !publicUrl.hostname
    || publicUrl.username
    || publicUrl.password
    || publicUrl.search
    || publicUrl.hash) {
    throw new Error('publicUrl 必须是无凭据、查询参数和片段的 HTTP(S) 地址')
  }

  return { apkPath, version, versionCode, publicUrl }
}

function createFixtureServer(options) {
  const validated = validateOptions(options)
  const apkSize = fs.statSync(validated.apkPath).size
  const apkSha256 = sha256File(validated.apkPath)
  const publicBase = new URL(validated.publicUrl.toString())
  if (!publicBase.pathname.endsWith('/')) publicBase.pathname += '/'
  const downloadUrl = new URL(APK_ROUTE.slice(1), publicBase).toString()
  const metadata = {
    mod: { version: 'fixture', download_url: '', sha256: '' },
    app: { version: 'fixture', download_url: '' },
    android_editor: {
      version: validated.version,
      version_code: validated.versionCode,
      download_url: downloadUrl,
      sha256: apkSha256
    },
    dll_patch: null
  }

  const server = http.createServer((request, response) => {
    const requestUrl = new URL(request.url || '/', 'http://fixture.local')
    response.setHeader('Cache-Control', 'no-store')

    if (requestUrl.pathname === '/api/check-update') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' })
        response.end()
        return
      }
      const body = Buffer.from(JSON.stringify(metadata))
      response.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': body.length
      })
      response.end(request.method === 'HEAD' ? undefined : body)
      return
    }

    if (requestUrl.pathname === APK_ROUTE) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { Allow: 'GET, HEAD' })
        response.end()
        return
      }
      response.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Length': apkSize,
        'Content-Disposition': `attachment; filename="${path.basename(validated.apkPath)}"`
      })
      if (request.method === 'HEAD') {
        response.end()
        return
      }
      const stream = fs.createReadStream(validated.apkPath)
      stream.on('error', error => response.destroy(error))
      stream.pipe(response)
      return
    }

    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Not Found')
  })

  return { server, metadata, apkSha256, apkSize }
}

function parseCommandLine(argv) {
  if (argv.length === 0 || argv.includes('--help')) {
    return { help: true }
  }
  const options = {
    apkPath: argv[0],
    version: '',
    versionCode: 0,
    publicUrl: '',
    bind: '0.0.0.0',
    port: 13670
  }
  for (let index = 1; index < argv.length; index += 2) {
    const name = argv[index]
    const value = argv[index + 1]
    if (!name?.startsWith('--') || value === undefined) {
      throw new Error(`参数格式错误: ${name || ''}`)
    }
    if (name === '--version') options.version = value
    else if (name === '--version-code') options.versionCode = Number(value)
    else if (name === '--public-url') options.publicUrl = value
    else if (name === '--bind') options.bind = value
    else if (name === '--port') options.port = Number(value)
    else throw new Error(`未知参数: ${name}`)
  }
  if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
    throw new Error(`port 必须是 1-65535 的整数: ${options.port}`)
  }
  return options
}

function printUsage() {
  console.log('Usage: node scripts/serve-android-update-fixture.cjs <apk> --version <name> --version-code <code> --public-url <url> [--bind 0.0.0.0] [--port 13670]')
}

if (require.main === module) {
  try {
    const options = parseCommandLine(process.argv.slice(2))
    if (options.help) {
      printUsage()
      process.exit(0)
    }
    const fixture = createFixtureServer(options)
    fixture.server.listen(options.port, options.bind, () => {
      console.log(`Android update fixture: http://${options.bind}:${options.port}/api/check-update`)
      console.log(`APK: ${fixture.metadata.android_editor.download_url}`)
      console.log(`SHA256: ${fixture.apkSha256}`)
    })
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    printUsage()
    process.exit(2)
  }
}

module.exports = { APK_ROUTE, createFixtureServer, parseCommandLine, sha256File, validateOptions }
