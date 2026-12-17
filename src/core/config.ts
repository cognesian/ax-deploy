import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'

/** Nombre del archivo de configuración en el proyecto del constructor (lo crea `ax-deploy init`). */
export const CONFIG_FILE = 'ax.config.json'

import { CustomBillingSchema } from '../billing/custom.js'
import { PolarBillingSchema } from '../billing/polar.js'
export { LICENSE_ENV_VAR, readLicenseKey } from './types.js'

/** Cobro del proyecto: Polar o el propio del constructor (`custom`), nunca los dos (docs/contrato-cobro.md §3.1). */
export const BillingSchema = z.discriminatedUnion('provider', [PolarBillingSchema, CustomBillingSchema], {
  error: 'billing.provider debe ser "polar" o "custom" (tu propio cobro).',
})
export type Billing = z.output<typeof BillingSchema>

/**
 * Configuración del proyecto del constructor. Solo datos públicos: los secretos nunca van aquí (§3.4).
 * Los datos de cobro (`billing`) son públicos: identificadores, direcciones y enlaces de compra, nunca un token.
 */
export const AxConfigSchema = z.strictObject({
  /** Nombre del paquete npm que se generará. */
  name: z
    .string()
    .min(1)
    .max(214)
    .regex(/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/, 'Nombre de paquete npm no válido.'),
  version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/, 'Usa versión semántica, p. ej. 1.0.0.'),
  /** Máx. 100 caracteres: es el límite de `description` en server.json (esquema 2025-12-11). */
  description: z.string().trim().min(1).max(100, 'Máximo 100 caracteres (límite del Official MCP Registry).'),
  /**
   * Nombre en el Official MCP Registry, ligado a tu GitHub: `io.github.<usuario>/<servidor>` (§6).
   * Se copia como `mcpName` en el package.json generado y como `name` en server.json.
   */
  mcpName: z
    .string()
    .max(200)
    .regex(/^io\.github\.[A-Za-z0-9-]+\/[a-zA-Z0-9._-]+$/, 'Usa io.github.<usuario>/<servidor>.'),
  /** Nombre visible (opcional, máx. 100). */
  title: z.string().trim().min(1).max(100).optional(),
  /** Licencia del paquete generado, como identificador SPDX (p. ej. MIT, Apache-2.0). */
  license: z.string().min(1).optional(),
  /** URL pública del repositorio de GitHub del servidor (opcional). */
  repository: z
    .url({ protocol: /^https$/, hostname: /^github\.com$/ })
    .optional(),
  /**
   * Usuarios de GitHub (personas, no organizaciones) que mantienen el servidor. Van a `glama.json` (§12.2): Glama
   * da acceso de administración de la ficha a quien aparezca aquí.
   */
  maintainers: z
    .array(
      z
        .string()
        .regex(/^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/, 'Usuario de GitHub no válido (sin @ ni espacios).'),
    )
    .min(1)
    .refine((a) => new Set(a.map((u) => u.toLowerCase())).size === a.length, 'Hay usuarios repetidos.')
    .optional(),
  /**
   * Cobro de las herramientas `paid` (§5). Obligatorio si hay alguna. Solo datos públicos: el servidor
   * generado se ejecuta en el ordenador del comprador.
   */
  billing: BillingSchema.optional(),
  /** Versión de las reglas de negocio; va en cada `audit_receipt`. */
  rulesetVersion: z.string().min(1).default('1'),
  /** Archivo con las herramientas declaradas con defineTool(). */
  toolsFile: z.string().min(1).default('ax.tools.ts'),
  /** Carpeta de salida de `build`. */
  outDir: z.string().min(1).default('ax-dist'),
})

export type AxConfigInput = z.input<typeof AxConfigSchema>
export type AxConfig = z.output<typeof AxConfigSchema>

/** Valida un objeto de configuración y devuelve un error legible si algo falla. */
export function parseConfig(raw: unknown): AxConfig {
  const r = AxConfigSchema.safeParse(raw)
  if (!r.success) throw new Error(`${CONFIG_FILE} no es válido:\n${z.prettifyError(r.error)}`)
  return r.data
}

/** Lee y valida `ax.config.json` de una carpeta. */
export async function loadConfig(dir: string): Promise<AxConfig> {
  const path = join(dir, CONFIG_FILE)
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch {
    throw new Error(`No encuentro ${CONFIG_FILE} en ${dir}. Ejecuta "ax-deploy init" primero.`)
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new Error(`${CONFIG_FILE} no es JSON válido: ${(e as Error).message}`)
  }
  return parseConfig(raw)
}
