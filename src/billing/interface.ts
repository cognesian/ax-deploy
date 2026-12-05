// Contrato estable para pasarelas de cobro (§5). En la v1 solo hay un adaptador: Polar (`polar.ts`).
import type { Tier } from '../core/types.js'

/** Cómo se paga: un humano compra en una página (v1) o el agente paga solo (reservado para la v2). */
export type BillingMode = 'human_checkout' | 'm2m_autonomous'

/** Lo que se le enseña al agente cuando una herramienta de pago no está desbloqueada. */
export interface PaymentChallenge {
  checkoutUrl?: string
  instructions: string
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
  createPaymentChallenge(args: { toolName: string; productRef: string }): PaymentChallenge
  verifyAuthorization(args: { licenseKey?: string | undefined }): Promise<Authorization>
}
