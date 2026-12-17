// Instalación por cliente, prompt para el agente y estados (paso 4.2c), con Polar y con cobro propio. Los comandos y
// bloques esperados están escritos a mano, copiados de la documentación oficial (docs/decisiones.md, paso 4.2c).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as z from 'zod'
import { unavailableMessage, unlockFor } from '../src/billing/responses.js'
import { parseConfig, type AxConfig } from '../src/core/config.js'
import { defineTool } from '../src/core/define-tool.js'
import { describeTools } from '../src/generate/describe.js'
import { LOCAL_CLIENTS, REMOTE_ONLY_CLIENTS, agentPrompt, stateLines } from '../src/generate/install.js'
import { llmsFullTxt } from '../src/generate/llms-full.js'
import { serverBilling } from '../src/generate/mcp-server.js'
import { readmeMd } from '../src/generate/readme.js'
import { skillMd } from '../src/generate/skill-md.js'

const price = { amount: 9, currency: 'USD', type: 'one_time' as const }
const POLAR = { provider: 'polar' as const, organizationId: '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c', checkoutUrl: 'https://example.com/buy', price }
const CUSTOM = {
  provider: 'custom' as const,
  productId: 'informe-web',
  validateUrl: 'https://pagos.example.com/validar',
  paymentOptions: [{ label: 'Tarjeta', checkoutUrl: 'https://pagos.example.com/comprar', price }],
}
const BASE = {
  name: '@cognesian/informe-web',
  version: '1.0.0',
  description: 'Recursos externos.',
  mcpName: 'io.github.cognesian/informe-web',
  repository: 'https://github.com/cognesian/informe-web',
}
const tool = (name: string, tier: 'free' | 'paid') =>
  defineTool({ name, tier, description: 'Hace algo.', input: z.object({}), handler: () => 1 })
const PAID = describeTools([tool('quick_scan', 'free'), tool('full_report', 'paid')])
const FREE = describeTools([tool('quick_scan', 'free')])

const KEY = '<your-license-key>'
const npx = { command: 'npx', args: ['-y', '@cognesian/informe-web'] }
const env = { env: { AX_LICENSE_KEY: KEY } }
/** Cliente → sin licencia, con licencia y dónde va. */
const EXPECTED: Record<string, [string | object, string | object, string?]> = {
  'Claude Code': [
    'claude mcp add --transport stdio informe-web -- npx -y @cognesian/informe-web',
    `claude mcp add --env AX_LICENSE_KEY=${KEY} --transport stdio informe-web -- npx -y @cognesian/informe-web`,
  ],
  'Claude Desktop': [npx, { ...npx, ...env }, '~/Library/Application Support/Claude/'],
  Codex: [
    'codex mcp add informe-web -- npx -y @cognesian/informe-web',
    `codex mcp add informe-web --env AX_LICENSE_KEY=${KEY} -- npx -y @cognesian/informe-web`,
  ],
  Cursor: [{ type: 'stdio', ...npx }, { type: 'stdio', ...npx, ...env }, '~/.cursor/mcp.json'],
  'VS Code (GitHub Copilot)': [
    { type: 'stdio', ...npx, tools: ['*'] },
    { type: 'stdio', ...npx, ...env, tools: ['*'] },
    '~/.copilot/mcp-config.json',
  ],
  'Devin Desktop (formerly Windsurf)': [npx, { ...npx, ...env }, '~/.config/devin/mcp_config.json'],
  'Gemini CLI': [npx, { ...npx, ...env }, '~/.gemini/settings.json'],
}

