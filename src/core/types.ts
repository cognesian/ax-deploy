import * as z from 'zod'

/** Variable de entorno donde el comprador guarda su licencia (§5). */
export const LICENSE_ENV_VAR = 'AX_LICENSE_KEY'

/** Lee la licencia del comprador desde el entorno. Nunca la registra ni la escribe en disco. */
export function readLicenseKey(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const v = env[LICENSE_ENV_VAR]?.trim()
  return v ? v : undefined
}

/** Nivel de una herramienta: gratis o de pago. */
export const TierSchema = z.enum(['free', 'paid'])
export type Tier = z.infer<typeof TierSchema>

/**
 * Nombre de herramienta. Regla propia y conservadora (minúsculas, dígitos y guion bajo, empieza por letra,
 * máx. 64): cabe en cualquier cliente MCP y en nombres de función de los modelos.
 */
export const ToolNameSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,63}$/, 'Usa minúsculas, dígitos y "_", empezando por letra (máx. 64).')

/** Esquema de entrada de una herramienta: siempre un objeto Zod (los argumentos MCP son un objeto). */
export type ToolInputSchema = z.ZodObject

/** Lo que el constructor escribe en `defineTool({...})`. */
export interface ToolSpec<I extends ToolInputSchema = ToolInputSchema, O = unknown> {
  name: string
  tier: Tier
  description: string
  input: I
  handler: (input: z.output<I>) => Promise<O> | O
  /**
   * Solo para herramientas `paid`: resumen corto y gratuito que acompaña a `PAYMENT_REQUIRED` (§5), p. ej.
   * «Detectados 4 recursos externos». No debe revelar lo que se vende.
   */
  preview?: (input: z.output<I>) => Promise<string> | string
}

/** Herramienta ya validada por `defineTool()`. */
export interface ToolDefinition<I extends ToolInputSchema = ToolInputSchema, O = unknown>
  extends Readonly<ToolSpec<I, O>> {
  readonly kind: 'ax-tool'
}

/** Validación de los metadatos (todo menos `input` y `handler`, que se comprueban aparte). */
export const ToolMetaSchema = z.strictObject({
  name: ToolNameSchema,
  tier: TierSchema,
  description: z.string().trim().min(1, 'La descripción no puede estar vacía.').max(1024),
})

/** Recibo de auditoría que acompaña a toda respuesta (§5). */
export const AuditReceiptSchema = z.strictObject({
  tool: ToolNameSchema,
  input_hash: z.string().regex(/^[0-9a-f]{64}$/),
  ruleset_version: z.string().min(1),
  timestamp_utc: z.iso.datetime(),
  package_version: z.string().min(1),
})
export type AuditReceipt = z.infer<typeof AuditReceiptSchema>
