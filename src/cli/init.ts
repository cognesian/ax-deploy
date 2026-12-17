// `ax-deploy init`: asistente que crea ax.config.json (y una plantilla ax.tools.ts si no existe).
// La parte que escribe archivos (`writeInitFiles`) no pregunta nada, para poder probarla; el asistente interactivo
// (`runInitWizard`) solo recoge las respuestas con @clack/prompts y la llama.
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import * as p from '@clack/prompts'
import type * as z from 'zod'
import { CustomBillingSchema, MAX_PAYMENT_OPTIONS, PaymentOptionSchema } from '../billing/custom.js'
import { PriceSchema } from '../billing/price.js'
import { AxConfigSchema, CONFIG_FILE, parseConfig, type AxConfig, type AxConfigInput } from '../core/config.js'

/** Precio tal como se escribe en el asistente: siempre pago único. */
interface PriceAnswer {
  amount: number
  currency: string
}

/** Respuestas del asistente. Solo datos públicos: `init` nunca pide un token ni una clave. */
export interface InitAnswers {
  name: string
  description: string
  /** Usuario u organización de GitHub (namespace del Official MCP Registry). */
  githubUser: string
  version?: string
  license?: string
  /**
   * Si hay herramientas de pago, los datos públicos de Polar y el precio (pago único), que debe coincidir con el del
   * producto en Polar.
   */
  polar?: {
    organizationId: string
    checkoutUrl: string
    benefitId?: string
    sandbox?: boolean
    price: PriceAnswer
  }
  /** Si hay herramientas de pago y cobra el propio constructor (docs/contrato-cobro.md §4). No se mezcla con `polar`. */
  custom?: {
    productId: string
    validateUrl: string
    paymentOptions: { label: string; checkoutUrl: string; price: PriceAnswer }[]
    sandbox?: boolean
  }
}

export interface InitResult {
  config: AxConfig
  /** Archivos creados, relativos a la carpeta del proyecto. */
  created: string[]
  /** Archivos que ya existían y no se tocaron. */
  kept: string[]
}

/** Guía para quien elige «Mi propio cobro». En GitHub, porque `docs/` no viaja en el paquete npm. */
export const OWN_BILLING_GUIDE = 'https://github.com/cognesian/ax-deploy/blob/main/docs/cobro-propio.md'

/** Nombre del servidor en el registro: la parte sin ámbito del nombre npm (`@a/b` → `b`). */
const serverPart = (name: string) => name.split('/').pop() ?? name

const oneTimePrice = (a: PriceAnswer) => ({
  amount: a.amount,
  currency: a.currency.trim().toUpperCase(),
  type: 'one_time' as const,
})

/** Convierte las respuestas en un `ax.config.json` validado (lanza un error legible si algo no cuadra). */
export function configFromAnswers(a: InitAnswers): AxConfig {
  const raw: AxConfigInput = {
    name: a.name.trim(),
    version: a.version?.trim() || '0.1.0',
    description: a.description.trim(),
    mcpName: `io.github.${a.githubUser.trim()}/${serverPart(a.name.trim())}`,
    license: a.license?.trim() || 'MIT',
  }
  if (a.polar) {
    raw.billing = {
      provider: 'polar',
      organizationId: a.polar.organizationId.trim(),
      checkoutUrl: a.polar.checkoutUrl.trim(),
      ...(a.polar.benefitId?.trim() ? { benefitId: a.polar.benefitId.trim() } : {}),
      ...(a.polar.sandbox ? { sandbox: true } : {}),
      price: oneTimePrice(a.polar.price),
    }
  } else if (a.custom) {
    raw.billing = {
      provider: 'custom',
      productId: a.custom.productId.trim(),
      validateUrl: a.custom.validateUrl.trim(),
      paymentOptions: a.custom.paymentOptions.map((o) => ({
        label: o.label.trim(),
        checkoutUrl: o.checkoutUrl.trim(),
        price: oneTimePrice(o.price),
      })),
      ...(a.custom.sandbox ? { sandbox: true } : {}),
    }
  }
  return parseConfig(raw)
}

