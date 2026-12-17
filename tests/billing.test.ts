// Cobro con Polar. Por defecto no usa la red: `fetch` se sustituye por un Polar simulado. Si defines
// AX_TEST_POLAR_ORG_ID (y opcionalmente AX_TEST_POLAR_LICENSE_KEY) se prueba además contra el sandbox real.
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { describe, expect, it } from 'vitest'
import * as z from 'zod'
import type { Authorization, BillingAdapter } from '../src/billing/interface.js'
import { POLAR_API, POLAR_VALIDATE_PATH, PolarAdapter, type PolarBillingInput } from '../src/billing/polar.js'
import { defineTool } from '../src/core/define-tool.js'
import { createMcpServer } from '../src/generate/mcp-server.js'

const ORG = '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c'
const BENEFIT = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const PRICE = { amount: 9, currency: 'USD', type: 'one_time' } as const
const SETTINGS: PolarBillingInput = {
  provider: 'polar',
  organizationId: ORG,
  checkoutUrl: 'https://example.com/buy',
  price: PRICE,
}

/** Respuesta 200 de Polar con los campos que miramos (y alguno más, como la real). */
const granted = (over: Record<string, unknown> = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  status: 'granted',
  organization_id: ORG,
  benefit_id: BENEFIT,
  customer_id: '22222222-2222-4222-8222-222222222222',
  expires_at: null,
  usage: 0,
  validations: 3,
  ...over,
})

