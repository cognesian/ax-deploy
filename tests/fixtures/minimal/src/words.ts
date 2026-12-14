const words = (text: string): string[] => text.split(/\s+/).filter(Boolean)

export const countWords = (text: string): number => words(text).length

export const longestWord = (text: string): string =>
  words(text).reduce((longest, w) => (w.length > longest.length ? w : longest), '')
