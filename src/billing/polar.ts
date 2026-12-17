// Adaptador de Polar. Corre en el ordenador del comprador, dentro del server.js generado, así que NO lleva ni
// necesita ningún token secreto: usa el endpoint público de validación de licencias del portal de cliente, que solo
// pide la licencia y el ID (público) de la organización. Fuente y fecha en docs/decisiones.md (paso 0.4).
import * as z from 'zod'
import { LICENSE_ENV_VAR } from '../core/types.js'
import type { Authorization, BillingAdapter, PaymentChallenge } from './interface.js'
import { LICENSE_TIMEOUT_MS, LicenseVerifier, type LicenseCheck } from './license-check.js'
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
  return { providerName: POLAR_NAME, prices: [b.price], testMode: b.sandbox }
}

/**
 * Campos de la respuesta 200 que comprobamos (Polar devuelve más; se ignoran). Si añades uno, o envías otro dato, añádelo
 * también a scripts/polar-watch.ts, que vigila si Polar los cambia.
 */
export const ValidatedLicenseKeySchema = z.looseObject({
  status: z.string(),
  organization_id: z.string(),
  benefit_id: z.string(),
  expires_at: z.string().nullable().optional(),
})

/**
 * El único 404 que significa «esta licencia no vale» (no existe, revocada, desactivada, caducada o de otro producto).
 * Polar tiene otro 404, `{"detail":"Not Found"}`, para una dirección o una versión de su API que ya no existe: ese no dice
 * nada de la licencia.
 */
const LicenseNotFoundSchema = z.looseObject({ error: z.literal('ResourceNotFound') })

/** Estados en los que Polar dice que la licencia ya no vale. Uno desconocido no cuenta como rechazo. */
const REJECTED_STATUSES = ['revoked', 'disabled']

export interface PolarAdapterOptions {
  /** Para tests: sustituye a `fetch`. */
  fetch?: typeof fetch
  /** Para tests: reloj. */
  now?: () => number
}

export class PolarAdapter implements BillingAdapter {
  readonly id = 'polar'
  readonly mode = 'human_checkout' as const
  readonly #settings: PolarBilling
  readonly #fetch: typeof fetch
  readonly #now: () => number
  readonly #verifier: LicenseVerifier

  constructor(settings: PolarBillingInput, opts: PolarAdapterOptions = {}) {
    this.#settings = PolarBillingSchema.parse(settings)
    this.#fetch = opts.fetch ?? fetch
    this.#now = opts.now ?? Date.now
    // Caché (Polar admite 3 peticiones/s) y margen de gracia, comunes a todos los adaptadores. La caché de Polar no
    // se recorta por la caducidad.
    this.#verifier = new LicenseVerifier({ check: (key) => this.#check(key), now: this.#now, capCacheAtExpiry: false })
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
    return this.#verifier.verify(licenseKey)
  }

  async #check(key: string): Promise<LicenseCheck> {
    const s = this.#settings
    const body: Record<string, string> = { key, organization_id: s.organizationId }
    if (s.benefitId) body.benefit_id = s.benefitId
    let res: Response
    let data: unknown
    try {
      res = await this.#fetch(this.validateUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(LICENSE_TIMEOUT_MS),
      })
      data = await res.json()
    } catch {
      // Sin red, tiempo agotado o una respuesta que no es JSON.
      return { outcome: 'unavailable' }
    }
    // «No vale» solo si Polar lo dice de forma expresa. Ante la duda, «no se pudo comprobar»: nunca se pide pagar otra vez
    // a quien ya pagó (docs/SPEC.md §14.1).
    if (res.status === 404 && LicenseNotFoundSchema.safeParse(data).success) return { outcome: 'invalid' }
    if (!res.ok) return { outcome: 'unavailable' }

    const parsed = ValidatedLicenseKeySchema.safeParse(data)
    if (!parsed.success) return { outcome: 'unavailable' }
    const v = parsed.data
    // Polar ya filtra todo esto, pero lo comprobamos también aquí: no cuesta nada y protege ante cambios.
    if (REJECTED_STATUSES.includes(v.status)) return { outcome: 'invalid' }
    if (v.status !== 'granted') return { outcome: 'unavailable' }
    if (v.organization_id !== s.organizationId) return { outcome: 'invalid' }
    if (s.benefitId && v.benefit_id !== s.benefitId) return { outcome: 'invalid' }
    if (v.expires_at) {
      const exp = Date.parse(v.expires_at)
      if (Number.isNaN(exp)) return { outcome: 'unavailable' }
      if (exp <= this.#now()) return { outcome: 'invalid' }
      return { outcome: 'valid', expiresAt: exp }
    }
    return { outcome: 'valid' }
  }
}