/** Lo que se escribe en disco: sin los valores por defecto, para que el archivo quede corto y legible. */
function configFile(a: InitAnswers, config: AxConfig): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: config.name,
    version: config.version,
    description: config.description,
    mcpName: config.mcpName,
    license: config.license,
  }
  if (config.billing?.provider === 'polar') {
    const b: Record<string, unknown> = {
      provider: 'polar',
      organizationId: config.billing.organizationId,
      checkoutUrl: config.billing.checkoutUrl,
    }
    if (config.billing.benefitId) b.benefitId = config.billing.benefitId
    if (a.polar?.sandbox) b.sandbox = true
    b.price = config.billing.price
    out.billing = b
  } else if (config.billing) {
    const { sandbox, ...rest } = config.billing
    out.billing = { ...rest, ...(sandbox ? { sandbox } : {}) }
  }
  return out
}

/** Plantilla de `ax.tools.ts`: una herramienta gratis y, si hay cobro, una de pago. */
export function toolsTemplate(withPaid: boolean): string {
  const paid = withPaid
    ? `
  defineTool({
    name: 'full_greeting',
    tier: 'paid',
    description: 'Paid example: replace it with your premium tool.',
    input: z.object({ name: z.string().min(1).meta({ examples: ['Ada'] }) }),
    handler: async ({ name }) => ({ message: \`Hello, \${name}! This is the premium answer.\` }),
    // Free summary shown next to PAYMENT_REQUIRED. Never reveal what you sell here.
    preview: ({ name }) => \`A premium greeting for \${name} is ready.\`,
    // Optional: why it is worth paying, in one line (max. 200 characters). Write something the buyer can check, not
    // "the best tool ever". It is shown only with PAYMENT_REQUIRED, marked as your own claim.
    // value: 'Includes the steps to fix each problem, so you do not have to look them up one by one.',
  }),`
    : ''
  return `import { defineTool } from 'ax-deploy'
import * as z from 'zod'

// Declare your tools here. Each one needs: name, tier ('free' | 'paid'), description, input (Zod) and handler.
// "problems" (optional, recommended): the questions or symptoms, in your users' words, that the tool solves.
// AX-Deploy builds README.md, SKILL.md, llms.txt and llms-full.txt around them, so agents find your tool.
export default [
  defineTool({
    name: 'hello',
    tier: 'free',
    description: 'Free example: replace it with your own tool.',
    problems: ['How do I greet someone by name?'],
    input: z.object({ name: z.string().min(1).describe('Who to greet.').meta({ examples: ['Ada'] }) }),
    handler: async ({ name }) => ({ message: \`Hello, \${name}!\` }),
  }),${paid}
]
`
}

/**
 * Escribe `ax.config.json` y, si no existe, la plantilla de herramientas. Nunca sobrescribe un `ax.config.json`
 * existente salvo con `force`, y nunca toca un `ax.tools.ts` existente.
 */
export async function writeInitFiles(
  dir: string,
  answers: InitAnswers,
  opts: { force?: boolean } = {},
): Promise<InitResult> {
  const cwd = resolve(dir)
  const config = configFromAnswers(answers)
  const configPath = join(cwd, CONFIG_FILE)
  if (existsSync(configPath) && !opts.force) {
    throw new Error(`${CONFIG_FILE} ya existe en ${cwd}. Usa --force para sustituirlo.`)
  }
  const created: string[] = []
  const kept: string[] = []
  await writeFile(configPath, `${JSON.stringify(configFile(answers, config), null, 2)}\n`, 'utf8')
  created.push(CONFIG_FILE)
  const toolsPath = join(cwd, config.toolsFile)
  if (existsSync(toolsPath)) {
    kept.push(config.toolsFile)
  } else {
    await writeFile(toolsPath, toolsTemplate(Boolean(config.billing)), 'utf8')
    created.push(config.toolsFile)
  }
  return { config, created, kept }
}

/** Convierte un error de Zod de un solo campo en el texto que muestra el asistente. */
function check(field: keyof typeof AxConfigSchema.shape, value: string): string | undefined {
  const r = AxConfigSchema.shape[field].safeParse(value)
  return r.success ? undefined : (r.error.issues[0]?.message ?? 'Valor no válido.')
}