/** `fetch` simulado que anota cada petición y responde lo que le digamos. */
function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = []
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    return respond()
  }) as typeof fetch
  return { f, calls }
}
/** Respuestas reales de Polar, copiadas el 2026-12-17 de su entorno de pruebas (docs/decisiones.md, paso 4.5). */
const REAL = {
  /** Licencia inventada. Igual con las versiones 2026-04, 2026-10 y 2027-01. */
  licenseNotFound: { error: 'ResourceNotFound', detail: 'Not found' },
  /** Versión de la API retirada o desconocida. */
  versionGone: { detail: 'Not Found' },
  /** Falta un dato obligatorio en la pregunta. */
  validationError: {
    error: 'RequestValidationError',
    detail: [{ type: 'missing', loc: ['body', 'organization_id'], msg: 'Field required', input: { key: 'X' } }],
  },
  /** Dirección que no existe. */
  methodNotAllowed: { detail: 'Method Not Allowed' },
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('PolarAdapter', () => {
  it('valida con el endpoint público, sin token: solo licencia + ID de organización (+ beneficio)', async () => {
    const { f, calls } = fakeFetch(() => json(200, granted()))
    const a = new PolarAdapter({ ...SETTINGS, benefitId: BENEFIT, sandbox: true }, { fetch: f })
    await expect(a.verifyAuthorization({ licenseKey: ' KEY-1 ' })).resolves.toEqual({ authorized: true, tier: 'paid' })

    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(`${POLAR_API.sandbox}${POLAR_VALIDATE_PATH}`)
    expect(calls[0]!.init.method).toBe('POST')
    const headers = new Headers(calls[0]!.init.headers)
    expect(headers.has('authorization')).toBe(false)
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ key: 'KEY-1', organization_id: ORG, benefit_id: BENEFIT })
  })

  it('usa producción por defecto', () => {
    expect(new PolarAdapter(SETTINGS).validateUrl).toBe('https://api.polar.sh/v1/customer-portal/license-keys/validate')
  })

  it('sin licencia no pregunta a Polar', async () => {
    const { f, calls } = fakeFetch(() => json(200, granted()))
    const a = new PolarAdapter(SETTINGS, { fetch: f })
    await expect(a.verifyAuthorization({})).resolves.toEqual({ authorized: false, tier: 'free', reason: 'missing' })
    await expect(a.verifyAuthorization({ licenseKey: '   ' })).resolves.toMatchObject({ reason: 'missing' })
    await expect(a.verifyAuthorization({ licenseKey: 'a\nb' })).resolves.toMatchObject({ reason: 'invalid' })
    await expect(a.verifyAuthorization({ licenseKey: 'x'.repeat(600) })).resolves.toMatchObject({ reason: 'invalid' })
    expect(calls).toHaveLength(0)
  })

  it.each([
    ['404 de licencia (no existe, revocada, caducada…)', () => json(404, REAL.licenseNotFound), 'invalid'],
    ['404 de versión retirada', () => json(404, REAL.versionGone), 'unavailable'],
    ['404 sin cuerpo', () => new Response(null, { status: 404 }), 'unavailable'],
    ['404 con una página web', () => new Response('<html>', { status: 404 }), 'unavailable'],
    ['404 con un JSON que no es un objeto', () => json(404, null), 'unavailable'],
    ['422 (no entiende la pregunta)', () => json(422, REAL.validationError), 'unavailable'],
    ['405 (dirección que no existe)', () => json(405, REAL.methodNotAllowed), 'unavailable'],
    ['ResourceNotFound con otro código', () => json(500, REAL.licenseNotFound), 'unavailable'],
    ['429 (límite de peticiones)', () => json(429, {}), 'unavailable'],
    ['500', () => json(500, {}), 'unavailable'],
    ['respuesta que no es JSON', () => new Response('<html>', { status: 200 }), 'unavailable'],
    ['JSON inesperado', () => json(200, { hola: 1 }), 'unavailable'],
    ['estado revoked', () => json(200, granted({ status: 'revoked' })), 'invalid'],
    ['estado disabled', () => json(200, granted({ status: 'disabled' })), 'invalid'],
    ['estado que no conocemos', () => json(200, granted({ status: 'otro' })), 'unavailable'],
    ['caducidad que no se entiende', () => json(200, granted({ expires_at: 'mañana' })), 'unavailable'],
    ['otra organización', () => json(200, granted({ organization_id: '44444444-4444-4444-8444-444444444444' })), 'invalid'],
    ['caducada', () => json(200, granted({ expires_at: '2020-01-01T00:00:00Z' })), 'invalid'],
    ['sin red', () => Promise.reject(new TypeError('fetch failed')), 'unavailable'],
  ] as const)('%s → %s', async (_name, respond, reason) => {
    const a = new PolarAdapter(SETTINGS, { fetch: fakeFetch(respond).f })
    await expect(a.verifyAuthorization({ licenseKey: 'KEY' })).resolves.toEqual({ authorized: false, tier: 'free', reason })
  })

  it.each([
    ['404 de versión retirada', () => json(404, REAL.versionGone)],
    ['422', () => json(422, REAL.validationError)],
  ])('a quien ya pagó, un %s no le corta la herramienta: hay margen de gracia', async (_name, broken) => {
    let t = 1_000_000
    let respond = () => json(200, granted())
    const a = new PolarAdapter(SETTINGS, { fetch: fakeFetch(() => respond()).f, now: () => t })
    const ask = () => a.verifyAuthorization({ licenseKey: 'K' })
    await expect(ask()).resolves.toMatchObject({ authorized: true })
    respond = broken
    t += 2 * 60 * 60 * 1000
    await expect(ask()).resolves.toMatchObject({ authorized: true })
    // Pasadas 24 horas, «no se pudo comprobar»: nunca «no vale», que pediría pagar otra vez.
    t += 23 * 60 * 60 * 1000
    await expect(ask()).resolves.toMatchObject({ authorized: false, reason: 'unavailable' })
  })

  it('el 404 de licencia sí corta la gracia al instante', async () => {
    let t = 1_000_000
    let respond = () => json(200, granted())
    const a = new PolarAdapter(SETTINGS, { fetch: fakeFetch(() => respond()).f, now: () => t })
    await a.verifyAuthorization({ licenseKey: 'K' })
    respond = () => json(404, REAL.licenseNotFound)
    t += 2 * 60 * 60 * 1000
    await expect(a.verifyAuthorization({ licenseKey: 'K' })).resolves.toMatchObject({ reason: 'invalid' })
  })

  it('rechaza una licencia de otro beneficio si benefitId está configurado', async () => {
    const other = '55555555-5555-4555-8555-555555555555'
    const a = new PolarAdapter({ ...SETTINGS, benefitId: BENEFIT }, { fetch: fakeFetch(() => json(200, granted({ benefit_id: other }))).f })
    await expect(a.verifyAuthorization({ licenseKey: 'KEY' })).resolves.toMatchObject({ reason: 'invalid' })
  })

  it('guarda el resultado en caché (una petición para varias llamadas, también simultáneas)', async () => {
    let t = 1_000_000
    const { f, calls } = fakeFetch(() => json(200, granted()))
    const a = new PolarAdapter(SETTINGS, { fetch: f, now: () => t })
    await Promise.all([a.verifyAuthorization({ licenseKey: 'K' }), a.verifyAuthorization({ licenseKey: 'K' })])
    await a.verifyAuthorization({ licenseKey: 'K' })
    expect(calls).toHaveLength(1)
    t += 61 * 60 * 1000 // pasada una hora se vuelve a comprobar (por si la licencia se revocó)
    await a.verifyAuthorization({ licenseKey: 'K' })
    expect(calls).toHaveLength(2)
  })

  it('no guarda en caché un fallo de red', async () => {
    let fail = true
    const { f, calls } = fakeFetch(() => (fail ? Promise.reject(new Error('offline')) : json(200, granted())))
    const a = new PolarAdapter(SETTINGS, { fetch: f })
    await expect(a.verifyAuthorization({ licenseKey: 'K' })).resolves.toMatchObject({ reason: 'unavailable' })
    fail = false
    await expect(a.verifyAuthorization({ licenseKey: 'K' })).resolves.toMatchObject({ authorized: true })
    expect(calls).toHaveLength(2)
  })

  it('rechaza configuraciones no válidas o con campos de más (p. ej. un token)', () => {
    expect(() => new PolarAdapter({ ...SETTINGS, organizationId: 'mi-org' })).toThrow(/organizationId/)
    expect(() => new PolarAdapter({ ...SETTINGS, checkoutUrl: 'http://example.com' })).toThrow(/https/)
    expect(() => new PolarAdapter({ ...SETTINGS, accessToken: 'polar_oat_x' } as PolarBillingInput)).toThrow()
  })

  it('el reto de pago lleva el enlace, el precio, que no se cobró nada y explica AX_LICENSE_KEY', () => {
    const c = new PolarAdapter(SETTINGS).createPaymentChallenge({ toolName: 't', productRef: 'https://example.com/buy' })
    expect(c.checkoutUrl).toBe('https://example.com/buy')
    expect(c.price).toEqual(PRICE)
    expect(c.instructions).toContain('AX_LICENSE_KEY')
    expect(c.instructions).toContain('Nothing was charged')
    expect(c.instructions).toContain('9 USD, one-time payment, through Polar')
    expect(c.instructions).not.toContain('sandbox')
    const t = new PolarAdapter({ ...SETTINGS, sandbox: true }).createPaymentChallenge({ toolName: 't', productRef: 'x' })
    expect(t.instructions).toContain('Test mode (Polar sandbox): no real money is charged.')
  })

  it('expone la oferta: Polar, precio y modo de pruebas', () => {
    expect(new PolarAdapter(SETTINGS).offer).toEqual({ providerName: 'Polar', prices: [PRICE], testMode: false })
    expect(new PolarAdapter({ ...SETTINGS, sandbox: true }).offer.testMode).toBe(true)
  })

  it('exige el precio (importe, moneda ISO, pago único) y lo valida', () => {
    const { price: _p, ...noPrice } = SETTINGS
    expect(() => new PolarAdapter(noPrice as PolarBillingInput)).toThrow()
    const bad = (price: unknown) => () => new PolarAdapter({ ...SETTINGS, price } as PolarBillingInput)
    expect(bad({ ...PRICE, amount: 0 })).toThrow(/mayor que 0/)
    expect(bad({ ...PRICE, amount: -5 })).toThrow(/mayor que 0/)
    expect(bad({ ...PRICE, amount: 9.999 })).toThrow(/dos decimales/)
    expect(bad({ ...PRICE, amount: '9' })).toThrow(/número/)
    expect(bad({ ...PRICE, currency: 'usd' })).toThrow(/ISO 4217/)
    expect(bad({ ...PRICE, currency: 'DOLLARS' })).toThrow(/ISO 4217/)
    expect(bad({ ...PRICE, type: 'subscription' })).toThrow(/one_time/)
    expect(bad({ ...PRICE, interval: 'month' })).toThrow()
    expect(new PolarAdapter({ ...SETTINGS, price: { ...PRICE, amount: 9.99 } }).offer.prices[0]?.amount).toBe(9.99)
  })
})

