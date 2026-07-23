const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const { APK_ROUTE, createFixtureServer, validateOptions } = require('../serve-android-update-fixture.cjs')

test('fixture serves update metadata and the exact APK bytes', async context => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wscheat-update-fixture-'))
  const apkPath = path.join(directory, 'candidate.apk')
  const apkBytes = Buffer.from('fixture-apk-content')
  fs.writeFileSync(apkPath, apkBytes)
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }))

  const fixture = createFixtureServer({
    apkPath,
    version: '0.2.0',
    versionCode: 4,
    publicUrl: 'http://10.0.2.2:13670'
  })
  await new Promise((resolve, reject) => {
    fixture.server.once('error', reject)
    fixture.server.listen(0, '127.0.0.1', resolve)
  })
  context.after(() => new Promise(resolve => fixture.server.close(resolve)))
  const address = fixture.server.address()
  assert.equal(typeof address, 'object')
  const baseUrl = `http://127.0.0.1:${address.port}`

  const metadataResponse = await fetch(`${baseUrl}/api/check-update`)
  assert.equal(metadataResponse.status, 200)
  const metadata = await metadataResponse.json()
  assert.equal(metadata.android_editor.version, '0.2.0')
  assert.equal(metadata.android_editor.version_code, 4)
  assert.equal(metadata.android_editor.download_url, `http://10.0.2.2:13670${APK_ROUTE}`)
  assert.equal(metadata.android_editor.sha256, fixture.apkSha256)

  const apkResponse = await fetch(`${baseUrl}${APK_ROUTE}`)
  assert.equal(apkResponse.status, 200)
  assert.equal(apkResponse.headers.get('content-length'), String(apkBytes.length))
  assert.deepEqual(Buffer.from(await apkResponse.arrayBuffer()), apkBytes)

  const headResponse = await fetch(`${baseUrl}${APK_ROUTE}`, { method: 'HEAD' })
  assert.equal(headResponse.status, 200)
  assert.equal(headResponse.headers.get('content-length'), String(apkBytes.length))
  assert.equal((await headResponse.arrayBuffer()).byteLength, 0)

  assert.equal((await fetch(`${baseUrl}/missing`)).status, 404)
})

test('fixture rejects unsafe or incomplete metadata', () => {
  assert.throws(
    () => validateOptions({ apkPath: 'missing.apk', version: '0.2.0', versionCode: 4, publicUrl: 'http://localhost:13670' }),
    /候选 APK 不存在/
  )
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wscheat-update-options-'))
  const apkPath = path.join(directory, 'candidate.apk')
  fs.writeFileSync(apkPath, 'fixture')
  try {
    assert.throws(
      () => validateOptions({ apkPath, version: '', versionCode: 4, publicUrl: 'http://localhost:13670' }),
      /version 必须/
    )
    assert.throws(
      () => validateOptions({ apkPath, version: '0.2.0', versionCode: 0, publicUrl: 'http://localhost:13670' }),
      /versionCode 必须/
    )
    assert.throws(
      () => validateOptions({ apkPath, version: '0.2.0', versionCode: 4, publicUrl: 'http://user:pass@localhost:13670' }),
      /publicUrl 必须/
    )
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})
