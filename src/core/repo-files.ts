// Archivos del repositorio del constructor que piden los directorios (licencia, README): solo se comprueba si
// existen, sin abrirlos. Lo usan `build` (kit de altas) y `doctor`.
import { existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

export const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'LICENCE.md', 'COPYING', 'COPYING.md']
export const README_FILES = ['README.md', 'README', 'README.markdown', 'readme.md']

/** Primer archivo que existe de la lista, en la carpeta dada. Solo comprueba que existe; no lo abre. */
export function findFile(dir: string, names: string[]): string | undefined {
  for (const n of names) if (existsSync(join(dir, n))) return n
  return undefined
}

/** Raíz del repositorio git (carpeta con `.git`) que contiene `dir`, o undefined. No ejecuta git ni lee su config. */
export function findGitRoot(dir: string): string | undefined {
  let d = resolve(dir)
  for (;;) {
    if (existsSync(join(d, '.git'))) return d
    const up = dirname(d)
    if (up === d) return undefined
    d = up
  }
}

export interface RepoFiles {
  gitRoot?: string
  /** Ruta absoluta del archivo de licencia (en el proyecto o en la raíz del repositorio). */
  licenseFile?: string
  /** Ruta absoluta del README de la raíz del repositorio (el que ven GitHub y los directorios). */
  readmeFile?: string
}

/** Busca licencia y README del proyecto `cwd` tal como los verían GitHub y los directorios. */
export function repoFiles(cwd: string): RepoFiles {
  const dir = resolve(cwd)
  const gitRoot = findGitRoot(dir)
  const dirs = gitRoot && gitRoot !== dir ? [dir, gitRoot] : [dir]
  let licenseFile: string | undefined
  for (const d of dirs) {
    const f = findFile(d, LICENSE_FILES)
    if (f) {
      licenseFile = join(d, f)
      break
    }
  }
  // El README que ven Glama y GitHub es el de la raíz del repositorio; sin git, el del proyecto.
  const readmeDir = gitRoot ?? dir
  const readme = findFile(readmeDir, README_FILES)
  return {
    ...(gitRoot ? { gitRoot } : {}),
    ...(licenseFile ? { licenseFile } : {}),
    ...(readme ? { readmeFile: join(readmeDir, readme) } : {}),
  }
}

/** Dueño y nombre de un repositorio a partir de su URL `https://github.com/<dueño>/<repo>`, o undefined. */
export function parseGithubRepo(url: string | undefined): { owner: string; name: string; url: string } | undefined {
  if (!url) return undefined
  const m = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(url)
  return m?.[1] && m[2] ? { owner: m[1], name: m[2], url: `https://github.com/${m[1]}/${m[2]}` } : undefined
}

/**
 * Subcarpeta del repositorio git en la que está el proyecto (p. ej. `examples/demo`), `''` si está en la raíz, o
 * undefined si no está dentro de un repositorio git. Los directorios listan el repositorio entero: si la herramienta
 * está en una subcarpeta, su ficha mostrará el README, la licencia y el código de todo el repositorio.
 */
export function projectSubdir(cwd: string): string | undefined {
  const dir = resolve(cwd)
  const root = findGitRoot(dir)
  return root === undefined ? undefined : relative(root, dir)
}
