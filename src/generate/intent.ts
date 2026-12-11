// Piezas comunes de la documentación orientada a la intención (§12.5): el índice «problema → herramienta» y los
// ejemplos reales de instalación con npx. Todo determinista: mismo ax.config.json y ax.tools.ts → mismo texto.
import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import { NEW_SESSION_NOTE, binName, shortPriceFor, type ToolInfo } from './describe.js'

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

/** Comando real de Claude Code (https://code.claude.com/docs/en/mcp.md): opciones antes del nombre y de `--`. */
export function claudeAddCommand(config: AxConfig, opts: { scope?: 'user'; license?: boolean } = {}): string {
  const parts = ['claude mcp add']
  if (opts.scope) parts.push(`--scope ${opts.scope}`)
  // `--env` no puede ir justo antes del nombre (lo leería como otra pareja KEY=value): va antes de --transport.
  if (opts.license) parts.push(`--env ${LICENSE_ENV_VAR}=<your-license-key>`)
  parts.push('--transport stdio', binName(config.name), '--', 'npx -y', config.name)
  return parts.join(' ')
}

/** Bloque `mcpServers` para otros clientes MCP que lanzan el servidor con npx. */
export function mcpServersJson(config: AxConfig, opts: { license?: boolean } = {}): string {
  const server: Record<string, unknown> = { command: 'npx', args: ['-y', config.name] }
  if (opts.license) server.env = { [LICENSE_ENV_VAR]: '<your-license-key>' }
  return JSON.stringify({ mcpServers: { [binName(config.name)]: server } }, null, 2)
}

/** Hasta `n` problemas declarados, para «pídeselo a tu agente, por ejemplo: …». */
export function examplePrompts(tools: readonly ToolInfo[], n = 3): string[] {
  return declaredProblems(tools).slice(0, n)
}

const fence = (lang: string, body: string) => ['```' + lang, body, '```']

/**
 * Instrucciones de instalación con ejemplos reales de npx: Claude Code (proyecto, todos los proyectos y con
 * licencia), cómo comprobarlo, otros clientes (`mcpServers`) y qué hace `npx -y <paquete>` por sí solo.
 * `h` es el nivel de los subtítulos (`###` o `####`).
 */
export function installLines(config: AxConfig, tools: readonly ToolInfo[], h: string): string[] {
  const bin = binName(config.name)
  const paid = tools.some((t) => t.tier === 'paid')
  const prompts = examplePrompts(tools)
  const lines: string[] = [
    `${h} Claude Code`,
    '',
    ...fence('bash', claudeAddCommand(config)),
    '',
    'To use it in all your projects, not only the current one, add `--scope user`:',
    '',
    ...fence('bash', claudeAddCommand(config, { scope: 'user' })),
    '',
  ]
  if (paid) {
    lines.push(
      `If you bought a license for the paid tools, pass it as the \`${LICENSE_ENV_VAR}\` environment variable:`,
      '',
      ...fence('bash', claudeAddCommand(config, { license: true })),
      '',
    )
  }
  lines.push(
    `Check it: \`claude mcp list\` shows \`${bin}\` with its connection status, and \`/mcp\` inside Claude Code`,
    'lists its tools.',
    '',
    NEW_SESSION_NOTE,
    '',
  )
  if (prompts.length) {
    lines.push('Then ask in your own words, for example:', '', ...prompts.map((p) => `- "${p}"`), '')
  }
  lines.push(
    `${h} Other MCP clients`,
    '',
    'Clients configured with an `mcpServers` JSON block:',
    '',
    ...fence('json', mcpServersJson(config)),
    '',
  )
  if (paid) {
    lines.push('With a license key for the paid tools:', '', ...fence('json', mcpServersJson(config, { license: true })), '')
  }
  lines.push(
    `${h} Run it with npx`,
    '',
    ...fence('bash', `npx -y ${config.name}`),
    '',
    'This starts the MCP server over stdio: it waits for an MCP client on standard input and prints nothing by',
    'itself. MCP clients run this command for you with the configuration above; nothing else needs to be',
    'installed. Requires Node.js 22.12 or newer.',
    '',
  )
  return lines
}
