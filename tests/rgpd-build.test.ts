// rgpd-asset-check empaquetada con AX-Deploy (`build`). Sin red: no se llama a las herramientas aquí (lo hace
// `ax-deploy test`, que descarga una web real).
import { readFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { build, type BuildResult } from '../src/cli/build.js'

const EXAMPLE = join(import.meta.dirname, '..', 'examples', 'rgpd-asset-check')
let r: BuildResult
const read = (f: string) => readFileSync(join(r.outDir, f), 'utf8')

beforeAll(async () => {
  r = await build({ cwd: EXAMPLE, outDir: join(await mkdtemp(join(tmpdir(), 'ax-rgpd-')), 'ax-dist') })
}, 60_000)

describe('rgpd-asset-check · build', () => {
  it('genera el paquete con sus dos herramientas', () => {
    expect(r.files).toContain('server.js')
    expect(r.files).toContain('skills/rgpd-asset-check/SKILL.md')
    expect(r.tools.map((t) => [t.name, t.tier, t.example])).toEqual([
      ['quick_scan', 'free', { url: 'https://example.com' }],
      ['full_report', 'paid', { url: 'https://example.com' }],
    ])
  })

  it('nombre de registro de la organización y datos públicos de Polar (sandbox)', () => {
    const sj = JSON.parse(read('server.json'))
    const pkg = JSON.parse(read('package.json'))
    expect(sj.name).toBe('io.github.cognesian/rgpd-asset-check')
    expect(pkg.mcpName).toBe(sj.name)
    expect(pkg.name).toBe('rgpd-asset-check')
    const server = read('server.js')
    expect(server).toContain('e3bf8deb-0409-4efa-a0e9-041c2075933f')
    expect(server).toContain('400f6692-0daa-4312-ac5f-3d1bd0ce64c2')
    expect(server).toContain('sandbox-api.polar.sh/v1/checkout-links/')
  })

  it('dice claramente que es una demo con pagos de prueba (Polar sandbox)', () => {
    const desc = JSON.parse(read('server.json')).description as string
    expect(desc).toMatch(/^DEMO \(test payments only\)/)
    expect(JSON.parse(read('package.json')).description).toBe(desc)
    expect(read('README.md')).toMatch(/> \*\*DEMO WITH TEST PAYMENTS: paid tools use the Polar sandbox/)
    expect(read('llms.txt')).toMatch(/DEMO WITH TEST PAYMENTS/)
    expect(read('skills/rgpd-asset-check/SKILL.md')).toMatch(/DEMO WITH TEST PAYMENTS/)
  })

  it('la documentación para agentes habla del caso de uso', () => {
    const llms = read('llms.txt')
    expect(llms).toMatch(/GDPR/)
    expect(llms).toMatch(/third parties/)
  })
})