/** Corta el asistente si el usuario pulsa Ctrl+C. */
function answer<T>(v: T): Exclude<T, symbol> {
  if (p.isCancel(v)) {
    p.cancel('Cancelado. No se ha escrito nada.')
    process.exit(0)
  }
  return v as Exclude<T, symbol>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Importe con punto decimal y hasta dos decimales (9, 9.5, 9.50). */
const PRICE_AMOUNT = /^\d+(\.\d{1,2})?$/

/** Primer error de un esquema Zod, o `undefined` si el valor es bueno. */
function problem(schema: z.ZodType, value: unknown): string | undefined {
  const r = schema.safeParse(value)
  return r.success ? undefined : (r.error.issues[0]?.message ?? 'Valor no válido.')
}

/** Precio y moneda: las dos mismas preguntas para Polar y para cada forma de pago propia. */
async function askPrice(amountMessage: string, currencyMessage: string): Promise<PriceAnswer> {
  const amount = answer(
    await p.text({
      message: amountMessage,
      validate: (v) =>
        PRICE_AMOUNT.test((v ?? '').trim()) && Number(v) > 0
          ? problem(PriceSchema.shape.amount, Number(v))
          : 'Un número mayor que 0, con hasta dos decimales.',
    }),
  )
  const currency = answer(
    await p.text({
      message: currencyMessage,
      initialValue: 'USD',
      validate: (v) => (/^[A-Za-z]{3}$/.test((v ?? '').trim()) ? undefined : 'Tres letras, p. ej. USD o EUR.'),
    }),
  )
  return { amount: Number(amount.trim()), currency }
}

/** Preguntas del cobro propio (docs/contrato-cobro.md §4). No llama a ninguna dirección: solo mira cómo están escritas. */
async function askCustomBilling(packageName: string): Promise<NonNullable<InitAnswers['custom']>> {
  const { productId: ProductId, validateUrl: ValidateUrl } = CustomBillingSchema.shape
  const { label: Label, checkoutUrl: CheckoutUrl } = PaymentOptionSchema.shape
  p.log.message(`Guía, con recetas y un prompt para tu agente: ${OWN_BILLING_GUIDE}`)
  p.log.message('Solo datos públicos. No pegues aquí ninguna clave de Stripe, MercadoPago ni de ningún servicio.')
  const productId = answer(
    await p.text({
      message: 'Identificador del producto',
      initialValue: packageName,
      validate: (v) => problem(ProductId, (v ?? '').trim()),
    }),
  )
  const validateUrl = answer(
    await p.text({
      message: 'Dirección que comprueba las licencias',
      validate: (v) => problem(ValidateUrl, (v ?? '').trim()),
    }),
  )
  const paymentOptions: NonNullable<InitAnswers['custom']>['paymentOptions'] = []
  do {
    const n = `Forma de pago ${paymentOptions.length + 1}`
    const used = new Set(paymentOptions.map((o) => o.label.trim().toLowerCase()))
    const label = answer(
      await p.text({
        message: `${n} · Etiqueta`,
        placeholder: 'Tarjeta (Stripe), USD',
        validate: (v) =>
          problem(Label, v ?? '') ??
          (used.has((v ?? '').trim().toLowerCase()) ? 'Ya hay otra forma de pago con esa etiqueta.' : undefined),
      }),
    )
    const checkoutUrl = answer(
      await p.text({ message: `${n} · Enlace de pago`, validate: (v) => problem(CheckoutUrl, (v ?? '').trim()) }),
    )
    const price = await askPrice(`${n} · Precio (pago único)`, `${n} · Moneda`)
    paymentOptions.push({ label, checkoutUrl, price })
  } while (
    paymentOptions.length < MAX_PAYMENT_OPTIONS &&
    answer(await p.confirm({ message: '¿Añadir otra forma de pago?', initialValue: false }))
  )
  const sandbox = answer(await p.confirm({ message: '¿Son enlaces de prueba, sin dinero real?', initialValue: false }))
  return { productId, validateUrl, paymentOptions, sandbox }
}

/** Asistente interactivo (§4): nombre, descripción, si habrá herramientas de pago y cómo se cobran. */
export async function runInitWizard(dir: string, opts: { force?: boolean } = {}): Promise<InitResult> {
  const cwd = resolve(dir)
  if (existsSync(join(cwd, CONFIG_FILE)) && !opts.force) {
    throw new Error(`${CONFIG_FILE} ya existe en ${cwd}. Usa --force para sustituirlo.`)
  }
  p.intro('ax-deploy init')
  const name = answer(
    await p.text({
      message: 'Nombre del paquete npm',
      initialValue: basename(cwd).toLowerCase().replace(/[^a-z0-9-._~]/g, '-'),
      validate: (v) => check('name', v ?? ''),
    }),
  )
  const description = answer(
    await p.text({
      message: 'Descripción en una frase (máx. 100 caracteres, para agentes)',
      validate: (v) => check('description', v ?? ''),
    }),
  )
  const githubUser = answer(
    await p.text({
      message: 'Tu usuario u organización de GitHub (para el nombre en el registro MCP)',
      validate: (v) => (/^[A-Za-z0-9-]+$/.test(v ?? '') ? undefined : 'Solo letras, dígitos y guiones.'),
    }),
  )
  const license = answer(
    await p.text({ message: 'Licencia del paquete (SPDX)', initialValue: 'MIT', validate: (v) => (v ? undefined : 'Obligatoria.') }),
  )
  const paid = answer(await p.confirm({ message: '¿Tendrás herramientas de pago?', initialValue: false }))
  const answers: InitAnswers = { name, description, githubUser, license }
  const provider = paid
    ? answer(
        await p.select({
          message: '¿Cómo vas a cobrar?',
          options: [
            { value: 'polar', label: 'Polar', hint: 'listo para usar: cobra, entrega la licencia y la comprueba' },
            {
              value: 'custom',
              label: 'Mi propio cobro',
              hint: 'Stripe, MercadoPago u otro; necesitas una dirección que compruebe licencias',
            },
          ],
          initialValue: 'polar',
        }),
      )
    : undefined
  if (provider === 'custom') answers.custom = await askCustomBilling(name.trim())
  if (provider === 'polar') {
    p.note(
      'Solo datos públicos. No pegues aquí ningún token de Polar.\n' +
        'organizationId: Polar → Settings → General.\n' +
        'checkoutUrl: Polar → Catalog → Checkout Links.\n' +
        'benefitId (recomendado): Polar → Benefits → tu beneficio «License Keys».\n' +
        'Precio: el mismo que tiene tu producto en Polar (pago único). Se lo decimos al agente antes de comprar.',
      'Polar',
    )
    const sandbox = answer(await p.confirm({ message: '¿Usar el entorno de pruebas de Polar (sandbox)?', initialValue: true }))
    const organizationId = answer(
      await p.text({ message: 'ID de tu organización en Polar', validate: (v) => (UUID.test(v ?? '') ? undefined : 'Debe ser un UUID.') }),
    )
    const checkoutUrl = answer(
      await p.text({
        message: 'Enlace de compra (Checkout Link)',
        validate: (v) => (/^https:\/\/\S+$/.test(v ?? '') ? undefined : 'Debe ser una URL https.'),
      }),
    )
    const benefitId = answer(
      await p.text({
        message: 'ID del beneficio «License Keys» (Intro para omitir)',
        validate: (v) => (!v || UUID.test(v) ? undefined : 'Debe ser un UUID o quedar vacío.'),
      }),
    )
    const price = await askPrice('Precio (pago único), p. ej. 9 o 9.50', 'Moneda (código ISO 4217)')
    answers.polar = {
      organizationId,
      checkoutUrl,
      sandbox,
      ...(benefitId ? { benefitId } : {}),
      price,
    }
  }
  const r = await writeInitFiles(cwd, answers, opts)
  p.outro(
    [
      `Creado: ${r.created.join(', ')}${r.kept.length ? ` · sin tocar: ${r.kept.join(', ')}` : ''}`,
      'Siguiente: npm install --save-dev ax-deploy zod  →  edita ax.tools.ts  →  npx ax-deploy build && npx ax-deploy test',
    ].join('\n'),
  )
  return r
}
