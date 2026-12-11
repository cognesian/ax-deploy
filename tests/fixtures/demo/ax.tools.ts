import { defineTool } from 'ax-deploy'
import * as z from 'zod'

export default [
  defineTool({
    name: 'quick_scan',
    tier: 'free',
    description: 'Devuelve el dominio de una URL.',
    input: z.object({
      url: z.url().describe('Página a revisar.').meta({ examples: ['https://www.example.eu'] }),
      deep: z.boolean().optional(),
    }),
    problems: ['¿De qué dominio es esta URL?', 'Which domain does this link point to?'],
    handler: async ({ url }) => ({ domain: new URL(url).hostname }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }),
  defineTool({
    name: 'full_report',
    tier: 'paid',
    description: 'Informe completo.',
    input: z.object({ url: z.url() }),
    handler: async () => ({ secret: 'nunca debería verse sin pagar' }),
    preview: ({ url }) => `Vista previa gratuita de ${new URL(url).hostname}.`,
  }),
  defineTool({
    name: 'always_fails',
    tier: 'free',
    description: 'Falla siempre, para probar errores.',
    input: z.object({}),
    handler: () => {
      throw new Error('fallo controlado')
    },
  }),
]
