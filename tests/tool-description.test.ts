// Descripción que ve el agente en tools/list: descripción del constructor + problemas + aviso de pago (paso 3.7a).
import { describe, expect, it } from 'vitest'
import type { Offer } from '../src/billing/price.js'
import { MAX_AGENT_DESCRIPTION, agentToolDescription } from '../src/generate/tool-description.js'

const offer: Offer = { providerName: 'Polar', prices: [{ amount: 9, currency: 'USD', type: 'one_time' }], testMode: false }

describe('agentToolDescription', () => {
  it('sin problemas ni cobro, la descripción tal cual', () => {
    expect(agentToolDescription({ tier: 'free', description: 'Hace algo.' })).toBe('Hace algo.')
    expect(agentToolDescription({ tier: 'free', description: 'Hace algo.', problems: [] }, offer)).toBe('Hace algo.')
  })

  it('problemas en texto plano, uno por línea, antes del aviso de pago', () => {
    const d = agentToolDescription({ tier: 'paid', description: 'Informe.', problems: ['¿Problema uno?', 'Problema dos.'] }, offer)
    expect(d).toMatch(/^Informe\.\n\nProblems it solves:\n- ¿Problema uno\?\n- Problema dos\.\n\nPaid tool: 9 USD, one-time payment, through Polar\./)
    expect(d).toContain('Calling it without a license is free and safe')
  })

  it('el aviso de pago solo en herramientas de pago con cobro', () => {
    expect(agentToolDescription({ tier: 'free', description: 'X.' }, offer)).not.toContain('Paid tool')
    expect(agentToolDescription({ tier: 'paid', description: 'X.' })).toBe('X.')
  })

  it('con los máximos de defineTool() cabe todo en el tope de Claude Code', () => {
    const problems = Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(200, 'x'))
    const d = agentToolDescription({ tier: 'paid', description: 'd'.repeat(1024), problems }, offer)
    expect(d.length).toBeLessThanOrEqual(MAX_AGENT_DESCRIPTION)
    expect(d.match(/^- /gm)).toHaveLength(10)
  })

  it('si no cabe un problema, se omite entero (nunca a medias) y el aviso de pago se mantiene', () => {
    const problems = Array.from({ length: 30 }, (_, i) => `${i}`.padEnd(200, 'y'))
    const d = agentToolDescription({ tier: 'paid', description: 'Informe.', problems }, offer)
    expect(d.length).toBeLessThanOrEqual(MAX_AGENT_DESCRIPTION)
    for (const line of d.split('\n').filter((l) => l.startsWith('- '))) expect(line).toHaveLength(202)
    expect(d).toContain('Calling it without a license is free and safe')
  })
})