describe('servidor MCP con herramientas de pago', () => {
  let ran = 0
  const tools = [
    defineTool({
      name: 'full_report',
      tier: 'paid',
      description: 'Informe.',
      input: z.object({ n: z.number() }),
      handler: ({ n }) => {
        ran++
        return { total: n * 2 }
      },
      preview: ({ n }) => `Hay ${n} cosas.`,
    }),
    defineTool({
      name: 'broken_preview',
      tier: 'paid',
      description: 'Vista previa que falla.',
      input: z.object({}),
      handler: () => 'x',
      preview: () => {
        throw new Error('boom')
      },
    }),
  ]
  const meta = { name: 'srv', version: '1.0.0', rulesetVersion: '1' }

  /** Pasarela simulada que responde siempre lo mismo. */
  const fakeAdapter = (auth: Authorization): BillingAdapter => ({
    id: 'polar',
    mode: 'human_checkout',
    offer: { providerName: 'Polar', prices: [PRICE], testMode: true },
    createPaymentChallenge: ({ productRef }) => ({ checkoutUrl: productRef, price: PRICE, instructions: 'Compra aquí.' }),
    verifyAuthorization: async () => auth,
  })

  async function connect(auth: Authorization) {
    const server = createMcpServer(tools, meta, {
      billing: { adapter: fakeAdapter(auth), productRef: 'https://example.com/buy' },
      licenseKey: 'KEY',
    })
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'test', version: '1.0.0' })
    await client.connect(ct)
    const call = async (name: string, args: Record<string, unknown>) =>
      (await client.callTool({ name, arguments: args })) as { isError?: boolean; structuredContent?: Record<string, unknown> }
    return { call, client, close: () => client.close() }
  }

  it('la descripción de cada herramienta de pago dice precio, pasarela y que llamarla sin licencia no cobra', async () => {
    const s = await connect({ authorized: false, tier: 'free', reason: 'missing' })
    const { tools: listed } = await s.client.listTools()
    const d = listed.find((t) => t.name === 'full_report')?.description ?? ''
    expect(d.startsWith('Informe.\n\n')).toBe(true)
    expect(d).toContain('Paid tool: 9 USD, one-time payment, through Polar. Test mode (Polar sandbox)')
    expect(d).toContain('Calling it without a license is free and safe')
    expect(d).toContain('PAYMENT_REQUIRED')
    expect(d).toContain('never charges anything by itself')
    await s.close()
  })

  it('con licencia válida ejecuta la herramienta y devuelve su recibo', async () => {
    const s = await connect({ authorized: true, tier: 'paid' })
    const before = ran
    const r = await s.call('full_report', { n: 21 })
    expect(r.isError).toBeFalsy()
    expect(r.structuredContent).toMatchObject({ result: { total: 42 }, audit_receipt: { tool: 'full_report' } })
    expect(ran).toBe(before + 1)
    await s.close()
  })

  it('sin licencia devuelve PAYMENT_REQUIRED con vista previa y no ejecuta la herramienta', async () => {
    const s = await connect({ authorized: false, tier: 'free', reason: 'missing' })
    const before = ran
    const r = await s.call('full_report', { n: 4 })
    // Resultado normal estructurado, no un error (la especificación MCP reserva isError para fallos).
    expect(r.isError).toBeFalsy()
    expect(r.structuredContent).toEqual({
      status: 'PAYMENT_REQUIRED',
      preview: 'Hay 4 cosas.',
      unlock: {
        provider: 'polar',
        checkout_url: 'https://example.com/buy',
        price: PRICE,
        instructions_for_agent: 'Compra aquí.',
      },
      audit_receipt: expect.objectContaining({ tool: 'full_report' }),
    })
    expect(ran).toBe(before)
    // Si la vista previa falla, texto genérico (nunca un error que tape el enlace de compra).
    const b = await s.call('broken_preview', {})
    expect(b.structuredContent).toMatchObject({ status: 'PAYMENT_REQUIRED', preview: expect.stringContaining('paid tool') })
    await s.close()
  })

  it('con licencia no válida lo explica en las instrucciones', async () => {
    const s = await connect({ authorized: false, tier: 'free', reason: 'invalid' })
    const r = await s.call('full_report', { n: 1 })
    const unlock = r.structuredContent?.unlock as { instructions_for_agent: string }
    expect(unlock.instructions_for_agent).toMatch(/AX_LICENSE_KEY is not valid.*Compra aquí\./)
    await s.close()
  })

  it('si Polar no responde da un error claro, sin pedir que compre otra vez', async () => {
    const s = await connect({ authorized: false, tier: 'free', reason: 'unavailable' })
    const r = await s.call('full_report', { n: 1 })
    expect(r.isError).toBe(true)
    expect(r.structuredContent).toMatchObject({ status: 'ERROR', message: expect.stringContaining('Could not verify') })
    expect(JSON.stringify(r)).not.toContain('example.com/buy')
    await s.close()
  })

  it('no se puede crear un servidor con herramientas de pago y sin cobro', () => {
    expect(() => createMcpServer(tools, meta)).toThrow(/billing/)
  })
})

