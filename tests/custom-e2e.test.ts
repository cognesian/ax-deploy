// Cobro propio de punta a punta: `build` genera los textos y `test` arranca el server.js de verdad, sin licencia y con
// ella, contra un servidor de validación local (docs/contrato-cobro.md §6, §7 y §10).
import { readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatPrices } from '../src/billing/price.js'
import { build } from '../src/cli/build.js'
import { formatTestReport, testServer, type TestReport } from '../src/cli/test.js'
import { parseConfig } from '../src/core/config.js'
import { describeTools } from '../src/generate/describe.js'
import { defineTool } from '../src/core/define-tool.js'
import { llmsFullTxt } from '../src/generate/llms-full.js'
import { MAX_AGENT_DESCRIPTION, agentToolDescription } from '../src/generate/tool-description.js'
import { CustomAdapter } from '../src/billing/custom.js'
import * as z from 'zod'
import { VALIDATE_URL, answer, startValidationServer } from './validation-server.js'

const ROOT = join(import.meta.dirname, '..')
const VALUE = 'Incluye los pasos para alojar cada recurso en tu web.'
const STRIPE = {
  label: 'Tarjeta (Stripe), USD',
  checkoutUrl: 'https://pagos.example.com/comprar/stripe',
  price: { amount: 9, currency: 'USD', type: 'one_time' as const },
}
const MERCADOPAGO = {
  label: 'MercadoPago, PEN',
  checkoutUrl: 'https://pagos.example.com/comprar/mercadopago',
  price: { amount: 35, currency: 'PEN', type: 'one_time' as const },
}
const BILLING = { provider: 'custom' as const, productId: 'informe-web', validateUrl: VALIDATE_URL, paymentOptions: [STRIPE, MERCADOPAGO] }
const CONFIG = { name: 'informe-web', version: '1.0.0', description: 'Recursos externos.', mcpName: 'io.github.cognesian/informe-web', license: 'MIT', billing: BILLING }
const TOOLS = `import { defineTool } from 'ax-deploy'
import * as z from 'zod'
const input = z.object({})
export default [
  defineTool({ name: 'quick_scan', tier: 'free', description: 'Lista los dominios.', input, handler: () => ({ n: 4 }) }),
  defineTool({
    name: 'full_report', tier: 'paid', description: 'Informe completo.', input,
    problems: ['¿Cómo corrijo cada recurso?'],
    value: ${JSON.stringify(VALUE)},
    handler: () => ({ ran: true }),
    preview: () => 'Detectados 4 recursos externos.',
  }),
]
`

async function project(config: object = CONFIG): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ax-custom-'))
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'dir')
  await writeFile(join(dir, 'ax.config.json'), JSON.stringify(config))
  await writeFile(join(dir, 'ax.tools.ts'), TOOLS)
  return dir
}

