// Precio de las herramientas de pago y el texto que se le enseña al agente. El precio es informativo: quien cobra
// es la pasarela (Polar o la del constructor) en su página de compra; AX-Deploy no envía este importe a ninguna API.
import * as z from 'zod'
import { LICENSE_ENV_VAR } from '../core/types.js'

/** ¿Tiene como mucho dos decimales? (tolerante a la imprecisión de los decimales en coma flotante). */
const twoDecimals = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6

/**
 * Precio que ve el comprador. En la v1 solo pago único (`one_time`). Debe coincidir con el precio del producto en
 * la pasarela: si no coincide, el agente le diría al usuario un precio que no es.
 */
export const PriceSchema = z.strictObject({
  /** Importe en unidades de la moneda (9 = 9 USD; 9.5 = 9,50 USD). Máximo dos decimales. */
  amount: z
    .number('price.amount debe ser un número, p. ej. 9 o 9.5.')
    .positive('price.amount debe ser mayor que 0.')
    .max(1_000_000, 'price.amount es demasiado alto.')
    .refine(twoDecimals, 'price.amount admite como mucho dos decimales.'),
  /** Código de moneda ISO 4217 en mayúsculas, p. ej. USD o EUR. */
  currency: z.string().regex(/^[A-Z]{3}$/, 'price.currency debe ser un código ISO 4217 en mayúsculas, p. ej. USD.'),
  /** Tipo de pago. En la v1 solo pago único. */
  type: z.literal('one_time', 'price.type: en la v1 solo se admite "one_time" (pago único).'),
})
export type Price = z.infer<typeof PriceSchema>

/** Lo que se vende y dónde: lo necesario para explicarle al agente el cobro sin consultar a la pasarela. */
export interface Offer {
  /** Nombre visible de la pasarela, p. ej. «Polar». Sin nombre, cobra el propio vendedor (cobro propio, v0.4). */
  providerName?: string
  /** Un precio en Polar; en el cobro propio, el de cada forma de pago. */
  prices: readonly Price[]
  /** true en el entorno de pruebas (sin dinero real). */
  testMode: boolean
}

/** `9 USD`, `9.50 USD`. Determinista (sin `Intl`, que depende del idioma del sistema). */
export function formatPrice(p: Pick<Price, 'amount' | 'currency'>): string {
  const n = Number.isInteger(p.amount) ? String(p.amount) : p.amount.toFixed(2)
  return `${n} ${p.currency}`
}

/** `9 USD`, `9 USD or 35 PEN`, `9 USD, 35 PEN or 8 EUR`. Un precio que se repite sale una sola vez. */
export function formatPrices(prices: Offer['prices']): string {
  const all = [...new Set(prices.map(formatPrice))]
  return all.length > 1 ? `${all.slice(0, -1).join(', ')} or ${all.at(-1)}` : all.join('')
}

/** `9 USD, one-time payment, through Polar`; con el cobro propio, `9 USD or 35 PEN, one-time payment`. */
export function priceLine(o: Offer): string {
  return `${formatPrices(o.prices)}, one-time payment${o.providerName ? `, through ${o.providerName}` : ''}`
}

/** Versión corta para tablas y resúmenes: `9 USD, one-time, via Polar` (+ `, test mode`). */
export function shortPrice(o: Offer): string {
  const via = o.providerName ? `, via ${o.providerName}` : ''
  return `${formatPrices(o.prices)}, one-time${via}${o.testMode ? ', test mode' : ''}`
}

/** Aviso de modo de pruebas (`''` si se cobra de verdad). */
export function testModeNote(o: Pick<Offer, 'providerName' | 'testMode'>): string {
  if (!o.testMode) return ''
  return `Test mode${o.providerName ? ` (${o.providerName} sandbox)` : ''}: no real money is charged.`
}

/** `9 USD, one-time payment, through Polar.` + aviso de modo de pruebas si aplica. */
export function priceSentence(o: Offer): string {
  const test = testModeNote(o)
  return `${priceLine(o)}.${test ? ` ${test}` : ''}`
}

/**
 * Texto que AX-Deploy añade a la descripción de cada herramienta de pago (y a su documentación): precio,
 * pasarela y que llamarla sin licencia es gratis y seguro. Con el cobro propio no lleva enlaces ni etiquetas (§6 del
 * contrato): salen en la respuesta.
 */
export function paidToolNotice(o: Offer): string {
  const shown = o.providerName ? `a ${o.providerName} checkout link` : 'the payment options'
  return (
    `Paid tool: ${priceSentence(o)} Calling it without a license is free and safe: it only returns ` +
    `status "PAYMENT_REQUIRED" with a free preview and ${shown} to show the user. ` +
    `This tool never charges anything by itself; only the user can buy, on ${o.providerName ?? 'the seller'}'s checkout ` +
    `page, and then sets the license key in ${LICENSE_ENV_VAR}.`
  )
}
