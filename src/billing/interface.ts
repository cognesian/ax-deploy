// Contrato estable para pasarelas de cobro (§5). Adaptadores: Polar (`polar.ts`) y el cobro propio del constructor
// (`custom.ts`, v0.4).
import type { Tier } from '../core/types.js'
import type { Offer, Price } from './price.js'

/** Cómo se paga: un humano compra en una página (v1) o el agente paga solo (reservado para la v2). */
export type BillingMode = 'human_checkout' | 'm2m_autonomous'

/** Una forma de pago del cobro propio: el usuario elige entre varias (docs/contrato-cobro.md §3.1). */
export interface PaymentOption {
  label: string
  checkoutUrl: string
  price: Price
}

/** Lo que se le enseña al agente cuando una herramienta de pago no está desbloqueada. */
export interface PaymentChallenge {
  checkoutUrl?: string
  instructions: string
  /** Precio que pagará el usuario (informativo; cobra la pasarela). */
  price?: Price
  /** Formas de pago del cobro propio. Sustituye a `checkoutUrl` y `price`, que son los de Polar. */
  paymentOptions?: readonly PaymentOption[]
}

/**
 * Resultado de comprobar la licencia. `reason` explica un `authorized: false`:
 * - `missing`: no hay licencia configurada.
 * - `invalid`: la pasarela dice que no vale (no existe, revocada, caducada, de otro producto…).
 * - `unavailable`: no se pudo preguntar (sin red, pasarela caída, límite de peticiones). No es culpa del comprador.
 */
export interface Authorization {
  authorized: boolean
  tier: Tier
  reason?: 'missing' | 'invalid' | 'unavailable'
}

export interface BillingAdapter {
  readonly id: string
  readonly mode: BillingMode
  /**
   * Qué se vende, a qué precio y con qué pasarela. Añadido en 0.1.1: con esto AX-Deploy explica el cobro en la
   * descripción de cada herramienta de pago, para que el agente sepa que llamarla sin licencia no cobra nada.
   * Opcional mientras `Offer` admita un solo precio: el cobro propio tendrá el suyo en el paso 4.2b.
   */
  readonly offer?: Offer
  createPaymentChallenge(args: { toolName: string; productRef: string }): PaymentChallenge
  verifyAuthorization(args: { licenseKey?: string | undefined }): Promise<Authorization>
}
