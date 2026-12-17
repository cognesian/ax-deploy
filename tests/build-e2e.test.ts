// `build` de punta a punta sobre un proyecto mínimo (fixtures/minimal): genera el paquete, arranca su server.js y
// llama a las dos herramientas. Sin red: sin licencia no se consulta a Polar. Cubre lo que build.test.ts no mira.
import { readFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { formatTestReport, testServer, type TestReport } from '../src/cli/test.js'

const FIXTURE = join(import.meta.dirname, 'fixtures', 'minimal')
const config = JSON.parse(readFileSync(join(FIXTURE, 'ax.config.json'), 'utf8'))
const SKILL = 'skills/ax-minimal-server/SKILL.md'
const DOCS = ['README.md', 'llms.txt', SKILL]
let report: TestReport
const read = (f: string) => readFileSync(join(dirname(report.serverFile), f), 'utf8')

beforeAll(async () => {
  const outDir = join(await mkdtemp(join(tmpdir(), 'ax-e2e-')), 'ax-dist')
  report = await testServer({ cwd: FIXTURE, outDir })
}, 60_000)

describe('build de punta a punta', () => {
  it('con la lógica en otro archivo, el server.js generado arranca y responden la gratis y la de pago', () => {
    expect(report.ok, formatTestReport(report)).toBe(true)
    expect(report.tools.map((t) => [t.tool, t.tier, t.status])).toEqual([
      ['count_words', 'free', 'ok'],
      ['longest_word', 'paid', 'ok'],
    ])
    expect(report.tools[1]?.detail).toBe(
      'PAYMENT_REQUIRED con precio 5 USD y enlace https://example.com/checkout/ax-minimal',
    )
  })

  it('server.js lleva el benefitId de Polar (sin él valdría la licencia de otro producto)', () => {
    expect(read('server.js')).toContain(config.billing.benefitId)
  })

  it('la descripción llega igual a server.json y a package.json', () => {
    expect(JSON.parse(read('server.json')).description).toBe(config.description)
    expect(JSON.parse(read('package.json')).description).toBe(config.description)
  })

  it('README, llms.txt y SKILL.md avisan de que los pagos son de prueba', () => {
    for (const f of DOCS) expect(read(f), f).toContain('DEMO WITH TEST PAYMENTS: paid tools use the Polar sandbox')
    expect(read('README.md')).toMatch(/^> \*\*DEMO WITH TEST PAYMENTS/m)
  })

  it('README, llms.txt y SKILL.md dicen el precio y que llamar sin licencia es gratis', () => {
    for (const f of DOCS) {
      const t = read(f)
      expect(t, f).toContain('5 USD, one-time payment, through Polar. Test mode (Polar sandbox): no real money is charged.')
      expect(t, f).toContain('Calling it without a license is free and safe')
      expect(t, f).toContain('never charges anything by itself')
    }
  })

  it('SKILL.md lleva el precio en el frontmatter y el README avisa de abrir una sesión nueva', () => {
    const skill = read(SKILL)
    expect(skill.split('---')[1]).toContain('Paid: longest_word (5 USD, one-time, via Polar, test mode)')
    expect(read('README.md')).toContain('start a new Claude Code session')
  })

  it('una herramienta de pago con problemas sale en el índice con su precio', () => {
    const line = '- "¿Cuál es la palabra más larga?" → `longest_word` (paid, 5 USD, one-time, via Polar, test mode)'
    for (const f of [...DOCS, 'llms-full.txt']) expect(read(f), f).toContain(line)
  })
})