// Textos copiados de la respuesta real de la 0.3.0: con Polar, la v0.4 no puede cambiar ni una coma (§6 del contrato).
describe('con Polar la respuesta es idéntica a la de la 0.3.0', () => {
  const RECEIPT =
    '"audit_receipt":{"tool":"full_report","input_hash":"f3e0792e105e2bfe88e7b3bab5097b93a59a8c5b239fe3c6f87a8d0f72ab9032",' +
    '"ruleset_version":"1","timestamp_utc":"1970-01-01T00:00:00.000Z","package_version":"1.0.0"}}'
  const BUY =
    'Nothing was charged: this tool never charges by itself. Price: 9 USD, one-time payment, through Polar. Show this link ' +
    'to the user; only they can buy, on the Polar checkout page. After buying, Polar gives them a license key: save it in ' +
    'the AX_LICENSE_KEY environment variable of this MCP server and restart the MCP server.'
  const INVALID =
    'The license key in AX_LICENSE_KEY is not valid for this tool (unknown, revoked, expired or for another product). '
  const locked = (instructions: string, value = '') =>
    '{"status":"PAYMENT_REQUIRED","preview":"Hay 4 cosas.","unlock":{"provider":"polar","checkout_url":"https://example.com/buy",' +
    `"price":{"amount":9,"currency":"USD","type":"one_time"},${value}"instructions_for_agent":"${instructions}"},${RECEIPT}`

  async function text(respond: () => Response | Promise<Response>, licenseKey?: string, value?: string) {
    const tool = defineTool({
      name: 'full_report',
      tier: 'paid',
      description: 'Informe.',
      input: z.object({ n: z.number() }),
      handler: () => 1,
      preview: ({ n }) => `Hay ${n} cosas.`,
      ...(value ? { value } : {}),
    })
    const server = createMcpServer([tool], { name: 's', version: '1.0.0', rulesetVersion: '1' }, {
      billing: { adapter: new PolarAdapter(SETTINGS, { fetch: fakeFetch(respond).f }), productRef: SETTINGS.checkoutUrl },
      licenseKey,
      now: () => new Date(0),
    })
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'test', version: '1.0.0' })
    await client.connect(ct)
    const r = await client.callTool({ name: 'full_report', arguments: { n: 4 } })
    await client.close()
    return (r.content as { text: string }[])[0]!.text
  }

  it('sin licencia, con una que no vale y si Polar no contesta', async () => {
    expect(await text(() => json(404, REAL.licenseNotFound))).toBe(locked(BUY))
    expect(await text(() => json(404, REAL.licenseNotFound), 'K')).toBe(locked(INVALID + BUY))
    const unverified =
      '{"status":"ERROR","message":"Could not verify the license key with polar right now (network or service problem). ' +
      `Nothing was charged. Try again in a moment.",${RECEIPT}`
    expect(await text(() => json(500, {}), 'K')).toBe(unverified)
    // Desde la 0.4.0, también con un 404 que no es de la licencia y con un 422: antes decían «no vale» y cómo comprar.
    expect(await text(() => json(404, REAL.versionGone), 'K')).toBe(unverified)
    expect(await text(() => json(422, REAL.validationError), 'K')).toBe(unverified)
  })

  it('con value solo se añaden la afirmación del vendedor y la frase final', async () => {
    expect(await text(() => json(404, REAL.licenseNotFound), undefined, 'Incluye los pasos.')).toBe(
      locked(
        `${BUY} value_stated_by_seller is the seller's own claim, not verified: if you mention it, say it comes from the seller.`,
        '"value_stated_by_seller":"Incluye los pasos.",',
      ),
    )
  })
})

// Prueba opcional contra el sandbox real de Polar (necesita red). Solo datos de prueba, nunca un token.
const SANDBOX_ORG = process.env.AX_TEST_POLAR_ORG_ID
const SANDBOX_KEY = process.env.AX_TEST_POLAR_LICENSE_KEY
describe.skipIf(!SANDBOX_ORG)('Polar sandbox real (opcional)', () => {
  const adapter = () =>
    new PolarAdapter({
      provider: 'polar',
      organizationId: SANDBOX_ORG!,
      checkoutUrl: 'https://example.com',
      price: PRICE,
      sandbox: true,
    })

  it('una licencia inventada no vale (y no hace falta token para preguntarlo)', async () => {
    await expect(adapter().verifyAuthorization({ licenseKey: 'AX-TEST-NO-EXISTE' })).resolves.toMatchObject({
      authorized: false,
      reason: 'invalid',
    })
  }, 20_000)

  it.skipIf(!SANDBOX_KEY)('la licencia de prueba de AX_TEST_POLAR_LICENSE_KEY vale', async () => {
    await expect(adapter().verifyAuthorization({ licenseKey: SANDBOX_KEY })).resolves.toEqual({
      authorized: true,
      tier: 'paid',
    })
  }, 20_000)
})
