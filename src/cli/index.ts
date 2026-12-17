#!/usr/bin/env node
// CLI de ax-deploy: init, build, test, doctor, allmcps y publish (§4, §12.1 y §12.3).
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import * as p from '@clack/prompts'
import { Command } from 'commander'
import { allmcps, allmcpsDryRunText, EMAIL_RE, formatAllmcpsResult, type AllmcpsCategory } from './allmcps.js'
import { build } from './build.js'
import { doctor, formatDoctorReport } from './doctor.js'
import { runInitWizard } from './init.js'
import { helpLogo } from './logo.js'
import { publish } from './publish.js'
import { formatTestReport, testServer } from './test.js'

const own = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }

const program = new Command()
  .name('ax-deploy')
  .description('Convierte tus herramientas en un servidor MCP que los agentes encuentran, usan y pagan.')
  .version(own.version)
  // Solo en la ayuda general, no en la de cada comando. Sin argumentos, la ayuda sale por stderr.
  .addHelpText('before', ({ error }) => helpLogo(error ? process.stderr : process.stdout))

program
  .command('build')
  .description('Genera el servidor MCP, server.json, llms.txt, llms-full.txt, SKILL.md, README.md y el kit de altas en la carpeta de salida.')
  .option('--cwd <carpeta>', 'carpeta del proyecto (donde está ax.config.json)', process.cwd())
  .action(async (opts: { cwd: string }) => {
    const r = await build({ cwd: opts.cwd })
    const where = relative(process.cwd(), r.outDir) || '.'
    console.log(`Generado en ${where}:`)
    for (const f of r.files) console.log(`  ${f}`)
    console.log(`Herramientas: ${r.tools.map((t) => `${t.name} (${t.tier})`).join(', ')}`)
    console.log(`Librerías incluidas: ${r.bundled.length} (licencias en THIRD_PARTY_NOTICES.txt)`)
    console.log(`Kit de altas en ${where}/altas/ (las altas las haces tú; AX-Deploy no envía nada):`)
    const kits = [
      { name: 'Glama', file: 'altas/glama.md', checks: r.glama.checks },
      ...r.kits,
      { name: 'Archivos para tu repositorio', ...r.repo },
    ]
    for (const k of kits) {
      const missing = k.checks.filter((c) => !c.ok)
      console.log(
        missing.length === 0
          ? `  ${k.name}: requisitos locales OK → ${k.file}`
          : `  ${k.name}: revisa ${missing.map((c) => c.name).join(', ')} → ${k.file}`,
      )
      for (const c of missing) console.log(`    ✖ ${c.name}: ${c.detail}`)
    }
  })

program
  .command('init')
  .description('Asistente: crea ax.config.json y una plantilla ax.tools.ts.')
  .option('--cwd <carpeta>', 'carpeta del proyecto', process.cwd())
  .option('--force', 'sustituye un ax.config.json existente')
  .action(async (opts: { cwd: string; force?: boolean }) => {
    if (!process.stdin.isTTY) throw new Error('init es interactivo: ejecútalo en una terminal.')
    await runInitWizard(opts.cwd, { force: Boolean(opts.force) })
  })

program
  .command('test')
  .description('Construye, arranca el servidor MCP y prueba cada herramienta, el cobro y el recibo.')
  .option('--cwd <carpeta>', 'carpeta del proyecto (donde está ax.config.json)', process.cwd())
  .option('--with-license', 'usa la licencia de AX_LICENSE_KEY y espera que las herramientas de pago funcionen')
  .action(async (opts: { cwd: string; withLicense?: boolean }) => {
    const r = await testServer({ cwd: opts.cwd, withLicense: Boolean(opts.withLicense) })
    console.log(formatTestReport(r))
    if (!r.ok) process.exitCode = 1
  })

program
  .command('doctor')
  .description('Comprueba, destino por destino, qué te falta para publicar. No cambia nada ni lee secretos.')
  .option('--cwd <carpeta>', 'carpeta del proyecto (donde está ax.config.json)', process.cwd())
  .action(async (opts: { cwd: string }) => {
    console.log(formatDoctorReport(await doctor({ cwd: opts.cwd })))
  })

