import * as z from 'zod'
import { ToolMetaSchema, type ToolDefinition, type ToolInputSchema, type ToolSpec } from './types.js'

/**
 * Declara una herramienta. Valida nombre, nivel y descripción al cargar el archivo, para que un error del
 * constructor salte en `build` y no cuando un agente la llame.
 */
export function defineTool<I extends ToolInputSchema, O>(spec: ToolSpec<I, O>): ToolDefinition<I, O> {
  const meta = ToolMetaSchema.safeParse({
    name: spec.name,
    tier: spec.tier,
    description: spec.description,
    ...(spec.annotations !== undefined ? { annotations: spec.annotations } : {}),
    ...(spec.problems !== undefined ? { problems: spec.problems } : {}),
    ...(spec.value !== undefined ? { value: spec.value } : {}),
  })
  if (!meta.success) {
    throw new Error(`defineTool("${String(spec.name)}"): ${z.prettifyError(meta.error)}`)
  }
  if (!(spec.input instanceof z.ZodObject)) {
    throw new Error(`defineTool("${spec.name}"): "input" debe ser un z.object({...}).`)
  }
  if (typeof spec.handler !== 'function') {
    throw new Error(`defineTool("${spec.name}"): "handler" debe ser una función.`)
  }
  if (spec.preview !== undefined) {
    if (typeof spec.preview !== 'function') throw new Error(`defineTool("${spec.name}"): "preview" debe ser una función.`)
    if (spec.tier !== 'paid') throw new Error(`defineTool("${spec.name}"): "preview" solo tiene sentido en herramientas "paid".`)
  }
  if (spec.value !== undefined && spec.tier !== 'paid') {
    throw new Error(`defineTool("${spec.name}"): "value" solo tiene sentido en herramientas "paid".`)
  }
  const { annotations, problems, value, ...checked } = meta.data
  return Object.freeze({
    ...spec,
    ...checked,
    // Copia congelada: el constructor no puede cambiar las anotaciones después de declararlas.
    ...(annotations ? { annotations: Object.freeze({ ...annotations }) } : {}),
    // Problemas ya recortados (trim) y congelados.
    ...(problems ? { problems: Object.freeze([...problems]) } : {}),
    ...(value !== undefined ? { value } : {}),
    kind: 'ax-tool' as const,
  })
}

/** Comprueba una lista de herramientas: sin nombres repetidos. */
export function assertToolList(tools: readonly ToolDefinition[]): void {
  const seen = new Set<string>()
  for (const t of tools) {
    if (t?.kind !== 'ax-tool') throw new Error('La lista contiene algo que no se creó con defineTool().')
    if (seen.has(t.name)) throw new Error(`Nombre de herramienta repetido: "${t.name}".`)
    seen.add(t.name)
  }
}
