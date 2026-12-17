// Instalación por cliente, «Prompt para tu agente» y qué hacer en cada estado (paso 4.2c). Una sola lista de clientes
// para README.md, SKILL.md y llms-full.txt. Cada formato sale de la documentación oficial del cliente, leída en la fecha
// de `DOCS_CHECKED_ON` (docs/decisiones.md, paso 4.2c). Determinista: misma configuración → mismo texto.
import { INVALID_LICENSE_START, UNAVAILABLE_START } from '../billing/responses.js'
import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import { NEW_SESSION_NOTE, binName, type ToolInfo } from './describe.js'
import { declaredProblems } from './intent.js'

/** Día en que se leyó la documentación oficial de todos los clientes. */
export const DOCS_CHECKED_ON = '2026-12-17'

const KEY_PLACEHOLDER = '<your-license-key>'

interface InstallOptions {
  /** Con la variable de entorno de la licencia, que rellena el usuario. */
  license?: boolean
}

export interface LocalClient {
  name: string
  /** Documentación oficial de la que sale el formato. */
  docs: string
  /** Solo `true` si se ha instalado de verdad un paquete hecho con AX-Deploy. Los demás dicen «sin probar». */
  tested?: true
  /** Cómo se instala: un comando, o el bloque que va en un archivo de configuración. */
  lang: 'bash' | 'json'
  code: (config: AxConfig, opts?: InstallOptions) => string
  /** Dónde va el bloque. Solo en los clientes que se configuran con un archivo. */
  file?: string
  /** Qué hacer o saber después de instalar. */
  after?: (bin: string) => string
}

/** Comando real de Claude Code: opciones antes del nombre y de `--`. */
export function claudeAddCommand(config: AxConfig, opts: InstallOptions & { scope?: 'user' } = {}): string {
  const parts = ['claude mcp add']
  if (opts.scope) parts.push(`--scope ${opts.scope}`)
  // `--env` no puede ir justo antes del nombre (lo leería como otra pareja KEY=value): va antes de --transport.
  if (opts.license) parts.push(`--env ${LICENSE_ENV_VAR}=${KEY_PLACEHOLDER}`)
  parts.push('--transport stdio', binName(config.name), '--', 'npx -y', config.name)
  return parts.join(' ')
}

/** Comando real de Codex: aquí `--env` va después del nombre. */
function codexAddCommand(config: AxConfig, opts: InstallOptions = {}): string {
  const env = opts.license ? ` --env ${LICENSE_ENV_VAR}=${KEY_PLACEHOLDER}` : ''
  return `codex mcp add ${binName(config.name)}${env} -- npx -y ${config.name}`
}

/** Bloque `mcpServers`. `before` y `after` son los campos propios de cada cliente. */
const mcpServers =
  (before: object = {}, after: object = {}) =>
  (config: AxConfig, opts: InstallOptions = {}): string => {
    const env = opts.license ? { env: { [LICENSE_ENV_VAR]: KEY_PLACEHOLDER } } : {}
    const server = { ...before, command: 'npx', args: ['-y', config.name], ...env, ...after }
    // Las listas, en una línea, como en la documentación de los clientes.
    return JSON.stringify({ mcpServers: { [binName(config.name)]: server } }, null, 2).replace(/\[[^\]{}]*\]/g, (list) =>
      JSON.stringify(JSON.parse(list)).replaceAll('","', '", "'),
    )
  }

