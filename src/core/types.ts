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

/**
 * Anotaciones de herramienta de la especificación MCP (2026-07-28, `ToolAnnotations`). Son pistas para el cliente,
 * no garantías: el constructor declara lo que hace su handler; AX-Deploy no lo adivina (§3.3).
 * - `readOnlyHint`: no modifica nada (por defecto en MCP: false).
 * - `destructiveHint`: puede borrar o sobrescribir (por defecto: true; solo cuenta si no es de solo lectura).
 * - `idempotentHint`: repetir la llamada con lo mismo no cambia nada más (por defecto: false; ídem).
 * - `openWorldHint`: habla con el mundo exterior, p. ej. descarga una web (por defecto: true).
 */
export const ToolAnnotationsSchema = z.strictObject({
  readOnlyHint: z.boolean().optional(),
  destructiveHint: z.boolean().optional(),
  idempotentHint: z.boolean().optional(),
  openWorldHint: z.boolean().optional(),
})
export type ToolAnnotations = z.infer<typeof ToolAnnotationsSchema>

/**
 * Problemas que resuelve una herramienta, en palabras de quien la busca (§12.5). Una línea cada uno, sin repetir:
 * van a listas de Markdown y a la descripción de SKILL.md, que tiene un límite de 1024 caracteres.
 */
export const ProblemsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, 'Un problema no puede estar vacío.')
      .max(200, 'Cada problema, máximo 200 caracteres.')
      .regex(/^[^\r\n]*$/, 'Cada problema, en una sola línea.'),
  )
  .min(1, '"problems" necesita al menos un problema (o quítalo).')
  .max(10, 'Máximo 10 problemas por herramienta: elige los que más se buscan.')
  .refine((a) => new Set(a.map((p) => p.toLowerCase())).size === a.length, 'Hay problemas repetidos.')

/** Texto de una sola línea: sin ninguno de los saltos de línea de Unicode. */
export const ONE_LINE = /^[^\n\v\f\r\u0085\u2028\u2029]*$/

/** Por qué compensa pagar, en palabras del constructor (docs/contrato-cobro.md §3.2). */
export const ValueSchema = z
  .string('"value" debe ser un texto.')
  .trim()
  .min(1, '"value" no puede estar vacío (o quítalo).')
  .max(200, '"value", máximo 200 caracteres.')
  .regex(ONE_LINE, '"value", en una sola línea.')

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
  /** Anotaciones MCP opcionales (p. ej. `{ readOnlyHint: true }` si la herramienta solo consulta). */
  annotations?: ToolAnnotations
  /**
   * Problemas que resuelve, escritos como los diría o buscaría quien la necesita (pregunta o síntoma), p. ej.
   * «Does my website leak its visitors' IP addresses to third parties?». Opcional, 1–10 frases de una línea
   * (máx. 200 caracteres). `build` ordena README, SKILL.md, llms.txt y llms-full.txt por estos problemas (§12.5) y
   * el servidor MCP los añade a la descripción que ve el agente en `tools/list`.
   */
  problems?: readonly string[]
  /**
   * Solo para herramientas `paid`: por qué compensa pagar, en una línea (máx. 200 caracteres) y con algo que se pueda
   * comprobar, p. ej. «Incluye los pasos para corregir cada recurso». Solo sale en `PAYMENT_REQUIRED`, marcado como
   * afirmación del vendedor: AX-Deploy no puede verificarlo.
   */
  value?: string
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
  annotations: ToolAnnotationsSchema.optional(),
  problems: ProblemsSchema.optional(),
  value: ValueSchema.optional(),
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
