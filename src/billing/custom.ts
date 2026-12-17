// Adaptador «Trae tu propio cobro» (v0.4). Sigue al pie de la letra docs/contrato-cobro.md: el constructor da sus
// formas de pago y una dirección que contesta si una licencia vale. Corre en el ordenador del comprador, así que NO
// lleva ni admite ningún secreto. Fuentes y fechas en docs/decisiones.md (paso 4.2a).
import * as z from 'zod'
import { LICENSE_ENV_VAR, ONE_LINE } from '../core/types.js'
import type { Authorization, BillingAdapter, PaymentChallenge } from './interface.js'
import { LICENSE_TIMEOUT_MS, LicenseVerifier, type LicenseCheck } from './license-check.js'
import { PriceSchema, testModeNote, type Offer } from './price.js'

/** Versión del contrato que habla este paquete (§5 del contrato). */
export const CONTRACT_VERSION = 1
/** Nombre fijo con el que se identifica la consulta. */
export const LICENSE_USER_AGENT = 'ax-deploy-license-check/1'

/** Formas de pago que admite un producto (§3.1). */
export const MAX_PAYMENT_OPTIONS = 5

/** Dirección pública `https`, sin espacios y sin usuario ni contraseña. */
const publicHttpsUrl = (field: string) =>
  z
    .string(`${field} es obligatorio.`)
    .refine((s) => /^https:\/\/[^\s\p{Cc}]+$/iu.test(s) && URL.canParse(s), {
      error: `${field} debe ser una URL https.`,
      abort: true,
    })
    .refine((s) => new URL(s).username === '' && new URL(s).password === '', {
      error: `${field} no puede llevar usuario ni contraseña: viaja dentro del paquete y lo puede leer cualquiera.`,
    })

/** Una forma de pago. La usa también `init` para comprobar cada respuesta al momento. */
export const PaymentOptionSchema = z.strictObject({
  /** Lo que lee el usuario para elegir, p. ej. «Tarjeta (Stripe), USD». */
  label: z
    .string('label es obligatorio: es lo que lee el usuario para elegir.')
    .trim()
    .min(1, 'label no puede estar vacío.')
    .max(60, 'label, máximo 60 caracteres.')
    .regex(ONE_LINE, 'label, en una sola línea.'),
  /** Enlace de pago. Puede llevar `?…`: algunos enlaces de pago lo usan. */
  checkoutUrl: publicHttpsUrl('checkoutUrl'),
  price: PriceSchema,
})

/** Datos públicos del cobro propio en `ax.config.json` → `billing` (§3.1 del contrato). Ninguno es secreto. */
export const CustomBillingSchema = z.strictObject({
  provider: z.literal('custom'),
  /** Nombre de este producto: el mismo que devolverá la dirección de validación. Se compara exacto. */
  productId: z
    .string('productId es obligatorio.')
    .regex(/^[A-Za-z0-9@._/-]{1,214}$/, 'productId: de 1 a 214 caracteres, solo letras sin acentos, números y @ . _ / -'),
  /** Dirección que contesta si una licencia vale. Sin `?…`, que es donde se suele colar una clave. */
  validateUrl: publicHttpsUrl('validateUrl').refine((s) => !/[?#]/.test(s), {
    error: 'validateUrl no puede llevar "?" ni "#": nunca pongas ahí una clave.',
  }),
  paymentOptions: z
    .array(PaymentOptionSchema, 'paymentOptions es obligatorio: una lista con 1 a 5 formas de pago.')
    .min(1, 'paymentOptions necesita al menos una forma de pago.')
    .max(MAX_PAYMENT_OPTIONS, `paymentOptions admite como mucho ${MAX_PAYMENT_OPTIONS} formas de pago.`)
    .refine((a) => new Set(a.map((o) => o.label.toLowerCase())).size === a.length, 'Hay etiquetas (label) repetidas.'),
  /** true si los enlaces son de prueba: solo añade el aviso. */
  sandbox: z.boolean().default(false),
})
export type CustomBillingInput = z.input<typeof CustomBillingSchema>
export type CustomBilling = z.output<typeof CustomBillingSchema>

