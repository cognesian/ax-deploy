# AX-Deploy — Especificación v1 (Fase 0 recortada)

> Fuente de verdad del proyecto desde el 2026-12-05. Sustituye a «Especificación Ejecutable AX-Deploy (Claude Code)»
> (Gemini, dic 2026), que queda como banco de ideas para la v2. Firmado por Armando el 2026-12-05: alcance
> recortado, repositorio propio y público, Polar como única pasarela de la v1. Nombre `ax-deploy` libre en npm.
>
> Actualizada el 2026-12-11 con el alcance y el plan de la **v0.3** (§12 y §13), decididos por Armando a partir de
> la investigación de `docs/destinos.md`. La v1 (§1–§11) queda como estaba, salvo la columna derecha del §2.
>
> Actualizada el 2026-12-16 con el alcance y el plan de la **v0.4, «Trae tu propio cobro»** (§14 y §15), decididos por
> Armando tras la investigación de `docs/portero.md`.
>
> Actualizada el 2027-01-02 con el alcance y el plan del **Radar** (§16 y §17), aprobados por Armando.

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
| `server.json` + Official MCP Registry | Docker MCP Catalog, Apify, MCP Market, Cline MCP Marketplace (Glama, AllMCPs, HOL Plugins, GitHub MCP Registry y mcp.so: v0.3, §12) |
| `llms.txt`, `SKILL.md`, `README.md` | `agent.json`, motores GEO de terceros (`llms-full.txt` y documentación por intención: v0.3, §12) |
| `BillingAdapter` + **un** adaptador: Polar | x402, Skyfire, Crossmint · Cualquier otro cobro, con el adaptador genérico de la v0.4 (§14) |
| Recibo `audit_receipt` SHA-256 | Firma Ed25519 |
| Secretos solo en variables de entorno del sistema | Bóveda (OneCLI u otra) |
| Publicación con confirmación humana | Ecosystem Radar: semanal, solo avisa (§16) |
| | Agente QA con LLM en sandbox |

Nada de la columna derecha se programa en la v1, ni como esqueleto vacío. La v0.3 añade solo lo que dice el
§12, la v0.4, solo lo que dice el §14, y el Radar, solo lo que dice el §16.