/** Texto de un apartado `### título`, hasta el siguiente título. */
function section(text: string, title: string): string {
  const from = text.indexOf(`\n### ${title}\n`)
  expect(from, title).toBeGreaterThan(-1)
  return text.slice(from + 1).split(/\n##+ /)[0]!
}
/** Bloques de código de un texto; los JSON, ya leídos. */
const codes = (text: string) =>
  [...text.matchAll(/```(bash|json)\n([\s\S]*?)\n```/g)].map((m) => (m[1] === 'json' ? JSON.parse(m[2]!) : m[2]!))
const inFile = (v: string | object) => (typeof v === 'string' ? v : { mcpServers: { 'informe-web': v } })
const flat = (text: string) => text.replace(/\s+/g, ' ')

describe.each([
  ['Polar', parseConfig({ ...BASE, billing: POLAR })],
  ['cobro propio', parseConfig({ ...BASE, billing: CUSTOM })],
])('con %s', (_name, config: AxConfig) => {
  const full = { 'README.md': readmeMd(config, PAID), 'llms-full.txt': llmsFullTxt(config, PAID) }
  const skill = skillMd(config, PAID)

  it.each(Object.entries(EXPECTED))('%s: su comando o su bloque exacto, con y sin licencia', (client, [plain, licensed, file]) => {
    for (const [name, text] of Object.entries(full)) {
      const s = section(text, client)
      expect(codes(s), name).toContainEqual(inFile(plain))
      expect(codes(s), name).toContainEqual(inFile(licensed))
      if (file) expect(s, name).toContain(file)
    }
  })

  it('SKILL.md nombra cada cliente, remite a las instrucciones completas y no lleva bloques de instalación', () => {
    const setup = flat(skill.slice(skill.indexOf('\n## Setup\n'), skill.indexOf('\n## What to do in each state\n')))
    expect(setup).toContain('Clients: Claude Code (tested); Claude Desktop,')
    for (const c of [...LOCAL_CLIENTS, ...REMOTE_ONLY_CLIENTS]) expect(setup).toContain(c.name)
    expect(setup).toContain('"Install" section of the package README (`npm view @cognesian/informe-web readme`) and of `llms-full.txt`')
    expect(skill).not.toMatch(/mcpServers|mcp add|```bash/)
  })

  it('SKILL.md se queda por debajo de 4.500 caracteres: el agente lo lee en cada uso', () => {
    expect(skill.length).toBeLessThan(4500)
    expect(skillMd({ ...config, billing: { ...config.billing!, sandbox: true } }, PAID).length).toBeLessThan(4500)
  })

  it('el prompt sale entero en README y llms-full.txt', () => {
    for (const text of Object.values(full)) expect(text).toContain('```text\n' + agentPrompt(config, PAID) + '\n```')
  })

  it('SKILL.md y llms-full.txt dicen qué hacer en cada estado', () => {
    for (const [text, where] of [[skill, 'Setup'], [full['llms-full.txt'], 'Install']] as const) {
      expect(text).toContain(stateLines(config, PAID, where).join('\n'))
      expect(text).toContain(`\n## ${where}\n`)
    }
    const s = flat(stateLines(config, PAID, 'Setup').join('\n'))
    for (const state of ['Not installed', 'This client does not accept local servers', 'Installed, without a license', 'License not valid', 'The license could not be checked']) {
      expect(s).toContain(`**${state}`)
    }
    expect(s).toContain('Do not guess causes')
    expect(s).toContain('It does not mean that the license is not valid')
    expect(s).toContain(config.billing!.provider === 'custom' ? 'unlock.payment_options' : 'unlock.checkout_url')
  })

  it('las frases que distinguen los estados son las que devuelve el servidor', () => {
    const s = flat(stateLines(config, PAID, 'Setup').join('\n'))
    const invalid = /starts with "(The license key [^"]+)"/.exec(s)![1]!
    const down = /`message` starts with "([^"]+)"/.exec(s)![1]!
    const args = { ...serverBilling(config.billing!), tool: PAID[1]! }
    expect(unlockFor({ ...args, invalidLicense: true }).instructions_for_agent.startsWith(invalid)).toBe(true)
    expect(unlockFor(args).instructions_for_agent.startsWith(invalid)).toBe(false)
    expect(unavailableMessage(args.adapter.id).startsWith(down)).toBe(true)
  })
})

