import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import {
  NEW_SESSION_NOTE,
  binName,
  describeParams,
  paidNoticeFor,
  priceSentenceFor,
  shortPriceFor,
  testPaymentsNotice,
  type ToolInfo,
} from './describe.js'
import { claudeAddCommand, declaredProblems, problemIndex, problemLine } from './intent.js'

/** Límite de `description` en el frontmatter (https://agentskills.io/specification). */
export const SKILL_DESCRIPTION_MAX = 1024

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

/**
 * `description` del frontmatter: lo único que el agente lee de todas las skills para decidir cuál usar. La
 * especificación pide qué hace, cuándo usarla y palabras clave de las tareas: descripción, problemas en palabras
 * del usuario (los que quepan enteros), herramientas y precio. Lo fijo va siempre; los problemas, mientras quepan.
 */
export function skillDescription(config: AxConfig, tools: readonly ToolInfo[]): string {
  const paidNames = tools.filter((t) => t.tier === 'paid').map((t) => t.name)
  const short = shortPriceFor(config.billing)
  const shown = config.billing?.provider === 'custom' ? 'the payment options' : 'a checkout link'
  const paidNote =
    paidNames.length && short
      ? ` Paid: ${paidNames.join(', ')} (${short}); calling them without a license is free and only returns ${shown}.`
      : ''
  const head = config.description
  const tail = ` Use it through the MCP server ${config.name} (tools: ${tools.map((t) => t.name).join(', ')}).${paidNote}`
  const intro = ' Use it when the user asks: '
  const picked: string[] = []
  for (const p of declaredProblems(tools)) {
    const next = [...picked, `"${p}"`]
    if ((head + intro + next.join(' ') + tail).length > SKILL_DESCRIPTION_MAX) break
    picked.push(`"${p}"`)
  }
  const when = picked.length ? intro + picked.join(' ') : ''
  return (head + when + tail).slice(0, SKILL_DESCRIPTION_MAX)
}

/**
 * Genera `SKILL.md` (Agent Skills): frontmatter `name` + `description` y un cuerpo ordenado por el problema del
 * usuario (§12.5): cuándo usarla, instalación y después cada herramienta.
 */
export function skillMd(config: AxConfig, tools: readonly ToolInfo[]): string {
  const name = skillName(config.name)
  const price = priceSentenceFor(config.billing)
  const paid = tools.some((t) => t.tier === 'paid')
  const front = ['---', `name: ${name}`, `description: ${yamlString(skillDescription(config, tools))}`]
  if (config.license) front.push(`license: ${yamlString(config.license)}`)
  front.push('---', '')

  const body: string[] = [
    `# ${config.title ?? config.name}`,
    '',
    config.description,
    '',
    '## When to use',
    '',
    'Use this skill when the user wants to know or fix any of these, in any words or language:',
    '',
    ...problemIndex(tools).map((e) => problemLine(config, e)),
    '',
    '## Setup',
    '',
    `This skill uses the MCP server \`${config.name}\` (stdio, started with \`npx -y ${config.name}\`). In Claude Code:`,
    '',
    '```bash',
    claudeAddCommand(config),
    '```',
    '',
    ...(paid
      ? [
          'With a license key for the paid tools:',
          '',
          '```bash',
          claudeAddCommand(config, { license: true }),
          '```',
          '',
        ]
      : []),
    NEW_SESSION_NOTE,
    '',
    '## Tools',
    '',
  ]
  for (const t of tools) {
    body.push(`### ${t.name} (${t.tier})`, '', `Use it to: ${t.description}`, '')
    const paidNotice = paidNoticeFor(config.billing, t.tier)
    if (paidNotice) body.push(paidNotice, '')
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
  if (paid) {
    const notice = testPaymentsNotice(config.billing, tools)
    body.push(
      '## Paid tools',
      '',
      ...(price ? [`Price: ${price}`, ''] : []),
      `Paid tools need a license key in \`${LICENSE_ENV_VAR}\`. Without a valid key they return`,
      ...(config.billing?.provider === 'custom'
        ? [
            '`status: "PAYMENT_REQUIRED"` with `unlock.payment_options` and `unlock.instructions_for_agent`: show every',
            'option (label, price and link) to the user, let them choose and follow the instructions. Never invent a',
            'license key.',
          ]
        : [
            '`status: "PAYMENT_REQUIRED"` with `unlock.price`, `unlock.checkout_url` and `unlock.instructions_for_agent`:',
            'show the price and the link to the user and follow the instructions. Never invent a license key.',
          ]),
      '',
      'Calling a paid tool without a license is free and safe, so you do not need to ask the user first: it only',
      'returns `PAYMENT_REQUIRED`. The tool never charges anything by itself; only the user can buy, on the checkout',
      'page.',
      '',
      ...(notice ? [notice, ''] : []),
    )
  }
  return [...front, ...body].join('\n')
}
