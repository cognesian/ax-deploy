import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import { buyLines, describeParams, paidNoticeFor, priceSentenceFor, testPaymentsNotice, type ToolInfo } from './describe.js'
import { installLines } from './install.js'
import { problemIndex, problemLine, tierLabel } from './intent.js'

/**
 * Genera el `README.md` del paquete, ordenado por el problema que resuelve el usuario (§12.5): qué problemas
 * resuelve y con qué herramienta, cómo instalarlo (ejemplos reales de npx) y después cada herramienta con su input.
 */
export function readmeMd(config: AxConfig, tools: readonly ToolInfo[]): string {
  const notice = testPaymentsNotice(config.billing, tools)
  const price = priceSentenceFor(config.billing)
  const ownBilling = config.billing?.provider === 'custom'
  const buy = buyLines(config.billing)
  const lines: string[] = [
    `# ${config.title ?? config.name}`,
    '',
    config.description,
    '',
    ...(notice ? [`> **${notice}**`, ''] : []),
    `MCP server (stdio) published on npm as \`${config.name}\` and in the Official MCP Registry as \`${config.mcpName}\`.`,
    '',
    '## What it solves',
    '',
    'Ask your AI agent in your own words; it picks the right tool:',
    '',
    ...problemIndex(tools).map((e) => problemLine(config, e)),
    '',
    '## Install',
    '',
    ...installLines(config, tools, '###'),
    '## Tools',
    '',
    '| Tool | Tier | What it does |',
    '|---|---|---|',
    ...tools.map(
      (t) => `| \`${t.name}\` | ${tierLabel(config, t)} | ${t.description.replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`,
    ),
    '',
  ]
  for (const t of tools) {
    lines.push(`### ${t.name}`, '')
    const paid = paidNoticeFor(config.billing, t.tier)
    if (paid) lines.push(paid, '')
    const params = describeParams(t.inputSchema)
    if (params.length) lines.push(...params, '')
    lines.push('Example input:', '', '```json', JSON.stringify(t.example), '```', '')
  }
  if (tools.some((t) => t.tier === 'paid')) {
    lines.push(
      '## Paid tools',
      '',
      ...(price ? [`Price: ${price}`, ''] : []),
      ...(buy.length ? [...buy, ''] : []),
      `Set your license key in the \`${LICENSE_ENV_VAR}\` environment variable of the MCP server and restart it.`,
      ownBilling
        ? 'Without a valid key, paid tools return `status: "PAYMENT_REQUIRED"` with these payment options.'
        : 'Without a valid key, paid tools return `status: "PAYMENT_REQUIRED"` with the price and the checkout link.',
      'Calling a paid tool without a license is free and safe: the tool never charges anything by itself; only you',
      'can buy, on the checkout page.',
      '',
      ...(ownBilling
        ? ["The license is checked with the seller's license service: this package needs no secret token."]
        : [
            'The license is checked with Polar\'s public license validation endpoint: no secret token is stored in',
            'this package.',
          ]),
      '',
    )
  }
  lines.push(
    '## Audit receipt',
    '',
    'Every response includes `audit_receipt`: `input_hash` (SHA-256 of the input as canonical JSON, RFC 8785),',
    '`ruleset_version`, `timestamp_utc`, `tool` and `package_version`.',
    '',
    '## For AI agents',
    '',
    '`llms.txt` (short index by problem) and `llms-full.txt` (all the documentation in one file, with the JSON',
    'input schema of every tool and the response formats) are included in the package.',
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
