import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import { buyLines, describeParams, paidNoticeFor, priceSentenceFor, testPaymentsNotice, type ToolInfo } from './describe.js'
import { claudeAddCommand } from './install.js'
import { problemIndex, problemLine } from './intent.js'
import { skillName } from './skill-md.js'

/** Nombre del archivo con toda la documentación para agentes (§12.5). */
export const LLMS_FULL_FILE = 'llms-full.txt'

/**
 * Genera `llms.txt` según la propuesta v2.1 de https://llmstxt.org (noviembre de 2026): H1 con el nombre, cita con
 * el resumen, bloques de detalle (párrafos, listas, código y subtítulos H3; H1 y H2 están reservados) y, al final,
 * una sección H2 con la lista de archivos (`- [nombre](url): notas`, con URL relativa al propio llms.txt).
 * Ordenado por el problema que resuelve el usuario (§12.5), corto y sin marketing.
 */
export function llmsTxt(config: AxConfig, tools: readonly ToolInfo[]): string {
  const lines: string[] = [
    `# ${config.title ?? config.name}`,
    '',
    `> ${config.description}`,
    '',
    `MCP server over stdio, started with \`npx -y ${config.name}\`. Add it to Claude Code:`,
    '',
    '```bash',
    claudeAddCommand(config),
    '```',
    '',
    'Every response includes an `audit_receipt` (SHA-256 of the canonical input, ruleset version, UTC timestamp,' +
      ' tool and package version).',
    '',
    '### Problems it solves',
    '',
    ...problemIndex(tools).map((e) => problemLine(config, e)),
    '',
  ]
  for (const t of tools) {
    lines.push(`### ${t.name} (${t.tier})`, '', t.description, '')
    const paid = paidNoticeFor(config.billing, t.tier)
    if (paid) lines.push(paid, '')
    const params = describeParams(t.inputSchema)
    if (params.length) lines.push('Input:', '', ...params, '')
    lines.push(`Example input: \`${JSON.stringify(t.example)}\``, '')
  }
  if (tools.some((t) => t.tier === 'paid')) {
    const notice = testPaymentsNotice(config.billing, tools)
    const price = priceSentenceFor(config.billing)
    const buy = buyLines(config.billing)
    lines.push(
      '### Paid tools',
      '',
      ...(price ? [`Price: ${price}`, ''] : []),
      `Paid tools need a license key in the \`${LICENSE_ENV_VAR}\` environment variable of the MCP server.`,
      ...(config.billing?.provider === 'custom'
        ? [
            'Without a valid key they return `status: "PAYMENT_REQUIRED"` with a short free `preview` and',
            '`unlock.payment_options`: show every option (label, price and link) to the user and let them choose.',
            'Calling a paid tool without a license is free and safe: the tool never charges anything by itself.',
          ]
        : [
            'Without a valid key they return `status: "PAYMENT_REQUIRED"` with a short free `preview`, `unlock.price` and',
            '`unlock.checkout_url`: show that link to the user. Calling a paid tool without a license is free and safe:',
            'the tool never charges anything by itself.',
          ]),
      ...(buy.length ? ['', ...buy] : []),
      ...(notice ? ['', notice] : []),
      '',
    )
  }
  lines.push(
    '## Docs',
    '',
    `- [Full documentation](${LLMS_FULL_FILE}): everything in one file: install examples, every tool with its JSON` +
      ' input schema, response formats and paid tools',
    '- [README](README.md): the same, for humans',
    `- [Agent skill](skills/${skillName(config.name)}/SKILL.md): when to use this server, as an Agent Skill`,
    '',
  )
  return lines.join('\n')
}
