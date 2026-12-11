import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONFIG_FILE, loadConfig, parseConfig, readLicenseKey } from '../src/core/config.js'

const base = {
  name: 'rgpd-asset-check',
  version: '0.1.0',
  description: 'Detecta fugas de IP a terceros.',
  mcpName: 'io.github.cognesian/rgpd-asset-check',
}

describe('parseConfig', () => {
  it('aplica valores por defecto', () => {
    expect(parseConfig(base)).toEqual({ ...base, rulesetVersion: '1', toolsFile: 'ax.tools.ts', outDir: 'ax-dist' })
  })

  it('rechaza nombres npm y versiones no válidos', () => {
    expect(() => parseConfig({ ...base, name: 'Mayúsculas' })).toThrow(/npm/)
    expect(() => parseConfig({ ...base, version: 'v1' })).toThrow(/semántica/)
  })

  it('valida mcpName, descripción corta y repositorio de GitHub', () => {
    expect(() => parseConfig({ ...base, mcpName: 'com.example/x' })).toThrow(/io\.github/)
    expect(() => parseConfig({ ...base, description: 'x'.repeat(101) })).toThrow(/100/)
    expect(() => parseConfig({ ...base, repository: 'http://github.com/a/b' })).toThrow()
    expect(parseConfig({ ...base, repository: 'https://github.com/a/b' }).repository).toBe('https://github.com/a/b')
  })

  it('maintainers: usuarios de GitHub válidos, al menos uno y sin repetir', () => {
    expect(parseConfig({ ...base, maintainers: ['armapi', 'ana-b'] }).maintainers).toEqual(['armapi', 'ana-b'])
    expect(() => parseConfig({ ...base, maintainers: [] })).toThrow()
    expect(() => parseConfig({ ...base, maintainers: ['@armapi'] })).toThrow(/GitHub/)
    expect(() => parseConfig({ ...base, maintainers: ['ana--b'] })).toThrow(/GitHub/)
    expect(() => parseConfig({ ...base, maintainers: ['Ana', 'ana'] })).toThrow(/repetidos/)
  })

  it('rechaza campos desconocidos (p. ej. un secreto metido por error)', () => {
    expect(() => parseConfig({ ...base, polarToken: 'x' })).toThrow()
  })
})

describe('billing (Polar)', () => {
  const billing = {
    provider: 'polar',
    organizationId: '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c',
    checkoutUrl: 'https://example.com/buy',
    price: { amount: 9, currency: 'USD', type: 'one_time' },
  }

  it('acepta solo datos públicos y pone sandbox en false por defecto', () => {
    expect(parseConfig({ ...base, billing }).billing).toEqual({ ...billing, sandbox: false })
  })

  it('rechaza un token u otro campo desconocido dentro de billing', () => {
    expect(() => parseConfig({ ...base, billing: { ...billing, accessToken: 'polar_oat_x' } })).toThrow()
  })

  it('rechaza otra pasarela, un ID que no es UUID o un enlace sin https', () => {
    expect(() => parseConfig({ ...base, billing: { ...billing, provider: 'stripe' } })).toThrow()
    expect(() => parseConfig({ ...base, billing: { ...billing, organizationId: 'cognesian' } })).toThrow(/UUID/)
    expect(() => parseConfig({ ...base, billing: { ...billing, checkoutUrl: 'http://example.com' } })).toThrow(/https/)
  })

  it('exige el precio dentro de billing', () => {
    const { price: _p, ...noPrice } = billing
    expect(() => parseConfig({ ...base, billing: noPrice })).toThrow(/price/)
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