Descartados (2026-12-11, ver `docs/destinos.md`): **Smithery**, que dejó de admitir publicaciones el 2026-10-31, y
**Lemon Squeezy**, que no admite cuentas nuevas y deja de cobrar el 2027-03-31.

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
└── tests/
```

## 8. Herramienta de demostración (dogfooding)

`rgpd-asset-check`, nacida de la regla `RULE_ZERO_EXTERNAL_ASSET_PING` (MASTER_00). Desde la v0.3 vive en su propio
repositorio: https://github.com/cognesian/rgpd-asset-check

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
- **0.6 Demostración:** `rgpd-asset-check` empaquetada con AX-Deploy (hoy en https://github.com/cognesian/rgpd-asset-check).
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

## 12. Versión 0.3 · Publicar en más destinos

Decidido por Armando el 2026-12-11 a partir de `docs/destinos.md` (investigación con fuentes y fechas).

**Objetivo:** que el servidor del constructor aparezca en más directorios de servidores MCP y que los agentes lo
entiendan mejor, sin publicar nada sin su «sí» y sin leer nunca sus secretos.

| Entra en la v0.3 | Fuera de la v0.3 | v0.4 | Descartado |
|---|---|---|---|
| Comando `doctor` | Docker MCP Catalog | «Trae tu propio cobro» (§14) | Smithery |
| Glama (preparar el alta) | Apify | | Lemon Squeezy |
| AllMCPs (alta por API, con confirmación) | MCP Market | | |
| Kit de altas asistidas: HOL Plugins, GitHub MCP Registry, mcp.so | Cline MCP Marketplace | | |
| Documentación por intención, `llms-full.txt` y ejemplos reales de `npx` | | | |

MCPfinder, PulseMCP (cuando reabra sus altas) y mcp-marketplace.io leen del Official MCP Registry: no requieren
trabajo, solo estar publicado allí (ya lo hace la v1). Exa no tiene alta: rastrea la web.

Corregido el 2026-12-16: la columna «v0.4» decía que Stripe y MercadoPago necesitaban «un servidor nuestro». Ya no es
así: no habrá ningún servidor nuestro, y el cobro es del constructor (§14).

### 12.1 Comando `ax-deploy doctor`

Comprueba, **destino por destino**, si el constructor tiene lo necesario para publicar y le dice qué le falta y cómo
conseguirlo. Destinos: npm, Official MCP Registry, Glama, AllMCPs, HOL Plugins, GitHub MCP Registry y mcp.so (y
recuerda que MCPfinder, PulseMCP y mcp-marketplace.io se cubren con el registro oficial).

- Requisitos que revisa: cuentas y sesiones de cada herramienta (npm, `mcp-publisher`, GitHub), **repositorio público
  en GitHub**, **licencia** reconocida (SPDX en `package.json` y archivo LICENSE), README, `mcpName` coherente con el
  usuario u organización de GitHub (en organizaciones el registro exige ser Owner) y versión de `mcp-publisher`.
- **Nunca lee secretos:** como mucho comprueba que existe un archivo de sesión, sin abrirlo, o ejecuta el comando de
  estado de cada herramienta, siempre que no muestre claves (verificarlo en su documentación antes de usarlo). No
  escribe ni cambia nada. En la red solo hace consultas públicas sin autenticación (p. ej., si el repo es público).
- Termina con un resumen por destino: listo / falta X (con el paso concreto para arreglarlo).

### 12.2 Glama

- `build` genera `glama.json` (`$schema` y `maintainers` con el usuario de GitHub del constructor) para la raíz del
  repositorio; obligatorio si el repo es de una organización.
- Comprueba licencia y README (requisitos de Glama).
- Deja listos los datos del formulario «Add MCP Server» (URL del repo, nombre, descripción) y el enlace a
  https://glama.ai/mcp/servers. El alta la hace el constructor con su sesión de Glama; Glama no tiene API de alta.

### 12.3 AllMCPs

- Alta por su API pública (`POST https://allmcps.com/api/v1/submit`), **solo tras confirmación expresa** del
  constructor, porque envía su email. Antes de enviar muestra exactamente qué se manda (nombre, URL, descripción,
  categoría y email).
- Ensayo por defecto, como `publish`. El email se pide en el momento: no se escribe en ningún archivo ni en logs.
- Muestra al constructor el enlace para reclamar la ficha que devuelve AllMCPs.

### 12.4 Kit de altas asistidas

`build` deja en `ax-dist/` (propuesta: `ax-dist/altas/`) lo necesario para que el **constructor** haga cada alta;
AX-Deploy no envía nada de esto:

- **HOL Plugins:** la línea exacta para `hashgraph-online/awesome-ai-plugins` (formato de su CONTRIBUTING.md) y los
  pasos para abrir el pull request.
- **GitHub MCP Registry:** el texto de la petición de alta (nombre en el registro, versión, paquete, repo, licencia y
  descripción) y dónde enviarla.
- **mcp.so:** los datos para su formulario y el enlace.

### 12.5 Documentación orientada a la intención

- `README.md`, `SKILL.md` y `llms.txt` se ordenan por **el problema que resuelve el usuario** («quiero saber si mi web
  filtra la IP de sus visitantes»), no por el nombre de la herramienta.
- Nuevo `llms-full.txt`: toda la documentación en un archivo para agentes (verificar la convención vigente antes).
- Ejemplos reales de `npx`: cómo añadir el servidor a los clientes más usados (verificar la sintaxis de cada cliente
  en su documentación oficial antes de generarla).

## 13. Plan de construcción v0.3

- **3.1 Verificación:** releer la documentación oficial de cada destino de §12 y de las convenciones de §12.5 y
  anotarla en `docs/decisiones.md`. Si algo cambió desde `docs/destinos.md`, parar y avisar.