describe('notas honestas', () => {
  const config = parseConfig({ ...BASE, billing: POLAR })
  const texts = [readmeMd(config, PAID), llmsFullTxt(config, PAID)]

  it('la lista de clientes es la esperada y solo Claude Code está probado', () => {
    expect(LOCAL_CLIENTS.map((c) => c.name)).toEqual(Object.keys(EXPECTED))
    expect(LOCAL_CLIENTS.filter((c) => c.tested).map((c) => c.name)).toEqual(['Claude Code'])
    for (const text of texts) {
      for (const c of LOCAL_CLIENTS) {
        const s = section(text, c.name)
        expect(s).toContain(c.docs)
        expect(s.includes('Tested: '), c.name).toBe(c.name === 'Claude Code')
        expect(s.includes('According to the [official documentation]') && s.includes('Not tested by AX-Deploy.'), c.name).toBe(c.name !== 'Claude Code')
      }
    }
  })

  it('ChatGPT en la web y la app de Gemini: aún no, y sin comando', () => {
    expect(REMOTE_ONLY_CLIENTS.map((c) => c.name)).toEqual(['ChatGPT on the web', 'Gemini app'])
    for (const text of texts) {
      const s = section(text, 'Clients that only accept remote servers')
      for (const c of REMOTE_ONLY_CLIENTS) expect(s).toContain(`- **${c.name}:** not available yet for local servers.`)
      expect(codes(s)).toEqual([])
    }
  })
})

describe('sin herramientas de pago', () => {
  const config = parseConfig(BASE)
  it('ningún texto habla de licencias ni de compras, salvo la protección del prompt', () => {
    for (const text of [readmeMd(config, FREE), skillMd(config, FREE), llmsFullTxt(config, FREE)]) {
      expect(text).not.toMatch(/AX_LICENSE_KEY|PAYMENT_REQUIRED|your-license-key/)
      for (const c of LOCAL_CLIENTS) expect(text).toContain(c.name)
    }
    expect(stateLines(config, FREE, 'Setup').join('\n')).toContain('`status: "ERROR"`')
    expect(flat(agentPrompt(config, FREE))).toContain('Never ask me for passwords, API keys, license keys or card details')
  })
})

describe('protecciones del prompt', () => {
  it('el del paquete: comprueba el nombre, pide permiso, no pide claves, no compra ni prueba, y responde en tu idioma', () => {
    const p = flat(agentPrompt(parseConfig({ ...BASE, billing: CUSTOM }), PAID))
    for (const text of [
      '1. Check the package before installing it. Run `npm view @cognesian/informe-web name mcpName repository.url`',
      '- name: @cognesian/informe-web - mcpName: io.github.cognesian/informe-web - repository: https://github.com/cognesian/informe-web',
      'If anything is different, or you cannot check it, stop and tell me. Never install a package with a similar name.',
      'wait for my OK',
      'Keep the MCP servers I already have',
      'Never ask me for passwords, API keys, license keys or card details in this chat.',
      'the AX_LICENSE_KEY environment variable goes and I will fill it in myself',
      'Do not buy anything, and do not run its tools just to try them',
      'Answer me in my language',
    ]) {
      expect(p).toContain(text)
    }
    const { repository: _r, ...noRepo } = BASE
    expect(agentPrompt(parseConfig(noRepo), FREE)).not.toContain('- repository:')
  })

  it.each([
    ['README.md', '## Use it with your AI agent', [
      '`npm view ax-deploy name repository.url`', 'Never install a package with a similar name', 'Wait for my OK',
      'Never ask me for passwords, tokens, license keys or card details', 'do not run it without my OK',
      'Do not publish, submit or buy anything', 'Answer me in my language',
    ]],
    ['README.es.md', '## Úsalo con tu agente de IA', [
      '`npm view ax-deploy name repository.url`', 'Nunca instales un paquete con un nombre parecido', 'Espera mi visto bueno',
      'Nunca me pidas contraseñas, tokens, licencias ni datos de tarjeta', 'no lo ejecutes sin mi visto bueno',
      'No publiques, envíes ni compres nada', 'Contéstame en mi idioma',
    ]],
  ])('el de AX-Deploy, en %s, y un cliente por fila', (file, title, guards) => {
    const readme = readFileSync(join(import.meta.dirname, '..', file), 'utf8')
    const s = readme.slice(readme.indexOf(`\n${title}\n`) + 1).split(/\n## /)[0]!
    expect(s.startsWith(title)).toBe(true)
    const prompt = flat(/```text\n([\s\S]*?)\n```/.exec(s)![1]!)
    for (const g of guards) expect(prompt).toContain(g)
    for (const c of ['Claude Code', 'Claude Desktop', 'Codex', 'Cursor', 'VS Code', 'Devin Desktop', 'ChatGPT', 'Gemini']) {
      expect(s).toMatch(new RegExp(`^\\| ${c}`, 'm'))
    }
  })
})