export const LOCAL_CLIENTS: readonly LocalClient[] = [
  {
    name: 'Claude Code',
    docs: 'https://code.claude.com/docs/en/mcp',
    tested: true,
    lang: 'bash',
    code: claudeAddCommand,
    after: (bin) =>
      `Check it: \`claude mcp list\` shows \`${bin}\` with its connection status, and \`/mcp\` inside Claude Code lists ` +
      `its tools. ${NEW_SESSION_NOTE}`,
  },
  {
    name: 'Claude Desktop',
    docs: 'https://modelcontextprotocol.io/docs/develop/connect-local-servers',
    lang: 'json',
    code: mcpServers(),
    file:
      '`claude_desktop_config.json` (Settings → Developer → Edit Config), in `~/Library/Application Support/Claude/` on ' +
      'macOS, `%APPDATA%\\Claude\\` on Windows or `~/.config/Claude/` on Linux',
    after: () => 'Then quit Claude Desktop completely and open it again.',
  },
  {
    name: 'Codex',
    docs: 'https://learn.chatgpt.com/docs/extend/mcp',
    lang: 'bash',
    code: codexAddCommand,
    after: (bin) =>
      `Check it: \`codex mcp list\` shows \`${bin}\`. Codex CLI, the Codex IDE extension and the ChatGPT desktop app share ` +
      'this configuration.',
  },
  {
    name: 'Cursor',
    docs: 'https://docs.grok.com/build/agents-window/mcp',
    lang: 'json',
    code: mcpServers({ type: 'stdio' }),
    file: '`~/.cursor/mcp.json` (all your projects) or `.cursor/mcp.json` (one project)',
    after: () => "Cursor's documentation now lives in the Grok Build docs.",
  },
  {
    name: 'VS Code (GitHub Copilot)',
    docs: 'https://code.visualstudio.com/docs/agents/reference/mcp-configuration',
    lang: 'json',
    code: mcpServers({ type: 'stdio' }, { tools: ['*'] }),
    file: '`~/.copilot/mcp-config.json` (all your projects) or `.mcp.json` in the root of one project',
  },
  {
    name: 'Devin Desktop (formerly Windsurf)',
    docs: 'https://docs.devin.ai/cli/extensibility/mcp/configuration',
    lang: 'json',
    code: mcpServers(),
    file: '`~/.config/devin/mcp_config.json` (`%APPDATA%\\devin\\mcp_config.json` on Windows)',
    after: () => 'Versions from before the change of name (June 2026) are not verified.',
  },
  {
    name: 'Gemini CLI',
    docs: 'https://geminicli.com/docs/tools/mcp-server/',
    lang: 'json',
    code: mcpServers(),
    file: '`~/.gemini/settings.json`',
    after: () =>
      'For unpaid and Google One accounts, Google replaced Gemini CLI with Antigravity CLI in June 2026 (not verified here).',
  },
]

/** Clientes que hoy solo admiten servidores remotos, con lo que dice su documentación y nada más. */
export const REMOTE_ONLY_CLIENTS: readonly { name: string; docs: string; says: string }[] = [
  {
    name: 'ChatGPT on the web',
    docs: 'https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt',
    says: 'it only connects to remote servers. The ChatGPT desktop app does accept local ones: see Codex',
  },
  {
    name: 'Gemini app',
    docs: 'https://support.google.com/gemini/answer/17209137',
    says: 'it only describes adding servers by URL',
  },
]

const fence = (lang: string, body: string) => ['```' + lang, body, '```']
const hasPaid = (tools: readonly ToolInfo[]) => tools.some((t) => t.tier === 'paid')

function remoteOnlyLines(): string[] {
  return REMOTE_ONLY_CLIENTS.map(
    (c) =>
      `- **${c.name}:** not available yet for local servers. According to its [official documentation](${c.docs}) ` +
      `(${DOCS_CHECKED_ON}), ${c.says}.`,
  )
}

/** De dónde sale lo que se dice de un cliente: probado, o solo leído. Nunca más de lo que sabemos. */
export function statusLine(c: LocalClient): string {
  return c.tested
    ? `Tested: AX-Deploy has installed its demo package this way. [Official documentation](${c.docs}).`
    : `According to the [official documentation](${c.docs}) (${DOCS_CHECKED_ON}). Not tested by AX-Deploy.`
}

const KEEP_SERVERS = (bin: string) =>
  `If the file already exists, keep what it has and add only the \`"${bin}"\` entry inside \`mcpServers\`.`

/**
 * Instalación completa, para README.md y llms-full.txt: cada cliente con su comando o su bloque, los que aún no admiten
 * servidores locales, el prompt para el agente y qué hace npx. `h` es el nivel de los subtítulos.
 */
