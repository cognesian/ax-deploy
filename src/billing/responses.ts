// Lo que se contesta cuando una herramienta de pago no se puede usar. Una sola pieza para el servidor MCP, que la envía,
// para `llms-full.txt`, que la enseña como ejemplo, y para `test`, que la reconoce: así nunca dicen cosas distintas.
import { LICENSE_ENV_VAR } from '../core/types.js'
import type { BillingAdapter } from './interface.js'
import type { Price } from './price.js'

/**
 * Cómo se desbloquea una herramienta. Polar da un enlace y un precio; el cobro propio, una lista de formas de pago
 * (docs/contrato-cobro.md §6).
 */
export interface Unlock {
  provider: string
  checkout_url?: string
  price?: Price
  payment_options?: { label: string; checkout_url: string; price: Price }[]
  /** `value` de la herramienta: lo afirma el vendedor, AX-Deploy no lo comprueba. */
  value_stated_by_seller?: string
  instructions_for_agent: string
}

/** Así empiezan las instrucciones de `PAYMENT_REQUIRED` si hay licencia y no vale. La documentación generada la cita. */
export const INVALID_LICENSE_START = `The license key in ${LICENSE_ENV_VAR} is not valid`

/** Así empieza el `ERROR` si no se pudo preguntar por la licencia. La documentación generada la cita. */
export const UNAVAILABLE_START = 'Could not verify the license key'

/** Frase final de las instrucciones cuando la respuesta lleva `value_stated_by_seller`. */
const VALUE_NOTE =
  " value_stated_by_seller is the seller's own claim, not verified: if you mention it, say it comes from the seller."

export interface UnlockArgs {
  adapter: BillingAdapter
  productRef: string
  tool: { name: string; value?: string | undefined }
  /** true si el comprador tiene una licencia y no vale: las instrucciones empiezan diciéndolo. */
  invalidLicense?: boolean
}

/** Parte `unlock` de `PAYMENT_REQUIRED`. Los textos de Polar no cambian en la v0.4. */
export function unlockFor({ adapter, productRef, tool, invalidLicense = false }: UnlockArgs): Unlock {
  const challenge = adapter.createPaymentChallenge({ toolName: tool.name, productRef })
  const instructions = invalidLicense
    ? `${INVALID_LICENSE_START} for this tool (unknown, revoked, expired ` +
      'or for another product). ' +
      (adapter.id === 'custom'
        ? 'If the user already paid, have them check the license key or contact the seller before buying again. '
        : '') +
      challenge.instructions
    : challenge.instructions
  return {
    provider: adapter.id,
    ...(challenge.checkoutUrl ? { checkout_url: challenge.checkoutUrl } : {}),
    ...(challenge.price ? { price: challenge.price } : {}),
    ...(challenge.paymentOptions
      ? {
          payment_options: challenge.paymentOptions.map((o) => ({
            label: o.label,
            checkout_url: o.checkoutUrl,
            price: o.price,
          })),
        }
      : {}),
    ...(tool.value ? { value_stated_by_seller: tool.value } : {}),
    instructions_for_agent: tool.value ? instructions + VALUE_NOTE : instructions,
  }
}

/** Mensaje del `ERROR` cuando no se pudo preguntar por la licencia (§7 del contrato). Nunca pide pagar otra vez. */
export function unavailableMessage(adapterId: string): string {
  return adapterId === 'custom'
    ? `${UNAVAILABLE_START} with the seller's license service right now (network or service problem). ` +
        'Nothing was charged. This does not mean the license is invalid: do not ask the user to buy again. ' +
        'Try again in a moment.'
    : `${UNAVAILABLE_START} with ${adapterId} right now (network or service problem). ` +
        'Nothing was charged. Try again in a moment.'
}
