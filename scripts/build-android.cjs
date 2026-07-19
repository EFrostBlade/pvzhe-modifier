const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const androidProject = path.join(root, 'android-control')
const variant = (process.argv[2] || 'debug').toLowerCase()

if (!['debug', 'release'].includes(variant)) {
  console.error('Usage: node scripts/build-android.cjs <debug|release>')
  process.exit(2)
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    ...options
  })
  if (result.error) {
    console.error(result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status || 1)
}

function runExecutable(executable, args, options = {}) {
  if (process.platform === 'win32' && executable.toLowerCase().endsWith('.bat')) {
    run('cmd.exe', ['/d', '/s', '/c', executable, ...args], options)
    return
  }
  run(executable, args, options)
}

function runNpm(args) {
  if (process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)) {
    run(process.execPath, [process.env.npm_execpath, ...args])
    return
  }
  runExecutable(process.platform === 'win32' ? 'npm.cmd' : 'npm', args)
}

function findAndroidSdk() {
  if (process.env.ANDROID_HOME && fs.existsSync(process.env.ANDROID_HOME)) return process.env.ANDROID_HOME
  if (process.env.ANDROID_SDK_ROOT && fs.existsSync(process.env.ANDROID_SDK_ROOT)) return process.env.ANDROID_SDK_ROOT

  if (process.env.LOCALAPPDATA) {
    const candidate = path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk')
    if (fs.existsSync(candidate)) return candidate
  }
  return ''
}

function findGradle() {
  if (process.env.GRADLE_HOME) {
    const candidate = path.join(
      process.env.GRADLE_HOME,
      'bin',
      process.platform === 'win32' ? 'gradle.bat' : 'gradle'
    )
    if (fs.existsSync(candidate)) return candidate
  }

  const home = process.env.USERPROFILE || process.env.HOME
  const dists = home ? path.join(home, '.gradle', 'wrapper', 'dists') : ''
  if (dists && fs.existsSync(dists)) {
    const candidates = []
    for (const distName of fs.readdirSync(dists)) {
      if (!distName.startsWith('gradle-') || !distName.endsWith('-bin')) continue
      const distDir = path.join(dists, distName)
      for (const hashName of fs.readdirSync(distDir)) {
        const hashDir = path.join(distDir, hashName)
        if (!fs.statSync(hashDir).isDirectory()) continue
        for (const gradleName of fs.readdirSync(hashDir)) {
          const executable = path.join(
            hashDir,
            gradleName,
            'bin',
            process.platform === 'win32' ? 'gradle.bat' : 'gradle'
          )
          if (fs.existsSync(executable)) candidates.push(executable)
        }
      }
    }
    candidates.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    if (candidates.length > 0) return candidates[candidates.length - 1]
  }

  return process.platform === 'win32' ? 'gradle.bat' : 'gradle'
}

function findAndroidBuildTools(sdk) {
  const rootDir = path.join(sdk, 'build-tools')
  if (!fs.existsSync(rootDir)) return null

  const executable = name => process.platform === 'win32' ? `${name}.exe` : name
  const signer = process.platform === 'win32' ? 'apksigner.bat' : 'apksigner'
  const versions = fs.readdirSync(rootDir)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .reverse()

  for (const version of versions) {
    const directory = path.join(rootDir, version)
    const zipalign = path.join(directory, executable('zipalign'))
    const apksigner = path.join(directory, signer)
    if (fs.existsSync(zipalign) && fs.existsSync(apksigner)) return { zipalign, apksigner }
  }
  return null
}

function requireSigningEnvironment() {
  const required = [
    'PVZHE_ANDROID_KEYSTORE',
    'PVZHE_ANDROID_KEY_ALIAS',
    'PVZHE_ANDROID_STORE_PASSWORD',
    'PVZHE_ANDROID_KEY_PASSWORD'
  ]
  const missing = required.filter(name => !process.env[name])
  if (missing.length > 0) {
    console.error(`缺少 Android release 签名环境变量: ${missing.join(', ')}`)
    process.exit(3)
  }
  if (!fs.existsSync(process.env.PVZHE_ANDROID_KEYSTORE)) {
    console.error(`Android keystore 不存在: ${process.env.PVZHE_ANDROID_KEYSTORE}`)
    process.exit(3)
  }
}

const sdk = findAndroidSdk()
if (!sdk) {
  console.error('未找到 Android SDK。请设置 ANDROID_HOME 或安装 Android Studio SDK。')
  process.exit(1)
}

runNpm(['run', 'mobile:build'])

const androidEnv = {
  ...process.env,
  ANDROID_HOME: sdk,
  ANDROID_SDK_ROOT: sdk
}
const task = variant === 'release' ? 'assembleRelease' : 'assembleDebug'
runExecutable(findGradle(), ['-p', androidProject, task], { env: androidEnv })

const outputRoot = path.join(androidProject, 'app', 'build', 'outputs', 'apk', variant)
if (variant === 'debug') {
  console.log(`\nDebug APK: ${path.join(outputRoot, 'app-debug.apk')}`)
  process.exit(0)
}

requireSigningEnvironment()
const tools = findAndroidBuildTools(sdk)
if (!tools) {
  console.error(`未找到 zipalign/apksigner: ${path.join(sdk, 'build-tools')}`)
  process.exit(1)
}

const unsigned = path.join(outputRoot, 'app-release-unsigned.apk')
const aligned = path.join(outputRoot, 'app-release-aligned.apk')
const signed = path.join(outputRoot, 'app-release.apk')
if (!fs.existsSync(unsigned)) {
  console.error(`未找到 release APK: ${unsigned}`)
  process.exit(1)
}
for (const file of [aligned, signed, `${signed}.idsig`]) fs.rmSync(file, { force: true })

runExecutable(tools.zipalign, ['-f', '-p', '4', unsigned, aligned])

const signingEnv = {
  ...androidEnv,
  PVZHE_APK_STORE_PASSWORD: process.env.PVZHE_ANDROID_STORE_PASSWORD,
  PVZHE_APK_KEY_PASSWORD: process.env.PVZHE_ANDROID_KEY_PASSWORD
}
runExecutable(tools.apksigner, [
  'sign',
  '--ks', process.env.PVZHE_ANDROID_KEYSTORE,
  '--ks-key-alias', process.env.PVZHE_ANDROID_KEY_ALIAS,
  '--ks-pass', 'env:PVZHE_APK_STORE_PASSWORD',
  '--key-pass', 'env:PVZHE_APK_KEY_PASSWORD',
  '--out', signed,
  aligned
], { env: signingEnv })
runExecutable(tools.apksigner, ['verify', '--verbose', '--print-certs', signed], { env: signingEnv })
fs.rmSync(`${signed}.idsig`, { force: true })

const hash = crypto.createHash('sha256').update(fs.readFileSync(signed)).digest('hex').toUpperCase()
console.log(`\nRelease APK: ${signed}`)
console.log(`SHA256: ${hash}`)
