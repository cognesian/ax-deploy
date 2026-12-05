#!/usr/bin/env node
// CLI de ax-deploy. En 0.3 solo existe `build`; `init`, `test` y `publish` llegan en 0.5.
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { Command } from 'commander'
import { build } from './build.js'

const own = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }

const program = new Command()
  .name('ax-deploy')
  .description('Convierte tus herramientas en un servidor MCP que los agentes encuentran, usan y pagan.')
  .version(own.version)

program
  .command('build')
  .description('Genera el servidor MCP, server.json, llms.txt, SKILL.md y README.md en la carpeta de salida.')
  .option('--cwd <carpeta>', 'carpeta del proyecto (donde está ax.config.json)', process.cwd())
  .action(async (opts: { cwd: string }) => {
    const r = await build({ cwd: opts.cwd })
    const where = relative(process.cwd(), r.outDir) || '.'
    console.log(`Generado en ${where}:`)
    for (const f of r.files) console.log(`  ${f}`)
    console.log(`Herramientas: ${r.tools.map((t) => `${t.name} (${t.tier})`).join(', ')}`)
    console.log(`Librerías incluidas: ${r.bundled.length} (licencias en THIRD_PARTY_NOTICES.txt)`)
  })

program.parseAsync(process.argv).catch((e: unknown) => {
  console.error(`Error: ${e instanceof Error ? e.message : String(e)}`)
  process.exitCode = 1
})
