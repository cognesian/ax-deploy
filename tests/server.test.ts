// Arranca el server.js generado como lo haría un cliente MCP (proceso hijo por stdio) y lo prueba con clientes de
// distintas épocas del protocolo: SDK v2 en modo moderno (2026-07-28), SDK v2 con el saludo 2025, SDK v1 (el que
// usan muchos clientes actuales) y mensajes JSON-RPC a mano con cada revisión anterior del protocolo.
import { spawn } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Client as ClientV2 } from '@modelcontextprotocol/client'
import { StdioClientTransport as StdioV2 } from '@modelcontextprotocol/client/stdio'
import { Client as ClientV1 } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport as StdioV1 } from '@modelcontextprotocol/sdk/client/stdio.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { build } from '../src/cli/build.js'
import { hashInput } from '../src/core/receipt.js'
import { AuditReceiptSchema } from '../src/core/types.js'

let serverJs = ''

beforeAll(async () => {
  const out = join(await mkdtemp(join(tmpdir(), 'ax-server-')), 'ax-dist')
  const r = await build({ cwd: join(import.meta.dirname, 'fixtures', 'demo'), outDir: out })
  serverJs = join(r.outDir, 'server.js')
}, 60_000)

type ToolResult = { isError?: boolean; content?: unknown; structuredContent?: unknown }

/** Interfaz mínima común a los clientes v1 y v2. */
interface AnyClient {
  listTools(): Promise<{
    tools: { name: string; description?: string | undefined; inputSchema: unknown; annotations?: unknown }[]
  }>
  callTool(p: { name: string; arguments: Record<string, unknown> }): Promise<unknown>
  close(): Promise<void>
}

/** Comprobaciones que debe pasar cualquier cliente, sea de la época que sea. */
async function exercise(client: AnyClient): Promise<void> {
  const { tools } = await client.listTools()
  expect(tools.map((t) => t.name)).toEqual(['quick_scan', 'full_report', 'always_fails'])
  expect(tools[0]?.inputSchema).toMatchObject({ type: 'object', properties: { url: { type: 'string' } } })
  // Anotaciones MCP declaradas por el constructor; sin declarar, no se inventan.
  expect(tools[0]?.annotations).toEqual({ readOnlyHint: true, openWorldHint: false })
  expect(tools[1]?.annotations).toBeUndefined()
  // La descripción lleva los problemas que resuelve (texto plano, uno por línea) y la de pago, el precio y que
  // llamarla sin licencia no cobra nada.
  expect(tools[0]?.description).toBe(
    'Devuelve el dominio de una URL.\n\nProblems it solves:\n- ¿De qué dominio es esta URL?\n- Which domain does this link point to?',
  )
  expect(tools[1]?.description).toMatch(/^Informe completo\.\n\nPaid tool: 4\.50 EUR, one-time payment, through Polar/)
  expect(tools[1]?.description).toContain('Calling it without a license is free and safe')

  const call = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as ToolResult

  // Herramienta gratis: resultado + recibo válido y reproducible.
  const ok = await call('quick_scan', { url: 'https://www.example.eu/x' })
  expect(ok.isError).toBeFalsy()
  const sc = ok.structuredContent as { result: unknown; audit_receipt: unknown }
  expect(sc.result).toEqual({ domain: 'www.example.eu' })
  const receipt = AuditReceiptSchema.parse(sc.audit_receipt)
  expect(receipt).toMatchObject({
    tool: 'quick_scan',
    input_hash: hashInput({ url: 'https://www.example.eu/x' }),
    ruleset_version: '2026.12',
    package_version: '1.2.3',
  })
  // El mismo contenido también va como texto JSON, para clientes que no leen structuredContent.
  expect(JSON.parse((ok.content as { text: string }[])[0]!.text)).toEqual(sc)

  // Herramienta de pago sin licencia: PAYMENT_REQUIRED con vista previa y enlace, sin filtrar el resultado.
  // (Sin AX_LICENSE_KEY no se llama a Polar: este test no usa la red.)
  const paid = await call('full_report', { url: 'https://www.example.eu' })
  expect(paid.isError).toBeFalsy() // resultado normal, no un error (v0.2)
  expect(paid.structuredContent).toMatchObject({
    status: 'PAYMENT_REQUIRED',
    preview: 'Vista previa gratuita de www.example.eu.',
    unlock: {
      provider: 'polar',
      checkout_url: 'https://example.com/checkout/ax-demo',
      price: { amount: 4.5, currency: 'EUR', type: 'one_time' },
      instructions_for_agent: expect.stringContaining('AX_LICENSE_KEY'),
    },
    audit_receipt: { tool: 'full_report', input_hash: hashInput({ url: 'https://www.example.eu' }) },
  })
  expect(JSON.stringify(paid)).not.toContain('nunca debería verse')

  // Error del handler: resultado de error legible, con recibo.
  const fail = await call('always_fails', {})
  expect(fail.isError).toBe(true)
  expect(fail.structuredContent).toMatchObject({ status: 'ERROR', message: 'fallo controlado' })

  // Input no válido: lo rechaza el SDK antes de llamar al handler.
  const bad = await call('quick_scan', { url: 'no es una url' })
  expect(bad.isError).toBe(true)
}