/** Lo que se vende con esta configuración: los precios de todas las formas de pago, sin nombre de pasarela. */
export function customOffer(b: Pick<CustomBilling, 'paymentOptions' | 'sandbox'>): Offer {
  return { prices: b.paymentOptions.map((o) => o.price), testMode: b.sandbox }
}

/** Lo mínimo para entender cualquier respuesta (§5.2). Los demás campos se ignoran. */
const AnswerSchema = z.looseObject({ contract: z.literal(CONTRACT_VERSION), valid: z.boolean() })

/** Lo que además necesita un `valid: true`. La fecha, RFC 3339: con segundos y zona horaria (admite `t` y `z`). */
const ValidAnswerSchema = z.looseObject({
  product: z.string().min(1),
  valid_until: z
    .string()
    .toUpperCase()
    .pipe(z.iso.datetime({ offset: true }))
    .transform((s) => Date.parse(s))
    .refine((t) => !Number.isNaN(t))
    .nullish(),
})

export interface CustomAdapterOptions {
  /** Para tests: sustituye a `fetch`. */
  fetch?: typeof fetch
  /** Para tests: reloj. */
  now?: () => number
}

export class CustomAdapter implements BillingAdapter {
  readonly id = 'custom'
  readonly mode = 'human_checkout' as const
  readonly #settings: CustomBilling
  readonly #fetch: typeof fetch
  readonly #now: () => number
  readonly #verifier: LicenseVerifier

  constructor(settings: CustomBillingInput, opts: CustomAdapterOptions = {}) {
    this.#settings = CustomBillingSchema.parse(settings)
    this.#fetch = opts.fetch ?? fetch
    this.#now = opts.now ?? Date.now
    this.#verifier = new LicenseVerifier({ check: (key) => this.#check(key), now: this.#now, capCacheAtExpiry: true })
  }

  get offer(): Offer {
    return customOffer(this.#settings)
  }

  createPaymentChallenge(): PaymentChallenge {
    const test = testModeNote(this.offer)
    return {
      paymentOptions: this.#settings.paymentOptions,
      instructions:
        'Nothing was charged: this tool never charges by itself. ' +
        (test ? `${test} ` : '') +
        'Show the user every payment option (label, price and link) and let them choose; only they can buy, on the ' +
        "seller's checkout page. After buying, the seller gives them a license key: save it in the " +
        `${LICENSE_ENV_VAR} environment variable of this MCP server and restart the MCP server.`,
    }
  }

  verifyAuthorization({ licenseKey }: { licenseKey?: string | undefined }): Promise<Authorization> {
    return this.#verifier.verify(licenseKey)
  }

  /** Orden de decisión del §7 del contrato (los casos 1 y 2 ya los ha mirado `LicenseVerifier`). */
  async #check(key: string): Promise<LicenseCheck> {
    let data: unknown
    try {
      const res = await this.#fetch(this.#settings.validateUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'user-agent': LICENSE_USER_AGENT,
        },
        body: JSON.stringify({ contract: CONTRACT_VERSION, license_key: key }),
        // Seguir una redirección podría mandar la licencia a otro sitio.
        redirect: 'error',
        signal: AbortSignal.timeout(LICENSE_TIMEOUT_MS),
      })
      // 3. Solo un 200 cuenta: un 404 puede ser una dirección mal escrita, no una licencia mala.
      if (res.status !== 200) return { outcome: 'unavailable' }
      data = await res.json()
    } catch {
      return { outcome: 'unavailable' }
    }
    const answer = AnswerSchema.safeParse(data)
    if (!answer.success) return { outcome: 'unavailable' }
    // 4. La dirección dice que no vale.
    if (!answer.data.valid) return { outcome: 'invalid' }
    // 5. Dice que vale, pero sin producto o con una fecha que no se entiende: no se puede saber.
    const details = ValidAnswerSchema.safeParse(data)
    if (!details.success) return { outcome: 'unavailable' }
    const { product, valid_until: expiresAt } = details.data
    // 6. De otro producto.
    if (product !== this.#settings.productId) return { outcome: 'invalid' }
    // 7 y 8. Caducada, o todo bien.
    if (expiresAt == null) return { outcome: 'valid' }
    return expiresAt <= this.#now() ? { outcome: 'invalid' } : { outcome: 'valid', expiresAt }
  }
}
