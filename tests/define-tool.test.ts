import { describe, expect, it } from 'vitest'
import * as z from 'zod'
import { assertToolList, defineTool } from '../src/index.js'

const ok = () =>
  defineTool({
    name: 'quick_scan',
    tier: 'free',
    description: 'Lista dominios externos.',
    input: z.object({ url: z.url() }),
    handler: async ({ url }) => ({ url }),
  })

describe('defineTool', () => {
  it('acepta una herramienta válida y tipa el input del handler', async () => {
    const t = ok()
    expect(t.kind).toBe('ax-tool')
    expect(t.tier).toBe('free')
    expect(Object.isFrozen(t)).toBe(true)
    await expect(t.handler({ url: 'https://a.eu' })).resolves.toEqual({ url: 'https://a.eu' })
  })

  it('acepta anotaciones MCP válidas, las congela y rechaza las desconocidas', () => {
    const t = defineTool({
      name: 'a',
      tier: 'paid',
      description: 'x',
      input: z.object({}),
      handler: () => 1,
      annotations: { readOnlyHint: true, openWorldHint: true },
    })
    expect(t.annotations).toEqual({ readOnlyHint: true, openWorldHint: true })
    expect(Object.isFrozen(t.annotations)).toBe(true)
    expect(ok().annotations).toBeUndefined()
    const bad = (annotations: unknown) => () =>
      defineTool({ name: 'a', tier: 'free', description: 'x', input: z.object({}), handler: () => 1, annotations } as never)
    expect(bad({ priceHint: 9 })).toThrow()
    expect(bad({ readOnlyHint: 'yes' })).toThrow()
  })

  it('acepta "problems" (recortados y congelados) y rechaza listas mal hechas', () => {
    const base = { name: 'a', tier: 'free' as const, description: 'x', input: z.object({}), handler: () => 1 }
    const t = defineTool({ ...base, problems: ['  Does my site leak IPs?  ', '¿Filtra mi web la IP?'] })
    expect(t.problems).toEqual(['Does my site leak IPs?', '¿Filtra mi web la IP?'])
    expect(Object.isFrozen(t.problems)).toBe(true)
    expect(defineTool(base).problems).toBeUndefined()
    expect(() => defineTool({ ...base, problems: [] })).toThrow(/al menos un problema/)
    expect(() => defineTool({ ...base, problems: [' '] })).toThrow(/no puede estar vacío/)
    expect(() => defineTool({ ...base, problems: ['x'.repeat(201)] })).toThrow(/200 caracteres/)
    expect(() => defineTool({ ...base, problems: ['una\ndos'] })).toThrow(/una sola línea/)
    expect(() => defineTool({ ...base, problems: ['Igual', 'igual'] })).toThrow(/repetidos/)
    expect(() => defineTool({ ...base, problems: Array.from({ length: 11 }, (_, i) => `p${i}`) })).toThrow(/Máximo 10/)
  })

  it('rechaza nombres no válidos', () => {
    expect(() =>
      defineTool({ name: 'Quick-Scan', tier: 'free', description: 'x', input: z.object({}), handler: () => 1 }),
    ).toThrow(/Quick-Scan/)
  })

  it('rechaza un nivel desconocido', () => {
    expect(() =>
      defineTool({
        name: 'a',
        tier: 'premium' as 'paid',
        description: 'x',
        input: z.object({}),
        handler: () => 1,
      }),
    ).toThrow()
  })

  it('rechaza descripción vacía', () => {
    expect(() =>
      defineTool({ name: 'a', tier: 'paid', description: '  ', input: z.object({}), handler: () => 1 }),
    ).toThrow(/descripción/)
  })

  it('rechaza un input que no es z.object', () => {
    expect(() =>
      defineTool({
        name: 'a',
        tier: 'free',
        description: 'x',
        input: z.string() as unknown as z.ZodObject,
        handler: () => 1,
      }),
    ).toThrow(/z\.object/)
  })

  it('acepta preview solo en herramientas de pago', async () => {
    const base = { name: 'a', description: 'x', input: z.object({ n: z.number() }), handler: () => 1 }
    const t = defineTool({ ...base, tier: 'paid', preview: ({ n }) => `n=${n}` })
    expect(t.preview?.({ n: 2 })).toBe('n=2')
    expect(() => defineTool({ ...base, tier: 'free', preview: () => 'x' })).toThrow(/paid/)
  })

  it('acepta "value" (recortado) solo en herramientas de pago, en una línea y hasta 200 caracteres', () => {
    const base = { name: 'a', tier: 'paid' as const, description: 'x', input: z.object({}), handler: () => 1 }
    expect(defineTool({ ...base, value: '  Incluye los pasos.  ' }).value).toBe('Incluye los pasos.')
    expect(defineTool({ ...base, value: 'x'.repeat(200) }).value).toHaveLength(200)
    expect(defineTool(base)).not.toHaveProperty('value')
    expect(() => defineTool({ ...base, tier: 'free', value: 'x' })).toThrow(/"value".*paid/)
    expect(() => defineTool({ ...base, value: 'x'.repeat(201) })).toThrow(/200 caracteres/)
    expect(() => defineTool({ ...base, value: ' ' })).toThrow(/no puede estar vacío/)
    expect(() => defineTool({ ...base, value: 'una\ndos' })).toThrow(/una sola línea/)
    expect(() => defineTool({ ...base, value: 5 as never })).toThrow(/texto/)
  })

  it('assertToolList detecta nombres repetidos', () => {
    expect(() => assertToolList([ok(), ok()])).toThrow(/repetido/)
    expect(() => assertToolList([ok()])).not.toThrow()
  })
})
