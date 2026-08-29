#!/usr/bin/env node
const fs = require('fs')
const path = require('path')
const yauzl = require('yauzl')

const root = path.resolve(__dirname, '..')
const modRoot = path.resolve(process.env.PVZHE_WSCHEAT_MOD || path.join(root, '..', 'ws-cheat-mod'))
const source = path.resolve(process.env.PVZHE_WSCHEAT_PMOD || path.join(modRoot, 'WsCheat.pmod'))
const outputDir = path.join(root, '.cache', 'pmod')
const output = path.join(outputDir, 'WsCheat.pmod')

function fail(message) {
  console.error(`[prepare-pmod] ${message}`)
  process.exit(1)
}

function readManifest(filePath) {
  return new Promise((resolve, reject) => {
    yauzl.open(filePath, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error || new Error('cannot open pmod'))
      let found = false
      zip.on('entry', entry => {
        if (entry.fileName !== 'mod.json') {
          zip.readEntry()
          return
        }
        if (found) return reject(new Error('duplicate mod.json'))
        found = true
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError || !stream) return reject(streamError || new Error('cannot read mod.json'))
          const chunks = []
          stream.on('data', chunk => chunks.push(Buffer.from(chunk)))
          stream.on('error', reject)
          stream.on('end', () => {
            try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
            catch (parseError) { reject(parseError) }
          })
        })
      })
      zip.on('end', () => {
        if (!found) reject(new Error('missing root mod.json'))
      })
      zip.on('error', reject)
      zip.readEntry()
    })
  })
}

async function main() {
  if (!fs.existsSync(source)) fail(`missing pmod source: ${source}`)
  let manifest
  try { manifest = await readManifest(source) }
  catch (error) { fail(`invalid pmod: ${error instanceof Error ? error.message : String(error)}`) }
  if (manifest.id !== 'frostblade.wscheat') fail(`unexpected Mod ID: ${manifest.id || '<missing>'}`)
  if (manifest.version !== '2.0.0') fail(`expected pmod 2.0.0, got ${manifest.version || '<missing>'}`)
  if (manifest.runtimeApiVersion !== 1) fail(`unsupported runtime API: ${manifest.runtimeApiVersion}`)
  if (manifest.runtimeAssembly !== 'Runtime/ModAssembly.dll'
    || manifest.runtimeEntryType !== 'WsCheat.ModRuntime.EntryPoint') {
    fail('unsupported pmod runtime declaration')
  }
  if (!Array.isArray(manifest.supportedGameVersions) || manifest.supportedGameVersions.length === 0) {
    fail('pmod has no supportedGameVersions')
  }
  fs.rmSync(outputDir, { recursive: true, force: true })
  fs.mkdirSync(outputDir, { recursive: true })
  fs.copyFileSync(source, output)
  console.log(`[prepare-pmod] staged ${source} -> ${output}`)
}

main().catch(error => fail(error instanceof Error ? error.message : String(error)))
