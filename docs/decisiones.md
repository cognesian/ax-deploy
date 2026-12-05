# Decisiones técnicas

Formato: fecha · decisión · fuente consultada (URL).

- 2026-12-05 · Alcance v1 recortado, repositorio propio y público, Polar como única pasarela · decisión de Armando.

## Paso 0.1 · Base

- 2026-12-05 · **TypeScript `~5.9.3`** (última 5.x). En npm la última es 7.0.2 y la documentación ya habla de 6.0, pero
  la SPEC fija «TypeScript 5»: me quedo en 5.9 y lo dejo a decisión de Armando si quiere subir ·
  `npm view typescript` · https://www.typescriptlang.org/docs/handbook/modules/reference.html
- 2026-12-05 · `module`/`moduleResolution: "nodenext"` (la documentación dice que node16/node18/nodenext son las únicas
  opciones correctas para Node) e importaciones relativas con extensión `.js`; `verbatimModuleSyntax` activado ·
  https://www.typescriptlang.org/docs/handbook/modules/reference.html ·
  https://www.typescriptlang.org/tsconfig/#module · https://www.typescriptlang.org/tsconfig/#verbatimModuleSyntax
- 2026-12-05 · `target`/`lib` ES2024 (para `String.prototype.isWellFormed`, disponible en Node 22).
- 2026-12-05 · **Zod `^4.6.7`** (Zod 4 estable; pide TS ≥ 5.5 y `strict: true`). Importación `import * as z from "zod"`
  como en la documentación. `z.toJSONSchema()` existe (draft 2020-12 por defecto) y servirá en 0.3. El SDK MCP 1.32.2
  acepta `zod ^3.25 || ^4.0`, así que no hay conflicto · https://zod.dev/ · https://zod.dev/api ·
  https://zod.dev/json-schema · `npm view @modelcontextprotocol/sdk peerDependencies`
- 2026-12-05 · `handler` es una función TypeScript normal, no `z.function()` (en Zod 4 ese API cambió y no hace falta) ·
  https://zod.dev/api
- 2026-12-05 · **Vitest `^5.1.2`**: pide Node ≥ 22.12, así que `engines.node` es `>=22.12.0` (la SPEC dice «Node
  22+»; es compatible). Script `vitest run`, tests en `tests/**/*.test.ts` vía `vitest.config.ts` ·
  https://vitest.dev/guide/ · https://vitest.dev/config/include
- 2026-12-05 · `@types/node ^22` (tipos de la versión mínima que soportamos, no de la 26).
- 2026-12-05 · `commander`, `@clack/prompts` y `@modelcontextprotocol/sdk` no se instalan aún: llegan en 0.3/0.5,
  cuando se usen (y se verificarán entonces).
- 2026-12-05 · Licencia: texto oficial Apache-2.0 · https://www.apache.org/licenses/LICENSE-2.0.txt
- 2026-12-05 · Nombres de herramienta: regla propia conservadora `^[a-z][a-z0-9_]{0,63}$`. Se contrastará con la
  especificación MCP en 0.3.
- 2026-12-05 · `package.json` con `"private": true` como seguro contra un `npm publish` accidental; se quitará al
  publicar, con orden de Armando.

## Paso 0.2 · Recibo y configuración

- 2026-12-05 · El `input_hash` es SHA-256 (hex) del input en **JSON canónico RFC 8785 (JCS)**: claves ordenadas por
  unidades UTF-16, sin espacios, números y cadenas como `JSON.stringify`; error con NaN/Infinity y surrogates sueltos.
  Implementación propia (~40 líneas, sin dependencia) · https://www.rfc-editor.org/rfc/rfc8785
- 2026-12-05 · Hash con `crypto.createHash('sha256')…digest('hex')` (API estable desde siempre) ·
  https://nodejs.org/api/crypto.html#cryptocreatehashalgorithm-options
- 2026-12-05 · `timestamp_utc` en ISO 8601 (`Date.toISOString()`); la hora se puede inyectar para tests reproducibles.
- 2026-12-05 · Configuración del constructor en `ax.config.json` (nombre del archivo: decisión propia, la SPEC no lo
  fija). Esquema estricto: rechaza campos desconocidos, para que nadie meta un secreto por error. `mcpName` y los datos
  de Polar se añadirán en 0.3 y 0.4, tras verificar su documentación.
- 2026-12-05 · Licencia del comprador leída solo de `AX_LICENSE_KEY` (§5); nunca se registra ni se escribe.
