import type { AxConfig } from '../core/config.js'
import { binName } from './describe.js'

/** Archivos que contiene el paquete generado (rutas relativas a la carpeta de salida). */
export const SERVER_FILE = 'server.js'
export const NOTICES_FILE = 'THIRD_PARTY_NOTICES.txt'

/**
 * `package.json` del paquete generado: sin dependencias (todo va en `server.js`), un ejecutable para `npx` y
 * `mcpName`, que el Official MCP Registry usa para comprobar que el paquete npm es tuyo (§6).
 */
export function packageJson(config: AxConfig): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: config.name,
    version: config.version,
    description: config.description,
    mcpName: config.mcpName,
  }
  if (config.license) out.license = config.license
  if (config.repository) out.repository = { type: 'git', url: `git+${config.repository}.git` }
  Object.assign(out, {
    type: 'module',
    bin: { [binName(config.name)]: SERVER_FILE },
    files: [SERVER_FILE, NOTICES_FILE, 'server.json', 'llms.txt', 'llms-full.txt', 'skills'],
    engines: { node: '>=22.12.0' },
  })
  return out
}
