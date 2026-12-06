import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import { binName, describeParams, testPaymentsNotice, type ToolInfo } from './describe.js'

/**
 * Nombre de skill válido según https://agentskills.io/specification: 1–64 caracteres, minúsculas, dígitos y
 * guiones, sin guion al principio, al final ni dos seguidos.
 */
export function skillName(packageName: string): string {
  const s = binName(packageName)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '')
  return s || 'mcp-server'
}

/** Escapa una cadena como escalar YAML entre comillas dobles (JSON es un subconjunto válido de YAML). */
function yamlString(s: string): string {
  return JSON.stringify(s)
}

/** Genera `SKILL.md` (Agent Skills): frontmatter `name` + `description` y cuerpo con el uso de cada herramienta. */
export function skillMd(config: AxConfig, tools: readonly ToolInfo[]): string {
  const name = skillName(config.name)
  const toolList = tools.map((t) => t.name).join(', ')
  const description = `${config.description} Use it through the MCP server ${config.name} (tools: ${toolList}).`.slice(
    0,
    1024,
  )
  const front = ['---', `name: ${name}`, `description: ${yamlString(description)}`]
  if (config.license) front.push(`license: ${yamlString(config.license)}`)
  front.push('---', '')

  const body: string[] = [
    `# ${config.title ?? config.name}`,
    '',
    config.description,
    '',
    '## Setup',
    '',
    `This skill uses the MCP server \`${config.name}\` (stdio). In Claude Code:`,
    '',
    '```bash',
    `claude mcp add --transport stdio ${binName(config.name)} -- npx -y ${config.name}`,
    '```',
    '',
    '## Tools',
    '',
  ]
  for (const t of tools) {
    body.push(`### ${t.name} (${t.tier})`, '', `Use it to: ${t.description}`, '')
    const params = describeParams(t.inputSchema)
    if (params.length) body.push(...params, '')
    body.push('Example:', '', '```json', JSON.stringify(t.example), '```', '')
  }
  body.push(
    '## Responses',
    '',
    'Every response includes `audit_receipt`. Show it to the user when they need proof of what was checked.',
    '',
  )
  if (tools.some((t) => t.tier === 'paid')) {
    const notice = testPaymentsNotice(config.billing, tools)
    body.push(
      '## Paid tools',
      '',
      `Paid tools need a license key in \`${LICENSE_ENV_VAR}\`. Without a valid key they return`,
      '`status: "PAYMENT_REQUIRED"` with `unlock.checkout_url` and `unlock.instructions_for_agent`: show the link',
      'to the user and follow the instructions. Never invent a license key.',
      '',
      ...(notice ? [notice, ''] : []),
    )
  }
  return [...front, ...body].join('\n')
}
