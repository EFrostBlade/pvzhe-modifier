import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertSupportedGameVersion, detectGameVersion } from '../pmod-package'

const temporaryDirectories: string[] = []

function gameDirectory(...executables: string[]): string {
    const directory = mkdtempSync(join(tmpdir(), 'wscheat-game-version-'))
    temporaryDirectories.push(directory)
    for (const executable of executables) {
        writeFileSync(join(directory, executable), '')
    }
    return directory
}

afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
        rmSync(directory, { recursive: true, force: true })
    }
})

describe('pmod game version gate', () => {
    it('detects the formal game executable version', () => {
        const directory = gameDirectory(
            '植物大战僵尸杂交版发布版0.26.1.Csharp.exe',
            'createdump.exe'
        )

        expect(detectGameVersion(directory)).toBe('0.26.1')
        expect(assertSupportedGameVersion(directory, ['0.26.1'])).toBe('0.26.1')
    })

    it('normalizes the Android-style trailing zero in supported versions', () => {
        const directory = gameDirectory('植物大战僵尸杂交版发布版0.26.1.Csharp.exe')

        expect(assertSupportedGameVersion(directory, ['0.26.1.0'])).toBe('0.26.1')
    })

    it('rejects missing, ambiguous, and unsupported versions', () => {
        const missing = gameDirectory('PlantsVsZombies.exe')
        const ambiguous = gameDirectory(
            '植物大战僵尸杂交版发布版0.26.1.Csharp.exe',
            '植物大战僵尸杂交版发布版0.27.0.Csharp.exe'
        )
        const unsupported = gameDirectory('植物大战僵尸杂交版发布版0.26.1.Csharp.exe')

        expect(detectGameVersion(missing)).toBeNull()
        expect(detectGameVersion(ambiguous)).toBeNull()
        expect(() => assertSupportedGameVersion(unsupported, ['0.27'])).toThrow('pmod 不支持游戏 0.26.1')
    })
})
