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

/** Genera el `README.md` del paquete: qué hace, cómo instalarlo y cada herramienta con su input y un ejemplo. */
export function readmeMd(config: AxConfig, tools: readonly ToolInfo[]): string {
  const bin = binName(config.name)
  const notice = testPaymentsNotice(config.billing, tools)
  const price = priceSentenceFor(config.billing)
  const short = shortPriceFor(config.billing)
  const tierCell = (t: ToolInfo) => (t.tier === 'paid' && short ? `paid (${short})` : t.tier)
  const lines: string[] = [
    `# ${config.title ?? config.name}`,
    '',
    config.description,
    '',
    ...(notice ? [`> **${notice}**`, ''] : []),
    `MCP server (stdio) published on npm as \`${config.name}\` and in the Official MCP Registry as \`${config.mcpName}\`.`,
    '',
    '## Install',
    '',
    'Claude Code:',
    '',
    '```bash',
    `claude mcp add --transport stdio ${bin} -- npx -y ${config.name}`,
    '```',
    '',
    NEW_SESSION_NOTE,
    '',
    'Other MCP clients (`mcpServers` JSON):',
    '',
    '```json',
    JSON.stringify({ mcpServers: { [bin]: { command: 'npx', args: ['-y', config.name] } } }, null, 2),
    '```',
    '',
    '## Tools',
    '',
    '| Tool | Tier | What it does |',
    '|---|---|---|',
    ...tools.map((t) => `| \`${t.name}\` | ${tierCell(t)} | ${t.description.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`),
    '',
  ]
  for (const t of tools) {
    lines.push(`### ${t.name}`, '')
    const paid = paidNoticeFor(config.billing, t.tier)
    if (paid) lines.push(paid, '')
    const params = describeParams(t.inputSchema)
    if (params.length) lines.push(...params, '')
    lines.push('```json', JSON.stringify(t.example), '```', '')
  }
  if (tools.some((t) => t.tier === 'paid')) {
    lines.push(
      '## Paid tools',
      '',
      ...(price ? [`Price: ${price}`, ''] : []),
      ...(config.billing ? [`Buy a license: ${config.billing.checkoutUrl}`, ''] : []),
      `Set your license key in the \`${LICENSE_ENV_VAR}\` environment variable of the MCP server and restart it.`,
      'Without a valid key, paid tools return `status: "PAYMENT_REQUIRED"` with the price and the checkout link.',
      'Calling a paid tool without a license is free and safe: the tool never charges anything by itself; only you',
      'can buy, on the checkout page.',
      '',
      'The license is checked with Polar\'s public license validation endpoint: no secret token is stored in',
      'this package.',
      ''
    )
  }
  lines.push(
    '## Audit receipt',
    '',
    'Every response includes `audit_receipt`: `input_hash` (SHA-256 of the input as canonical JSON, RFC 8785),',
    '`ruleset_version`, `timestamp_utc`, `tool` and `package_version`.',
    '',
  )
  if (config.license) lines.push('## License', '', config.license, '')
  lines.push(
    'Third-party licenses of the bundled libraries: [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).',
    '',
    'Built with [AX-Deploy](https://www.npmjs.com/package/ax-deploy).',
    '',
  )
  return lines.join('\n')
}