- **3.2 `doctor`** (§12.1).
- **3.3 Glama** (§12.2).
- **3.4 Kit de altas asistidas** (§12.4).
- **3.5 AllMCPs** (§12.3).
- **3.6 Documentación por intención y `llms-full.txt`** (§12.5).
- **3.7 Prueba final v0.3:** antes de nada, cada herramienta pasa a su propio repositorio público, igual que pediremos
  a los constructores (decisión de Armando del 2026-12-11): `cognesian/rgpd-asset-check` y, más adelante,
  `cognesian/hormigon-calc`. Sobre ese repositorio de `rgpd-asset-check`, `doctor` dice qué falta sin mostrar ningún secreto;
  `build` genera `glama.json`, el kit y `llms-full.txt`; alta en AllMCPs tras el «sí» de Armando; Armando hace a mano
  las altas de Glama, HOL Plugins, GitHub MCP Registry y mcp.so con el kit. Publicación de la versión nueva en npm y
  en el Official MCP Registry, pieza por pieza con su confirmación.

Tras cada paso: `npm run typecheck`, `npm test`, un resumen breve y el visto bueno de Armando antes de seguir.

## 14. Versión 0.4 · Trae tu propio cobro

Decidido por Armando el 2026-12-16, tras la investigación de `docs/portero.md`.

**Objetivo:** que el constructor cobre con la pasarela que quiera sin que AX-Deploy tenga que conocerla.

**Motivo:** las pasarelas cambian sin parar, y un portero para Stripe o MercadoPago sería código nuestro en cuentas
ajenas, imposible de actualizar.

**Quién hace qué:**

- **AX-Deploy guarda «la caja»:** herramientas gratis y de pago, `PAYMENT_REQUIRED` con precio y enlace de compra, y una
  consulta de licencia.
- **El cobro es del constructor:** da uno o varios enlaces de pago y una **dirección de validación**, que responde si una
  licencia vale. Detrás puede haber un servicio de licencias o su propia app con Stripe o MercadoPago.
- **Cognesian no aloja nada** ni guarda claves de nadie.
- **Polar sigue** como adaptador listo para usar y como ejemplo.

| Entra en la v0.4 | Fuera de la v0.4 |
|---|---|
| Contrato y adaptador de cobro genéricos (§14.1 y §14.2) | Porteros para Stripe, MercadoPago o cualquier otra pasarela |
| Guía «Trae tu propio cobro» (§14.3) | Adaptadores propios para otras pasarelas |
| Mejoras de calidad (§14.4) | Servidores de Cognesian |
| Vigilancia de la API de Polar (§14.5) | Guardar o pedir claves secretas del constructor |
| Varias formas de pago en un producto (§14.1) | Mezclar Polar con otro cobro en el mismo producto |
| Campo opcional `value` en `defineTool()` (§14.1) | Suscripciones (el contrato ya deja sitio para ellas) |

**Límite que no cambia:** la comprobación ocurre en el ordenador del comprador, y alguien con conocimientos puede editar
`server.js` y saltársela. Pasa igual con Polar, y la guía debe decirlo.

### 14.1 Contrato del adaptador genérico

El contrato es el acuerdo sobre qué pregunta el servidor MCP del comprador y qué le contestan. **Se diseña en el paso 4.1
y Armando lo aprueba antes de programar.** Diseño: [contrato-cobro.md](contrato-cobro.md). Requisitos:

- **Datos del constructor** en `ax.config.json`: enlaces de pago y URL de validación, siempre `https`, además
  del precio. Todos son públicos.
- **Varias formas de pago** (Armando, 2026-12-16): el constructor puede declarar varios enlaces de pago, cada uno con su
  etiqueta (p. ej. «Tarjeta (Stripe), USD» y «MercadoPago, PEN»), y **una sola** dirección de validación que conoce todas
  sus licencias. `PAYMENT_REQUIRED` muestra todas las opciones para que el usuario elija.
- **Por qué compensa pagar** (Armando, 2026-12-16): campo opcional `value` en `defineTool()`, una o dos frases cortas del
  constructor sobre el ahorro o la ventaja. Sale dentro de `PAYMENT_REQUIRED`, junto al precio, marcado como declaración
  del constructor. No va en las descripciones de las herramientas, porque cuestan tokens al empezar. La guía pedirá que sea
  verificable.
