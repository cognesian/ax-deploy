// Tests de los archivos para el repositorio del constructor (§14.4): SECURITY.md y .github/dependabot.yml.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { build } from '../src/cli/build.js'
import { parseConfig } from '../src/core/config.js'
import { dependabotYml, repoKit, repoKitChecks, securityMd } from '../src/generate/repo-kit.js'

const raw = {
  name: 'mi-servidor',
  version: '1.0.0',
  description: 'Comprueba qué dominios externos reciben la IP de los visitantes.',
  mcpName: 'io.github.acme/mi-servidor',
  repository: 'https://github.com/acme/mi-servidor',
}
const config = parseConfig(raw)

/** Repositorio temporal con los archivos indicados (ruta → contenido). */
async function repo(files: Record<string, string> = { 'package.json': '{}' }): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'ax repo-'))
  mkdirSync(join(root, '.git'))
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true })
    writeFileSync(join(root, f), text)
  }
  return root
}
const okOf = (cwd: string) => repoKitChecks(cwd, config).map((c) => c.ok)

describe('SECURITY.md', () => {
  it('manda a los avisos privados de GitHub; sin repositorio no se genera', () => {
    const text = securityMd(config)
    expect(text).toContain('https://github.com/acme/mi-servidor/security/advisories')
    expect(text).toContain('`npm view mi-servidor version`')
    const { repository: _r, ...rest } = raw
    expect(securityMd(parseConfig(rest))).toBeUndefined()
  })
})

describe('dependabot.yml', () => {
  it('solo vigila lo que hay en el repositorio', async () => {
    expect(dependabotYml(await repo())).toBe(
      [
        '# Dependabot opens a pull request when an update is available. Nothing changes until you merge it.',
        'version: 2',
        'updates:',
        '  # Libraries in package.json',
        '  - package-ecosystem: "npm"',
        '    directory: "/"',
        '    schedule:',
        '      interval: "weekly"',
        '',
      ].join('\n'),
    )
    const both = dependabotYml(await repo({ 'package.json': '{}', '.github/workflows/ci.yml': 'on: push\n' }))
    expect(both?.match(/package-ecosystem: ".*"/g)).toEqual(['package-ecosystem: "npm"', 'package-ecosystem: "github-actions"'])
    expect(dependabotYml(await repo({ 'package.json': '{}', 'bun.lock': '' }))).toContain('package-ecosystem: "bun"')
    expect(dependabotYml(await repo({ 'README.md': '' }))).toBeUndefined()
  })

  it('proyecto en una subcarpeta: apunta a su package.json', async () => {
    const root = await repo({ 'tools/x/package.json': '{}' })
    expect(dependabotYml(join(root, 'tools', 'x'))).toContain('directory: "/tools/x"')
  })
})

describe('comprobaciones (las mismas que hace HOL)', () => {
  it('faltan, están, o están donde HOL no mira', async () => {
    expect(okOf(await repo())).toEqual([false, false])
    expect(okOf(await repo({ 'package.json': '{}', 'SECURITY.md': '', '.github/dependabot.yaml': 'version: 2' }))).toEqual([true, true])
    const hidden = repoKitChecks(await repo({ '.github/SECURITY.md': '' }), config)[0]
    expect(hidden).toMatchObject({ ok: false, detail: expect.stringMatching(/HOL solo mira la raíz/) })
  })

  it('con workflows, dependabot.yml tiene que vigilarlos', async () => {
    const ci = { 'package.json': '{}', '.github/workflows/ci.yml': 'on: push\n' }
    const without = repoKitChecks(await repo({ ...ci, '.github/dependabot.yml': 'updates:\n  - package-ecosystem: npm\n' }), config)[1]
    expect(without).toMatchObject({ ok: false, detail: expect.stringMatching(/"github-actions"/) })
    expect(okOf(await repo({ ...ci, '.github/dependabot.yml': 'updates:\n  - package-ecosystem: github-actions\n' }))[1]).toBe(true)
  })
})

describe('build y la guía', () => {
  it('build no toca el repositorio; los comandos de la guía copian los archivos y no pisan los que haya', async () => {
    const demo = join(import.meta.dirname, 'fixtures', 'demo')
    const root = await repo({
      'package.json': '{}',
      'ax.config.json': readFileSync(join(demo, 'ax.config.json'), 'utf8'),
      'ax.tools.ts': readFileSync(join(demo, 'ax.tools.ts'), 'utf8').replace(/from 'zod'/, `from ${JSON.stringify(join(import.meta.dirname, '..', 'node_modules', 'zod'))}`),
    })
    const before = readdirSync(root).sort()
    const r = await build({ cwd: root })
    // Solo aparece ax-dist: ni SECURITY.md ni .github en el repositorio del constructor.
    expect(readdirSync(root).sort()).toEqual([...before, 'ax-dist'].sort())
    expect(r.repo.checks.map((c) => c.ok)).toEqual([false, false])

    const guide = readFileSync(join(r.outDir, r.repo.file), 'utf8')
    const commands = /```bash\n([\s\S]*?)```/.exec(guide)?.[1] ?? ''
    execFileSync('bash', ['-e', '-c', commands], { cwd: root })
    expect(readFileSync(join(root, 'SECURITY.md'), 'utf8')).toBe(readFileSync(join(r.outDir, 'altas/repositorio/SECURITY.md'), 'utf8'))
    expect(existsSync(join(root, '.github', 'dependabot.yml'))).toBe(true)
    // Ya copiados: no queda nada que copiar.
    const after = repoKit(root, parseConfig(JSON.parse(readFileSync(join(root, 'ax.config.json'), 'utf8'))))
    expect(after.checks.every((c) => c.ok)).toBe(true)
    expect(after.guide).not.toContain('cp -n')
  }, 60_000)

  it('desde una subcarpeta, los comandos suben hasta la raíz del repositorio', async () => {
    const root = await repo({ 'tools/x/package.json': '{}' })
    expect(repoKit(join(root, 'tools', 'x'), config).guide).toContain('cp -n "ax-dist/altas/repositorio/SECURITY.md" "../../SECURITY.md"')
  })
})
