// Ejemplo mínimo para probar `build` de punta a punta: una herramienta gratis, una de pago y la lógica en otro archivo.
import { defineTool } from 'ax-deploy'
import * as z from 'zod'
import { countWords, longestWord } from './src/words.js'

const input = z.object({ text: z.string().meta({ examples: ['uno dos tres'] }) })

export default [
  defineTool({
    name: 'count_words',
    tier: 'free',
    description: 'Cuenta las palabras.',
    input,
    problems: ['¿Cuántas palabras tiene este texto?'],
    handler: async ({ text }) => ({ words: countWords(text) }),
  }),
  defineTool({
    name: 'longest_word',
    tier: 'paid',
    description: 'Busca la palabra más larga.',
    input,
    problems: ['¿Cuál es la palabra más larga?'],
    handler: async ({ text }) => ({ word: longestWord(text) }),
    preview: ({ text }) => `El texto tiene ${countWords(text)} palabras.`,
  }),
]
