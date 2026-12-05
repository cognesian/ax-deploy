import { readdir, readFile } from 'node:fs/promises'
import { isAbsolute, join, resolve, sep } from 'node:path'

/** Una librería incluida en el `server.js` empaquetado. */
export interface BundledPackage {
  name: string
  version: string
  license: string
  /** Textos de LICENSE / COPYING / NOTICE encontrados en el paquete, con su nombre de archivo. */
  files: { file: string; text: string }[]
}

const LICENSE_FILE = /^(licen[cs]e|copying|notice)([-._].*)?$/i

/**
 * Carpetas raíz de los paquetes de `node_modules` cuyo código entró en el bundle, a partir de las rutas de
 * entrada del metafile de esbuild (relativas a `workingDir`).
 */
export function packageRootsFromInputs(inputs: Iterable<string>, workingDir: string): string[] {
  const roots = new Set<string>()
  const marker = `${sep}node_modules${sep}`
  for (const input of inputs) {
    if (input.startsWith('<')) continue // entradas virtuales de esbuild (stdin, etc.)
    const abs = isAbsolute(input) ? input : resolve(workingDir, input)
    const i = abs.lastIndexOf(marker)
    if (i < 0) continue
    const rest = abs.slice(i + marker.length).split(sep)
    const depth = rest[0]?.startsWith('@') ? 2 : 1
    if (rest.length <= depth) continue
    roots.add(join(abs.slice(0, i + marker.length), ...rest.slice(0, depth)))
  }
  return [...roots].sort()
}

/** Lee nombre, versión, licencia y textos legales de un paquete. */
export async function readPackage(root: string): Promise<BundledPackage> {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
    name?: string
    version?: string
    license?: string | { type?: string }
  }
  const license = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'UNKNOWN')
  const names = (await readdir(root)).filter((f) => LICENSE_FILE.test(f)).sort()
  const files = await Promise.all(
    names.map(async (file) => ({ file, text: (await readFile(join(root, file), 'utf8')).trim() })),
  )
  return { name: pkg.name ?? root, version: pkg.version ?? '0.0.0', license, files }
}

/** Texto de `THIRD_PARTY_NOTICES.txt`. Ordenado por nombre para que el resultado sea reproducible. */
export function noticesText(packages: readonly BundledPackage[], bundleFile: string): string {
  const seen = new Set<string>()
  const unique = [...packages]
    .sort((a, b) => (a.name === b.name ? a.version.localeCompare(b.version) : a.name < b.name ? -1 : 1))
    .filter((p) => {
      const key = `${p.name}@${p.version}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  const rule = '='.repeat(80)
  const out: string[] = [
    'THIRD-PARTY SOFTWARE NOTICES',
    '',
    `${bundleFile} bundles the open source libraries listed below. Each one keeps its own license, reproduced here.`,
    '',
    ...unique.map((p) => `- ${p.name} ${p.version} (${p.license})`),
    '',
  ]
  for (const p of unique) {
    out.push(rule, `${p.name} ${p.version}`, `License: ${p.license}`, rule, '')
    if (p.files.length === 0) out.push('(The package ships no license file; see its license identifier above.)', '')
    for (const f of p.files) out.push(`--- ${f.file} ---`, '', f.text, '')
  }
  return out.join('\n')
}
