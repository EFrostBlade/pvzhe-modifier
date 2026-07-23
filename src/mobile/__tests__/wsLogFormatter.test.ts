import { describe, expect, it } from 'vitest'
import {
  MAX_WS_LOG_LINE_CHARS,
  boundWsLogLine,
  formatIncomingWsLog
} from '../../renderer/src/composables/wsLogFormatter'

describe('WebSocket log formatter', () => {
  it('summarizes connected catalogs without serializing their entries', () => {
    const plants = Array.from({ length: 520 }, (_, index) => ({ name: `PlantGenerated${index}` }))
    const zombies = Array.from({ length: 310 }, (_, index) => ({ name: `ZombieGenerated${index}` }))
    const raw = JSON.stringify({ event: 'connected', data: { mod_build_id: 'build-r1', plants, zombies, catalog_ready: true } })

    const line = formatIncomingWsLog(raw, JSON.parse(raw))

    expect(line).toBe('← connected · build=build-r1 · plants=520 · zombies=310 · catalog=ready')
    expect(line).not.toContain('PlantGenerated')
  })

  it('summarizes list responses using their complete item count', () => {
    const message = { cmd: 'query_config_projectiles', status: 'ok', data: { projectiles: new Array(640).fill({}) } }
    expect(formatIncomingWsLog(JSON.stringify(message), message)).toBe('← query_config_projectiles · ok · 640 items')
  })

  it('omits get_status heartbeats', () => {
    expect(formatIncomingWsLog('{"cmd":"get_status"}', { cmd: 'get_status', status: 'ok' })).toBeNull()
  })

  it('bounds arbitrary and legacy log lines', () => {
    const value = 'x'.repeat(MAX_WS_LOG_LINE_CHARS * 3)
    const line = boundWsLogLine(value)
    expect(line.length).toBeLessThanOrEqual(MAX_WS_LOG_LINE_CHARS)
    expect(line).toContain(`${value.length} chars`)
  })
})
