// El asistente de `init`, pregunta a pregunta (docs/contrato-cobro.md §4). Las respuestas están escritas aquí: cada una
// pasa por la misma validación que en la terminal. Comprueba también que no llama a ninguna dirección.
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OWN_BILLING_GUIDE, runInitWizard } from '../src/cli/init.js'

type Validate = (v: string | undefined) => string | Error | undefined
interface Question {
  message: string
  initialValue?: unknown
  validate?: Validate
  options?: { value: string; label: string; hint: string }[]
}

const ui = vi.hoisted(() => ({
  /** Pregunta → respuestas, en orden. `undefined` = Intro: se queda con el valor propuesto. */
  answers: new Map<string, unknown[]>(),
  asked: [] as unknown[],
  said: [] as string[],
}))

vi.mock('@clack/prompts', () => {
  const ask = async (q: Question) => {
    ui.asked.push(q)
    const left = ui.answers.get(q.message)
    if (!left?.length) throw new Error(`Pregunta inesperada: ${q.message}`)
    const v = left.shift() ?? q.initialValue
    const error = q.validate?.(v as string)
    if (error) throw new Error(`${q.message}: ${String(error)}`)
    return v
  }
  const say = (m: string) => void ui.said.push(m)
  return { text: ask, confirm: ask, select: ask, intro: say, outro: say, note: say, cancel: say, log: { message: say }, isCancel: () => false }
})

const ENTER = undefined
const START: [string, unknown[]][] = [
  ['Nombre del paquete npm', ['informe-web']],
  ['Descripción en una frase (máx. 100 caracteres, para agentes)', ['Informe de recursos externos.']],
  ['Tu usuario u organización de GitHub (para el nombre en el registro MCP)', ['cognesian']],
  ['Licencia del paquete (SPDX)', [ENTER]],
]
const option = (n: number, label: string, url: string, price: string, currency: unknown): [string, unknown[]][] => [
  [`Forma de pago ${n} · Etiqueta`, [label]],
  [`Forma de pago ${n} · Enlace de pago`, [url]],
  [`Forma de pago ${n} · Precio (pago único)`, [price]],
  [`Forma de pago ${n} · Moneda`, [currency]],
]
const OWN: [string, unknown[]][] = [
  ['¿Tendrás herramientas de pago?', [true]],
  ['¿Cómo vas a cobrar?', ['custom']],
  ['Identificador del producto', [ENTER]],
  ['Dirección que comprueba las licencias', [' https://pagos.example.com/api/license/validate ']],
]

const messages = () => ui.asked.map((q) => (q as Question).message)
const question = (message: string) => ui.asked.find((q) => (q as Question).message === message) as Question
let dir = ''
async function run(...answers: [string, unknown[]][]) {
  ui.answers = new Map(answers.map(([q, a]) => [q, [...a]]))
  await runInitWizard(dir)
  return JSON.parse(readFileSync(join(dir, 'ax.config.json'), 'utf8'))
}

const network = vi.fn(() => {
  throw new Error('init no debe usar la red')
})
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ax-wizard-'))
  ui.asked.length = 0
  ui.said.length = 0
  network.mockClear()
  vi.stubGlobal('fetch', network)
})
afterEach(() => {
  expect(network).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})

