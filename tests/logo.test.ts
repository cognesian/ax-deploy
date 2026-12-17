// Logo de `ax-deploy --help` (§14.4): mismo dibujo que el banner, y no estorba donde no toca.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LOGO_WIDTH, helpLogo } from '../src/cli/logo.js'

const tty = { isTTY: true, columns: 80 }

describe('logo de la ayuda', () => {
  it('es el dibujo de docs/banner.svg', () => {
    const svg = readFileSync(join(import.meta.dirname, '..', 'docs', 'banner.svg'), 'utf8')
    const fromBanner = new Set(
      [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="16" height="16"/g)].map((m) => `${Math.floor(Number(m[1]) / 16)},${Math.floor(Number(m[2]) / 16)}`),
    )
    const fromLogo = new Set<string>()
    helpLogo(tty, {}).split('\n').forEach((line, row) =>
      [...line].forEach((c, x) => {
        if (c === '█' || c === '▀') fromLogo.add(`${x},${row * 2}`)
        if (c === '█' || c === '▄') fromLogo.add(`${x},${row * 2 + 1}`)
      }),
    )
    expect(fromLogo.size).toBe(124)
    expect(fromLogo).toEqual(fromBanner)
  })

  it('cabe en su ancho y solo lleva color si la terminal lo admite', () => {
    const plain = helpLogo({ ...tty, hasColors: () => false }, {})
    expect(plain).not.toContain('\u001b')
    expect(Math.max(...plain.split('\n').map((l) => l.length))).toBe(LOGO_WIDTH)
    const color = helpLogo({ ...tty, hasColors: () => true }, {})
    expect(color.replace(/\u001b\[\d+m/g, '')).toBe(plain)
    expect(color).toMatch(/\u001b\[39m\n$/)
  })

  it('no sale fuera de una terminal, en una ventana estrecha ni con TERM=dumb', () => {
    expect(helpLogo({ columns: 80 }, {})).toBe('')
    expect(helpLogo({ ...tty, columns: LOGO_WIDTH - 1 }, {})).toBe('')
    expect(helpLogo(tty, { TERM: 'dumb' })).toBe('')
  })
})