describe('textos generados con cobro propio', () => {
  let outDir = ''
  let description = ''
  let real: Record<string, any> = {}
  const read = (f: string) => readFileSync(join(outDir, f), 'utf8')
  const SKILL = 'skills/informe-web/SKILL.md'
  const DOCS = ['README.md', SKILL, 'llms.txt', 'llms-full.txt']
  const PRICE = '9 USD or 35 PEN, one-time payment.'
  const NOTICE =
    `Paid tool: ${PRICE} Calling it without a license is free and safe: it only returns status "PAYMENT_REQUIRED" with a ` +
    'free preview and the payment options to show the user. This tool never charges anything by itself; only the user can ' +
    "buy, on the seller's checkout page, and then sets the license key in AX_LICENSE_KEY."

  beforeAll(async () => {
    outDir = (await build({ cwd: await project() })).outDir
    // Lo que ve un agente de verdad: el server.js generado, por stdio.
    const client = new Client({ name: 'test', version: '1.0.0' })
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(outDir, 'server.js')], stderr: 'pipe' }))
    description = (await client.listTools()).tools.find((t) => t.name === 'full_report')?.description ?? ''
    real = (await client.callTool({ name: 'full_report', arguments: {} })).structuredContent as Record<string, any>
    await client.close()
  }, 60_000)

  it('la descripción dice los precios, sin enlaces, etiquetas ni value', () => {
    expect(description).toBe(`Informe completo.\n\nProblems it solves:\n- ¿Cómo corrijo cada recurso?\n\n${NOTICE}`)
    const front = read(SKILL).split('---')[1]!
    expect(front).toContain('Paid: full_report (9 USD or 35 PEN, one-time)')
    for (const text of [description, front]) expect(text).not.toMatch(/https?:|Stripe|MercadoPago|Incluye los pasos/)
  })

  it('ningún texto, tampoco los de altas, nombra Polar', () => {
    const texts = (readdirSync(outDir, { recursive: true }) as string[]).filter((f) => /\.(md|txt|json)$/.test(f) && f !== 'THIRD_PARTY_NOTICES.txt')
    expect(texts).toEqual(expect.arrayContaining([...DOCS, 'server.json', join('altas', 'github-mcp-registry.md')]))
    for (const f of texts) expect(read(f), f).not.toMatch(/polar/i)
  })

  it('README, SKILL.md, llms.txt y llms-full.txt dicen los precios y que llamar sin licencia es gratis', () => {
    for (const f of DOCS) {
      expect(read(f), f).toContain(NOTICE)
      expect(read(f), f).toContain(`Price: ${PRICE}`)
      expect(read(f), f).toContain('`full_report` (paid, 9 USD or 35 PEN, one-time)')
      // Sin restos de la respuesta de Polar, que tiene un solo enlace y un solo precio.
      expect(read(f), f).not.toMatch(/unlock\.(checkout_url|price)/)
    }
  })

  it('README y llms.txt dan cada forma de pago con su precio y su enlace', () => {
    for (const f of ['README.md', 'llms.txt']) {
      expect(read(f), f).toContain(
        'Buy a license:\n\n' +
          '- Tarjeta (Stripe), USD: 9 USD · https://pagos.example.com/comprar/stripe\n' +
          '- MercadoPago, PEN: 35 PEN · https://pagos.example.com/comprar/mercadopago\n',
      )
    }
  })

  it('value solo sale en llms-full.txt, una vez, dentro del ejemplo de PAYMENT_REQUIRED', () => {
    for (const f of DOCS) expect(read(f).split(VALUE).length - 1, f).toBe(f === 'llms-full.txt' ? 1 : 0)
    const json = read('llms-full.txt').split('```json\n').map((b) => b.split('\n```')[0]!)
    const example = JSON.parse(json.find((b) => b.includes('PAYMENT_REQUIRED'))!)
    expect(example.unlock.value_stated_by_seller).toBe(VALUE)
    // El ejemplo copia la respuesta real del servidor.
    expect(example.unlock).toEqual(real.unlock)
  })

  it('con enlaces de prueba lo avisan todos, sin hablar de Polar', async () => {
    const dir = await project({ ...CONFIG, billing: { ...BILLING, sandbox: true } })
    const out = (await build({ cwd: dir })).outDir
    for (const f of DOCS) {
      const text = readFileSync(join(out, f), 'utf8')
      expect(text, f).toContain('DEMO WITH TEST PAYMENTS: paid tools use test payment links (test mode). No real money is charged.')
      expect(text, f).toContain(`${PRICE} Test mode: no real money is charged.`)
      expect(text, f).not.toMatch(/polar/i)
    }
  }, 60_000)

  it('formatPrices: uno, dos, tres o más, y sin repetir', () => {
    const p = (amount: number, currency: string) => ({ amount, currency, type: 'one_time' as const })
    expect(formatPrices([p(9, 'USD')])).toBe('9 USD')
    expect(formatPrices([p(9, 'USD'), p(35, 'PEN')])).toBe('9 USD or 35 PEN')
    expect(formatPrices([p(9, 'USD'), p(35, 'PEN'), p(8.5, 'EUR')])).toBe('9 USD, 35 PEN or 8.50 EUR')
    expect(formatPrices([p(9, 'USD'), p(9, 'USD'), p(35, 'PEN')])).toBe('9 USD or 35 PEN')
  })

  it('con 5 precios y los máximos de defineTool() la descripción cabe entera', () => {
    const paymentOptions = [1, 2, 3, 4, 5].map((n) => ({ ...STRIPE, label: `O${n}`, price: { ...STRIPE.price, amount: 999_990.5 + n } }))
    const problems = Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(200, 'x'))
    const d = agentToolDescription({ tier: 'paid', description: 'd'.repeat(1024), problems }, new CustomAdapter({ ...BILLING, paymentOptions }).offer)
    expect(d.length).toBeLessThanOrEqual(MAX_AGENT_DESCRIPTION)
    expect(d.match(/^- /gm)).toHaveLength(10)
  })

  it('con Polar, value también sale solo en el ejemplo de llms-full.txt (§6)', () => {
    const tool = defineTool({ name: 'full_report', tier: 'paid', description: 'Informe.', input: z.object({}), handler: () => 1, value: VALUE })
    const polar = { provider: 'polar' as const, organizationId: '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c', checkoutUrl: 'https://example.com/buy', price: STRIPE.price }
    const text = llmsFullTxt(parseConfig({ ...CONFIG, billing: polar }), describeTools([tool]))
    expect(text.split(VALUE)).toHaveLength(2)
    expect(text).toContain(`"value_stated_by_seller": "${VALUE}"`)
  })
})