describe('asistente de init', () => {
  it('sin herramientas de pago no pregunta nada del cobro', async () => {
    const config = await run(...START, ['¿Tendrás herramientas de pago?', [ENTER]])
    expect(config).not.toHaveProperty('billing')
    expect(messages()).toHaveLength(5)
  })

  it('con cobro propio hace las preguntas del contrato, en orden, y escribe su ejemplo', async () => {
    const config = await run(
      ...START,
      ...OWN,
      ...option(1, 'Tarjeta (Stripe), USD', 'https://pagos.example.com/comprar/stripe', '9', ENTER),
      ...option(2, 'MercadoPago, PEN', 'https://pagos.example.com/comprar/mercadopago', '35', 'pen'),
      ['¿Añadir otra forma de pago?', [true, false]],
      ['¿Son enlaces de prueba, sin dinero real?', [ENTER]],
    )
    expect(messages().slice(4)).toEqual([
      '¿Tendrás herramientas de pago?',
      '¿Cómo vas a cobrar?',
      'Identificador del producto',
      'Dirección que comprueba las licencias',
      'Forma de pago 1 · Etiqueta',
      'Forma de pago 1 · Enlace de pago',
      'Forma de pago 1 · Precio (pago único)',
      'Forma de pago 1 · Moneda',
      '¿Añadir otra forma de pago?',
      'Forma de pago 2 · Etiqueta',
      'Forma de pago 2 · Enlace de pago',
      'Forma de pago 2 · Precio (pago único)',
      'Forma de pago 2 · Moneda',
      '¿Añadir otra forma de pago?',
      '¿Son enlaces de prueba, sin dinero real?',
    ])
    expect(question('¿Cómo vas a cobrar?').options).toEqual([
      { value: 'polar', label: 'Polar', hint: 'listo para usar: cobra, entrega la licencia y la comprueba' },
      { value: 'custom', label: 'Mi propio cobro', hint: 'Stripe, MercadoPago u otro; necesitas una dirección que compruebe licencias' },
    ])
    expect(ui.said).toContain('Solo datos públicos. No pegues aquí ninguna clave de Stripe, MercadoPago ni de ningún servicio.')
    expect(ui.said.join('\n')).toContain(OWN_BILLING_GUIDE)
    expect(existsSync(join(import.meta.dirname, '..', 'docs', OWN_BILLING_GUIDE.split('/docs/')[1] ?? ''))).toBe(true)
    // El §3.1 del contrato, con el nombre del paquete como productId y sin `sandbox`, que es el valor por defecto.
    expect(config.billing).toEqual({
      provider: 'custom',
      productId: 'informe-web',
      validateUrl: 'https://pagos.example.com/api/license/validate',
      paymentOptions: [
        {
          label: 'Tarjeta (Stripe), USD',
          checkoutUrl: 'https://pagos.example.com/comprar/stripe',
          price: { amount: 9, currency: 'USD', type: 'one_time' },
        },
        {
          label: 'MercadoPago, PEN',
          checkoutUrl: 'https://pagos.example.com/comprar/mercadopago',
          price: { amount: 35, currency: 'PEN', type: 'one_time' },
        },
      ],
    })
    expect(existsSync(join(dir, 'ax.tools.ts'))).toBe(true)
  })

  it('a la quinta forma de pago deja de preguntar si hay más; con enlaces de prueba guarda sandbox', async () => {
    const config = await run(
      ...START,
      ...OWN,
      ...[1, 2, 3, 4, 5].flatMap((n) => option(n, `Opción ${n}`, `https://a.com/${n}?ref=1`, '9.50', 'EUR')),
      ['¿Añadir otra forma de pago?', [true, true, true, true]],
      ['¿Son enlaces de prueba, sin dinero real?', [true]],
    )
    expect(config.billing.paymentOptions).toHaveLength(5)
    expect(config.billing.sandbox).toBe(true)
    expect(messages().filter((m) => m === '¿Añadir otra forma de pago?')).toHaveLength(4)
  })

  it('avisa en la propia pregunta si algo no vale, en vez de fallar al final', async () => {
    await run(
      ...START,
      ...OWN,
      ...option(1, 'Tarjeta', 'https://a.com/1', '9', ENTER),
      ...option(2, 'Yape', 'https://a.com/2', '35', 'PEN'),
      ['¿Añadir otra forma de pago?', [true, false]],
      ['¿Son enlaces de prueba, sin dinero real?', [false]],
    )
    const says = (message: string, v: string) => String(question(message).validate?.(v) ?? 'vale')
    expect(says('Identificador del producto', 'informe web')).toMatch(/productId/)
    expect(says('Dirección que comprueba las licencias', 'http://a.com/v')).toMatch(/https/)
    expect(says('Dirección que comprueba las licencias', 'https://a.com/v?token=abc')).toMatch(/nunca pongas ahí una clave/)
    expect(says('Forma de pago 1 · Etiqueta', ' ')).toMatch(/vacío/)
    expect(says('Forma de pago 1 · Etiqueta', 'x'.repeat(61))).toMatch(/60/)
    expect(says('Forma de pago 2 · Etiqueta', ' TARJETA ')).toMatch(/Ya hay otra/)
    expect(says('Forma de pago 1 · Enlace de pago', 'https://ana:clave@a.com')).toMatch(/usuario ni contraseña/)
    for (const bad of ['', '0', '9,50', '9.999', '2000000']) expect(says('Forma de pago 1 · Precio (pago único)', bad), bad).not.toBe('vale')
    expect(says('Forma de pago 1 · Moneda', 'dólares')).toMatch(/Tres letras/)
  })

  it('con Polar, las preguntas y el archivo de siempre', async () => {
    const ORG = '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c'
    const config = await run(
      ...START,
      ['¿Tendrás herramientas de pago?', [true]],
      ['¿Cómo vas a cobrar?', [ENTER]],
      ['¿Usar el entorno de pruebas de Polar (sandbox)?', [false]],
      ['ID de tu organización en Polar', [ORG]],
      ['Enlace de compra (Checkout Link)', ['https://buy.polar.sh/x']],
      ['ID del beneficio «License Keys» (Intro para omitir)', ['']],
      ['Precio (pago único), p. ej. 9 o 9.50', ['9.50']],
      ['Moneda (código ISO 4217)', [ENTER]],
    )
    expect(messages().slice(6)).toEqual([
      '¿Usar el entorno de pruebas de Polar (sandbox)?',
      'ID de tu organización en Polar',
      'Enlace de compra (Checkout Link)',
      'ID del beneficio «License Keys» (Intro para omitir)',
      'Precio (pago único), p. ej. 9 o 9.50',
      'Moneda (código ISO 4217)',
    ])
    expect(config.billing).toEqual({
      provider: 'polar',
      organizationId: ORG,
      checkoutUrl: 'https://buy.polar.sh/x',
      price: { amount: 9.5, currency: 'USD', type: 'one_time' },
    })
  })
})