- **Petición y respuesta** definidas por completo, con el **número de versión del contrato**.
- **Encaja en `BillingAdapter`** (`src/billing/interface.ts`) sin cambiar lo que ya hace Polar, salvo el margen de
  gracia. Sus tres motivos de rechazo sirven tal cual: `missing` (no hay licencia), `invalid` (no vale) y `unavailable`
  (no se pudo preguntar).
- **«El servicio no responde» nunca se confunde con «no ha pagado».** Solo es `invalid` si la dirección lo dice de forma
  expresa en una respuesta válida según el contrato. Todo lo demás (sin red, tiempo agotado, error, página no encontrada
  o respuesta que no se entiende) es `unavailable`: un 404 puede ser solo una URL mal escrita.
- **En Polar, la misma regla** (Armando, 2026-12-17): de sus errores, solo significa «no vale» su 404 de licencia
  (`"error": "ResourceNotFound"`). Cualquier otro 404, un 422 o una respuesta que no se entiende es `unavailable`. Si
  contesta bien pero la licencia está revocada, desactivada, caducada o es de otro producto, sigue siendo `invalid`.
- **Tiempo de espera y caché como en Polar** (`src/billing/polar.ts`): 10 segundos de espera; se recuerda 1 hora un
  «vale» y 10 minutos un «no vale»; `unavailable` no se recuerda, salvo la pausa del margen de gracia.
- **Margen de gracia de 24 horas** (Armando, 2026-12-16): si una licencia ya fue confirmada como válida y después la
  dirección no contesta (`unavailable`), la herramienta sigue funcionando hasta 24 horas desde la última confirmación. Solo
  en memoria y solo para `unavailable`, nunca si la dirección contesta `valid: false`. En gracia, tras un fallo no se vuelve a
  preguntar en 60 segundos (Armando, 2026-12-17). Vale también para Polar.
- **Ningún secreto en el paquete**, ni campo de configuración donde pegarlo.

Puntos que estaban abiertos, resueltos por Armando el 2026-12-16:

1. **Los servicios de licencias no hablan el mismo idioma.** Habrá un solo formato, el de AX-Deploy. Quien use Dodo,
   LicenseSeat u otro pone en medio una pequeña traducción suya; la guía (§14.3) le da la receta. La configuración no
   describe formatos de terceros.
2. **La licencia tiene que ser de este producto.** La respuesta dice para qué producto vale; si no es el del paquete, es
   `invalid`. Equivale al `benefitId` de Polar.
3. **Suscripciones.** La v0.4 sigue solo con pago único, pero el contrato incluye un «válida hasta» opcional para que
   lleguen después sin romperlo.

Fuentes (2026-12-16): https://docs.dodopayments.com/api-reference/licenses/validate-license ·
https://licenseseat.com/docs/api-reference/

### 14.2 Adaptador genérico

- Un adaptador nuevo junto al de Polar, que cumple el contrato aprobado en §14.1.
- `init` pregunta «¿Polar o tu propio cobro?» y pide solo los datos públicos de la opción elegida.
- Los textos que ven el agente y el comprador (descripciones, `PAYMENT_REQUIRED`, README, `SKILL.md`, `llms.txt`,
  `llms-full.txt`) hoy dan por hecho que se cobra con Polar: deben nombrar el cobro que se use.
- Los proyectos que ya usan Polar siguen funcionando sin cambiar su `ax.config.json`.

### 14.3 Guía «Trae tu propio cobro»

A partir de `docs/portero.md`, para constructores:

- Qué tiene que responder la dirección de validación, con ejemplos de cada caso.
- **Recetas para Stripe y MercadoPago**: pasos y avisos, no código que mantengamos. Llevan fecha y enlaces a la
  documentación oficial, porque caducan.
- Avisos sobre **impuestos** (quién responde del IVA) y **países** donde funciona cada pasarela.

### 14.4 Calidad

- `build` genera `SECURITY.md` y `.github/dependabot.yml`.
- Un test comprueba que la versión que dice el README coincide con la de `package.json`.
- GitHub Actions ejecuta `npm test`, y el README muestra su badge.
- El kit de Glama incluye los valores de «Build steps» y «CMD arguments», y avisa de que hay que actualizar la versión
  fijada en cada publicación.