describe('ax-deploy test con cobro propio', () => {
  const KEY = 'INFW-7K2P-99XA'
  let server: Awaited<ReturnType<typeof startValidationServer>>
  let dir = ''
  beforeAll(async () => {
    server = await startValidationServer()
    dir = await project()
  })
  afterAll(() => server.close())
  beforeEach(() => {
    server.seen.length = 0
    vi.stubEnv('NODE_OPTIONS', `--import=${pathToFileURL(join(import.meta.dirname, 'fixtures', 'validation-fetch.mjs')).href}`)
    vi.stubEnv('AX_TEST_VALIDATION_SERVER', server.local)
    vi.stubEnv('AX_LICENSE_KEY', KEY)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  const paid = (r: TestReport) => r.tools.find((t) => t.tool === 'full_report')!

  it('sin licencia: comprueba todas las formas de pago y no llama a la dirección', async () => {
    const r = await testServer({ cwd: dir })
    expect(r.ok, formatTestReport(r)).toBe(true)
    expect(paid(r).detail).toBe(
      'PAYMENT_REQUIRED con 2 formas de pago: «Tarjeta (Stripe), USD» 9 USD https://pagos.example.com/comprar/stripe · ' +
        '«MercadoPago, PEN» 35 PEN https://pagos.example.com/comprar/mercadopago',
    )
    expect(server.seen).toHaveLength(0)
  }, 60_000)

  it('--with-license: pregunta a la dirección por esa licencia y, si vale, la herramienta se ejecuta', async () => {
    server.replyWith(answer({ contract: 1, valid: true, product: 'informe-web' }))
    const r = await testServer({ cwd: dir, withLicense: true })
    expect(r.ok, formatTestReport(r)).toBe(true)
    expect(paid(r).detail).toBe(`licencia válida según ${VALIDATE_URL}; responde con resultado y audit_receipt`)
    expect(server.seen.map((s) => JSON.parse(s.body))).toEqual([{ contract: 1, license_key: KEY }])
  }, 60_000)

  it.each<[string, object, number, RegExp]>([
    ['la licencia no vale', { contract: 1, valid: false }, 200, /no vale para este producto según https:.*"product": "informe-web"/],
    ['el producto no coincide', { contract: 1, valid: true, product: 'Informe-Web' }, 200, /no vale para este producto.*exactamente igual/],
    ['la dirección está mal escrita', {}, 404, /no se pudo comprobar la licencia en https:.*bien escrita/],
    ['la dirección no habla el contrato', { valid: true }, 200, /no se pudo comprobar.*"contract": 1/],
  ])('--with-license: si %s, falla y explica qué revisar, sin enseñar la licencia', async (_name, body, status, message) => {
    server.replyWith(answer(body, status))
    const r = await testServer({ cwd: dir, withLicense: true })
    expect(r.ok).toBe(false)
    expect(paid(r)).toMatchObject({ status: 'fail', detail: expect.stringMatching(message) })
    expect(formatTestReport(r)).not.toContain(KEY)
  }, 60_000)

  it('--with-license: ante un «no vale» dice las cuatro causas posibles', async () => {
    server.replyWith(answer({ contract: 1, valid: false }))
    const r = await testServer({ cwd: dir, withLicense: true })
    expect(paid(r).detail).toBe(
      `la licencia de AX_LICENSE_KEY no vale para este producto según ${VALIDATE_URL}. Posibles causas: no existe o está ` +
        'mal copiada; está anulada (devuelta o en disputa); ha caducado; o es de otro producto. Tu dirección tiene que ' +
        'contestar "product": "informe-web", exactamente igual que tu productId',
    )
  }, 60_000)

  it('--with-license sin licencia en el entorno lo dice', async () => {
    vi.stubEnv('AX_LICENSE_KEY', '')
    await expect(testServer({ cwd: dir, withLicense: true })).rejects.toThrow(/AX_LICENSE_KEY/)
  })
})
