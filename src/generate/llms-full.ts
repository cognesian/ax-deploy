// `llms-full.txt`: toda la documentación para agentes en un solo archivo (§12.5).
//
// No forma parte de la propuesta oficial de llms.txt (https://llmstxt.org, v2.1, noviembre de 2026, que dejó fuera
// la expansión de contexto). Es una convención de facto; la documentada es la de Mintlify
// (https://mintlify.com/docs/ai/llmstxt): un archivo con toda la documentación en Markdown y, si se escribe a mano,
// un H1 con el nombre. Ver docs/decisiones.md, paso 3.6.
import { unlockFor } from '../billing/responses.js'
import type { ToolAnnotations } from '../core/types.js'
import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import { describeParams, paidNoticeFor, priceSentenceFor, testPaymentsNotice, type ToolInfo } from './describe.js'
import { installLines, stateLines } from './install.js'
import { problemIndex, problemLine, tierLabel } from './intent.js'
import { serverBilling } from './mcp-server.js'

/** Explica las anotaciones MCP en palabras (son pistas declaradas por el autor, no garantías). */
export function annotationNotes(a: ToolAnnotations | undefined): string[] {
  if (!a) return []
  const out: string[] = []
  if (a.readOnlyHint === true) out.push('Read-only: it does not modify anything.')
  if (a.readOnlyHint === false) {
    out.push('It may modify its environment.')
    if (a.destructiveHint === true) out.push('It may delete or overwrite data.')
    if (a.destructiveHint === false) out.push('It does not delete or overwrite data.')
    if (a.idempotentHint === true) out.push('Calling it again with the same input has no additional effect.')
  }
  if (a.openWorldHint === true) out.push('It contacts external systems (for example, the web).')
  if (a.openWorldHint === false) out.push('It does not contact external systems.')
  return out
}

const RECEIPT_EXAMPLE = {
  tool: '<tool name>',
  input_hash: '<SHA-256 of the input as canonical JSON (RFC 8785), 64 hex characters>',
  ruleset_version: '<ruleset version>',
  timestamp_utc: '<ISO 8601 UTC time>',
  package_version: '<package version>',
}

/** Genera `llms-full.txt`: el README completo pensado para agentes, con el esquema JSON y las respuestas exactas. */
export function llmsFullTxt(config: AxConfig, tools: readonly ToolInfo[]): string {
  const notice = testPaymentsNotice(config.billing, tools)
  const price = priceSentenceFor(config.billing)
  const { billing } = config
  const paidTools = tools.filter((t) => t.tier === 'paid')
  const receipt = { ...RECEIPT_EXAMPLE, ruleset_version: config.rulesetVersion, package_version: config.version }
  const lines: string[] = [
    `# ${config.title ?? config.name}`,
    '',
    `> ${config.description}`,
    '',
    ...(notice ? [notice, ''] : []),
    'All the documentation of this MCP server in one file, for AI agents. Short index: `llms.txt`.',
    '',
    '## Overview',
    '',
    `- npm package: \`${config.name}\` (version ${config.version}), run with \`npx -y ${config.name}\``,
    `- Official MCP Registry: \`${config.mcpName}\``,
    '- Transport: stdio (local MCP server; it runs on the user\'s computer)',
    ...(config.repository ? [`- Repository: ${config.repository}`] : []),
    ...(config.license ? [`- License: ${config.license}`] : []),
    `- Tools: ${tools.map((t) => `\`${t.name}\` (${tierLabel(config, t)})`).join(', ')}`,
    '',
    '## Problems it solves',
    '',
    ...problemIndex(tools).map((e) => problemLine(config, e)),
    '',
    '## Install',
    '',
    ...installLines(config, tools, '###'),
    '## Tools',
    '',
  ]
  for (const t of tools) {
    lines.push(`### ${t.name} (${tierLabel(config, t)})`, '', t.description, '')
    if (t.problems.length) lines.push('Use it when the user asks:', '', ...t.problems.map((p) => `- "${p}"`), '')
    const paid = paidNoticeFor(config.billing, t.tier)
    if (paid) lines.push(paid, '')
    const notes = annotationNotes(t.annotations)
    if (notes.length) lines.push(`Behavior (hints declared by the author): ${notes.join(' ')}`, '')
    const params = describeParams(t.inputSchema)
    if (params.length) lines.push('Input:', '', ...params, '')
    lines.push(
      'Input JSON Schema:',
      '',
      '```json',
      JSON.stringify(t.inputSchema, null, 2),
      '```',
      '',
      'Example input:',
      '',
      '```json',
      JSON.stringify(t.example),
      '```',
      '',
    )
  }
  lines.push(
    '## Responses',
    '',
    'Each call returns `structuredContent` and the same JSON as text, for clients that only read text.',
    '',
    'Success:',
    '',
    '```json',
    JSON.stringify({ result: '<what the tool returns>', audit_receipt: receipt }, null, 2),
    '```',
    '',
    'Error (`isError: true`): the tool could not finish its work.',
    '',
    '```json',
    JSON.stringify({ status: 'ERROR', message: '<what went wrong>', audit_receipt: receipt }, null, 2),
    '```',
    '',
    '`audit_receipt` lets the user prove what was checked: same input, same `input_hash`.',
    '',
  )
  if (paidTools.length && billing) {
    const first = paidTools[0]!
    const example = {
      status: 'PAYMENT_REQUIRED',
      preview: '<short free summary>',
      // La misma pieza que usa el servidor: el ejemplo copia la respuesta real.
      unlock: unlockFor({ ...serverBilling(billing), tool: first }),
      audit_receipt: { ...receipt, tool: first.name },
    }
    lines.push(
      '## Paid tools',
      '',
      ...(price ? [`Price: ${price}`, ''] : []),
      `Paid tools: ${paidTools.map((t) => `\`${t.name}\``).join(', ')}. They need a license key in the`,
      `\`${LICENSE_ENV_VAR}\` environment variable of the MCP server.`,
      '',
      'Calling a paid tool without a license is free and safe, so you do not need to ask the user first: it is not',
      'an error (`isError` is not set) and it only returns this, with a short free `preview`:',
      '',
      '```json',
      JSON.stringify(example, null, 2),
      '```',
      '',
      ...(billing.provider === 'custom'
        ? [
            'Show every option in `unlock.payment_options` (label, price and link) to the user, let them choose and',
            'follow `unlock.instructions_for_agent`. The tool never charges anything by itself; only the user can buy,',
            "on the seller's checkout page. Never invent a license key.",
          ]
        : [
            'Show the price and `unlock.checkout_url` to the user and follow `unlock.instructions_for_agent`. The tool',
            'never charges anything by itself; only the user can buy, on the checkout page. Never invent a license key.',
          ]),
      'After buying, the user sets the key and restarts the MCP server (see Install).',
      '',
      ...(billing.provider === 'custom'
        ? ["The license is checked with the seller's license service: this package needs no secret token."]
        : [
            'The license is checked with Polar\'s public license validation endpoint: no secret token is stored in this',
            'package.',
          ]),
      '',
    )
  }
  lines.push(...stateLines(config, tools, 'Install'))
  lines.push(`Built with AX-Deploy (https://www.npmjs.com/package/ax-deploy).`, '')
  return lines.join('\n')
}