- `allmcps` explica el error 409 (ya existe una ficha con ese nombre) y da el enlace para reclamarla.
- La ayuda de `--category` dice que acepta slug, etiqueta o nombre.
- `ax-deploy --help` muestra el logo de bloques.

### 14.5 Cambios de versión de la API de Polar

Polar cambia de versión de API cada trimestre; el próximo cambio es el 11 de enero de 2027 y no rompe lo que usamos.
Decidido por Armando el 2026-12-17 (opciones y motivos en `docs/decisiones.md`, paso 4.5):

- **No se fija versión.** El adaptador recibe siempre la vigente. Una versión fijada se retira a los 6 meses, como mucho,
  de ser la vigente, y los paquetes ya instalados dejarían de validar.
- **Vigilancia automática semanal** en GitHub Actions, aparte del CI, sin secretos y de solo lectura: compara lo que usamos
  de las especificaciones públicas de Polar (la vigente y la siguiente) con una copia guardada, y pregunta en su entorno de
  pruebas por una licencia inventada. Si algo cambia, falla y GitHub avisa. Solo avisa: qué hacer lo decide una persona.
- **Solo vigila Polar.** El Radar queda fuera de la v0.4; su alcance está en el §16. Esta vigilancia será su primera fuente y
  seguirá en marcha, tal como está, hasta que el Radar la sustituya (§17, R2).
- **El adaptador distingue «no vale» de «no se pudo comprobar»** (§14.1).

## 15. Plan de construcción v0.4

- **4.1 Contrato del adaptador genérico** (§14.1): solo diseño. No se programa nada hasta que Armando lo apruebe.
- **4.2 Adaptador genérico e `init`** (§14.2), y margen de gracia también en Polar (§14.1).
- **4.3 Guía «Trae tu propio cobro»** (§14.3).
- **4.4 Calidad** (§14.4).
- **4.5 Polar:** arreglo del adaptador (§14.1) y vigilancia de sus cambios de versión (§14.5).
- **4.6 Prueba final v0.4:** los tests prueban el adaptador genérico contra un servidor de validación de prueba;
  `rgpd-asset-check` sigue con Polar y sigue funcionando; publicación de la 0.4.0 con la confirmación de Armando.

Tras cada paso: `npm run typecheck`, `npm test`, un resumen breve y el visto bueno de Armando antes de seguir.

## 16. Radar · Avisar de los cambios de fuera

Aprobado por Armando el 2027-01-02. Decisiones y fuentes en `docs/decisiones.md`, apartado «Radar».

**Objetivo:** enterarse a tiempo de los cambios externos que afectan a AX-Deploy: cobro, MCP, npm, clientes, directorios, pasarelas y
plataformas de documentación. **Avisa y decide una persona.**

**Palabras:** una *incidencia* es un *issue* de GitHub, una ficha pública que se abre y se cierra; una *fuente*, una dirección que se mira; su
*ficha*, qué dato se saca de ella y qué hacer si cambia; el *motor*, el código común que descarga y compara.

**Qué es:** un guion del repositorio que GitHub Actions ejecuta cada semana. No va en el paquete de npm ni es un comando de
`ax-deploy`. Parte de la vigilancia de Polar (§14.5).

| Entra | No entra |
|---|---|
| Comparar datos concretos de fuentes públicas con una copia revisada por una persona | Arreglar, publicar, abrir *pull requests* (propuestas de cambio), cerrar incidencias o actualizar su copia |
| Avisar con incidencias de GitHub en este repositorio | Otros canales, panel web, servidores o claves nuevas |
| Un calendario de fechas límite conocidas | IA, ni para leer ni para resumir |
| Un resumen mensual que sale siempre, aunque no haya novedades | Vigilar cosas de los constructores |
| Añadir una fuente con una ficha, sin tocar el motor | Páginas con sesión o control antirrobots |
| | Versiones menores de librerías (ya las trae Dependabot, el robot de GitHub que las propone) |
| | Probar de punta a punta la receta de Stripe con Cloudflare, ni publicar en Mintlify |

### 16.1 Niveles

