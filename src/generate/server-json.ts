import { LICENSE_ENV_VAR, type AxConfig } from '../core/config.js'
import type { ToolInfo } from './describe.js'

/** Esquema oficial de server.json usado (última versión publicada, consultada el 2026-12-05). */
export const SERVER_JSON_SCHEMA = 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json'

/** El Official MCP Registry solo acepta paquetes npm del registro público. */
export const NPM_REGISTRY = 'https://registry.npmjs.org'

/** Genera el objeto `server.json` para el Official MCP Registry (solo metadatos, §6). */
export function serverJson(config: AxConfig, tools: readonly ToolInfo[]): Record<string, unknown> {
  const pkg: Record<string, unknown> = {
    registryType: 'npm',
    registryBaseUrl: NPM_REGISTRY,
    identifier: config.name,
    version: config.version,
    runtimeHint: 'npx',
    transport: { type: 'stdio' },
  }
  if (tools.some((t) => t.tier === 'paid')) {
    pkg.environmentVariables = [
      {
        name: LICENSE_ENV_VAR,
        description: 'License key for the paid tools. Free tools work without it.',
        isRequired: false,
        isSecret: true,
      },
    ]
  }
  const out: Record<string, unknown> = {
    $schema: SERVER_JSON_SCHEMA,
    name: config.mcpName,
    description: config.description,
  }
  if (config.title) out.title = config.title
  if (config.repository) out.repository = { url: config.repository, source: 'github' }
  out.version = config.version
  out.packages = [pkg]
  return out
}
