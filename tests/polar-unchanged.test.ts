// Con Polar, lo que leen el agente y el comprador no cambia sin querer (docs/contrato-cobro.md §7). Las «fotos» de
// tests/fixtures/polar-unchanged/ se sacaron con el código del commit 76c0a39, antes del cobro propio (paso 4.2b), y se
// repitieron a propósito en el 4.2c por la instalación por cliente y los estados. Si este test falla, ha cambiado un texto de Polar: si es a propósito, `npx vitest run -u` hace otra foto.
import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { describe, expect, it } from 'vitest'
import * as z from 'zod'
import { parseConfig } from '../src/core/config.js'
import { defineTool } from '../src/core/define-tool.js'
import { githubMcpRequest } from '../src/generate/altas.js'
import { describeTools } from '../src/generate/describe.js'
import { llmsFullTxt } from '../src/generate/llms-full.js'
import { llmsTxt } from '../src/generate/llms-txt.js'
import { createMcpServer, serverBilling } from '../src/generate/mcp-server.js'
import { readmeMd } from '../src/generate/readme.js'
import { skillMd } from '../src/generate/skill-md.js'

const tools = [
  defineTool({
    name: 'quick_scan',
    tier: 'free',
    description: 'Lista los dominios externos.',
    problems: ['¿Mi web filtra la IP de sus visitantes?'],
    input: z.object({ url: z.url().meta({ examples: ['https://www.example.eu'] }) }),
    handler: () => ({}),
    annotations: { readOnlyHint: true, openWorldHint: true },
  }),
  defineTool({
    name: 'full_report',
    tier: 'paid',
    description: 'Informe completo.',
    problems: ['¿Cómo corrijo cada recurso externo?'],
    input: z.object({ url: z.url().describe('Página a revisar.') }),
    handler: () => ({}),
    preview: () => 'Detectados 4 recursos externos.',
  }),
]

const configFor = (sandbox: boolean) =>
  parseConfig({
    name: '@cognesian/informe-web',
    version: '1.2.3',
    description: 'Informe de recursos externos.',
    mcpName: 'io.github.cognesian/informe-web',
    license: 'MIT',
    repository: 'https://github.com/cognesian/informe-web',
    billing: {
      provider: 'polar',
      organizationId: '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c',
      checkoutUrl: 'https://example.com/checkout/informe',
      sandbox,
      price: { amount: 9.5, currency: 'USD', type: 'one_time' },
    },
  })

/** Lo que ve el agente: la lista de herramientas y la respuesta de la de pago, sin licencia. */
async function seenByAgent(config: ReturnType<typeof configFor>): Promise<string> {
  const server = createMcpServer(
    tools,
    { name: config.name, version: config.version, rulesetVersion: '1' },
    { billing: serverBilling(config.billing!), now: () => new Date('2026-12-17T10:00:00Z') },
  )
  const [ct, st] = InMemoryTransport.createLinkedPair()
  await server.connect(st)
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(ct)
  const listed = (await client.listTools()).tools.map((t) => `${t.name}:\n${t.description}`)
  const paid = await client.callTool({ name: 'full_report', arguments: { url: 'https://example.com' } })
  await client.close()
  return [...listed, JSON.stringify(paid.structuredContent, null, 2)].join('\n\n')
}

describe('Polar, idéntico a antes del cobro propio', () => {
  it.each([
    ['production', false],
    ['sandbox', true],
  ])('%s', async (name, sandbox) => {
    const config = configFor(sandbox)
    const info = describeTools(tools)
    const photo = Object.entries({
      'README.md': readmeMd(config, info),
      'SKILL.md': skillMd(config, info),
      'llms.txt': llmsTxt(config, info),
      'llms-full.txt': llmsFullTxt(config, info),
      'github-mcp-registry': githubMcpRequest(config),
      'servidor MCP': await seenByAgent(config),
    })
      .map(([file, text]) => `========== ${file} ==========\n${text}\n`)
      .join('\n')
    await expect(photo).toMatchFileSnapshot(`fixtures/polar-unchanged/${name}.txt`)
  })
})
