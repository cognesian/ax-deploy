// Descripción de cada herramienta tal como la ve el agente en `tools/list` (servidor MCP). Va dentro de server.js:
// no importa nada de construcción.
import { paidToolNotice, type Offer } from '../billing/price.js'
import type { Tier } from '../core/types.js'

/**
 * Tope de la descripción completa. La especificación MCP (2026-07-28) no pone límite ni formato a `description`
 * («A human-readable description of the tool»); Claude Code corta a 4.096 caracteres la descripción de las
 * herramientas que carga al empezar (docs/decisiones.md, paso 3.7a). Con los límites de `defineTool()` nunca se
 * llega, pero se comprueba igual.
 */
export const MAX_AGENT_DESCRIPTION = 4096

/** Encabezado de la lista de problemas (texto plano: la especificación no dice que se interprete Markdown). */
export const PROBLEMS_HEADING = 'Problems it solves:'

export interface AgentToolInfo {
  tier: Tier
  description: string
  problems?: readonly string[] | undefined
}

/**
 * Descripción para el agente: la del constructor, los problemas que resuelve (una línea cada uno, enteros: si no
 * cabe alguno se omite, nunca se corta a medias) y, en las de pago, el aviso de precio y de que llamarla sin
 * licencia es gratis y seguro. Determinista.
 */
export function agentToolDescription(tool: AgentToolInfo, offer?: Offer): string {
  const notice = tool.tier === 'paid' && offer ? paidToolNotice(offer) : ''
  const join = (problems: readonly string[]) =>
    [
      tool.description,
      problems.length > 0 ? [PROBLEMS_HEADING, ...problems.map((p) => `- ${p}`)].join('\n') : '',
      notice,
    ]
      .filter(Boolean)
      .join('\n\n')
  const kept: string[] = []
  for (const p of tool.problems ?? []) {
    if (join([...kept, p]).length <= MAX_AGENT_DESCRIPTION) kept.push(p)
  }
  return join(kept)
}