describe('server.js generado', () => {
  const clients: AnyClient[] = []
  afterAll(async () => {
    await Promise.all(clients.map((c) => c.close().catch(() => {})))
  })

  it('funciona con un cliente moderno (SDK v2, protocolo 2026-07-28)', async () => {
    const client = new ClientV2({ name: 'test-modern', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } })
    clients.push(client)
    await client.connect(new StdioV2({ command: process.execPath, args: [serverJs] }))
    expect(client.getProtocolEra()).toBe('modern')
    await exercise(client)
  }, 30_000)

  it('funciona con el SDK v2 usando el saludo clásico (initialize, protocolo 2025)', async () => {
    const client = new ClientV2({ name: 'test-v2-legacy', version: '1.0.0' })
    clients.push(client)
    await client.connect(new StdioV2({ command: process.execPath, args: [serverJs] }))
    expect(client.getProtocolEra()).toBe('legacy')
    await exercise(client)
  }, 30_000)

  it('funciona con un cliente del SDK v1 (protocolo hasta 2025-11-25)', async () => {
    const client = new ClientV1({ name: 'test-v1', version: '1.0.0' })
    clients.push(client as unknown as AnyClient)
    await client.connect(new StdioV1({ command: process.execPath, args: [serverJs] }))
    expect(client.getServerVersion()).toMatchObject({ name: 'ax-demo-server', version: '1.2.3' })
    await exercise(client as unknown as AnyClient)
  }, 30_000)
})

/** Cliente JSON-RPC mínimo, escrito a mano: no depende de ningún SDK. */
async function rawSession(protocolVersion: string) {
  const { AX_LICENSE_KEY: _omit, ...env } = process.env
  const child = spawn(process.execPath, [serverJs], { stdio: ['pipe', 'pipe', 'ignore'], env })
  const pending = new Map<number, (msg: Record<string, unknown>) => void>()
  createInterface({ input: child.stdout }).on('line', (line) => {
    const msg = JSON.parse(line) as { id?: number }
    if (typeof msg.id === 'number') pending.get(msg.id)?.(msg as Record<string, unknown>)
  })
  let id = 0
  const send = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)
  const request = (method: string, params: object) =>
    new Promise<Record<string, unknown>>((res) => {
      const myId = ++id
      pending.set(myId, res)
      send({ id: myId, method, params })
    })
  const init = await request('initialize', {
    protocolVersion,
    capabilities: {},
    clientInfo: { name: 'raw-client', version: '0.0.1' },
  })
  send({ method: 'notifications/initialized' })
  return { init, request, close: () => child.kill() }
}

describe('server.js con clientes JSON-RPC a mano de cada revisión anterior del protocolo', () => {
  for (const version of ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']) {
    it(`acepta ${version}`, async () => {
      const s = await rawSession(version)
      try {
        expect(s.init.result).toMatchObject({ protocolVersion: version, serverInfo: { name: 'ax-demo-server' } })
        const list = (await s.request('tools/list', {})).result as { tools: { name: string }[] }
        expect(list.tools.map((t) => t.name)).toContain('quick_scan')
        const call = (await s.request('tools/call', { name: 'quick_scan', arguments: { url: 'https://a.eu' } }))
          .result as ToolResult
        expect(call.isError).toBeFalsy()
        expect(call.structuredContent).toMatchObject({ result: { domain: 'a.eu' } })
      } finally {
        s.close()
      }
    }, 30_000)
  }
})