export function installLines(config: AxConfig, tools: readonly ToolInfo[], h: string): string[] {
  const bin = binName(config.name)
  const paid = hasPaid(tools)
  const prompts = declaredProblems(tools).slice(0, 3)
  const lines: string[] = [
    'Find your client below, or paste the [prompt for your agent](#prompt-for-your-agent). Requires Node.js 22.12 or newer.',
    '',
  ]
  if (paid) {
    lines.push(
      `The free tools need no license. If you bought one for the paid tools, put it yourself in \`${LICENSE_ENV_VAR}\`, where`,
      `it says \`${KEY_PLACEHOLDER}\`. Never paste it in a chat or in a file you share, such as one inside a repository.`,
      '',
    )
  }
  for (const c of LOCAL_CLIENTS) {
    lines.push(`${h} ${c.name}`, '', statusLine(c), '')
    if (c.file) lines.push(`In ${c.file}. ${KEEP_SERVERS(bin)}`, '')
    lines.push(...fence(c.lang, c.code(config)), '')
    if (c.name === 'Claude Code') {
      lines.push(
        'To use it in all your projects, not only the current one, add `--scope user`:',
        '',
        ...fence('bash', claudeAddCommand(config, { scope: 'user' })),
        '',
      )
    }
    if (paid) {
      lines.push('With a license key for the paid tools:', '', ...fence(c.lang, c.code(config, { license: true })), '')
      if (c.name === 'Claude Code') {
        lines.push(`If you had already added it without the key, first run \`claude mcp remove ${bin}\`.`, '')
      }
    }
    if (c.after) lines.push(c.after(bin), '')
  }
  lines.push(
    `${h} Clients that only accept remote servers`,
    '',
    'This server runs on your computer, so these cannot use it:',
    '',
    ...remoteOnlyLines(),
    '',
    `${h} Prompt for your agent`,
    '',
    'Paste this in your agent and it will install the server for you, asking first:',
    '',
    ...fence('text', agentPrompt(config, tools)),
    '',
    `${h} Run it with npx`,
    '',
    ...fence('bash', `npx -y ${config.name}`),
    '',
    'This starts the MCP server over stdio: it waits for an MCP client on standard input and prints nothing by',
    'itself. MCP clients run this command for you with the configuration above.',
    '',
  )
  if (prompts.length) {
    lines.push(`${h} First questions`, '', 'Once installed, ask in your own words, for example:', '', ...prompts.map((p) => `- "${p}"`), '')
  }
  return lines
}

/**
 * Instalación en SKILL.md: solo qué clientes valen y dónde están las instrucciones completas. El agente lee SKILL.md en
 * cada uso y esos tokens los paga el usuario: los comandos y bloques van en README.md y llms-full.txt.
 */
export function skillSetupLines(config: AxConfig): string[] {
  const names = (tested: boolean) =>
    LOCAL_CLIENTS.filter((c) => Boolean(c.tested) === tested)
      .map((c) => c.name)
      .join(', ')
  return [
    `MCP server \`${config.name}\` (stdio, \`npx -y ${config.name}\`). Clients: ${names(true)} (tested); ${names(false)}`,
    `(according to their documentation). Not available yet: ${REMOTE_ONLY_CLIENTS.map((c) => c.name).join(', ')}.`,
    '',
    'Exact command or configuration for each client: "Install" section of the package README',
    `(\`npm view ${config.name} readme\`) and of \`llms-full.txt\`, inside the package.`,
    '',
  ]
}

/**
 * Mensaje que el usuario pega en su agente para que instale el servidor. Las protecciones van escritas una a una:
 * comprobar el paquete, pedir permiso, no pedir claves, no comprar ni «probar» con acciones reales.
 */
