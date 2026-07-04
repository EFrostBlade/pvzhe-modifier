const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const root = path.resolve(__dirname, '..')
const androidProject = path.join(root, 'android-control')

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
  if (result.status !== 0) {
    process.exit(result.status || 1)
  }
}

function runNpm(args) {
  if (process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)) {
    run(process.execPath, [process.env.npm_execpath, ...args])
    return
  }
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', args)
}

function runGradle(gradleExecutable, args, options) {
  if (process.platform === 'win32' && gradleExecutable.toLowerCase().endsWith('.bat')) {
    run('cmd.exe', ['/d', '/s', '/c', gradleExecutable, ...args], options)
    return
  }
  run(gradleExecutable, args, options)
}

function findAndroidSdk() {
  if (process.env.ANDROID_HOME && fs.existsSync(process.env.ANDROID_HOME)) return process.env.ANDROID_HOME
  if (process.env.ANDROID_SDK_ROOT && fs.existsSync(process.env.ANDROID_SDK_ROOT)) return process.env.ANDROID_SDK_ROOT

  const localAppData = process.env.LOCALAPPDATA
  if (localAppData) {
    const candidate = path.join(localAppData, 'Android', 'Sdk')
    if (fs.existsSync(candidate)) return candidate
  }

  return ''
}

function findGradle() {
  if (process.env.GRADLE_HOME) {
    const candidate = path.join(process.env.GRADLE_HOME, 'bin', process.platform === 'win32' ? 'gradle.bat' : 'gradle')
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
        for (const gradleName of fs.readdirSync(hashDir)) {
          const executable = path.join(hashDir, gradleName, 'bin', process.platform === 'win32' ? 'gradle.bat' : 'gradle')
          if (fs.existsSync(executable)) candidates.push(executable)
        }
      }
    }
    candidates.sort()
    if (candidates.length > 0) return candidates[candidates.length - 1]
  }

  return process.platform === 'win32' ? 'gradle.bat' : 'gradle'
}

const sdk = findAndroidSdk()
if (!sdk) {
  console.error('未找到 Android SDK。请设置 ANDROID_HOME 或安装 Android Studio SDK。')
  process.exit(1)
}

runNpm(['run', 'mobile:build'])

const env = {
  ...process.env,
  ANDROID_HOME: sdk,
  ANDROID_SDK_ROOT: sdk
}

runGradle(findGradle(), ['-p', androidProject, 'assembleDebug'], { env })

console.log(`\nDebug APK: ${path.join(androidProject, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')}`)
