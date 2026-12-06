import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import { describeParams, paidNoticeFor, priceSentenceFor, testPaymentsNotice, type ToolInfo } from './describe.js'

/**
 * Genera `llms.txt` (formato de https://llmstxt.org): H1 con el nombre, cita con el resumen y bloques con H3.
 * Corto y sin marketing: qué hace cada herramienta, su input y un ejemplo (§6).
 */
export function llmsTxt(config: AxConfig, tools: readonly ToolInfo[]): string {
  const lines: string[] = [
    `# ${config.title ?? config.name}`,
    '',
    `> ${config.description}`,
    '',
    `MCP server over stdio. Start it with \`npx -y ${config.name}\`. Every response includes an \`audit_receipt\`` +
      ' (SHA-256 of the canonical input, ruleset version, UTC timestamp, tool and package version).',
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
    lines.push(
      '### Paid tools',
      '',
      ...(price ? [`Price: ${price}`, ''] : []),
      `Paid tools need a license key in the \`${LICENSE_ENV_VAR}\` environment variable of the MCP server.`,
      'Without a valid key they return `status: "PAYMENT_REQUIRED"` with a short free `preview`, `unlock.price` and',
      '`unlock.checkout_url`: show that link to the user. Calling a paid tool without a license is free and safe:',
      'the tool never charges anything by itself.',
      ...(config.billing ? ['', `Buy a license: ${config.billing.checkoutUrl}`] : []),
      ...(notice ? ['', notice] : []),
      '',
    )
  }
  return lines.join('\n')
}
