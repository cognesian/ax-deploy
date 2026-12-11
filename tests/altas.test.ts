// Tests del kit de altas asistidas (§12.4): HOL Plugins, GitHub MCP Registry y mcp.so. Sin red: los formatos se
// comprueban contra las reglas copiadas de sus fuentes oficiales (2026-12-11, ver docs/decisiones.md, paso 3.4).
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseConfig, type AxConfigInput } from '../src/core/config.js'
import { parseGithubRepo, projectSubdir } from '../src/core/repo-files.js'
import {
  HOL_README_EVIDENCE,
  assistedKits,
  githubMcpKit,
  githubMcpRequest,
  holKit,
  holLine,
  mcpSoKit,
  sentenceCount,
} from '../src/generate/altas.js'

const base: AxConfigInput = {
  name: 'mi-servidor',
  version: '1.0.0',
  description: 'Comprueba qué dominios externos reciben la IP de los visitantes',
  mcpName: 'io.github.acme/mi-servidor',
  title: 'Mi Servidor',
  license: 'MIT',
  repository: 'https://github.com/acme/mi-servidor',
}
const config = (over: Partial<AxConfigInput> = {}) => parseConfig({ ...base, ...over })

/** Regla de formato del CI de HOL (README_ENTRY_RE de scripts/validate-contribution.py, 2026-12-11). */
const HOL_ENTRY_RE =
  /^- \[([^\]]+)\]\((https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:[?#][^)]*)?)\)\s*[-–—]\s*(.+)$/

/** Repositorio temporal con `.git`; el proyecto, en la raíz o en una subcarpeta. */
async function repo(o: { readme?: string | false; sub?: string } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'ax-altas-'))
  mkdirSync(join(root, '.git'))
  if (o.readme !== false) writeFileSync(join(root, 'README.md'), o.readme ?? '# mi-servidor\n\nAn MCP server for GDPR checks.\n')
  const cwd = o.sub ? join(root, o.sub) : root
  mkdirSync(cwd, { recursive: true })
  return cwd
}

const okOf = (checks: { name: string; ok: boolean }[], name: string) => checks.find((c) => c.name === name)?.ok

describe('HOL Plugins', () => {
  it('la línea cumple el formato que valida su CI y empieza por «MCP server: »', () => {
    const line = holLine(config())
    expect(line).toBe('- [Mi Servidor](https://github.com/acme/mi-servidor) - MCP server: Comprueba qué dominios externos reciben la IP de los visitantes.')
    const m = HOL_ENTRY_RE.exec(line ?? '')
    expect(m?.[3]).toBe('acme')
    expect(m?.[4]).toBe('mi-servidor')
    expect(m?.[5]).toMatch(/^MCP server: /)
    // La URL se normaliza a la raíz del repositorio, sin .git.
    expect(holLine(config({ repository: 'https://github.com/acme/mi-servidor.git' }))).toContain('(https://github.com/acme/mi-servidor)')
    // Sin repositorio no hay línea.
    expect(holLine(parseConfig({ ...base, repository: undefined }))).toBeUndefined()
  })

  it('una URL que no es la raíz de un repositorio no sirve', async () => {
    const k = holKit(await repo(), config({ repository: 'https://github.com/acme/mono/tree/main/tools/x' }))
    expect(k.checks.find((c) => c.name === 'repositorio')).toMatchObject({ ok: false, detail: expect.stringMatching(/sin carpetas/) })
    expect(k.guide).toContain('sin la URL del repositorio no hay línea')
  })

  it('requisitos: descripción de una frase y README.md que lo presente como servidor MCP', async () => {
    const good = holKit(await repo(), config())
    expect(good.checks.every((c) => c.ok)).toBe(true)

    const two = holKit(await repo(), config({ description: 'DEMO (test payments only). GDPR check: which domains get the IP.' }))
    expect(two.checks.find((c) => c.name === 'descripción de una frase')).toMatchObject({ ok: false, detail: expect.stringMatching(/2 frases/) })

    expect(okOf(holKit(await repo({ readme: '# mi-servidor\n\nUna herramienta.\n' }), config()).checks, 'README.md con «MCP server»')).toBe(false)
    expect(okOf(holKit(await repo({ readme: false }), config()).checks, 'README.md con «MCP server»')).toBe(false)
    expect(HOL_README_EVIDENCE.test('Works with the Model Context Protocol')).toBe(true)
  })

  it('la guía da la sección, el orden alfabético, el texto del PR y el enlace para reclamar la ficha', async () => {
    const g = holKit(await repo(), config()).guide
    expect(g).toContain('https://github.com/hashgraph-online/awesome-ai-plugins/blob/main/README.md')
    expect(g).toContain('### Tools & Integrations')
    expect(g).toMatch(/orden alfabético/)
    expect(g).toContain('`Add Mi Servidor`')
    expect(g).toContain('npx -y mi-servidor')
    expect(g).toMatch(/75 o más/)
    expect(g).toContain('https://hol.org/guard/plugins?claim=acme%2Fmi-servidor')
  })
})

describe('GitHub MCP Registry', () => {
  it('el texto de la petición lleva nombre, versión, paquete, repositorio, licencia, descripción y cómo verificarlo', () => {
    const t = githubMcpRequest(config())
    expect(t).toContain('Registry name: `io.github.acme/mi-servidor`')
    expect(t).toContain('Version: 1.0.0')
    expect(t).toContain('npm `mi-servidor`, stdio transport (`npx -y mi-servidor`)')
    expect(t).toContain('Repository: https://github.com/acme/mi-servidor')
    expect(t).toContain('License: MIT')
    expect(t).toContain('Description: Comprueba qué dominios externos reciben la IP de los visitantes.')
    expect(t).toContain('curl -s "https://registry.modelcontextprotocol.io/v0.1/servers/io.github.acme%2Fmi-servidor/versions/latest"')
    expect(t).toContain('Auth: none')
  })

  it('con herramientas de pago, explica la licencia; la guía dice dónde publicarla', async () => {
    const paid = config({
      billing: { provider: 'polar', organizationId: '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c', checkoutUrl: 'https://example.com/c', price: { amount: 9, currency: 'USD', type: 'one_time' } },
    })
    expect(githubMcpRequest(paid)).toMatch(/PAYMENT_REQUIRED.*AX_LICENSE_KEY/)
    const k = githubMcpKit(await repo(), config({ license: undefined }))
    expect(okOf(k.checks, 'licencia')).toBe(false)
    expect(k.guide).toContain('https://github.com/github/github-mcp-server/discussions/1257')
    expect(k.guide).toMatch(/curada a mano/)
  })
})

describe('mcp.so', () => {
  it('datos del formulario «MCP Server» y aviso de que pagar es decisión del constructor', async () => {
    const k = mcpSoKit(await repo(), config())
    expect(k.guide).toContain('https://mcp.so/submit?type=server')
    expect(k.guide).toContain('| Repository URL (obligatorio) | https://github.com/acme/mi-servidor |')
    expect(k.guide).toContain('| Name (opcional) | Mi Servidor |')
    expect(k.guide).toMatch(/Pagar es decisión tuya/)
    expect(k.checks.every((c) => c.ok)).toBe(true)
  })
})

describe('herramienta en una subcarpeta del repositorio', () => {
  it('los tres kits avisan de que el directorio listará el repositorio entero', async () => {
    const cwd = await repo({ sub: 'examples/demo' })
    expect(projectSubdir(cwd)).toBe(join('examples', 'demo'))
    for (const k of assistedKits(cwd, config())) {
      expect(k.checks.find((c) => c.name === 'repositorio solo de la herramienta'), k.id).toMatchObject({
        ok: false,
        detail: expect.stringMatching(/subcarpeta "examples\/demo".*repositorio entero.*repositorio público propio/),
      })
    }
    const root = await repo()
    expect(projectSubdir(root)).toBe('')
    for (const k of assistedKits(root, config())) expect(okOf(k.checks, 'repositorio solo de la herramienta'), k.id).toBe(true)
  })

  it('fuera de un repositorio git no se comprueba', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ax-altas-nogit-'))
    // tmpdir no está dentro de un repositorio git en ningún entorno razonable.
    if (projectSubdir(dir) === undefined) {
      expect(mcpSoKit(dir, config()).checks.map((c) => c.name)).not.toContain('repositorio solo de la herramienta')
    }
  })
})

describe('utilidades', () => {
  it('cuenta frases y lee URLs de repositorios', () => {
    expect(sentenceCount('Una sola frase.')).toBe(1)
    expect(sentenceCount('Sin punto final')).toBe(1)
    expect(sentenceCount('Una. Dos! Tres?')).toBe(3)
    expect(sentenceCount('Versión 1.2 de la herramienta.')).toBe(1)
    expect(parseGithubRepo('https://github.com/a/b/')).toEqual({ owner: 'a', name: 'b', url: 'https://github.com/a/b' })
    expect(parseGithubRepo('https://github.com/a/b/tree/main/x')).toBeUndefined()
    expect(parseGithubRepo(undefined)).toBeUndefined()
  })
})
