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

  it('assertToolList detecta nombres repetidos', () => {
    expect(() => assertToolList([ok(), ok()])).toThrow(/repetido/)
    expect(() => assertToolList([ok()])).not.toThrow()
  })
})