export function agentPrompt(config: AxConfig, tools: readonly ToolInfo[]): string {
  return [
    `Install this MCP server for me in the app you are running in: npm package "${config.name}".`,
    '',
    `1. Check the package before installing it. Run \`npm view ${config.name} name mcpName repository.url\` and compare:`,
    `   - name: ${config.name}`,
    `   - mcpName: ${config.mcpName}`,
    ...(config.repository ? [`   - repository: ${config.repository} (npm may add "git+" and ".git")`] : []),
    '   If anything is different, or you cannot check it, stop and tell me. Never install a package with a similar name.',
    `2. Read the "Install" section of its README (\`npm view ${config.name} readme\`) and follow only the part for this app.`,
    '   If this app cannot use local MCP servers, tell me and stop.',
    '3. Show me the exact command or file change and wait for my OK. Keep the MCP servers I already have.',
    '4. Never ask me for passwords, API keys, license keys or card details in this chat.' +
      (hasPaid(tools) ? ` If I have a license key, tell me where` : ''),
    ...(hasPaid(tools) ? [`   the ${LICENSE_ENV_VAR} environment variable goes and I will fill it in myself.`] : []),
    '5. Do not buy anything, and do not run its tools just to try them. It is enough to check that this app connects to the',
    '   server and lists its tools.',
    '6. At the end, tell me whether I have to restart the app or open a new session, and what you could not check.',
    '7. Answer me in my language, even if this message is in another one. If you do not know which it is, ask me.',
  ].join('\n')
}

/**
 * Qué hace el agente en cada estado, para SKILL.md y llms-full.txt. Cada estado se reconoce por algo que el agente ve
 * (su lista de herramientas o la respuesta del servidor), no por suposiciones. `install` es la sección de instalación.
 */
export function stateLines(config: AxConfig, tools: readonly ToolInfo[], install: 'Setup' | 'Install'): string[] {
  const names = tools.map((t) => `\`${t.name}\``).join(', ')
  const lines = [
    '## What to do in each state',
    '',
    'Go by what you can see: your list of tools and the response of the server. Do not guess causes. If none of these fits,',
    'show the user the exact message you got.',
    '',
    `- **Not installed** (you do not have the tools ${names}). Tell the user and offer to install it as "${install}" says for`,
    `  this client. Before that, run \`npm view ${config.name} name mcpName\` and check that it returns \`${config.name}\` and`,
    `  \`${config.mcpName}\`; if not, stop and say so. Show the exact change and wait for their OK. If the configuration`,
    '  already has it, ask them to open a new session or restart the client, and look again.',
    '- **This client does not accept local servers.** Tell the user it is not available there yet and name the clients in',
    `  "${install}". Do not suggest tunnels, proxies or other packages.`,
  ]
  if (hasPaid(tools)) {
    const show =
      config.billing?.provider === 'custom'
        ? '`preview` and every option in `unlock.payment_options` (label, price and link)'
        : '`preview`, `unlock.price` and `unlock.checkout_url`'
    lines.push(
      `- **Installed, without a license** (\`status: "PAYMENT_REQUIRED"\`, and \`unlock.instructions_for_agent\` does not start`,
      `  with "${INVALID_LICENSE_START}"). Nothing was charged. Show ${show}.`,
      `  Only the user buys, and they set \`${LICENSE_ENV_VAR}\` themselves. The free tools keep working.`,
      `- **License not valid** (\`status: "PAYMENT_REQUIRED"\`, and \`unlock.instructions_for_agent\` starts with`,
      `  "${INVALID_LICENSE_START}"). The response does not say which reason applies: do not pick one. Ask`,
      '  the user to check that the key is complete and is for this product, or to contact the seller, before buying again.',
      '  Never ask them to paste it in the chat.',
      `- **The license could not be checked** (\`status: "ERROR"\`, and \`message\` starts with`,
      `  "${UNAVAILABLE_START}"). It does not mean that the license is not valid. Nothing was charged: do not`,
      '  ask the user to buy again. Try again in a moment; if it goes on, tell them and stop.',
      '- **Any other `status: "ERROR"`.** Show `message` as it is. It is about the tool, not about the license.',
    )
  } else {
    lines.push('- **`status: "ERROR"`.** The tool could not finish. Show `message` as it is.')
  }
  return [...lines, '']
}
