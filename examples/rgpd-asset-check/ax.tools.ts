// Herramientas de rgpd-asset-check, declaradas con defineTool() de AX-Deploy (regla RULE_ZERO_EXTERNAL_ASSET_PING:
// una web no debería hacer que el navegador del visitante contacte con terceros sin necesidad).
import { defineTool } from 'ax-deploy'
import * as z from 'zod'
import { fullReport, previewText, quickScanResult, scanUrl } from './src/analyze.js'

const input = z.object({
  url: z
    .url({ protocol: /^https?$/, error: 'Use a public http:// or https:// URL.' })
    .describe('Public web page to check, with http:// or https://.')
    .meta({ examples: ['https://example.com'] }),
})

export default [
  defineTool({
    name: 'quick_scan',
    tier: 'free',
    description:
      "Checks whether a web page leaks its visitors' IP address to third parties (GDPR / RGPD / DSGVO). Downloads " +
      'the HTML of the URL and the Google Tag Manager containers it loads (without running JavaScript) and lists ' +
      'the external domains the browser contacts: web fonts (e.g. Google Fonts), scripts, CDNs, analytics and ads ' +
      'configured in Tag Manager, embeds, images. Free. Use it when asked whether a website sends visitor data or ' +
      'IPs to third parties or loads external resources.',
    input,
    handler: async ({ url }) => quickScanResult(await scanUrl(url)),
    // Solo lee una web pública: no cambia nada y habla con el exterior (anotaciones MCP, ver docs/decisiones.md).
    annotations: { readOnlyHint: true, openWorldHint: true },
  }),
  defineTool({
    name: 'full_report',
    tier: 'paid',
    description:
      'Paid GDPR / RGPD report for a web page: for every external domain that receives the visitor\'s IP, the ' +
      'provider behind it, the resource type, an indicative risk level (high / medium / low, or unclassified when ' +
      'unknown) and how to self-host or fix it. Use it after quick_scan when the user wants the full analysis or ' +
      'the remediation steps.',
    input,
    handler: async ({ url }) => fullReport(await scanUrl(url)),
    preview: async ({ url }) => previewText(await scanUrl(url)),
    annotations: { readOnlyHint: true, openWorldHint: true },
  }),
]
