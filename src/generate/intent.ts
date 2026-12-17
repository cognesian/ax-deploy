// Piezas comunes de la documentación orientada a la intención (§12.5): el índice «problema → herramienta».
// Determinista: mismo ax.config.json y ax.tools.ts → mismo texto. La instalación está en install.ts.
import type { AxConfig } from '../core/config.js'
import { shortPriceFor, type ToolInfo } from './describe.js'

/** Una línea del índice por problema: el problema, la herramienta que lo resuelve y de dónde sale el texto. */
export interface ProblemEntry {
  /** El problema en palabras de quien lo busca, o, si el constructor no declaró `problems`, su descripción. */
  text: string
  tool: ToolInfo
  /** true si `text` viene de `problems`; false si es la primera frase de la descripción (respaldo). */
  declared: boolean
}

/** Primera frase de un texto (hasta el primer punto, cierre de interrogación o exclamación seguido de espacio). */
export function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const m = /^(.+?[.!?])(?:\s|$)/.exec(flat)
  return m?.[1] ?? flat
}

/**
 * Índice «problema → herramienta», en el orden en que el constructor declaró herramientas y problemas. Una
 * herramienta sin `problems` aparece con la primera frase de su descripción, para que ninguna se quede fuera.
 */
export function problemIndex(tools: readonly ToolInfo[]): ProblemEntry[] {
  return tools.flatMap((tool): ProblemEntry[] =>
    tool.problems.length > 0
      ? tool.problems.map((text) => ({ text, tool, declared: true }))
      : [{ text: firstSentence(tool.description), tool, declared: false }],
  )
}

/** Problemas declarados, sin repetir (sin distinguir mayúsculas), en orden. */
export function declaredProblems(tools: readonly ToolInfo[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const p of tools.flatMap((t) => t.problems)) {
    const k = p.toLowerCase()
    if (!seen.has(k)) {
      seen.add(k)
      out.push(p)
    }
  }
  return out
}

/** `free` o `paid, 9 USD, one-time, via Polar` (+ `, test mode`). */
export function tierLabel(config: AxConfig, tool: Pick<ToolInfo, 'tier'>): string {
  const short = shortPriceFor(config.billing)
  return tool.tier === 'paid' && short ? `paid, ${short}` : tool.tier
}

/** `- "¿Problema?" → \`herramienta\` (free)`: una línea del índice en Markdown. */
export function problemLine(config: AxConfig, e: ProblemEntry): string {
  const text = e.declared ? `"${e.text}"` : e.text
  return `- ${text} → \`${e.tool.name}\` (${tierLabel(config, e.tool)})`
}
