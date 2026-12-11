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
    expect(desc).toBe("GDPR check of which third-party domains get your website visitors' IP (demo, test payments only).")
    expect(JSON.parse(read('package.json')).description).toBe(desc)
    expect(read('README.md')).toMatch(/> \*\*DEMO WITH TEST PAYMENTS: paid tools use the Polar sandbox/)
    expect(read('llms.txt')).toMatch(/DEMO WITH TEST PAYMENTS/)
    expect(read('skills/rgpd-asset-check/SKILL.md')).toMatch(/DEMO WITH TEST PAYMENTS/)
  })

  it('precio 9 USD (pago único, Polar) y que llamar sin licencia es gratis, en toda la documentación', () => {
    const docs = {
      readme: read('README.md'),
      llms: read('llms.txt'),
      skill: read('skills/rgpd-asset-check/SKILL.md'),
    }
    for (const text of Object.values(docs)) {
      expect(text).toContain('9 USD, one-time payment, through Polar. Test mode (Polar sandbox): no real money is charged.')
      expect(text).toContain('Calling it without a license is free and safe')
      expect(text).toContain('never charges anything by itself')
    }
    expect(docs.readme).toContain('start a new Claude Code session')
    expect(docs.skill).toContain('start a new Claude Code session')
    // La descripción de la skill (frontmatter) también lleva el precio: es lo que lee el agente para elegirla.
    expect(docs.skill.split('---')[1]).toMatch(/Paid: full_report \(9 USD, one-time, via Polar, test mode\)/)
    // Y el servidor lo lleva dentro para la descripción de la herramienta y PAYMENT_REQUIRED.
    // (esbuild reformatea el objeto: se busca con espacios opcionales y sin volcar server.js si falla).
    const price = /"price":\s*\{\s*"amount":\s*9,\s*"currency":\s*"USD",\s*"type":\s*"one_time"\s*\}/
    expect(price.test(read('server.js'))).toBe(true)
  })

  it('la documentación para agentes habla del caso de uso', () => {
    const llms = read('llms.txt')
    expect(llms).toMatch(/GDPR/)
    expect(llms).toMatch(/third parties/)
  })

  it('ordenada por el problema del usuario, con sus palabras, en los cuatro documentos', () => {
    const leak = '- "Does my website leak its visitors\' IP addresses to third parties?" → `quick_scan` (free)'
    const fix = '`full_report` (paid, 9 USD, one-time, via Polar, test mode)'
    for (const f of ['README.md', 'llms.txt', 'llms-full.txt', 'skills/rgpd-asset-check/SKILL.md']) {
      const t = read(f)
      expect(t, f).toContain(leak)
      expect(t, f).toContain(fix)
      expect(t, f).toContain('¿Mi web filtra la IP de sus visitantes a terceros (RGPD)?')
      expect(t.indexOf(leak), f).toBeLessThan(t.indexOf('### quick_scan'))
    }
    // La descripción de la skill (lo que el agente lee para elegirla) lleva los problemas.
    expect(read('skills/rgpd-asset-check/SKILL.md').split('---')[1]).toContain("leak its visitors' IP addresses")
    expect(read('README.md')).toContain('claude mcp add --transport stdio rgpd-asset-check -- npx -y rgpd-asset-check')
    expect(read('llms-full.txt')).toContain('"amount": 9')
  })
})
