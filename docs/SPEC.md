# AX-Deploy — Especificación v1 (Fase 0 recortada)

> Fuente de verdad del proyecto desde el 2026-12-05. Sustituye a «Especificación Ejecutable AX-Deploy (Claude Code)»
> (Gemini, dic 2026), que queda como banco de ideas para la v2. Firmado por Armando el 2026-12-05: alcance
> recortado, repositorio propio y público, Polar como única pasarela de la v1. Nombre `ax-deploy` libre en npm.

## 1. Qué es

**AX-Deploy** es un CLI open source que toma las herramientas de un constructor (vibecoder o desarrollador) y las
convierte en un producto que los agentes (Claude Code, Codex, Cursor…) **encuentran, usan y pagan**.

1. **Despliegue:** empaqueta las herramientas como servidor MCP listo para `npx`.
2. **Descubrimiento:** genera la documentación para agentes y lo publica en el Official MCP Registry.
3. **Monetización:** herramientas gratis y de pago; las de pago devuelven `PAYMENT_REQUIRED` con enlace de Polar y
   se desbloquean con una licencia válida.

## 2. Alcance

| Entra en la v1 | Se queda para después |
|---|---|
| Solo TypeScript (Node 22+, ESM) | Python / `uvx` |
| Modo local: paquete npm con `npx` (MCP por stdio) | Serverless, Docker/VPS |
| `server.json` + Official MCP Registry | Glama, Docker MCP Catalog, mcp.so |
| `llms.txt`, `SKILL.md`, `README.md` | `agent.json`, motores GEO de terceros |
| `BillingAdapter` + **un** adaptador: Polar | x402, Skyfire, Crossmint, MercadoPago, Lemon Squeezy, Stripe |
| Recibo `audit_receipt` SHA-256 | Firma Ed25519 |
| Secretos solo en variables de entorno del sistema | Bóveda (OneCLI u otra) |
| Publicación con confirmación humana | Ecosystem Radar (CRON 24/7 + HITL) |
| | Agente QA con LLM en sandbox |

Nada de la columna derecha se programa en la v1, ni como esqueleto vacío.

## 3. Reglas innegociables

1. **Verifica antes de programar.** Antes de escribir código contra una API, SDK o formato externo
   (SDK MCP v2 `@modelcontextprotocol/server`, `server.json`, `mcp-publisher`, API y licencias de Polar), lee su documentación
   oficial actual y anota la URL en `docs/decisiones.md`. Si esta especificación no coincide con la documentación
   real, **para y avisa**; no inventes la API.
2. **Determinismo fuera del LLM.** Empaquetado, validación (Zod), recibo y verificación de licencia son código
   determinista. AX-Deploy no llama a ningún LLM en la v1.
3. **El constructor declara, no adivinamos.** Las herramientas se declaran con `defineTool()`; no se analiza código
   arbitrario para descubrir funciones.
4. **Cero secretos en archivos.** Ninguna clave en el repositorio, en lo generado ni en logs. npm y el registro usan
   sus propios `login`; Polar, variables de entorno.
5. **Nada público sin confirmación.** `publish` ensaya por defecto (`--dry-run`) y solo publica con `--confirm` o un
   «sí» interactivo, tras mostrar el resumen.
6. **Pequeño y probado.** Cada paso termina con `npm run typecheck` y `npm test` en verde.

## 4. Experiencia del constructor

```bash
npx ax-deploy init      # asistente: nombre, descripción, qué es gratis y qué de pago, producto de Polar
npx ax-deploy build     # genera servidor MCP, server.json, llms.txt, SKILL.md y README en ./ax-dist
npx ax-deploy test      # arranca el servidor, lista herramientas, prueba gratis/pago y el recibo
npx ax-deploy publish   # ensayo por defecto; con --confirm publica en npm y en el Official MCP Registry
```

Declaración (`ax.tools.ts` en el proyecto del constructor):

```ts
import { defineTool } from 'ax-deploy'
import { z } from 'zod'

export default [
  defineTool({
    name: 'quick_scan', tier: 'free',
    description: 'Lista los dominios externos que reciben la IP del visitante.',
    input: z.object({ url: z.string().url() }),
    handler: async ({ url }) => { /* … */ },
  }),
  defineTool({
    name: 'full_report', tier: 'paid',
    description: 'Informe completo con riesgo RGPD y cómo corregir cada recurso.',
    input: z.object({ url: z.string().url() }),
    handler: async ({ url }) => { /* … */ },
  }),
]
```

## 5. Monetización v1 (Polar)

- `BillingAdapter`, contrato estable para enchufar más pasarelas en la v2:
  - `id`, `mode: 'human_checkout' | 'm2m_autonomous'`
  - `createPaymentChallenge({ toolName, productRef }) → { checkoutUrl?, instructions }`
  - `verifyAuthorization({ licenseKey? }) → { authorized, tier }`
- Adaptador `polar`: enlace de compra y verificación de la licencia que entrega Polar. **Comprobar en la
  documentación de Polar** cómo se emiten y validan las licencias antes de programarlo.
- El comprador guarda su licencia en una variable de entorno (`AX_LICENSE_KEY`).
- Precio en `billing.price` (`amount`, `currency` ISO 4217, `type: "one_time"`; añadido en 0.1.1). AX-Deploy añade a
  la descripción de cada herramienta `paid` (y a SKILL.md, llms.txt, README y `PAYMENT_REQUIRED`) el precio, la
  pasarela y que llamarla sin licencia es gratis y seguro: solo devuelve `PAYMENT_REQUIRED`; nunca cobra sola.
