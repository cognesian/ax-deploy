// Logo de bloques de `ax-deploy --help` (SPEC §14.4): el mismo dibujo de docs/banner.svg. Cada carácter guarda dos filas.
const LOGO = String.raw`
▄▀▀▀▄ █   █       █▀▀▀▄ █▀▀▀▀ █▀▀▀▄ █     ▄▀▀▀▄ █   █
█▄▄▄█  ▀▄▀  ▄▄▄▄▄ █   █ █▄▄▄  █▄▄▄▀ █     █   █  ▀▄▀
█   █ ▄▀ ▀▄       █   █ █     █     █     █   █   █
▀   ▀ ▀   ▀       ▀▀▀▀  ▀▀▀▀▀ ▀     ▀▀▀▀▀  ▀▀▀    ▀`.slice(1)

export const LOGO_WIDTH = 53

/** Lo que hace falta saber de la salida (un `process.stdout` sirve tal cual). */
export interface LogoOutput {
  isTTY?: boolean
  columns?: number
  hasColors?: () => boolean
}

/**
 * Logo para la ayuda, o '' si puede estorbar: salida a un archivo, a otro programa o a un agente (no es una terminal),
 * ventana estrecha o terminal básica (`TERM=dumb`). En cian solo si la terminal admite colores; Node respeta `NO_COLOR`.
 */
export function helpLogo(out: LogoOutput, env: NodeJS.ProcessEnv = process.env): string {
  if (!out.isTTY || env.TERM === 'dumb' || (out.columns ?? 80) < LOGO_WIDTH) return ''
  return `${out.hasColors?.() ? `\u001b[36m${LOGO}\u001b[39m` : LOGO}\n`
}
