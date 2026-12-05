import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'

/** Nombre del archivo de configuración en el proyecto del constructor (lo creará `init` en el paso 0.5). */
export const CONFIG_FILE = 'ax.config.json'

/** Variable de entorno donde el comprador guarda su licencia (§5). */
export const LICENSE_ENV_VAR = 'AX_LICENSE_KEY'

/**
 * Configuración del proyecto del constructor. Solo datos públicos: los secretos nunca van aquí (§3.4).
 * Los campos del registro MCP (`mcpName`) y de Polar se añadirán en 0.3 y 0.4, tras verificar su documentación.
 */
export const AxConfigSchema = z.strictObject({
  /** Nombre del paquete npm que se generará. */
  name: z
    .string()
    .min(1)
    .max(214)
    .regex(/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/, 'Nombre de paquete npm no válido.'),
  version: z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/, 'Usa versión semántica, p. ej. 1.0.0.'),
  description: z.string().trim().min(1).max(500),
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

/** Lee la licencia del comprador desde el entorno. Nunca la registra ni la escribe en disco. */
export function readLicenseKey(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const v = env[LICENSE_ENV_VAR]?.trim()
  return v ? v : undefined
}