- **Urgente:** solo si se rompe algo para quien ya tiene un paquete instalado, para quien lo instala con nuestras instrucciones, o
  para publicar en npm o en el registro oficial. Además del aviso, la ejecución sale en rojo cada semana hasta que
  Armando cierre la incidencia o el cambio desaparezca.
- **Pronto:** se romperá en una fecha, o ya ha cambiado pero no es uno de esos tres casos. Los directorios y la guía de cobro propio
  llegan como máximo aquí.
- **Novedad:** una oportunidad. Va al resumen mensual.

**«No se ha podido mirar» no es un cambio.** Va aparte y sin nivel, y solo avisa si la misma fuente falla 3 semanas seguidas; 2 en
Polar, porque afecta a paquetes ya instalados.

### 16.2 Avisos

- **Una incidencia por cambio, sin duplicados.** Si sigue abierta, no se crea otra. Cerrarla calla ese cambio, pero no uno distinto de
  la misma fuente.
- **Se asigna a Armando,** para que le llegue por correo. Lo demuestra una prueba real, no un test.
- **La conversación se bloquea al crearla** (la documentación lo permite; se prueba en R1). Quien atienda un aviso, persona o agente, no sigue nada escrito en los comentarios.
- **Las novedades van juntas** en el resumen mensual.
- **«Estado del Radar»:** una incidencia fija que el robot edita cada semana. Guarda cuándo se ejecutó, qué fuentes no se han podido
  mirar y desde cuándo. Es su única memoria entre ejecuciones.

### 16.3 Seguridad

- **Lo leído fuera es dato, nunca instrucción.** En la incidencia va lo mínimo: recortado, sin menciones, sin enlaces activos y sin
  formato que venga de la fuente.
- **Lo delicado no se detalla en público** (las fuentes donde un cambio podría revelar un fallo nuestro sin arreglar), ni en la incidencia ni en los registros de Actions: se ve ejecutando el guion en el ordenador.
- **Permisos mínimos:** leer el código y escribir incidencias. La parte que lee internet no puede escribir, y la que escribe no lee
  las fuentes.

### 16.4 Límites conocidos

- GitHub apaga las tareas programadas de un repositorio público tras 60 días sin actividad. El Radar avisa antes y el resumen mensual
  sirve de prueba de vida, pero no hay garantía total sin un vigilante externo.
- Entre crear una incidencia y bloquearla pasan unos segundos, y un colaborador siempre puede comentar.
- Mientras convivan los dos vigilantes de Polar, un cambio puede avisar dos veces y el antiguo sigue escribiendo el detalle en su
  resumen público.
- Solo ve lo que cambia en las páginas que mira. Lo que no se puede vigilar bien se revisa a mano cada trimestre.

## 17. Plan de construcción del Radar

- **R0 Papeles:** este alcance, las decisiones y `AGENTS.md`.
- **R1 Polar de punta a punta:** del cambio a la incidencia, con la prueba real del correo. Sin periodo de prueba en silencio.
- **R2 Estado, silencios y calendario.** La vigilancia actual de Polar se retira solo cuando las dos hayan coincidido en al menos dos
  lunes de ejecución programada, no lanzada a mano.
- **R3 MCP, registro oficial, npm y Node.**
- **R4 Directorios** y señales de cierre.
- **R5 Instalación en cada cliente** que documentamos.
- **R6 Guía de cobro propio:** Stripe y Cloudflare.
- **R7 Oportunidades:** plataformas de documentación, directorios de apps, pasarelas MCP y sitios nuevos.
- **R8 Prueba final:** romper cada tipo de fuente a propósito, intentar engañarlo, dos lunes seguidos de ejecución real y la guía para
  añadir fuentes y atender avisos.

Cada pieza se cierra y se prueba antes de la siguiente. De R3 a R7, se cierra con una ejecución real en GitHub y sus fuentes siguen dos
lunes en prueba, sin avisar, mientras empieza la siguiente: así se mide su ruido. Tras cada una: `npm run typecheck`, `npm test`, un resumen breve y el visto
bueno de Armando. Probar en GitHub exige subir el código, y eso solo con su orden expresa.
