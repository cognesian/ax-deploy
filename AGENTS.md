# AX-Deploy · reglas para agentes

Proyecto open source de Cognesian (Armando). La fuente de verdad es `docs/SPEC.md`: léela entera antes de tocar nada.

## Qué construimos

La v1 del §2 de `docs/SPEC.md` (columna izquierda) y la v0.3 del §12 (columna «Entra en la v0.3»), con el plan de
pasos del §13. Lo demás (columna derecha del §2, «Fuera de la v0.3», la v0.4 y lo descartado) no se programa, ni como
esqueleto.

## Reglas

1. **Verifica antes de programar.** Antes de usar una librería, API o formato externo, lee su documentación oficial
   actual y anota fecha y URL en `docs/decisiones.md`. Si la especificación no coincide con la realidad, para y avisa.
2. **Paso a paso.** Sigue el §9 (v1) y el §13 (v0.3). Al terminar cada paso: `npm run typecheck`, `npm test`,
   resumen corto, y espera el visto bueno de Armando antes del siguiente.
3. **Cero secretos.** Ninguna clave en el código, en archivos generados, en tests ni en logs. Nunca leas archivos de
   secretos; usa variables de entorno y los `login` de cada herramienta.
4. **Nada público sin Armando.** No ejecutes `npm publish`, `mcp-publisher publish`, `git push` ni crees releases sin
   su orden explícita en el chat.
5. **Explica para un no desarrollador.** Armando es Arquitecto Técnico, no programador: cuando le resumas, di qué
   hace cada pieza y cómo comprobarlo, sin jerga innecesaria.

## Stack

TypeScript 5, Node 22+, ESM · `commander` + `@clack/prompts` · `zod` · `@modelcontextprotocol/server` (SDK MCP v2) ·
`esbuild` · `vitest`.
Licencia Apache-2.0.

## Comandos

- Tipos: `npm run typecheck`
- Tests: `npm test`