program
  .command('allmcps')
  .description('Alta en el directorio AllMCPs por su API pública. Ensayo por defecto: solo envía con --send, tu email y tu «sí».')
  .option('--cwd <carpeta>', 'carpeta del proyecto (donde está ax.config.json)', process.cwd())
  .option('--category <categoría>', 'categoría de AllMCPs: vale su slug (legal), su etiqueta (Legal) o su nombre completo ("⚖️ Legal"); la lista sale en el ensayo')
  .option('--send', 'envía de verdad: te pide el email y tu confirmación antes de mandar nada')
  .action(async (opts: { cwd: string; category?: string; send?: boolean }) => {
    const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)
    if (opts.send && !interactive) throw new Error('--send necesita una terminal: te pide el email y tu «sí» en el momento.')
    const r = await allmcps({
      cwd: opts.cwd,
      send: Boolean(opts.send),
      ...(opts.category ? { category: opts.category } : {}),
      ...(opts.send
        ? {
            chooseCategory: async (cats: AllmcpsCategory[]) => {
              const v = await p.select({
                message: 'Categoría de AllMCPs',
                options: cats.map((c) => ({ value: c.slug, label: c.name, hint: c.group ?? '' })),
              })
              return p.isCancel(v) ? undefined : v
            },
            askEmail: async (summary: string) => {
              console.log(summary)
              const v = await p.text({
                message: 'Email de contacto para AllMCPs (solo se envía a AllMCPs; AX-Deploy no lo guarda)',
                validate: (s) => (s && EMAIL_RE.test(s.trim()) ? undefined : 'Escribe un email válido.'),
              })
              return p.isCancel(v) ? undefined : v
            },
            confirm: async (summary: string) => {
              console.log(summary)
              const yes = await p.confirm({ message: '¿Enviar ahora el alta a AllMCPs? Esto es público.', initialValue: false })
              return yes === true
            },
          }
        : {}),
    })
    if (r.sent) {
      console.log(formatAllmcpsResult(r))
      return
    }
    // Ensayo, o envío que no llegó a pedir el email: el resumen; si se llegó a pedir, solo cómo terminó.
    const askedEmail = r.steps.some((s) => s.name === 'envío' || s.name === 'email')
    console.log(askedEmail ? formatAllmcpsResult(r) : allmcpsDryRunText(r))
    // Si el alta llegó a salir y AllMCPs la rechazó, «no se ha enviado nada» sería falso: ya está explicado arriba.
    if (!r.attempted) console.log(r.ready && !opts.send ? 'Ensayo terminado: no se ha enviado nada. Para enviar: añade --send.' : 'No se ha enviado nada.')
    if (!r.ready) process.exitCode = 1
  })

program
  .command('publish')
  .description('Ensayo por defecto. Publica en npm y en el Official MCP Registry solo con --confirm o con tu «sí».')
  .option('--cwd <carpeta>', 'carpeta del proyecto (donde está ax.config.json)', process.cwd())
  .option('--dry-run', 'solo ensayo: no publica ni pregunta')
  .option('--confirm', 'publica sin preguntar si todas las comprobaciones pasan')
  .action(async (opts: { cwd: string; dryRun?: boolean; confirm?: boolean }) => {
    const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY)
    const r = await publish({
      cwd: opts.cwd,
      dryRun: Boolean(opts.dryRun),
      confirm: Boolean(opts.confirm),
      ...(interactive
        ? {
            ask: async (summary: string) => {
              console.log(summary)
              const yes = await p.confirm({ message: '¿Publicar ahora de verdad? Esto es público e irreversible.', initialValue: false })
              return yes === true
            },
          }
        : {}),
    })
    if (r.published) {
      console.log(r.steps.map((s) => `${s.status === 'ok' ? '✔' : '✖'} ${s.name}: ${s.detail}`).join('\n'))
    } else {
      if (!interactive || opts.dryRun || !r.ready || opts.confirm) console.log(r.summary)
      const failedPublish = r.steps.some((s) => s.name.endsWith('publish') && s.status === 'fail')
      if (failedPublish) console.log(r.steps.filter((s) => s.name.endsWith('publish')).map((s) => `✖ ${s.name}: ${s.detail}`).join('\n'))
      console.log(r.ready && !failedPublish ? 'Ensayo terminado: no se ha publicado nada.' : 'No se ha publicado nada.')
      if (!r.ready) process.exitCode = 1
    }
  })

program.parseAsync(process.argv).catch((e: unknown) => {
  console.error(`Error: ${e instanceof Error ? e.message : String(e)}`)
  process.exitCode = 1
})
