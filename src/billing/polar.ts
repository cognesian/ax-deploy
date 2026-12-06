// Adaptador de Polar. Corre en el ordenador del comprador, dentro del server.js generado, así que NO lleva ni
// necesita ningún token secreto: usa el endpoint público de validación de licencias del portal de cliente, que solo
// pide la licencia y el ID (público) de la organización. Fuente y fecha en docs/decisiones.md (paso 0.4).
import * as z from 'zod'
import { LICENSE_ENV_VAR } from '../core/types.js'
import type { Authorization, BillingAdapter, PaymentChallenge } from './interface.js'
import { PriceSchema, priceSentence, type Offer } from './price.js'

/** URL base de la API de Polar en cada entorno. */
export const POLAR_API = {
  production: 'https://api.polar.sh',
  sandbox: 'https://sandbox-api.polar.sh',
} as const

/** Endpoint público (sin autenticación) para validar una licencia desde el cliente. */
export const POLAR_VALIDATE_PATH = '/v1/customer-portal/license-keys/validate'

/** Datos públicos de Polar que el constructor pone en `ax.config.json` → `billing`. Ninguno es secreto. */
export const PolarBillingSchema = z.strictObject({
  provider: z.literal('polar'),
  /** ID de tu organización en Polar (público; Polar lo pide para validar licencias). */
  organizationId: z.uuid('organizationId debe ser el ID (UUID) de tu organización en Polar.'),
  /** Enlace de compra (Checkout Link) de tu producto en Polar. */
  checkoutUrl: z.url({ protocol: /^https$/, error: 'checkoutUrl debe ser una URL https (Checkout Link de Polar).' }),
  /**
   * ID del beneficio «License Keys» del producto. Recomendado: así una licencia de otro producto tuyo no
   * desbloquea este.
   */
  benefitId: z.uuid('benefitId debe ser un UUID.').optional(),
  /** true para usar el entorno de pruebas de Polar (sandbox-api.polar.sh). */
  sandbox: z.boolean().default(false),
  /** Precio del producto en Polar (informativo: se enseña al agente; cobra Polar). Debe coincidir con Polar. */
  price: PriceSchema,
})
export type PolarBillingInput = z.input<typeof PolarBillingSchema>
export type PolarBilling = z.output<typeof PolarBillingSchema>

/** Nombre visible de la pasarela. */
export const POLAR_NAME = 'Polar'

/** Lo que se vende con esta configuración de Polar (para descripciones, documentación y PAYMENT_REQUIRED). */
export function polarOffer(b: Pick<PolarBilling, 'price' | 'sandbox'>): Offer {
  return { providerName: POLAR_NAME, price: b.price, testMode: b.sandbox }
}

/** Campos de la respuesta 200 que comprobamos (Polar devuelve más; se ignoran). */
const ValidatedLicenseKeySchema = z.looseObject({
  status: z.string(),
  organization_id: z.string(),
  benefit_id: z.string(),
  expires_at: z.string().nullable().optional(),
})

/** Tiempo de caché de un resultado definitivo, para no preguntar a Polar en cada llamada (límite: 3 peticiones/s). */
const CACHE_GRANTED_MS = 60 * 60 * 1000
const CACHE_INVALID_MS = 10 * 60 * 1000
const TIMEOUT_MS = 10_000
const MAX_KEY_LENGTH = 512

export interface PolarAdapterOptions {
  /** Para tests: sustituye a `fetch`. */
  fetch?: typeof fetch
  /** Para tests: reloj. */
  now?: () => number
}

const denied = (reason: NonNullable<Authorization['reason']>): Authorization => ({ authorized: false, tier: 'free', reason })

export class PolarAdapter implements BillingAdapter {
  readonly id = 'polar'
  readonly mode = 'human_checkout' as const
  readonly #settings: PolarBilling
  readonly #fetch: typeof fetch
  readonly #now: () => number
  readonly #cache = new Map<string, { until: number; result: Promise<Authorization> }>()

  constructor(settings: PolarBillingInput, opts: PolarAdapterOptions = {}) {
    this.#settings = PolarBillingSchema.parse(settings)
    this.#fetch = opts.fetch ?? fetch
    this.#now = opts.now ?? Date.now
  }

  /** URL completa del endpoint de validación según el entorno. */
  get validateUrl(): string {
    return `${this.#settings.sandbox ? POLAR_API.sandbox : POLAR_API.production}${POLAR_VALIDATE_PATH}`
  }

  get offer(): Offer {
    return polarOffer(this.#settings)
  }

  createPaymentChallenge({ productRef }: { toolName: string; productRef: string }): PaymentChallenge {
    return {
      checkoutUrl: productRef,
      price: this.#settings.price,
      instructions:
        `Nothing was charged: this tool never charges by itself. Price: ${priceSentence(this.offer)} ` +
        'Show this link to the user; only they can buy, on the Polar checkout page. After buying, Polar gives ' +
        `them a license key: save it in the ${LICENSE_ENV_VAR} environment variable of this MCP server and ` +
        'restart the MCP server.',
    }
  }

  async verifyAuthorization({ licenseKey }: { licenseKey?: string | undefined }): Promise<Authorization> {
    const key = licenseKey?.trim()
    if (!key) return denied('missing')
    // Una licencia con caracteres de control o enorme no puede ser buena: no hace falta preguntar a Polar.
    if (key.length > MAX_KEY_LENGTH || /[\u0000-\u001f\u007f]/.test(key)) return denied('invalid')

    const now = this.#now()
    const hit = this.#cache.get(key)
    if (hit && hit.until > now) return hit.result

    // Se guarda la promesa en curso para que dos llamadas simultáneas hagan una sola petición.
    const result = this.#check(key)
    this.#cache.set(key, { until: Number.POSITIVE_INFINITY, result })
    const r = await result
    if (r.reason === 'unavailable') this.#cache.delete(key)
    else this.#cache.set(key, { until: now + (r.authorized ? CACHE_GRANTED_MS : CACHE_INVALID_MS), result })
    return r
  }

  async #check(key: string): Promise<Authorization> {
    const s = this.#settings
    const body: Record<string, string> = { key, organization_id: s.organizationId }
    if (s.benefitId) body.benefit_id = s.benefitId
    let res: Response
    try {
      res = await this.#fetch(this.validateUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      return denied('unavailable')
    }
    // 404: no existe, revocada, desactivada, caducada o de otro producto. 422: formato que Polar no acepta.
    if (res.status === 404 || res.status === 422) return denied('invalid')
    if (!res.ok) return denied('unavailable')

    let data: unknown
    try {
      data = await res.json()
    } catch {
      return denied('unavailable')
    }
    const parsed = ValidatedLicenseKeySchema.safeParse(data)
    if (!parsed.success) return denied('unavailable')
    const v = parsed.data
    // Polar ya filtra todo esto, pero lo comprobamos también aquí: no cuesta nada y protege ante cambios.
    if (v.status !== 'granted') return denied('invalid')
    if (v.organization_id !== s.organizationId) return denied('invalid')
    if (s.benefitId && v.benefit_id !== s.benefitId) return denied('invalid')
    if (v.expires_at) {
      const exp = Date.parse(v.expires_at)
      if (Number.isNaN(exp) || exp <= this.#now()) return denied('invalid')
    }
    return { authorized: true, tier: 'paid' }
  }
}
