// `ax-deploy init`: asistente que crea ax.config.json (y una plantilla ax.tools.ts si no existe).
// La parte que escribe archivos (`writeInitFiles`) no pregunta nada, para poder probarla; el asistente interactivo
// (`runInitWizard`) solo recoge las respuestas con @clack/prompts y la llama.
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import * as p from '@clack/prompts'
import { AxConfigSchema, CONFIG_FILE, parseConfig, type AxConfig, type AxConfigInput } from '../core/config.js'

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
    price: { amount: number; currency: string }
  }
}

export interface InitResult {
  config: AxConfig
  /** Archivos creados, relativos a la carpeta del proyecto. */
  created: string[]
  /** Archivos que ya existían y no se tocaron. */
  kept: string[]
}

/** Nombre del servidor en el registro: la parte sin ámbito del nombre npm (`@a/b` → `b`). */
const serverPart = (name: string) => name.split('/').pop() ?? name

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
      price: { amount: a.polar.price.amount, currency: a.polar.price.currency.trim().toUpperCase(), type: 'one_time' },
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

/** Asistente interactivo (§4): nombre, descripción, qué es gratis y qué de pago, producto de Polar. */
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
  const paid = answer(
    await p.confirm({ message: '¿Tendrás herramientas de pago (cobradas con Polar)?', initialValue: false }),
  )
  const answers: InitAnswers = { name, description, githubUser, license }
  if (paid) {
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
    const amount = answer(
      await p.text({
        message: 'Precio (pago único), p. ej. 9 o 9.50',
        validate: (v) => (PRICE_AMOUNT.test((v ?? '').trim()) && Number(v) > 0 ? undefined : 'Un número mayor que 0, con hasta dos decimales.'),
      }),
    )
    const currency = answer(
      await p.text({
        message: 'Moneda (código ISO 4217)',
        initialValue: 'USD',
        validate: (v) => (/^[A-Za-z]{3}$/.test((v ?? '').trim()) ? undefined : 'Tres letras, p. ej. USD o EUR.'),
      }),
    )
    answers.polar = {
      organizationId,
      checkoutUrl,
      sandbox,
      ...(benefitId ? { benefitId } : {}),
      price: { amount: Number(amount.trim()), currency },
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
