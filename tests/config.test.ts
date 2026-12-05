import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONFIG_FILE, loadConfig, parseConfig, readLicenseKey } from '../src/core/config.js'

const base = { name: 'rgpd-asset-check', version: '0.1.0', description: 'Detecta fugas de IP a terceros.' }

describe('parseConfig', () => {
  it('aplica valores por defecto', () => {
    expect(parseConfig(base)).toEqual({ ...base, rulesetVersion: '1', toolsFile: 'ax.tools.ts', outDir: 'ax-dist' })
  })

  it('rechaza nombres npm y versiones no válidos', () => {
    expect(() => parseConfig({ ...base, name: 'Mayúsculas' })).toThrow(/npm/)
    expect(() => parseConfig({ ...base, version: 'v1' })).toThrow(/semántica/)
  })

  it('rechaza campos desconocidos (p. ej. un secreto metido por error)', () => {
    expect(() => parseConfig({ ...base, polarToken: 'x' })).toThrow()
  })
})

describe('loadConfig', () => {
  it('lee ax.config.json de una carpeta', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ax-'))
    await writeFile(join(dir, CONFIG_FILE), JSON.stringify(base))
    await expect(loadConfig(dir)).resolves.toMatchObject(base)
  })

  it('da un mensaje claro si falta o está mal', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ax-'))
    await expect(loadConfig(dir)).rejects.toThrow(/init/)
    await writeFile(join(dir, CONFIG_FILE), '{no json')
    await expect(loadConfig(dir)).rejects.toThrow(/JSON/)
  })
})

describe('readLicenseKey', () => {
  it('lee AX_LICENSE_KEY y trata vacío como ausente', () => {
    expect(readLicenseKey({ AX_LICENSE_KEY: ' abc ' })).toBe('abc')
    expect(readLicenseKey({ AX_LICENSE_KEY: '  ' })).toBeUndefined()
    expect(readLicenseKey({})).toBeUndefined()
  })
})