- `defineTool()` admite `annotations` MCP opcionales (`readOnlyHint`, `openWorldHint`…), declaradas por el constructor.
- Herramienta `paid` sin licencia válida → resultado estructurado, no excepción:

```json
{
  "status": "PAYMENT_REQUIRED",
  "preview": "Detectados 4 recursos externos que exponen la IP del visitante.",
  "unlock": {
    "provider": "polar",
    "checkout_url": "https://…",
    "price": { "amount": 9, "currency": "USD", "type": "one_time" },
    "instructions_for_agent": "Muestra este enlace al usuario. Tras comprar, guarda la licencia en AX_LICENSE_KEY y reinicia el servidor MCP."
  }
}
```

- Toda respuesta lleva `audit_receipt`: `input_hash` (SHA-256 del input canónico), `ruleset_version`,
  `timestamp_utc`, `tool`, `package_version`.

## 6. Descubrimiento v1

- `package.json` generado con `mcpName: "io.github.<usuario>/<servidor>"` (namespace ligado a su GitHub).
- `server.json` según el esquema oficial vigente (verificar URL y versión del esquema antes de generarlo).
- Publicación en este orden: `npm publish` y después `mcp-publisher publish` (el registro solo guarda metadatos; el
  paquete debe existir antes en npm).
- `llms.txt` y `SKILL.md`: cortos, sin marketing: qué hace cada herramienta, cuándo usarla, su input y un ejemplo.
- Respuestas compactas: `test` avisa si una respuesta supera ~1.500 tokens.

## 7. Estructura del repositorio

```
ax-deploy/
├── AGENTS.md             # reglas para agentes (CLAUDE.md apunta aquí)
├── README.md · LICENSE (Apache-2.0) · package.json · tsconfig.json
├── docs/
│   ├── SPEC.md           # este documento
│   └── decisiones.md     # cada decisión técnica con fecha y fuente consultada
├── src/
│   ├── cli/              # index.ts (commander), init.ts (@clack/prompts), build.ts, test.ts, publish.ts
│   ├── core/             # types.ts (Zod), define-tool.ts, receipt.ts, config.ts
│   ├── generate/         # mcp-server.ts, server-json.ts, llms-txt.ts, skill-md.ts, readme.ts
│   └── billing/          # interface.ts, polar.ts
├── examples/rgpd-asset-check/
└── tests/
```

## 8. Herramienta de demostración (dogfooding)

`rgpd-asset-check`, nacida de la regla `RULE_ZERO_EXTERNAL_ASSET_PING` (MASTER_00):

- `quick_scan` (gratis): dada una URL, lista los dominios externos que cargan recursos (fuentes, scripts, CDNs) y que
  por tanto reciben la IP del visitante.
- `full_report` (pago): lo anterior + tipo de recurso, riesgo RGPD y cómo alojarlo en local.

Determinista, útil para cualquier web europea y primera pieza de la futura Suite de Compliance.

## 9. Plan de construcción

- **0.1 Base:** repo, `package.json`, `tsconfig.json`, `AGENTS.md`, licencia, `core/types.ts` y `defineTool()`.
- **0.2 Recibo y configuración:** `receipt.ts` (SHA-256 determinista y reproducible) y `config.ts`.
- **0.3 Generador:** servidor MCP por stdio (SDK MCP v2, `@modelcontextprotocol/server`; cambio aprobado
  el 2026-12-05, ver `docs/decisiones.md`), `server.json`, `llms.txt`, `SKILL.md`,
  `README.md`. Comando `build`.
- **0.4 Cobro:** `BillingAdapter` + adaptador Polar + `PAYMENT_REQUIRED`.
- **0.5 Comandos `init`, `test` y `publish`** (ensayo por defecto, confirmación humana para publicar).
- **0.6 Demostración:** `examples/rgpd-asset-check` empaquetada con AX-Deploy.
- **0.7 Prueba final** (§10).

Tras cada paso: `npm run typecheck`, `npm test` y un resumen breve antes de seguir.

## 10. Terminado = esta prueba, grabada en vídeo

1. `ax-deploy build` y `test` sobre `rgpd-asset-check` en verde.
2. Publicado en npm y en el Official MCP Registry, con confirmación de Armando.
3. En una sesión **nueva** de Claude Code, sin decirle dónde está, Armando pide «revisa si la web X filtra la IP de
   sus visitantes a terceros»: el agente encuentra y usa `quick_scan`.
4. Al pedir el informe completo, recibe `PAYMENT_REQUIRED` con el enlace de Polar y se lo muestra.
5. Con una licencia de prueba de Polar, `full_report` funciona y devuelve su `audit_receipt`.

Si el punto 3 falla, ese es el primer trabajo de la v1.1: el descubrimiento es el pilar que más vale demostrar.

## 11. Prompt de arranque (para Claude Code, abierto en la carpeta del repo)

```text
Lee entero docs/SPEC.md y AGENTS.md. Construimos AX-Deploy v1, solo el alcance de la columna izquierda del §2.
Empieza por el Paso 0.1 y el 0.2. Antes de usar cualquier librería o formato externo, consulta su documentación
oficial actual y anótala en docs/decisiones.md; si algo de la especificación no coincide, para y avísame.
Al terminar 0.1 y 0.2, ejecuta npm run typecheck y npm test, enséñame el resultado y espera mi visto bueno.
```
