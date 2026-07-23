import { describe, expect, it } from 'vitest'
import { normalizeConsoleDanger } from '../../renderer/src/composables/useConsoleCommands'

describe('console danger normalization', () => {
  it('maps compatibility low/medium/high values to the hold policy', () => {
    expect(normalizeConsoleDanger('low')).toBe('safe')
    expect(normalizeConsoleDanger('medium')).toBe('danger')
    expect(normalizeConsoleDanger('high')).toBe('critical')
  })

  it('preserves normalized values and fails closed for unknown values', () => {
    expect(normalizeConsoleDanger('safe')).toBe('safe')
    expect(normalizeConsoleDanger('notice')).toBe('notice')
    expect(normalizeConsoleDanger('danger')).toBe('danger')
    expect(normalizeConsoleDanger('critical')).toBe('critical')
    expect(normalizeConsoleDanger('unexpected')).toBe('critical')
  })
})
