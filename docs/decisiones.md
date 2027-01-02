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

## Paso 0.3 · Generador y comando `build`

- 2026-12-05 · **SDK MCP v2 en lugar de `@modelcontextprotocol/sdk`** (aprobado por Armando). La documentación oficial
  dice que `@modelcontextprotocol/sdk` 1.x es la línea de mantenimiento (arreglos hasta ~6 meses después del
  2026-07-27) y que la v2 estable va en paquetes separados. Uso `@modelcontextprotocol/server ^2.4.0` (licencia
  Apache-2.0). SPEC §3.1 y §9 y AGENTS.md actualizados · `README.md` del paquete 1.32.2 ·
  https://ts.sdk.modelcontextprotocol.io/v2/ · https://ts.sdk.modelcontextprotocol.io/v2/servers/tools.md ·
  https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio.md
- 2026-12-05 · **Compatibilidad con clientes antiguos** (condición de Armando, la prueba final es con Claude Code):
  `serveStdio(factory, { legacy: 'serve' })` atiende en la misma conexión a clientes 2026-07-28 y a los de la época
  2025 (`initialize`). Es el valor por defecto, pero lo dejo explícito. Probado en `tests/server.test.ts` con: SDK v2
  en modo moderno (`versionNegotiation: { mode: { pin: '2026-07-28' } }`), SDK v2 con el saludo clásico, SDK v1
  1.32.2 (solo como dependencia de desarrollo para el test) y JSON-RPC a mano con 2024-11-05, 2025-03-26, 2025-06-18 y
  2025-11-25 · https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients.md ·
  https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28.md
- 2026-12-05 · `registerTool(nombre, { description, inputSchema: z.object(...) }, handler)`: el SDK valida los
  argumentos con el esquema Zod antes del handler y devuelve `isError: true` si no cuadran. Cada respuesta lleva
  `structuredContent` (`{ result, audit_receipt }`) y el mismo JSON como texto para clientes que solo leen texto.
  Un fallo del handler se devuelve como `isError: true` con `{ status: 'ERROR', message, audit_receipt }` ·
  https://ts.sdk.modelcontextprotocol.io/v2/servers/errors.md
- 2026-12-05 · El `input_hash` del recibo se calcula sobre el input **ya validado** por Zod (lo que realmente recibe la
  herramienta).
- 2026-12-05 · **Herramientas `paid` en 0.3:** nunca se ejecutan; devuelven `isError` con `status: 'UNAVAILABLE'`
  hasta que el paso 0.4 añada Polar y `PAYMENT_REQUIRED`. Así una herramienta de pago no puede salir gratis por error.
- 2026-12-05 · Nombres de herramienta: la especificación MCP 2025-11-25 recomienda 1–128 caracteres de
  `A-Za-z0-9_-.`; nuestra regla `^[a-z][a-z0-9_]{0,63}$` es un subconjunto, se mantiene ·
  https://modelcontextprotocol.io/specification/2025-11-25/server/tools.md
- 2026-12-05 · **esbuild `^0.28.2`** (aprobado por Armando) empaqueta `ax.tools.ts` + runtime + SDK + zod en un único
  `server.js` ESM para Node 22, sin dependencias: `npx` arranca rápido y el comprador no instala nada más. Opciones:
  `bundle`, `platform: 'node'`, `format: 'esm'`, `target: 'node22'`, `banner` con el shebang y `createRequire`
  (para librerías CJS), `legalComments: 'eof'` (conserva los comentarios `@license`), `metafile` + `absPaths` para
  saber qué paquetes entran. `import 'ax-deploy'` del constructor se resuelve (alias) a la misma copia que ejecuta el
  CLI. Sin minificar, para que el código sea auditable · https://esbuild.github.io/api/
- 2026-12-05 · **Licencias de terceros** (condición de Armando): `build` genera `THIRD_PARTY_NOTICES.txt` con cada
  paquete de `node_modules` que entró en `server.js` (según el metafile de esbuild) más ax-deploy, con su versión,
  licencia y el texto completo de sus archivos LICENSE / COPYING / NOTICE. Hoy: `@modelcontextprotocol/core` y
  `/server` (Apache-2.0), `zod` (MIT) y `ax-deploy` (Apache-2.0).
- 2026-12-05 · Para describir las herramientas (docs) `build` empaqueta `ax.tools.ts` en un archivo temporal, lo importa
  y usa `z.toJSONSchema(input, { io: 'input' })`. Ejemplo de input: `examples` del esquema (en Zod,
  `.meta({ examples: [...] })`), `default`, `const`, primer `enum` o un valor genérico por tipo · https://zod.dev/json-schema
- 2026-12-05 · **server.json** con el esquema oficial vigente `2025-12-11` (el changelog solo tiene un borrador sin
  publicar por encima): `name` = `mcpName`, paquete npm en `https://registry.npmjs.org` (el único que admite el
  registro), `transport: stdio`, `runtimeHint: npx` y, si hay herramientas de pago, `AX_LICENSE_KEY` como variable
  opcional y secreta. El test lo valida con ajv contra una copia del esquema oficial en
  `tests/fixtures/server.schema.2025-12-11.json` ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/generic-server-json.md ·
  https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/official-registry-requirements.md
- 2026-12-05 · `ax.config.json` gana `mcpName` (obligatorio, `io.github.<usuario>/<servidor>`), `title`, `license` y
  `repository` (opcionales). `description` baja a 100 caracteres, el máximo de server.json. El registro comprueba que
  `mcpName` del package.json coincide con `name` de server.json ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/package-types.mdx
- 2026-12-05 · `package.json` generado: sin dependencias, `bin` con la parte sin ámbito del nombre (lo que ejecuta
  `npx -y <paquete>`), `mcpName`, `engines.node >=22.12.0` y `files` limitado a lo generado.
- 2026-12-05 · **llms.txt** según https://llmstxt.org: H1 con el nombre, cita con el resumen y bloques con H3 (H2 queda
  para listas de enlaces, que de momento no hay).
- 2026-12-05 · **SKILL.md** según https://agentskills.io/specification: frontmatter `name` (minúsculas, dígitos y
  guiones, máx. 64, igual al nombre de su carpeta) y `description` (máx. 1024, qué hace y cuándo usarla). Por eso va en
  `ax-dist/skills/<nombre>/SKILL.md`.
- 2026-12-05 · Comando de instalación en Claude Code: `claude mcp add --transport stdio <nombre> -- npx -y <paquete>`;
  para otros clientes, el bloque JSON `mcpServers` · https://code.claude.com/docs/en/mcp.md
- 2026-12-05 · La documentación generada (llms.txt, SKILL.md, README) va en inglés para llegar a cualquier agente y al
  registro; las descripciones son las que escribe el constructor. Se puede cambiar si Armando prefiere español.
- 2026-12-05 · **commander `^15.1.0`** (pide Node ≥ 22.12, igual que el proyecto): `new Command()`, `.command()`,
  `.option()`, `.action()` y `parseAsync()` · README del paquete.
- 2026-12-05 · Seguridad de `build`: la carpeta de salida no puede ser el proyecto ni contenerlo, y solo se vacía si está
  vacía o tiene la marca `.ax-deploy-build` que deja el propio `build`.
- 2026-12-05 · `tsconfig.json` mapea `ax-deploy` a `src/index.ts` (`paths`) para que el typecheck entienda el proyecto
  de prueba `tests/fixtures/demo`; en `build`, esbuild lo resuelve con su `alias`.

## Paso 0.4 · Cobro (Polar)

- 2026-12-05 · **Validación de licencias sin token secreto (condición de Armando).** El servidor generado corre en el
  ordenador del comprador, así que no puede llevar ninguna clave de Polar. Polar tiene un endpoint público para eso:
  `POST /v1/customer-portal/license-keys/validate`. Su documentación dice que no requiere autenticación y que se puede
  usar en un cliente público (app de escritorio o móvil); en el OpenAPI (versión 2026-10) no tiene `security`. Cuerpo
  obligatorio: `key` + `organization_id` (UUID, público); opcionales `benefit_id`, `customer_id`, `activation_id`,
  `increment_usage`, `conditions`. Comprobado además en vivo contra el sandbox sin token: una clave inventada da 404
  `ResourceNotFound` (no 401) · https://polar.sh/docs/api-reference/customer-portal/license-keys/validate ·
  https://api.polar.sh/openapi.json
- 2026-12-05 · Respuesta 200 (`ValidatedLicenseKey`): `status` siempre `granted`, más `organization_id`, `benefit_id`,
  `expires_at` (null en suscripciones), `usage`, `validations`… Errores: **404** si la clave no existe, está revocada,
  desactivada o caducada, o no casa el beneficio/cliente; 422 validación; 400 solo con `increment_usage` (no lo
  usamos). Aun así comprobamos en local `status`, organización, beneficio y `expires_at` (doble seguro) ·
  https://polar.sh/docs/features/benefits/license-keys
- 2026-12-05 · Las **activaciones** (límite de dispositivos) son opcionales en Polar; en la v1 no las usamos, solo
  `validate` · https://polar.sh/docs/api-reference/customer-portal/license-keys/activate
- 2026-12-05 · URL base: producción `https://api.polar.sh`, sandbox `https://sandbox-api.polar.sh` (entornos aislados).
  `billing.sandbox: true` usa el sandbox. Límite de los endpoints sin autenticación: **3 peticiones/segundo**; por eso
  el resultado se guarda en caché en el proceso (válida: 1 h; no válida: 10 min; fallo de red: no se guarda) y dos
  llamadas simultáneas comparten una sola petición. Tiempo máximo de espera: 10 s ·
  https://polar.sh/docs/api-reference/introduction · https://polar.sh/docs/integrate/sandbox
- 2026-12-05 · **Enlace de compra:** Checkout Link de Polar (URL permanente que abre un checkout nuevo en cada visita;
  se crea en el panel, Catalog → Checkout Links). La documentación no fija un formato de URL, así que `checkoutUrl`
  solo exige `https` · https://polar.sh/docs/features/checkout/links
- 2026-12-05 · `ax.config.json` gana `billing` (opcional, obligatorio si hay herramientas `paid`; `build` falla si
  falta): `{ provider: 'polar', organizationId, checkoutUrl, benefitId?, sandbox? }`. Estricto: un campo de más (p. ej.
  un token) es un error. `benefitId` recomendado: evita que una licencia de otro producto de la misma organización
  desbloquee este. El token de Polar del constructor (si lo necesita en `init`, paso 0.5) irá solo en variables de
  entorno, nunca aquí.
- 2026-12-05 · `BillingAdapter` como en el §5, con un añadido opcional: `verifyAuthorization` devuelve también
  `reason` (`missing` | `invalid` | `unavailable`) para distinguir «no ha pagado» de «Polar no responde». Si Polar no
  responde se devuelve `status: 'ERROR'` (sin enlace de compra: no se le pide pagar otra vez).
- 2026-12-05 · `PAYMENT_REQUIRED` exactamente con la forma del §5 (`preview`, `unlock.provider`, `unlock.checkout_url`,
  `unlock.instructions_for_agent`) más `audit_receipt`. Se marca `isError: true` (la herramienta no hizo su trabajo,
  como un HTTP 402), pero es un resultado estructurado, no una excepción. Textos para el agente en inglés, como la
  documentación generada.
- 2026-12-05 · `preview` opcional en `defineTool()`, solo para `paid`: resumen gratuito para el `PAYMENT_REQUIRED`
  (máx. 1.000 caracteres). Si no existe o falla, texto genérico.
- 2026-12-05 · La licencia se lee de `AX_LICENSE_KEY` una vez al arrancar el servidor (por eso las instrucciones dicen
  «reinicia el servidor MCP»). Nunca se registra, ni se devuelve en una respuesta.
- 2026-12-05 · Límite conocido (inherente a cualquier comprobación en local): quien edite el `server.js` instalado
  puede saltarse la comprobación. Es aceptable en la v1; el modo remoto/serverless queda para después (§2).
- 2026-12-05 · Prueba opcional contra el sandbox real: `AX_TEST_POLAR_ORG_ID` (y `AX_TEST_POLAR_LICENSE_KEY` con una
  licencia de prueba) activan dos tests en `tests/billing.test.ts`; sin ellas se saltan y no se usa la red.

## Paso 0.5 · Comandos `init`, `test` y `publish`

- 2026-12-05 · **@clack/prompts `^1.9.0`** (MIT, Node ≥ 20.12) para el asistente de `init`: `intro`, `text` con
  `validate`, `confirm`, `note`, `isCancel` + `cancel` y `outro` · README del paquete 1.9.0
  (https://www.npmjs.com/package/@clack/prompts).
- 2026-12-05 · `init` solo pide datos públicos (nombre npm, descripción ≤ 100, usuario de GitHub, licencia y, si hay
  herramientas de pago, `organizationId`, `checkoutUrl`, `benefitId` opcional y si es sandbox). **No pide ningún token
  de Polar ni llama a su API**: los IDs se copian del panel. `mcpName` = `io.github.<usuario>/<nombre sin ámbito>`.
  Valida con el mismo esquema Zod que `build`. No sobrescribe `ax.config.json` sin `--force` y nunca toca un
  `ax.tools.ts` existente; si no existe, deja una plantilla (una herramienta gratis y, con cobro, una de pago).
  La lógica que escribe (`writeInitFiles`) está separada del asistente para poder probarla.
- 2026-12-05 · **`test` usa `@modelcontextprotocol/client ^2.4.0`** (pasa de dependencia de desarrollo a dependencia
  normal): `Client` + `StdioClientTransport({ command, args, cwd, env, stderr: 'pipe' })`, `listTools()` y
  `callTool()` con `timeout` · https://ts.sdk.modelcontextprotocol.io/v2/ · tipos de `dist/stdio.d.mts` del paquete.
- 2026-12-05 · `test` siempre ejecuta `build` antes (se prueba exactamente lo que se publicaría). Arranca el servidor
  con el entorno del constructor **sin** `AX_LICENSE_KEY` (así las de pago deben dar `PAYMENT_REQUIRED` y no se usa la
  red para el cobro); `--with-license` la pasa y espera que funcionen. Cada herramienta se llama con el ejemplo que ya
  deduce `build` del esquema. Comprueba: lista de herramientas, resultado o `PAYMENT_REQUIRED` con `checkout_url` https,
  `preview` e instrucciones, y el `audit_receipt` (formato, `tool`, `package_version`). El `input_hash` solo se
  comprueba en formato porque se calcula sobre el input ya validado (Zod puede añadir valores por defecto).
- 2026-12-05 · Aviso de respuesta larga (§6): estimación de **~4 caracteres por token** sobre el texto de la
  respuesta; aviso si pasa de 1.500. Es una aproximación sin tokenizador (AX-Deploy no llama a ningún LLM).
- 2026-12-05 · **`publish`: ensayo por defecto** (§3.5). Orden: `build` + `test` (en rojo → no se publica);
  `npm whoami` (sesión); `npm view <nombre>@<versión> version --json` (si existe, no se puede reutilizar la versión);
  `npm publish --dry-run --json --access public` (lista de archivos y tamaño; no cambia nada); `mcp-publisher --help`
  (instalado), `mcp-publisher validate server.json` y que exista `~/.config/mcp-publisher/token.json` (solo se mira
  si existe; **nunca se lee**). Después enseña el resumen y los comandos que ejecutaría.
- 2026-12-05 · Publicación real solo con `--confirm` o con un «sí» en la terminal (pregunta con valor por defecto
  «no»), y nunca si alguna comprobación falla. `--dry-run` gana a `--confirm`. Sin terminal interactiva y sin
  `--confirm`, nunca publica. Orden: `npm publish --access public` y después `mcp-publisher publish server.json`
  (el registro solo guarda metadatos y verifica `mcpName` en el paquete ya publicado); si npm falla no se toca el
  registro. Los dos comandos heredan la terminal para que npm pueda pedir el código 2FA (`--otp`) y no se registra su
  salida. Los programas se ejecutan sin shell.
- 2026-12-05 · Comprobado en este ordenador (solo lectura): `npm whoami` sin sesión → código 1 y `ENEEDAUTH`;
  `npm view` de un paquete o versión inexistente → código 1 y `E404` en la salida JSON; `npm publish --dry-run --json`
  (npm 11.8.0) funciona sin sesión y devuelve `{ id, name, version, size, files: [{ path, size, mode }], … }`.
  `mcp-publisher` no está instalado aquí: el ensayo lo señala como fallo. Ninguna de estas pruebas publicó nada ·
  https://docs.npmjs.com/cli/v11/commands/npm-publish · https://docs.npmjs.com/cli/v11/commands/npm-whoami ·
  https://docs.npmjs.com/cli/v11/commands/npm-view · https://docs.npmjs.com/cli/v11/commands/npm-pack
- 2026-12-05 · **mcp-publisher** (última versión del proyecto del registro: v1.8.21): comandos `init`, `login`
  (`github`, `github-oidc`, `dns`, `http`, `none`), `logout`, `publish [ruta]`, `status` y `validate [archivo]`
  (valida server.json sin publicar). No tiene `--dry-run`; por eso el ensayo usa `validate`. Sesión guardada en
  `~/.config/mcp-publisher/token.json`. Instalación: `brew install mcp-publisher` o binario de las releases ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/cli/commands.md ·
  https://github.com/modelcontextprotocol/registry/releases/latest
- 2026-12-05 · Tests de `publish` con un ejecutor falso: nunca llaman a npm ni a mcp-publisher de verdad. Comprueban
  que el ensayo, el «no», `--dry-run` + `--confirm` y cualquier comprobación fallida no ejecutan ningún comando de
  publicación, y que con `--confirm` el orden es npm → registro.

## Paso 0.6 · Demostración `rgpd-asset-check`

- 2026-12-05 · **Nombre en el registro: `io.github.cognesian/rgpd-asset-check`** (organización cognesian); paquete npm
  `rgpd-asset-check` (libre: `npm view` da 404). **Publicar con el nombre de una organización**, según la
  documentación oficial del registro: hay que ser **propietario (Owner)** de la organización (ser miembro no basta;
  que la pertenencia sea pública no cambia nada). Y `mcp-publisher login github` (flujo interactivo) **hoy no sirve**
  para organizaciones: autentica contra una GitHub App que no ve las pertenencias a organizaciones (issue #1468). Hay
  dos vías: GitHub Actions con OIDC, o un token personal con `mcp-publisher login github --token <TOKEN>`: clásico con
  el permiso `read:org`, o *fine-grained* creado para la organización con «Organization permissions → Members →
  Read-only»; ningún permiso de repositorio. El token lo introduce Armando, nunca va a un archivo del proyecto. La
  documentación no exige que el paquete npm ni el repositorio sean de la organización; sí que `mcpName` del
  package.json coincida con `name` de server.json · https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/authentication.mdx ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx
- 2026-12-05 · Cobro en **Polar sandbox** con los datos públicos que dio Armando (ID de organización, Checkout Link y
  `benefitId`). `rulesetVersion` `2026.12.0`: versión del catálogo de proveedores; se sube al cambiarlo.
- 2026-12-05 · **Descarga con `node:http`/`node:https`, no `fetch`**, para comprobar la IP real antes de conectar:
  opción `lookup` de `http.request` con nuestra función, que resuelve con `dns.lookup(..., { all: true })` y rechaza
  si **alguna** dirección no es pública; la conexión usa esas direcciones comprobadas (evita el *DNS rebinding*). Con
  `autoSelectFamily` (activado por defecto desde Node 20) `net` llama a `lookup` con `all: true`; la función acepta
  las dos firmas. `agent: false` (sin reutilizar conexiones), `signal` para el tiempo máximo. `http.request` no sigue
  redirecciones: se siguen a mano (máx. 5) y cada salto se vuelve a comprobar antes de conectar ·
  https://nodejs.org/api/http.html#httprequesturl-options-callback ·
  https://nodejs.org/api/net.html#socketconnectoptions-connectlistener ·
  https://nodejs.org/api/net.html#netgetdefaultautoselectfamily ·
  https://nodejs.org/api/dns.html#dnslookuphostname-options-callback
- 2026-12-05 · **Direcciones bloqueadas** con `net.BlockList` (rangos IANA de uso especial: 0/8, 10/8, 100.64/10,
  127/8, 169.254/16, 172.16/12, 192.0.0/24, 192.0.2/24, 192.88.99/24, 192.168/16, 198.18/15, 198.51.100/24,
  203.0.113/24, 224/4, 240/4; `::/96`, `64:ff9b:1::/48`, `100::/64`, `2001::/23`, `2001:db8::/32`, `fc00::/7`,
  `fe80::/10`, `fec0::/10`, `ff00::/8`). `BlockList` compara las IPv4 mapeadas (`::ffff:a.b.c.d`) con las reglas IPv4
  (ejemplo de la documentación, comprobado en local); para NAT64 (`64:ff9b::/96`) y 6to4 (`2002::/16`) se extrae y
  comprueba la IPv4 incrustada. Además se rechazan nombres locales (`localhost`, sin punto, `.local`, `.internal`,
  `.lan`, `.home.arpa`), URLs con usuario/contraseña y cualquier esquema que no sea http/https. Las IP «disfrazadas»
  (`http://2130706433/`, `http://0x7f.1/`) las normaliza el parser de URL a `127.0.0.1` (WHATWG, comprobado en Node) ·
  https://nodejs.org/api/net.html#class-netblocklist · https://url.spec.whatwg.org/#concept-ipv4-parser
- 2026-12-05 · Límites: 15 s en total (redirecciones incluidas), 5 MiB (declarado, leído y **descomprimido**:
  protege de bombas gzip), solo `text/html` o `application/xhtml+xml`, solo respuestas 2xx. Descompresión gzip,
  deflate y br con `zlib` · https://nodejs.org/api/zlib.html
- 2026-12-05 · **Análisis solo del HTML, con un tokenizador propio** (sin dependencias, ~150 líneas, determinista):
  ignora comentarios; `script` y `style` son texto crudo, y con JavaScript activado también `noscript`, `iframe`,
  `noembed`, `noframes`, `xmp`; el primer `<base href>` fija la base de las URL relativas. Reglas de carga y su
  fuente: `preconnect` abre conexión (DNS+TCP+TLS) → cuenta; `dns-prefetch` solo resuelve DNS → «no confirmado»;
  `prefetch` es una pista de baja prioridad → «condicional»; un `script` con `type` que no es JavaScript ni `module`
  es un bloque de datos que no se descarga (lo usan las herramientas de cookies para bloquear) → «no confirmado»;
  `nomodule` → «condicional»; `<noscript>` (el parser lo trata como texto con scripting activado) → «condicional»;
  `<template>` es inerte → «no confirmado»; `loading="lazy"` → «condicional». Referencias de carácter (`&#104;`,
  `&colon;`, `&sol;`…) decodificadas para que no oculten un dominio ·
  https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/preconnect ·
  https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/dns-prefetch ·
  https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/rel/prefetch ·
  https://html.spec.whatwg.org/multipage/scripting.html#the-script-element ·
  https://html.spec.whatwg.org/multipage/parsing.html (noscript con scripting activado) ·
  https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/template ·
  https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#loading ·
  https://html.spec.whatwg.org/multipage/syntax.html#elements-2 ·
  https://html.spec.whatwg.org/multipage/semantics.html#the-base-element ·
  https://html.spec.whatwg.org/multipage/named-characters.html
- 2026-12-05 · **No exagerar:** las direcciones que solo aparecen dentro de un script en línea se listan aparte como
  «no confirmadas» (podrían cargarse o no al ejecutarse); los espacios de nombres XML (`www.w3.org`…) se descartan;
  los enlaces `<a href>`, `canonical`, formularios y JSON-LD no cuentan (el navegador no los pide al cargar). «Propio»
  = mismo host o subdominio del host de la página sin `www.`; el resto es externo aunque pueda ser del mismo dueño
  (sin la lista de sufijos públicos y sin DNS no se puede saber). Un host fuera del catálogo sale como «sin
  clasificar» (riesgo `unknown`), nunca se adivina. El riesgo es una escala propia y orientativa (incluida en la
  respuesta) y cada informe lleva `scope` (qué no ve el análisis) y `disclaimer` (no es asesoría legal).
- 2026-12-05 · Catálogo: único dato jurídico citado, la sentencia del LG München I de 20-01-2022 (3 O 17493/20) sobre
  Google Fonts. El resto de explicaciones son técnicas (qué tipo de servicio es).
- 2026-12-05 · Textos para el agente en inglés (como la documentación generada). `full_report` repite la descarga y
  el análisis; el `preview` del `PAYMENT_REQUIRED` solo da recuentos (lo que ya da gratis `quick_scan`).
- 2026-12-05 · `tsconfig.json` incluye `examples` para que `npm run typecheck` también revise el ejemplo. Los tests
  (`tests/rgpd-*.test.ts`) no usan Internet: servidor local en 127.0.0.1 con una política de prueba que solo permite
  esa IP exacta y un DNS falso. Comprobado además a mano, con red: `ax-deploy test` sobre el ejemplo en verde
  (quick_scan ~219 tokens; full_report → `PAYMENT_REQUIRED` con el enlace de Polar sandbox).

## Paso 0.7 · Publicación (prueba final)

- 2026-12-06 · **Tres piezas, en este orden** (decisión de Armando): (a) repositorio público
  `github.com/cognesian/ax-deploy`, (b) CLI `ax-deploy` en npm, (c) demo `rgpd-asset-check` en npm y en el Official
  MCP Registry como `io.github.cognesian/rgpd-asset-check`. Antes de cada pieza, resumen y «sí» de Armando en el chat.
- 2026-12-06 · **Demo con pagos de prueba** (decisión de Armando): la demo sigue en Polar sandbox. Su descripción
  (máx. 100 caracteres) empieza por «DEMO (test payments only).» y `build` añade, cuando hay herramientas de pago y
  `billing.sandbox: true`, el aviso «DEMO WITH TEST PAYMENTS…» en README (arriba), llms.txt y SKILL.md
  (`testPaymentsNotice` en `src/generate/describe.ts`). Pendientes para pasar a real: `docs/PENDIENTE-LANZAMIENTO.md`.
- 2026-12-06 · **CLI listo para npm:** fuera `"private": true`; versión `0.1.0`; `repository`, `homepage`, `bugs`,
  `author` y `keywords`; `prepack` borra `dist` y compila, así `npm pack`/`npm publish` nunca suben restos de
  compilaciones viejas. Sin source maps en el paquete (apuntaban a `src/`, que no se publica): 43 archivos, ~35 kB.
- 2026-12-06 · Comprobado en local sin publicar nada: `npm pack` del CLI → instalado en una carpeta aparte (con `zod`)
  → `npx ax-deploy test` sobre una copia de la demo en verde (el CLI instalado encuentra su runtime en `dist/`).
  `ax-deploy publish` (ensayo) sobre la demo: 7 archivos, ~189 kB; faltan `npm login` y `mcp-publisher`.
- 2026-12-06 · **Registro MCP, sesión de 5 minutos:** `mcp-publisher login github` cambia el token de GitHub por un JWT
  del registro (lo guarda en `~/.config/mcp-publisher/token.json`, modo 0600; el token de GitHub no se guarda) que
  **caduca a los 5 minutos**. Por eso el login va justo antes de `mcp-publisher publish`, en el mismo comando. Límite
  conocido de `ax-deploy publish`: el ensayo solo mira que exista `token.json`, no si ha caducado ·
  https://github.com/modelcontextprotocol/registry/blob/main/internal/auth/jwt.go ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/cli/commands.md
- 2026-12-06 · **Token sin que se vea:** además de `--token`, `mcp-publisher` lee la variable `MCP_GITHUB_TOKEN` (solo
  consta en el código fuente, no en la documentación). Armando la rellena con `read -rs` (no se muestra ni queda en el
  historial) en su propia Terminal y la borra al terminar. Token *fine-grained* de la organización con «Members:
  Read-only», sin acceso a repositorios privados; quien publica debe ser **Owner** (desde 2026-07-10). El login
  interactivo sigue sin servir para organizaciones (issue #1468 abierto) ·
  https://github.com/modelcontextprotocol/registry/blob/main/cmd/publisher/auth/github-at.go ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/authentication.mdx ·
  https://github.com/modelcontextprotocol/registry/issues/1468 ·
  https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
- 2026-12-06 · `mcp-publisher` 1.8.21 (2026-11-27), `brew install mcp-publisher` (homebrew/core) ·
  https://github.com/modelcontextprotocol/registry/releases/tag/v1.8.21
- 2026-12-06 · El registro solo comprueba el formato de `repository.url`, no que exista; sí descarga el paquete de npm
  y exige `mcpName` igual a `name` → orden npm y después registro. Comprobación pública:
  `GET https://registry.modelcontextprotocol.io/v0.1/servers/io.github.cognesian%2Frgpd-asset-check/versions/latest` ·
  https://github.com/modelcontextprotocol/registry/blob/main/internal/validators/validators.go ·
  https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/api/official-registry-api.md
- 2026-12-06 · **npm:** publicar exige 2FA en la cuenta; `npm login` es por navegador y la sesión dura poco (2 h según
  el changelog de 2025-12-09; 12 h según npm el 2025-12-18): login justo antes de publicar. `npm publish` pide el
  código en la terminal o abre el navegador, así que se ejecuta en una terminal interactiva. `--access public` no hace
  falta en paquetes sin ámbito (inofensivo). `prepack` corre en `npm pack` y `npm publish` ·
  https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification ·
  https://blog.github.com/changelog/2025-12-09-npm-classic-tokens-revoked-session-based-auth-and-cli-token-management-now-available/ ·
  https://github.com/npm/cli/blob/latest/lib/utils/auth.js · https://docs.npmjs.com/cli/v11/using-npm/scripts
- 2026-12-06 · **GitHub:** repositorio vacío creado por Armando en la web (Owner `cognesian`, Public, sin README,
  licencia ni .gitignore) y `git push` por SSH · https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository ·
  https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github

## Versión 0.1.1 · El agente debe saber que llamar a una herramienta de pago es seguro

- 2026-12-06 · **Motivo** (prueba real del §10, sesión limpia de Claude Code): el agente usó `quick_scan` solo (punto 3
  superado), pero al pedir «el informe completo» no llamó a `full_report`: pidió confirmación porque «la herramienta
  no dice cuánto cuesta ni a qué cuenta se cobra». Arreglo para todos los constructores, no solo para la demo.
- 2026-12-06 · **Precio en `billing.price`** (decisión de Armando): `{ amount, currency, type: "one_time" }`, validado
  con Zod y **obligatorio** dentro de `billing` (sin precio, el agente vuelve a no saber cuánto cuesta). `amount` > 0,
  máx. dos decimales y 1.000.000; `currency` código ISO 4217 en mayúsculas; `type` solo `one_time` en la v1. Es
  informativo: AX-Deploy no envía el importe a Polar (cobra Polar en su Checkout Link), así que **debe coincidir con
  el precio del producto en Polar**; no se comprueba porque leer el producto exigiría un token de Polar (§3.4).
  `init` pregunta importe y moneda. `formatPrice` es determinista (`9 USD`, `9.50 USD`), sin `Intl`.
- 2026-12-06 · **Texto automático en las herramientas de pago:** `paidToolNotice` (`src/billing/price.ts`) añade a la
  descripción MCP de cada herramienta `paid` el precio, la pasarela (Polar), el aviso de modo de pruebas si es
  sandbox, que llamarla sin licencia es gratis y seguro (solo devuelve `PAYMENT_REQUIRED` con vista previa y enlace) y
  que nunca cobra por sí misma. El mismo texto va en README, llms.txt y SKILL.md (también un resumen del precio en la
  `description` del frontmatter de SKILL.md, que es lo que el agente lee para elegir la skill). `PAYMENT_REQUIRED`
  añade `unlock.price` y sus `instructions_for_agent` empiezan por «Nothing was charged…» y dan el precio.
- 2026-12-06 · `BillingAdapter` gana `offer` (`providerName`, `price`, `testMode`) y `PaymentChallenge` gana `price`
  opcional: así el servidor explica el cobro sin conocer los detalles de cada pasarela. Ampliación compatible del
  contrato del §5.
- 2026-12-06 · **Anotaciones de herramienta MCP: existen y se usan, declaradas por el constructor.** La revisión
  vigente es la **2026-07-28** (página de versiones). Su `schema.ts` define `ToolAnnotations` con `title`,
  `readOnlyHint` (por defecto false: «does not modify its environment»), `destructiveHint` (por defecto true),
  `idempotentHint` (por defecto false; estas dos solo cuentan si no es de solo lectura) y `openWorldHint` (por defecto
  true). Son **pistas**: la especificación dice que el cliente debe tratarlas como no fiables salvo que el servidor
  sea de confianza. **No hay ningún campo estándar de precio o pago** (solo `_meta`, libre y sin claves definidas para
  esto; no lo usamos porque ningún cliente lo lee). Decisión: `defineTool()` admite `annotations` opcionales
  (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`; esquema estricto) y el servidor las pasa a
  `registerTool` del SDK v2 (`annotations?: ToolAnnotations`, comprobado en los tipos de `@modelcontextprotocol/server`
  2.4.0). AX-Deploy **no las pone solo** (§3.3, el constructor declara): no sabe si el handler de una herramienta de
  pago modifica algo. La seguridad de la llamada sin licencia se explica en la descripción, que sí leen todos los
  clientes. La demo declara `readOnlyHint: true` y `openWorldHint: true` en sus dos herramientas (solo leen una web
  pública). Probado que llegan iguales a clientes SDK v2, SDK v1 y JSON-RPC 2025 ·
  https://modelcontextprotocol.io/specification/versioning ·
  https://modelcontextprotocol.io/specification/2026-07-28/server/tools ·
  https://modelcontextprotocol.io/specification/2026-07-28/schema ·
  https://raw.githubusercontent.com/modelcontextprotocol/modelcontextprotocol/main/schema/2026-07-28/schema.ts
- 2026-12-06 · **Sesión nueva tras `claude mcp add`** (nos pasó en la prueba): las herramientas de un servidor recién
  añadido no aparecen en una sesión de Claude Code ya abierta. Aviso en el README y SKILL.md generados
  (`NEW_SESSION_NOTE`), en el README de AX-Deploy y en el de la demo.
- 2026-12-06 · `ax-deploy test` también exige `unlock.price` en el `PAYMENT_REQUIRED`.
- 2026-12-06 · **Arreglo en `build`:** en desarrollo (código `.ts`, p. ej. en los tests) empaquetaba el runtime de
  `dist/` si existía, es decir, una compilación vieja. Ahora, si `build` corre desde `src`, usa `src` primero;
  instalado desde npm sigue usando `dist`.
- 2026-12-06 · Demo `rgpd-asset-check`: precio **9 USD, pago único**, sigue en Polar sandbox (DEMO). Versiones **0.1.1**
  de `ax-deploy` y de `rgpd-asset-check`.
- 2026-12-06 · **Publicada la 0.1.1:** push a GitHub, `ax-deploy@0.1.1` y `rgpd-asset-check@0.1.1` en npm (npm responde
  202 «being processed» y la versión tarda ~2 min en aparecer) y `io.github.cognesian/rgpd-asset-check@0.1.1` en el
  Official MCP Registry (activa, `isLatest`).
- 2026-12-06 · **Token del registro: clásico con `read:org`.** El primer intento dio 403 («You have permission to
  publish: io.github.armapi/*»): el token iniciaba sesión, pero no podía leer el rol de Owner en `cognesian`. Funcionó
  un token **clásico con solo el permiso `read:org`**, como indica el propio error del registro (7 días de caducidad
  y revocarlo al acabar). Mismo comando de siempre (`MCP_GITHUB_TOKEN` con `read -rs`).

## Versión 0.2 · Contenedores de Google Tag Manager y `PAYMENT_REQUIRED` sin `isError`

- 2026-12-07 · **Motivo** (prueba real con la 0.1.1): en https://foundvalencia.com/ el agente comparó `quick_scan` con
  su navegador y avisó de que nos quedábamos cortos: solo 2 dominios en el HTML, mientras Google Analytics, Google
  Ads, Tag Manager y reCAPTCHA se cargaban con JavaScript. Causas, comprobadas en el HTML: el fragmento de GTM elige
  el contenedor con JavaScript entre 4 IDs según el dominio (`.com`, `.es`, `.fr`, `.nl`) y, como reCAPTCHA, va
  **retrasado por WP Rocket** (`type="text/rocketlazyloadscript"`), así que ni siquiera salía como «no confirmado».
  reCAPTCHA no llega por GTM: lo carga WP Rocket desde el HTML (`data-rocket-src`).

### A) Contenedores de GTM

- 2026-12-07 · **Formato del contenedor: estable en la práctica, pero NO documentado por Google.** Un contenedor
  publicado (`https://www.googletagmanager.com/gtm.js?id=GTM-…`) es JavaScript con un bloque `var data = {…}` en
  JSON válido (`resource` con `version`, `macros`, `tags`, `predicates`, `rules`; además `runtime`, `permissions`,
  `security_groups`…) seguido del código de Google. Comprobaciones:
  - Google no publica ese formato. El «Tag Dictionary Reference» de la API de Tag Manager (tipos de etiqueta) **ya no
    existe** (404 en .com y .cn, v1 y v2); copia archivada del 2025-01-23: tipos `html`, `img`, `awct`, `sp`, `flc`,
    `fls`, escuchas `lcl`, `fsl`, `cl`, `tl`, `jel`, `hl`…, pero no `ua`, `googtag` ni `gaawe`, y con nombres de
    parámetros de la API (`googleConversionId`) distintos de los del archivo publicado (`vtp_conversionId`): el formato
    de la API no es el del archivo · https://web.archive.org/web/20250123113525/https://developers.google.com/tag-platform/tag-manager/api/v2/tag-dictionary-reference
  - Terceros leen el mismo bloque igual (no es una garantía): https://dev.to/devsignal_eng/unpacking-google-tag-manager-gtmjs-ad-pixels-statically-in-go-without-headless-chrome-593p ·
    https://github.com/pionxzh/wakaru/pull/253 · https://github.com/pionxzh/wakaru/pull/254
  - Los 4 contenedores actuales de foundvalencia tienen exactamente esa estructura. Quise compararla con contenedores
    antiguos del Internet Archive, pero estaba fuera de servicio: **no verificado** en el tiempo.
  - Consecuencia: el código es defensivo. Si no hay `var data = {` o no es JSON con `resource.tags` como lista, el
    contenedor sale `unreadable` y no se deduce nada. Una tabla fija interpreta las etiquetas; lo desconocido se lista
    por su nombre interno (`unrecognized_tags`), nunca se adivina.
- 2026-12-07 · **Qué se deduce con seguridad:** que el contenedor publicado (versión incluida en el informe) configura
  una etiqueta de un tipo dado; sus IDs cuando están escritos tal cual o en una variable constante (`__c`); que una
  etiqueta está en pausa (`__paused`, con su tipo original); el HTML de las etiquetas HTML personalizadas (se analiza
  con el mismo extractor que la página); la URL de las etiquetas de imagen personalizadas; y los hosts que los
  permisos de una plantilla personalizada le dejan contactar.
  **Qué no:** si una etiqueta se dispara (no se evalúan activadores ni consentimiento: por eso sus dominios salen como
  `conditional` con `gtm_tag`, nunca como `page_load`); qué hace una plantilla personalizada con sus permisos (sale
  `unconfirmed` con `gtm_permission`); IDs que dependen de variables no constantes (se omiten); los destinos de una
  etiqueta de Google `GT-…` (no se ven en el contenedor); y qué contenedor carga cuando el ID se elige con JavaScript
  (todos salen `unconfirmed` con `gtm_unconfirmed`).
- 2026-12-07 · **Detección en el HTML** (sin ejecutar nada): (1) `<script src>` de `*.googletagmanager.com` con ruta
  `/gtm.js` e `id=GTM-…`; es el fragmento actual de Google · https://support.google.com/tagmanager/answer/14847097;
  (2) el fragmento clásico `(function(w,d,s,l,i){…})(window,document,'script','dataLayer','GTM-XXXX')` con el ID
  escrito tal cual en la llamada → se carga cuando se ejecuta el script (también en la guía CSP); (3) si un script con
  el cargador de GTM solo menciona IDs (caso foundvalencia) → `unconfirmed` (`inline_script`); (4) fragmento dentro de
  un script con `type` de datos (bloqueado por la herramienta de cookies) → `unconfirmed` (`inert_script_type`).
  Formato del ID: Google solo dice que «empieza por GTM» (ejemplo `GTM-AB12CDE3`); regla propia `GTM-[A-Z0-9]{4,12}`.
  Un «GTM-…» suelto sin el cargador de GTM no cuenta. Cargadores en dominios propios (GTM en servidor) no se detectan.
- 2026-12-07 · **Descarga:** la URL siempre se construye con el ID en `https://www.googletagmanager.com/gtm.js`, nunca
  se toma de la página. Mismas protecciones que la página (`fetchScript` comparte código con `fetchPage`: IP real
  comprobada, redirecciones revisadas, 5 MiB descomprimido), pero solo tipos MIME de JavaScript (lista WHATWG). Hasta
  5 contenedores por página, en paralelo, 10 s cada uno; el resto sale `not_downloaded`. Sin `gtm_auth`/`gtm_preview`:
  se analiza el contenedor publicado en vivo.
- 2026-12-07 · **Dominios por producto** según la guía oficial de CSP para Tag Manager:
  GA4 → `*.google-analytics.com`; Google Ads (conversión y remarketing) → `www.googleadservices.com`,
  `googleads.g.doubleclick.net`, `pagead2.googlesyndication.com`; Floodlight → `ad.doubleclick.net`,
  `*.fls.doubleclick.net`. Se omiten `www.google.com` y `*.google.<TLD>` (compartidos por muchos servicios de Google:
  el catálogo no los podría clasificar) y `www.googletagmanager.com` (ya sale por el propio contenedor). Los comodines
  se escriben sin `*.` (`google-analytics.com` = ese dominio y sus subdominios) ·
  https://developers.google.com/tag-platform/security/guides/csp
- 2026-12-07 · Tipos reconocidos: `googtag` (`G-` → GA4, `AW-` → Google Ads, otro → «Google tag» sin dominios),
  `gaawc`/`gaawe` (GA4), `ua`/`ga` (Universal Analytics; ID también desde la variable de configuración `__gas`),
  `awct`/`sp` (Google Ads; el `conversionId` numérico se muestra como `AW-…`), `flc`/`fls` (Floodlight), `html`,
  `img`, `cvt_*` (plantillas). Se ignoran las escuchas de activadores (las del diccionario y cualquier entrada con
  `vtp_uniqueTriggerId`) y el vinculador de conversiones `gclidw`, que guarda el clic en cookies propias
  (https://support.google.com/tagmanager/answer/7549390). Etiquetas de terceros integradas en GTM (Bing `baut`,
  Hotjar `hjtc`…) salen como no reconocidas: sin documentación oficial de esos nombres no les asignamos dominios.
- 2026-12-07 · Universal Analytics dejó de procesar datos el 1-7-2023 (propiedades estándar) y se borró desde el
  1-7-2024; Google dice que reutiliza esas etiquetas para GA4 si siguen en la web. Por eso se informa como
  configurada y con sus dominios, sin afirmar nada más · https://support.google.com/analytics/answer/11583528
- 2026-12-07 · Permisos de plantillas personalizadas (`inject_script`, `send_pixel`, `inject_hidden_iframe`: «List of
  URL patterns»). La documentación no da la gramática de los patrones: se toma solo el host y se quita un `*.` inicial ·
  https://developers.google.com/tag-platform/tag-manager/templates/permissions
- 2026-12-07 · **WP Rocket («Delay JavaScript execution»):** cambia el `type` del script por
  `text/rocketlazyloadscript`, guarda el `src` en `data-rocket-src` (y el tipo original en `data-rocket-type`) y
  ejecuta los scripts en la primera interacción (teclado, ratón, toque, rueda, clic, scroll…); la documentación no
  menciona un tiempo máximo. Nueva condición `on_interaction` → `conditional`; los scripts en línea retrasados se
  analizan como los normales (actualizada el 2026-11-27) · https://wp-rocket.me/docs/delay-javascript-execution/
- 2026-12-07 · Salida: `tag_manager` en `quick_scan` (servicios e IDs por contenedor) y en `full_report` (además,
  dominios por servicio y versión del contenedor); los dominios deducidos se suman a las listas normales y su
  `example` dice de qué contenedor y etiqueta salen. `scope` lo explica. `rulesetVersion` sube a `2026.12.1`.
  Tamaño: en foundvalencia `full_report` pasa de ~3.500 a ~9.100 caracteres (≈2.300 tokens, por encima del aviso
  orientativo de 1.500 de `ax-deploy test`): son 4 contenedores; se acepta porque es la información que faltaba.

### B) `PAYMENT_REQUIRED` sin `isError`

- 2026-12-07 · **Especificación MCP vigente: 2026-07-28.** `CallToolResult.isError` es **opcional**: «Whether the tool
  call ended in an error», y si falta se entiende que la llamada fue bien. Los errores de la herramienta se marcan
  con `isError: true` (ejemplos: fallos de API, entrada no válida, errores de lógica de negocio) para que el modelo
  pueda corregirse y reintentar. **Nada** obliga a marcar como error un resultado que pide una acción al usuario, y no
  hay ningún campo estándar de pago · https://modelcontextprotocol.io/specification/versioning ·
  https://modelcontextprotocol.io/specification/2026-07-28/server/tools ·
  https://raw.githubusercontent.com/modelcontextprotocol/modelcontextprotocol/main/schema/2026-07-28/schema.ts
- 2026-12-07 · **Decisión:** `PAYMENT_REQUIRED` se devuelve como **resultado normal estructurado** (sin `isError`).
  La herramienta hizo lo que debía (vista previa + cómo desbloquearla); el agente no tiene nada que corregir ni
  reintentar. Así la app de escritorio de Claude Code deja de mostrarlo como «Fallido» en rojo. Siguen con
  `isError: true` los fallos reales: error del handler y Polar sin responder (`status: 'ERROR'`). Cambia la decisión
  del paso 0.4. `ax-deploy test` ahora exige que `PAYMENT_REQUIRED` no lleve `isError`.
- 2026-12-07 · Alternativas vistas y no adoptadas: la elicitación en modo URL («essential for auth flows, payment
  processing»; el error `-32042` solo existía en 2025-11-25) y `InputRequiredResult` de 2026-07-28. Exigen soporte del
  cliente y cambian el flujo; quedan para estudiarlas después · https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation
- 2026-12-07 · Versiones locales **0.2.0** de `ax-deploy` y de `rgpd-asset-check` (sin publicar).

### C) Prueba del punto 5 del §10 (licencia de prueba de Polar)

- 2026-12-08 · **Superada en local con la 0.2.0 sin publicar.** Licencia de prueba del sandbox de Polar dada por
  Armando en el chat, pasada solo como variable de entorno (`AX_LICENSE_KEY` / `AX_TEST_POLAR_LICENSE_KEY`); no está
  en ningún archivo. Resultados: `ax-deploy test --with-license` sobre la demo en verde (`full_report` responde con
  resultado completo y `audit_receipt`, ~353 tokens); `full_report` sin licencia → `PAYMENT_REQUIRED` sin `isError`;
  con licencia → resultado (`url`, `findings`, `how_to_fix`, `scope`…) y `audit_receipt` con `tool`, `input_hash`,
  `ruleset_version` `2026.12.1` y `package_version` `0.2.0` (mismo `input_hash` en las dos llamadas: mismo input);
  los 2 tests opcionales contra el sandbox real de `tests/billing.test.ts` pasan (licencia válida para la organización
  y el beneficio de la demo).
- 2026-12-08 · Incidencia: las dos primeras ejecuciones de `test --with-license` fallaron con `ETIMEDOUT` al
  descargar https://example.com en `full_report` (la licencia ya se había aceptado: llegó al handler). Con la misma
  secuencia repetida a mano y en la tercera ejecución, todo en verde: fallo de red puntual, no del código. Se
  devuelve como `isError` con `status: 'ERROR'`, que es lo correcto.

### D) README en inglés

- 2026-12-08 · `README.md` de AX-Deploy y de la demo en inglés como idioma principal, con enlace a `README.es.md`
  (mismo contenido, en español). Descripción del `package.json` de AX-Deploy (la que muestra npm) también en inglés.
  `docs/SPEC.md` y `docs/decisiones.md` siguen en español (los README lo indican).

### Publicación de la 0.2.0

- 2026-12-08 · **Publicada la 0.2.0**, pieza por pieza con el «sí» de Armando en cada una: push a GitHub (`main` hasta
  `ea45224`), `ax-deploy@0.2.0` en npm (visible como `latest` a los ~10 s), `rgpd-asset-check@0.2.0` en npm (con
  `mcpName` `io.github.cognesian/rgpd-asset-check`) y `io.github.cognesian/rgpd-asset-check@0.2.0` en el Official MCP
  Registry (activo, `isLatest`, 2026-12-08 09:46 UTC). npm: `npm login` y `npm publish` en el panel Terminal, con la
  verificación de Armando en el navegador. Registro: Armando ejecutó él mismo el comando con `read -rs` y
  `MCP_GITHUB_TOKEN` (token clásico `read:org`), que borra el token al terminar. Pendiente: revocar ese token.

## Versión 0.3 · Publicar en más destinos

- 2026-12-11 · **Investigación de destinos y pasarelas** (paso 1, solo lectura): 13 directorios MCP y 3 pasarelas,
  cada dato con su fuente oficial y fecha de consulta, en `docs/destinos.md` (commit `8bba66e`).
- 2026-12-11 · **Alcance de la v0.3** (decisión de Armando tras revisar `docs/destinos.md`), recogido en SPEC §12 y
  plan de pasos en SPEC §13:
  1. Comando `ax-deploy doctor`: comprueba por destino cuentas, sesiones y requisitos del constructor (incluidos repo
     público en GitHub y licencia) y dice qué le falta, **sin leer nunca secretos**.
  2. Glama: generar `glama.json`, comprobar licencia y README y dejar listos los datos del formulario ·
     https://glama.ai/mcp/faq
  3. AllMCPs: alta por su API **solo tras confirmación expresa** del constructor, porque envía su email ·
     https://allmcps.com/docs/api
  4. Kit de altas asistidas, que envía el constructor: PR de HOL Plugins, texto de petición para GitHub MCP Registry y
     datos del formulario de mcp.so · https://hol.org/plugins/submit · https://github.com/github/github-mcp-server/discussions/1257 ·
     https://mcp.so/submit
  5. Documentación orientada a la intención del problema, con `llms-full.txt` y ejemplos reales de `npx`.
- 2026-12-11 · **Fuera de la v0.3:** Docker MCP Catalog (exige Dockerfile y tiene ≈4.460 PR sin revisar), Apify
  (obliga a alojar el servidor como Actor), MCP Market (solo formulario; su página de alta no se pudo leer) y Cline
  MCP Marketplace (repo sin cambios desde 2025-06-24) · detalle y fuentes en `docs/destinos.md`.
- 2026-12-11 · **Descartados y sacados de la SPEC:** Smithery (desde el 2026-10-31 no hay cuentas, API ni CLI; solo
  una lista curada) · https://smithery.ai/future — y Lemon Squeezy (sin altas nuevas desde el 2026-11-16; deja de
  cobrar el 2027-03-31, sin prórroga) · https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy
- 2026-12-11 · **Stripe y MercadoPago pasan a la v0.4**, que necesitará un servidor: ninguno tiene licencias propias
  y comprobar un pago exige una clave secreta, que no puede ir en un servidor que corre en el ordenador del comprador ·
  https://docs.stripe.com/keys · https://www.mercadopago.com.ar/developers/es/docs/your-integrations/credentials
- 2026-12-11 · Propuestas de detalle añadidas a la SPEC al redactar el §12, pendientes del visto bueno de Armando en su
  paso: kit en `ax-dist/altas/`; email de AllMCPs pedido en el momento, sin escribirlo en archivos ni logs; ensayo por
  defecto también para AllMCPs; `doctor` sin cambiar nada y, en la red, solo consultas públicas sin autenticación.

### Paso 3.2 · Comando `ax-deploy doctor` (§12.1)

- 2026-12-11 · **Visto bueno de Armando** a los cuatro detalles del §12: kit en `ax-dist/altas/`; email de AllMCPs
  pedido en el momento y nunca guardado; AllMCPs en ensayo por defecto; `doctor` sin cambiar nada y, en la red, solo
  consultas públicas sin autenticación. **El paso 3.1 se salta** (decisión de Armando): `docs/destinos.md` se
  verificó el mismo día.
- 2026-12-11 · **Qué hace:** recoge los datos una vez (en paralelo) y evalúa siete destinos: npm, Official MCP
  Registry, Glama, AllMCPs, HOL Plugins, GitHub MCP Registry y mcp.so; MCPfinder, PulseMCP y mcp-marketplace.io salen
  en una línea («leen del registro oficial»). Cada comprobación es `ok`, `warn`, `fail` o `manual` (lo hace el
  constructor y no se puede comprobar: cuenta de Glama, email de AllMCPs, petición a GitHub…). Resumen por destino:
  listo / listo con avisos / falta X. Código de salida 0 siempre que `ax.config.json` sea válido: es un diagnóstico;
  `publish` es el que bloquea.
- 2026-12-11 · **Comandos que ejecuta (solo de estado, sin shell, salida nunca impresa):** `npm whoami` (solo el
  nombre de usuario); `mcp-publisher --version` (solo el número; comprobado en local: imprime
  `mcp-publisher 1.8.21 (commit: Homebrew, built: …)`); `gh auth status --hostname github.com --active` (opcional; el
  token solo se muestra con `--show-token`; de la salida solo se toma «account <usuario>»; código 1 si hay problemas
  de sesión) · https://cli.github.com/manual/gh_auth_status · https://docs.npmjs.com/cli/v11/commands/npm-whoami
- 2026-12-11 · **Nunca lee secretos:** de `~/.config/mcp-publisher/token.json` solo `stat` (existe y fecha de
  modificación): si tiene menos de 5 minutos la sesión vale; si no, «caducada» (el JWT del registro dura 5 minutos,
  ver paso 0.7). El test lo comprueba con un archivo sin permiso de lectura. No lee `.npmrc`, `.git/config` (podría
  llevar un token en la URL del remoto) ni variables de entorno. LICENSE, README y `glama.json` solo se miran si existen.
- 2026-12-11 · **Consultas públicas sin autenticación** (GET, sin cabecera `Authorization`, 10 s de tiempo máximo):
  - API de GitHub: `GET /repos/{owner}/{repo}` (`private`, `archived`, `owner.type`, `license.spdx_id`),
    `GET /users/{usuario}` (`type`: `User` u `Organization`; se omite si el repo es del mismo dueño) y
    `GET /repos/modelcontextprotocol/registry/releases/latest` (`tag_name`, última versión de mcp-publisher). Cabeceras
    `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2026-03-10` (la última admitida; sin ella se usa
    2022-11-28) y `User-Agent: ax-deploy-doctor` (obligatorio; genérico, sin datos del constructor). Límite sin sesión:
    60 consultas por hora e IP; agotado → 403/429 con `x-ratelimit-remaining: 0`, y doctor lo dice en vez de fallar ·
    https://docs.github.com/en/rest/repos/repos#get-a-repository · https://docs.github.com/en/rest/users/users#get-a-user ·
    https://docs.github.com/en/rest/releases/releases#get-the-latest-release ·
    https://docs.github.com/en/rest/about-the-rest-api/api-versions ·
    https://docs.github.com/en/rest/using-the-rest-api/getting-started-with-the-rest-api ·
    https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
  - Comprobado en vivo (la documentación no lo dice): un repo privado o inexistente da **404** sin sesión; una licencia
    que GitHub no reconoce sale como `spdx_id: "NOASSERTION"` (`key: other`). GitHub detecta la licencia con Licensee
    · https://docs.github.com/en/rest/licenses/licenses
  - Registro de npm: `GET https://registry.npmjs.org/<paquete>` (documento completo: `dist-tags`, `versions` y
    `maintainers`, que npm llama «informativo, no autoritativo»). Comprobado en vivo: paquete inexistente → 404
    `{"error":"Not found"}`; con ámbito, `@ambito%2fnombre` → 200. Se usa la API directa y no `npm view`, porque `npm`
    puede enviar el token de la sesión · https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md ·
    https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md
  - Official MCP Registry: `GET /v0.1/servers/{mcpName}/versions/latest` (ya usado en el paso 0.7); no publicado → 404.
- 2026-12-11 · **Reglas por destino** (de `docs/destinos.md`): mcp-publisher < 1.7.6 → falla («invalid audience»);
  anterior a la última → aviso. Espacio de nombres de organización → recordatorio de Owner y token clásico
  `read:org`. `glama.json` en la raíz del repo: obligatorio si el repo es de una organización, recomendado si no
  (doctor mira la copia local; dice que hay que subirla). Licencia: `license` en `ax.config.json` (va al package.json),
  archivo LICENSE en el proyecto o en la raíz del repo, y el `spdx_id` que detecta GitHub debe existir, no ser
  `NOASSERTION` y coincidir. README: el de la raíz del repo (el que ven GitHub y Glama). AllMCPs: descripción de 40 a
  220 caracteres. GitHub MCP Registry: exige estar ya en el registro oficial. `gh` es opcional (el PR de HOL también
  se abre desde su web).
- 2026-12-11 · Sobre `examples/rgpd-asset-check` (con red, sin sesión de npm): faltan sesión de npm y `glama.json`
  (repo de la organización `cognesian`); avisos: mcp-publisher 1.8.21 frente a 1.8.25 y versión 0.2.0 ya publicada;
  AllMCPs, HOL, GitHub MCP Registry y mcp.so listos a falta de los pasos manuales. No mostró ningún secreto.

### Paso 3.3 · Glama (§12.2)

- 2026-12-11 · **Formato de `glama.json` verificado** en la documentación oficial; no ha cambiado desde
  `docs/destinos.md`. Esquema (`$id` `https://glama.ai/mcp/schemas/server.json`, draft-07): solo `maintainers`,
  obligatorio, lista de textos sin repetir («GitHub usernames that have permission to maintain the server»); sin
  `minItems` ni más propiedades definidas. Va en la raíz del repositorio de GitHub; obligatorio si el repo es de una
  organización (en un repo personal basta iniciar sesión en Glama con GitHub). Copia del esquema en
  `tests/fixtures/glama.schema.2026-12-11.json` y el test valida el `glama.json` generado contra ella ·
  https://glama.ai/mcp/schemas/server.json · https://glama.ai/blog/2025-07-08-what-is-glamajson · https://glama.ai/mcp/faq
- 2026-12-11 · **Requisitos de Glama** (FAQ): alta con «Add MCP Server» en https://glama.ai/mcp/servers con la URL del
  repositorio de GitHub, un nombre visible y una descripción corta; licencia reconocida («Servers without one cannot be
  deployed»); README y `glama.json` en la raíz suman en su puntuación. Los servidores que se ejecutan desde el código
  tienen que estar en GitHub. **No verificado:** los nombres exactos de los campos del formulario (hace falta sesión) y
  si Glama importa del registro oficial los servidores npm/stdio (la FAQ solo lo dice de los remotos Streamable HTTP).
- 2026-12-11 · **Decisiones de diseño (pendientes del visto bueno de Armando):**
  - Nuevo campo opcional `maintainers` en `ax.config.json` (usuarios de GitHub, personas, al menos uno y sin
    repetir). No se deduce del repositorio porque en una organización el dueño del repo no es una persona, y `build`
    no consulta la red ni la sesión de `gh`. Sin `maintainers`, `build` no genera `glama.json` y la guía dice cómo.
    En la demo: `armapi` (la cuenta con la que se publicó en el registro, ver paso 0.7).
  - `build` **no escribe fuera de su carpeta de salida**: deja `ax-dist/altas/glama.json` y `ax-dist/altas/glama.md`
    (requisitos, pasos y datos del formulario) y el constructor copia `glama.json` a la raíz del repo. La carpeta
    `altas/` no entra en el paquete npm (`files` del package.json generado no la incluye).
  - `build` comprueba sin red licencia (`license` y archivo LICENSE), README en la raíz del repositorio, `repository`
    y `maintainers`, y lo muestra al terminar; no falla el build por ello. Que el repo sea público y que GitHub
    reconozca la licencia lo sigue comprobando `doctor`. Si el proyecto está en una subcarpeta del repo (caso de la
    demo), la guía avisa de que Glama mira la raíz: la ficha será la del repositorio entero.
- 2026-12-11 · **`doctor`:** lee `glama.json` si existe (no es un secreto) y comprueba que tenga `maintainers` válidos;
  sus mensajes apuntan a `ax-dist/altas/`. El resumen dice «✔ requisitos OK · falta tu paso» (o «⚠ requisitos OK, con
  avisos: … · falta tu paso») cuando no falla nada pero queda un paso marcado • que solo puede dar el constructor;
  «✔ listo» solo cuando no queda nada. La comprobación «orden» del registro pasa de • a ✔: no es un paso del
  constructor, lo hace `publish`.
- 2026-12-11 · Sobre `examples/rgpd-asset-check`: `build` genera `altas/glama.json` (`maintainers: ["armapi"]`) y
  `altas/glama.md` con requisitos locales OK; `doctor` sigue marcando «falta glama.json» hasta que se copie a la raíz
  de `cognesian/ax-deploy` y se suba (no se ha hecho: es público). Ojo: Glama listará el repositorio entero
  `cognesian/ax-deploy`, cuyo README raíz es el de AX-Deploy, no el de la demo.

### Paso 3.4 · Kit de altas asistidas (§12.4)

- 2026-12-11 · **Visto bueno de Armando al paso 3.3** (commit `dfbd5ad`) y a sus decisiones: `maintainers` `armapi` es
  su cuenta personal de GitHub; `build` solo escribe en su carpeta de salida (`ax-dist/`); el resumen de `doctor` dice
  «listo» solo cuando no queda nada por hacer.
- 2026-12-11 · **Decisión de Armando: un repositorio público por herramienta**, igual que se pedirá a los
  constructores: `cognesian/rgpd-asset-check` y, más adelante, `cognesian/hormigon-calc`. Se hará en el paso 3.7
  (añadido a la SPEC §13), no ahora. Motivo: los directorios listan el repositorio entero; con la demo en
  `examples/` de `cognesian/ax-deploy`, Glama, HOL, mcp.so y GitHub mostrarían el README, la licencia y el código de
  AX-Deploy, y el escaneo de HOL puntuaría todo el repositorio.
- 2026-12-11 · **Aviso de repositorio compartido** (pedido por Armando): `doctor` (Glama, AllMCPs, HOL, GitHub MCP
  Registry y mcp.so) y los cuatro kits de `build` comprueban si el proyecto está en una subcarpeta de su repositorio
  git (la carpeta con `.git` que lo contiene, sin ejecutar git ni abrir `.git/config`). Si lo está: aviso «repositorio
  solo de la herramienta». Fuera de un repositorio git no se comprueba. Límite: se mira la copia local; no se
  comprueba que sea el mismo repositorio que `repository` (haría falta leer `.git/config`, que puede llevar un token).
- 2026-12-11 · **HOL Plugins, formato verificado** en las fuentes oficiales del repositorio
  `hashgraph-online/awesome-ai-plugins` (rama `main`): `CONTRIBUTING.md`, `scripts/validate-contribution.py`,
  `scripts/check-alphabetical.py` y `.github/workflows/validate-contribution.yml`:
  - Línea: `- [Nombre](https://github.com/<dueño>/<repo>) - Descripción (max 1 sentence).` El CI la valida con
    `README_ENTRY_RE`: la URL tiene que ser la **raíz** de un repositorio de GitHub (no admite carpetas).
  - Servidores MCP: la descripción empieza por `MCP server: ` y la línea va en su **categoría temática** dentro de
    `## Community Plugins` (`### Tools & Integrations` o `### Development & Workflow`), no en una sección propia.
    Coincide con `docs/destinos.md`; lo nuevo es dónde va.
  - Orden alfabético por el nombre, sin distinguir mayúsculas (`check-alphabetical.py`, comparación de textos en
    minúsculas).
  - El CI exige que el repositorio sea público y muestre una «superficie» de extensión: un manifiesto conocido
    (`.mcp.json`, `mcp.json`, `.claude-plugin/plugin.json`…), un `SKILL.md` fuera de `docs/` y `examples/`, o un
    `README.md` en la raíz que mencione, entre otras, «MCP server» o «Model Context Protocol»
    (`INSTALL_EVIDENCE_RE`). Después HOL clona y escanea el repositorio y exige nota ≥ 75; luego revisión humana.
  - Texto del PR que piden: descripción clara, enlace al repositorio, sección y una verificación breve de que
    funciona. Tras la fusión, la ficha se reclama en `https://hol.org/guard/plugins?claim=<dueño>%2F<repo>` (gratis).
  - https://hol.org (alta por su web y enlace para reclamar) responde 403 de Cloudflare a peticiones automáticas: no
    se pudo releer hoy. El kit usa el camino verificado: editar el README en GitHub y abrir el PR.
  · https://github.com/hashgraph-online/awesome-ai-plugins/blob/main/CONTRIBUTING.md ·
  https://github.com/hashgraph-online/awesome-ai-plugins/blob/main/scripts/validate-contribution.py ·
  https://github.com/hashgraph-online/awesome-ai-plugins/blob/main/scripts/check-alphabetical.py
- 2026-12-11 · **GitHub MCP Registry, verificado:** sigue curado a mano. Respuesta aceptada de GitHub (2026-05-19):
  «onboarding a new server is still a manual curation process today»; una vez dentro, las versiones nuevas se
  sincronizan desde el registro oficial. Antes hay que estar publicado en el Official MCP Registry (comentario de
  GitHub del 2025-11-10). El único canal visible es comentar en la discusión #1257 (GitHub respondió allí el
  2026-06-30 a una de esas peticiones); **partnerships@github.com no aparece** y se deja como no confirmado. Ningún
  comentario de GitHub dice qué datos pedir: el texto del kit usa los de la nota de la comunidad al inicio del hilo
  (nombre en el registro, versión activa y última, paquete y transporte, autenticación, repositorio, licencia,
  descripción y un `curl` al registro para comprobarlo), que coinciden con la SPEC §12.4. El texto va en inglés.
  https://github.com/mcp no explica cómo darse de alta · https://github.com/github/github-mcp-server/discussions/1257
- 2026-12-11 · **mcp.so, formulario verificado** en el HTML y el JavaScript de https://mcp.so/submit: tipo «MCP
  Server» (`/submit?type=server`) con «Repository URL» (obligatorio, `https://github.com/owner/repository`) y «Name»
  (opcional, 2–120 caracteres); al enviar, sin sesión, redirige a iniciar sesión. **Cambio frente a
  `docs/destinos.md`:** la página solo muestra el alta de pago («Paid submission», 69 USD, publicación inmediata) y
  el formulario no tiene ningún control para elegir la gratuita, aunque la descripción de la página sigue diciendo
  «Choose free review or publish immediately with Premium». No se pudo ver con sesión iniciada. El kit lo dice y deja
  claro que pagar es decisión del constructor; `doctor` deja de decir «gratis con revisión». No cambia la SPEC: el
  §12.4 solo pide los datos del formulario y el enlace.
- 2026-12-11 · **Qué genera `build`** en `ax-dist/altas/` (fuera del paquete npm, como `glama.md`):
  `hol-plugins.md` (requisitos, la línea exacta, sección, orden, texto del PR, pasos por la web de GitHub o con
  `gh`, y el enlace para reclamar la ficha), `github-mcp-registry.md` (requisitos, texto de la petición y dónde
  publicarlo) y `mcp-so.md` (requisitos, datos del formulario y aviso del pago). Comprobaciones sin red: URL de la
  raíz del repositorio, repositorio solo de la herramienta, licencia (GitHub), nombre sin `]` (HOL) o de 2–120
  caracteres (mcp.so), descripción de una frase y README.md de la raíz con «MCP server» (HOL; el README no es un
  secreto y se lee para buscar esas palabras). Ninguna hace fallar el build; la terminal resume cada kit.
- 2026-12-11 · **`doctor`:** añade a HOL «README.md con «MCP server»» (✖ si falta) y «descripción de una frase» (⚠);
  sus pasos manuales apuntan a los archivos del kit; GitHub MCP Registry apunta a la discusión #1257.
- 2026-12-11 · Sobre `examples/rgpd-asset-check`: `build` genera los cuatro kits; todos avisan de que la demo está
  en `examples/rgpd-asset-check` dentro de `cognesian/ax-deploy`, y HOL además de que la descripción tiene dos frases
  («DEMO (test payments only). GDPR check: …»). Conviene acortarla al pasar la demo a su propio repositorio
  (paso 3.7). `doctor` muestra los mismos avisos y ningún secreto.

### Paso 3.5 · AllMCPs (§12.3)

- 2026-12-11 · **Visto bueno de Armando al paso 3.4** (commit `24e1392`). mcp.so sigue en el kit como opción de pago
  con el precio a la vista (69 USD el 2026-12-11); pagar es decisión del constructor. El README de AX-Deploy lo dice
  también.
- 2026-12-11 · **API verificada** en la documentación oficial («Updated Dec 1, 2026»), su versión Markdown, la
  OpenAPI (`info.version` 1.0.0), `llms.txt`, el esquema de la herramienta MCP `submit_mcp_server` (`tools/list` de
  `https://allmcps.com/api/mcp`, solo lectura) y el HTML de https://allmcps.com/submit. Solo GET y un `tools/list`;
  no se envió ningún alta · https://allmcps.com/docs/api · https://allmcps.com/docs/api.md ·
  https://allmcps.com/api/v1/openapi.json · https://allmcps.com/llms.txt
  - `POST https://allmcps.com/api/v1/submit`, JSON, sin autenticación ni CAPTCHA. Obligatorios: `name`, `url`
    (`format: uri`; «GitHub repository or website URL»), `description`, `category`, `email` (`format: email`).
    Opcionales: `tags`, `license`, `authType`, `pricingModel`, `maintenanceStatus`, `compatibleClients`, `supportUrl`.
  - Respuesta 200: `success`, `message`, `id`, `name`, `url`, `category`, `status: "pending"`, `claim_url` (al
    verificar la propiedad se aprueba la ficha), `badge_markdown` (no demuestra la propiedad) y
    `email_confirmation_required` (si el email es nuevo, AllMCPs le manda un enlace de confirmación). 400: `error`,
    `message` y `details` opcionales.
  - Categorías: `GET /api/v1/categories` (54 hoy; `name` con emoji, `label`, `slug`, `group`; límite 60 por minuto en
    las cabeceras `RateLimit-*`). La herramienta MCP exige el **nombre completo con emoji** («Must be one of the exact
    enum values»); la API REST no lo concreta, así que se envía ese nombre. El constructor puede escribir el slug.
    Copia de la lista en `tests/fixtures/allmcps.categories.2026-12-11.json`.
  - **Deprecation/Sunset:** política oficial: si una operación se retira, sus respuestas llevan `Deprecation: true`
    y, cuando haya fecha, `Sunset`, al menos 90 días antes, con aviso en el blog. «There is currently no deprecated
    surface in v1» y hoy no llegan esas cabeceras. AX-Deploy las vigila en las dos peticiones y avisa si aparecen.
  - Condiciones: un asistente puede dar de alta en nombre de quien está autorizado, «one accurate submission per
    server, no bulk or unattended runs» · https://allmcps.com/terms#prohibited-conduct. Encaja con el envío solo
    interactivo y con «sí».
  - **Cambio frente a `docs/destinos.md`:** los 40–220 caracteres de la descripción **no son obligatorios**. Ni la
    OpenAPI ni el esquema MCP ponen límite; el formulario dice «40–220 characters reads best on cards». `allmcps` y
    `doctor` lo tratan como aviso (antes `doctor` lo marcaba como fallo).
- 2026-12-11 · **Qué hace `ax-deploy allmcps`:**
  - **Ensayo por defecto:** comprueba `repository` (raíz de un repo de GitHub; si falta, no se puede enviar), avisa si
    la herramienta está en una subcarpeta del repo y de la longitud de la descripción, lee las categorías (GET
    público) y resuelve `--category` (slug, etiqueta o nombre, sin distinguir mayúsculas). Muestra exactamente lo
    que se enviaría. No pide el email ni envía nada.
  - **Envío** solo con `--send` y en una terminal: pide el email en ese momento, enseña el JSON completo con el
    email y pregunta «¿Enviar ahora…?» (por defecto «No»). Sin terminal, `--send` se niega. Si falta la categoría,
    deja elegirla de la lista. Al terminar muestra el enlace para reclamar la ficha y si hay que confirmar el email.
  - Datos enviados: `name` (`title` o, si no hay, `name`), `url`, `description`, `category`, `license` (si está en
    `ax.config.json`) y `email`. No se envían otros opcionales para no adivinar (lo pide la propia AllMCPs).
  - **El email** solo vive en memoria: no va en el informe que devuelve la función, no se escribe en archivos y se
    tapa («<tu email>») si AllMCPs lo repite en un error. No hay opción `--email` para que no quede en el historial
    de la terminal. Textos del servidor: una línea, sin caracteres de control, máximo 300 caracteres.
  - `doctor`: el paso manual de AllMCPs pasa a «alta» y apunta a `ax-deploy allmcps`.
- 2026-12-11 · **Tests** con red falsa y el `fetch` real bloqueado (falla si se llamara): ensayo sin POST, categorías,
  URL, avisos, red caída y límite, envío con el JSON exacto, «no» sin envío, email no válido, sin terminal, error 400
  con el email tapado y cabeceras Deprecation/Sunset. El email de prueba es de `example.com`; ningún dato real.
- 2026-12-11 · Ensayo sobre `examples/rgpd-asset-check` (`--category legal`, única petición real: el GET de
  categorías): listo para enviar, con el aviso de repositorio compartido (la URL sería `cognesian/ax-deploy`).
  **No conviene enviarlo hasta el paso 3.7**, con el repositorio propio `cognesian/rgpd-asset-check`: AllMCPs pide una
  sola alta por servidor.

### Paso 3.6 · Documentación por intención y `llms-full.txt` (§12.5)

- 2026-12-11 · **Visto bueno de Armando al paso 3.5** (commit `ca24358`). El alta real en AllMCPs se envía en el
  paso 3.7, cuando cada demo tenga su repositorio propio.
- 2026-12-11 · **llms.txt: propuesta v2.1** («November 2026»; la v2 es de agosto de 2026). Orden: H1 con el nombre
  (lo único obligatorio), cita con el resumen, línea opcional `Base URL:`, bloques de detalle (párrafos, listas,
  código y subtítulos **H3 o menores**; «H1 and H2 are reserved») y secciones H2 con listas de archivos
  `- [nombre](url): notas`, con URL absoluta o **relativa** (al `Base URL:` o a la URL desde la que se leyó el
  llms.txt). La v2.1 **quitó la sección `## Optional`** y la v2 sacó de la propuesta la herramienta de expansión de
  contexto (`llms_txt2ctx`): los agentes leen el llms.txt y siguen sus enlaces. Lo que ya generábamos (H1, cita y H3)
  sigue siendo válido; se añade al final una H2 `## Docs` con enlaces relativos a `llms-full.txt`, `README.md` y la
  skill, que funcionan desde cualquier sitio que sirva el paquete npm entero. Sin `Base URL:`: no sabemos dónde se
  servirá · https://llmstxt.org/ · https://llmstxt.org/index.md · https://llmstxt.org/changes.html
- 2026-12-11 · **`llms-full.txt` NO es parte de la propuesta oficial** (ni la página ni sus cambios lo mencionan).
  Es una convención de facto; la única documentada que encontré es la de Mintlify: un archivo con toda la
  documentación en Markdown «as context for AI tools», servido en `/llms-full.txt`; si se escribe a mano, solo exige
  un H1 con el nombre. Se genera igualmente (lo pide el §12.5 y no cuesta nada mantenerlo): H1, cita y H2 libres
  (Overview, Problems it solves, Install, Tools con el **esquema JSON** de entrada de cada herramienta, Responses con
  el formato exacto de éxito, error y `PAYMENT_REQUIRED`, y Paid tools). El ejemplo de `PAYMENT_REQUIRED` sale del
  propio `PolarAdapter`, así que el texto coincide con lo que devuelve el servidor. Si Armando prefiere no generar un
  archivo sin estándar oficial, basta con quitarlo de `build` · https://mintlify.com/docs/ai/llmstxt (sin fecha) ·
  no se pudo leer el `llms-full.txt` de Anthropic (más de 10 MB) ni el README del repositorio
  `AnswerDotAI/llms-txt` (la copia en bruto apunta a un archivo que da 404).
- 2026-12-11 · **Claude Code, sintaxis verificada** en https://code.claude.com/docs/en/mcp.md (sin fecha visible):
  `claude mcp add [options] <name> -- <command> [args...]`; las opciones (`--transport`, `--env`, `--scope`) van
  antes del nombre y de `--`. **`--env` no puede ir justo antes del nombre** (lo leería como otra pareja
  `KEY=value`): se genera `claude mcp add --env AX_LICENSE_KEY=<your-license-key> --transport stdio <bin> -- npx -y
  <paquete>`. Ámbitos: `local` (por defecto, solo este proyecto), `project` (`.mcp.json`, compartido) y `user` (todos
  tus proyectos): se documentan el de por defecto y `--scope user`. Comprobar: `claude mcp list` (estado de conexión)
  y `/mcp` dentro de la sesión. La documentación no dice si hace falta una sesión nueva tras añadir un servidor: se
  mantiene nuestro aviso (`NEW_SESSION_NOTE`), que sale de la prueba real del 2026-12-06. No dice nada de `cmd /c`
  en Windows: no se añade. Otros clientes: el bloque `mcpServers` de siempre (con y sin `env`); Cursor, VS Code,
  Codex y demás tienen cada uno su formato y no se han verificado, así que no se generan.
- 2026-12-11 · **Agent Skills** (https://agentskills.io/specification, sin fecha): `description` de 1 a 1024
  caracteres, «Should describe both what the skill does and when to use it» y debe incluir palabras clave de las
  tareas. Es lo único que el agente carga de todas las skills al empezar.
- 2026-12-11 · **Campo nuevo `problems` en `defineTool()`** (no en `ax.config.json`), propuesto para el visto bueno
  de Armando: lista opcional de 1 a 10 frases de una línea (máx. 200 caracteres, sin repetir) con los problemas que
  resuelve la herramienta, escritos como los diría o buscaría quien la necesita. Por qué:
  1. **El constructor declara, no adivinamos** (§3.3, y AX-Deploy no llama a ningún LLM, §3.2): solo él sabe con qué
     palabras buscan su herramienta sus usuarios; la descripción dice qué hace, no cómo se busca.
  2. **Por herramienta y no por servidor**: la gratis y la de pago resuelven problemas distintos y la documentación
     tiene que llevar de cada problema a su herramienta (y a su precio). En `ax.config.json` se perdería esa relación;
     los problemas del servidor son la suma de los de sus herramientas.
  3. Opcional y compatible: sin `problems`, el índice usa la primera frase de la descripción.
  Los límites (una línea, 200 caracteres, máx. 10) son para que quepan en listas de Markdown y en la `description`
  de 1024 caracteres de SKILL.md.
- 2026-12-11 · **Qué genera `build` ahora:**
  - **README.md:** descripción → «What it solves» (cada problema → herramienta, nivel y precio) → «Install»
    (Claude Code: proyecto, `--scope user` y con licencia; `claude mcp list` y `/mcp`; aviso de sesión nueva;
    preguntas de ejemplo; `mcpServers` con y sin licencia; qué hace `npx -y <paquete>` por sí solo) → herramientas →
    pago → recibo → «For AI agents».
  - **SKILL.md:** la `description` del frontmatter lleva los problemas enteros que quepan en 1024 caracteres (nunca
    uno cortado a medias) sin perder herramientas ni precio; el cuerpo empieza por «When to use» (problema →
    herramienta).
  - **llms.txt:** instalación en Claude Code y «Problems it solves» (H3) antes de las herramientas y, al final, la H2
    `## Docs`.
  - **llms-full.txt** (nuevo, dentro del paquete npm: añadido a `files`): todo lo anterior más el esquema JSON de
    entrada, las anotaciones MCP explicadas en palabras («hints declared by the author») y las respuestas exactas.
  - La descripción MCP de cada herramienta (lo que ve el agente en `tools/list`) **no cambia** en este paso.
- 2026-12-11 · Demo `rgpd-asset-check`: 5 problemas para `quick_scan` (uno en español) y 3 para `full_report`. En la
  `description` de su SKILL.md caben 7 de los 8. La plantilla de `init` incluye un ejemplo de `problems`.

### Paso 3.7a · Preparar la prueba final, sin publicar (§13)

- 2026-12-11 · **Visto bueno de Armando al paso 3.6** (commit `5547f90`): aprueba el campo `problems` y mantener
  `llms-full.txt`.
- 2026-12-11 · **`description` de una herramienta MCP, verificada** en el esquema oficial de la revisión vigente
  (`LATEST_PROTOCOL_VERSION = "2026-07-28"`): «A human-readable description of the tool. This can be used by clients
  to improve the LLM's understanding of available tools. It can be thought of like a "hint" to the model.» Es
  opcional y de tipo texto, **sin longitud máxima ni formato** (no menciona Markdown) · https://raw.githubusercontent.com/modelcontextprotocol/modelcontextprotocol/main/schema/2026-07-28/schema.ts ·
  https://modelcontextprotocol.io/specification/latest/server/tools
- 2026-12-11 · **Límite real de los clientes:** Claude Code corta la descripción de una herramienta que carga al
  empezar a los **4.096 caracteres** (16.384 si la carga por búsqueda de herramientas; ajustable con
  `CLAUDE_CODE_MAX_MCP_DESCRIPTION_LENGTH`); el agente solo ve lo anterior al corte. Con la búsqueda de herramientas
  (activa por defecto) al empezar solo se cargan los nombres · https://code.claude.com/docs/en/mcp.md (sin fecha).
- 2026-12-11 · **`problems` en la descripción que ve el agente** (`tools/list`), nuevo `src/generate/tool-description.ts`:
  descripción del constructor → «Problems it solves:» con un problema por línea (`- …`, texto plano: la
  especificación no dice que se interprete Markdown) → aviso de pago, si lo hay. Tope propio de 4.096 caracteres (el
  de Claude Code); con los límites de `defineTool()` (1.024 + 10 × 200) nunca se alcanza, pero si no cupiera un
  problema se omite entero, nunca a medias, y el aviso de pago se mantiene siempre. Sin `problems`, la descripción no
  cambia.
- 2026-12-11 · **Descripción de la demo, una frase** (HOL pide una; el registro oficial, máx. 100 caracteres):
  «GDPR check of which third-party domains get your website visitors' IP (demo, test payments only).» (97
  caracteres). Mantiene la marca de demo hasta el lanzamiento oficial (`docs/PENDIENTE-LANZAMIENTO.md`).
- 2026-12-11 · **AX-Deploy pasa a 0.3.0** en `package.json` (sin publicar; en npm sigue la 0.2.0).
- 2026-12-11 · **Repositorio propio `rgpd-asset-check`** en `~/Developer/Proyectos/cognesian/rgpd-asset-check` (git
  local, rama `main`, sin remoto), hecho como lo haría un constructor (`init` recomienda `npm install --save-dev
  ax-deploy zod`): `ax-deploy ^0.3.0` y `zod` como dependencias de desarrollo (todo va empaquetado en `server.js`),
  `package.json` `private` (no se puede publicar por error: el paquete npm es el que genera `build` en `ax-dist/`),
  `glama.json` en la raíz, LICENSE Apache-2.0, README con «MCP server» (HOL) y los tests de análisis, descarga y
  Tag Manager, más uno nuevo que ejecuta el CLI instalado (`ax-deploy build`) y lee `tools/list` del `server.js`
  generado. `ax.config.json`: versión 0.3.0 y `repository` `https://github.com/cognesian/rgpd-asset-check`.
  - Como `ax-deploy@0.3.0` aún no está en npm, se instaló desde `npm pack` con `npm install --no-save <tgz>`: no
    cambia `package.json` y **no hay `package-lock.json` todavía**; se genera en el paso 3.7b con la versión ya
    publicada, que es además la prueba de que el paquete publicado funciona.
  - `doctor` sobre el repo nuevo: sin avisos de repositorio compartido; faltan el repositorio público en GitHub y la
    sesión de npm; avisos: mcp-publisher 1.8.21 frente a 1.8.25. No mostró ningún secreto.
- 2026-12-11 · **Pendiente de decisión de Armando:** qué hacer con `examples/rgpd-asset-check` (no se ha borrado ni
  movido nada).

### Paso 3.7b · Repositorio público, publicación y altas (§13)

- 2026-12-11 · **Decisiones de Armando:**
  - `examples/rgpd-asset-check`: **opción A**, se retira de `cognesian/ax-deploy` cuando `cognesian/rgpd-asset-check`
    sea público.
  - Sesión del registro (`mcp-publisher login github`): **token clásico con `read:org`**, y el comando lo ejecuta
    Armando en la Terminal de macOS (muestra el aviso para pegar el token); el token no pasa por el agente.
  - Se **mantiene `"private": true`** en el `package.json` de la raíz de rgpd-asset-check: no impide publicar
    (`ax-deploy publish` publica desde `ax-dist/`, cuyo `package.json` no lo lleva) y evita que un `npm publish` en la
    raíz suba el código fuente con el nombre del paquete.
- 2026-12-11 · **Plan** (cada push o publicación, con el «sí» de Armando en el chat):
  1. Armando crea el repositorio vacío y público `cognesian/rgpd-asset-check` (sin README, .gitignore ni licencia).
  2. Remoto y primer push del repositorio local.
  3. Push de los commits pendientes de `cognesian/ax-deploy` y `ax-deploy@0.3.0` en npm.
  4. En rgpd-asset-check: instalar `ax-deploy@0.3.0` desde npm (genera `package-lock.json`), tests, commit y push.
  5. `doctor`, `build` y `mcp-publisher` actualizado (1.8.21 → 1.8.25).
  6. Armando inicia sesión en el registro con su token.
  7. `rgpd-asset-check@0.3.0` en npm y en el Official MCP Registry.
  8. Alta en AllMCPs (`--send`; Armando escribe el email y confirma).
  9. Armando hace las altas de Glama, HOL Plugins, GitHub MCP Registry y mcp.so con los kits.
  10. Retirar `examples/rgpd-asset-check` de ax-deploy (opción A).
- 2026-12-11 · Armando ejecutó antes de tiempo, en su Terminal, el inicio de sesión del registro y `npx ax-deploy
  publish` en rgpd-asset-check. Comprobado en fuentes públicas que **no se publicó nada**: en npm `rgpd-asset-check` y
  `ax-deploy` siguen en 0.2.0 y en el registro oficial la última es la 0.2.0 (`publish` hace un ensayo por defecto).
- 2026-12-11 · **Paso 2 hecho:** `cognesian/rgpd-asset-check` es público (rama `main`, GitHub reconoce Apache-2.0) con
  el commit `edc68f2`.
- 2026-12-11 · **Paso 3 hecho:** push de `cognesian/ax-deploy` (`e7eefb8`) y `ax-deploy@0.3.0` en npm (Armando, desde su
  Terminal; shasum `a5487c2c…`, etiqueta `latest`).
- 2026-12-11 · **Paso 4 hecho:** rgpd-asset-check instala `ax-deploy@0.3.0` desde `registry.npmjs.org` (misma
  integridad que la publicada); tipos, 43 tests y `build` OK; `package-lock.json` subido (`bcfa282`).
- 2026-12-11 · **Paso 5:** `doctor` sobre el repo: todo ✔ salvo los pasos de Armando y el aviso de `mcp-publisher`
  1.8.21 (la última hoy es la 1.8.26; Homebrew aún ofrece la 1.8.21). Las notas de la 1.8.22 a la 1.8.26 son cambios
  del servidor del registro (validación, moderación, administración), ninguno del cliente que impida publicar con la
  1.8.21 · https://github.com/modelcontextprotocol/registry/releases. Sin secretos en la salida.
- 2026-12-11 · **Pasos 6 y 7 hechos** (Armando, en su Terminal): `rgpd-asset-check@0.3.0` en npm (16:50 UTC, repo
  `cognesian/rgpd-asset-check`) y en el Official MCP Registry (17:01 UTC, `isLatest`). La primera vez el registro no
  se publicó: la sesión de `mcp-publisher` (5 minutos) caducó mientras npm esperaba la confirmación en el navegador;
  se repitió el inicio de sesión y `mcp-publisher publish server.json` en `ax-dist/`. Las fichas 0.1.0–0.2.0 del
  registro siguen apuntando a `cognesian/ax-deploy` (el registro no edita versiones publicadas).
- 2026-12-11 · **Paso 8, ensayo de AllMCPs** (`--category legal`, solo el GET de categorías): listo para enviar, sin
  avisos; URL `https://github.com/cognesian/rgpd-asset-check`.
- 2026-12-11 · **Paso 8, envío real (Armando, `--send`): AllMCPs respondió 409** «Listing for "RGPD Asset Check"
  already exists». El 409 **no está documentado** en la OpenAPI (`/api/v1/submit` solo declara 200 y 400) ni en
  https://allmcps.com/docs/api.md. Investigado solo con GET públicos, sin credenciales:
  - `GET /api/v1/search` (por «RGPD Asset Check», «rgpd-asset-check», «rgpd», «GDPR», «cognesian», «ax-deploy» y la
    categoría `legal`): no aparece. La búsqueda solo devuelve fichas aprobadas.
  - `GET /api/v1/servers/rgpd-asset-check` → 404 `not_available`: «is not currently listed in the directory
    (pending)». **La ficha existe, con id `rgpd-asset-check`, en estado `pending`** («Awaiting review… not in search,
    browse or the API»). `GET /api/v1/mcp/rgpd-asset-check/markdown` y https://allmcps.com/mcp/rgpd-asset-check
    responden 200 (página con `noindex`).
  - Datos de la ficha: nombre «RGPD Asset Check», categoría «💻 Developer Tools», repositorio
    **`https://github.com/cognesian/ax-deploy`** (el README que muestra es el de AX-Deploy), descripción **antigua**
    («DEMO (test payments only). GDPR check: …»), instalación `npx -y rgpd-asset-check`, sin reclamar. Única fecha
    en la página: 2026-12-11T16:02:04Z («Updated Dec 11, 2026»).
  - Origen: **no la creó AX-Deploy** (el ensayo del paso 3.5 y los tests no envían nada; nuestra alta habría ido
    con categoría Legal, la descripción nueva y el repo `cognesian/rgpd-asset-check`). Sus datos coinciden con la
    ficha 0.2.0 del Official MCP Registry; AllMCPs dice que la ficha está «pre-filled from public sources». No
    verificado quién o qué la creó: la documentación pública no habla de importaciones.
  - Ninguna ficha apunta a `github.com/cognesian/rgpd-asset-check`.
  - **Reclamarla:** https://allmcps.com/mcp/rgpd-asset-check/claim, con sesión iniciada en AllMCPs. Métodos: insignia
    en el README del repositorio de GitHub (da «Verified owner» y permiso de edición; el destino que comprueba hoy es
    `https://github.com/cognesian/ax-deploy`), etiqueta `<meta>` en la portada de una web (da «Verified owner») o
    registro DNS TXT (lo revisa su equipo). El código de verificación se genera tras iniciar sesión. No verificado
    si, ya reclamada, se puede cambiar la URL del repositorio en la edición.
- 2026-12-11 · **Mejora anotada (sin programar, pendiente del visto bueno de Armando):** `ax-deploy allmcps --send`
  debe explicar un 409 en lenguaje claro: «AllMCPs ya tiene una ficha con ese nombre; no se ha enviado otra» y, sin
  volver a enviar, buscarla con GET públicos (`/api/v1/servers/<slug del nombre>` y `/api/v1/search`), decir su
  estado y a qué repositorio apunta, y dar el enlace `https://allmcps.com/mcp/<id>/claim` con los métodos para
  reclamarla. `doctor` podría hacer la misma consulta antes del alta.
- 2026-12-12 · Paso 8 cerrado: ficha de AllMCPs reclamada (Verified owner, insignia detectada).
  La ficha de AllMCPs no permite editar el repositorio; la insignia se mantiene en ax-deploy y en rgpd-asset-check.
- 2026-12-14 · **Paso 9, Glama:** ficha aprobada y reclamada, categoría «Legal & Compliance». Dockerfile generado por
  Glama con Build steps `["npm install -g rgpd-asset-check@0.3.0"]` y CMD arguments `["rgpd-asset-check"]`; build OK,
  release 0.3.0 publicada, Discovery score 83 %. **Auto-Release activo: al publicar una versión nueva hay que cambiar
  el `@0.3.0` de Build steps.**
- 2026-12-14 · **Paso 9, HOL Plugins:** PR https://github.com/hashgraph-online/awesome-ai-plugins/pull/1879, escaneo 84
  (mínimo 75). Faltan `SECURITY.md` y `.github/dependabot.yml` (-3 cada uno).
- 2026-12-14 · **Paso 9, GitHub MCP Registry:** petición enviada en
  https://github.com/github/github-mcp-server/discussions/1257.
- 2026-12-14 · **Paso 9, mcp.so:** descartado, solo ofrece alta de pago (69 USD).
- 2026-12-14 · **Mejoras anotadas para la v0.4 (sin programar):**
  - `build` genera `SECURITY.md` y `.github/dependabot.yml`.
  - El kit de Glama incluye los valores del Dockerfile (Build steps y CMD arguments).
  - Explicar el 409 de AllMCPs en lenguaje claro (detalle en la mejora anotada el 2026-12-11).
- 2026-12-14 · **Paso 10 hecho (opción A):** retirados `examples/rgpd-asset-check` y sus 4 archivos de tests
  (`tests/rgpd-*.test.ts`). La demo vive en https://github.com/cognesian/rgpd-asset-check, que ya tenía iguales los
  tests de análisis, descarga y Tag Manager. README, SPEC y la lista de lanzamiento apuntan allí; las entradas
  anteriores de este documento conservan la ruta antigua porque son historial.
- 2026-12-14 · **`build` se sigue probando de punta a punta** con un proyecto mínimo, `tests/fixtures/minimal`, sin textos
  de la demo (`tests/build-e2e.test.ts`). Cubre lo que solo miraba `rgpd-build.test.ts`: herramientas repartidas en varios
  archivos, `benefitId` en `server.js`, descripción en `server.json` y `package.json`, aviso de pagos de prueba, precio y
  «llamar sin licencia es gratis» en README, `llms.txt` y `SKILL.md`, y el índice con una herramienta de pago que declara
  `problems`.

## Versión 0.4 · Trae tu propio cobro

- 2026-12-16 · **No se programan porteros para Stripe ni MercadoPago. La v0.4 es «Trae tu propio cobro»** · decisión de
  Armando. AX-Deploy guarda «la caja» (herramientas gratis y de pago, `PAYMENT_REQUIRED` con precio y enlace, y una
  consulta de licencia). El cobro es del constructor, que da su enlace de pago y una dirección de validación. Polar se
  queda como adaptador listo, de ejemplo. **Motivo:** las pasarelas cambian sin parar, y un portero sería código nuestro
  en cuentas ajenas, imposible de actualizar. Sustituye a la decisión del 2026-12-11 de llevar Stripe y MercadoPago a la
  v0.4 con un servidor, y a la opción C (portero nuestro en la cuenta del constructor). Alcance y plan: `docs/SPEC.md`
  §14 y §15.
- 2026-12-16 · `docs/portero.md` pasa a ser la base de una guía para constructores, no código nuestro · decisión de
  Armando.
- 2026-12-16 · **Detectado al preparar el §14.1 (solo lectura, sin probar):** los servicios de licencias no comparten
  formato. Dodo recibe `license_key` y responde solo `{ "valid": true | false }`, sin producto ni vendedor; LicenseSeat
  lleva el producto en la URL y pide una clave pública `pk_` en la cabecera. El contrato genérico tendrá que resolverlo
  (paso 4.1) · https://docs.dodopayments.com/api-reference/licenses/validate-license ·
  https://licenseseat.com/docs/api-reference/

### Paso 4.1 · Contrato del adaptador genérico (§14.1), solo diseño

- 2026-12-16 · **Respuestas a las preguntas abiertas del §14.1** · decisión de Armando:
  - Un solo formato, el de AX-Deploy. Quien use otro servicio pone en medio su propia traducción; la configuración no
    describe formatos de terceros.
  - La respuesta dice para qué producto vale la licencia; si no es el del paquete, es `invalid` (como `benefitId`).
  - La v0.4 sigue solo con pago único; el contrato incluye un «válida hasta» opcional para las suscripciones futuras.
- 2026-12-16 · **Varias formas de pago** · decisión de Armando. El constructor puede declarar varios enlaces de pago, cada
  uno con su etiqueta, y una sola dirección de validación que conoce todas sus licencias. `PAYMENT_REQUIRED` las muestra
  todas. Mezclar Polar con otro cobro en el mismo producto queda fuera de la v0.4.
- 2026-12-16 · **Por qué compensa pagar: campo opcional `value` en `defineTool()`** · decisión de Armando. Una o dos frases
  del constructor, con límite corto, dentro de `PAYMENT_REQUIRED`, junto al precio y marcadas como declaración suya. No va
  en las descripciones, que cuestan tokens al empezar. La guía pedirá que sea verificable.
- 2026-12-16 · **Margen de gracia de 24 horas** · decisión de Armando. Si una licencia ya fue confirmada como válida y
  después la dirección no contesta (`unavailable`), la herramienta sigue funcionando hasta 24 horas desde la última
  confirmación. Solo en memoria, solo para `unavailable` y nunca si la dirección contesta `valid: false`. Vale también para
  Polar, así que `polar.ts` cambiará en el paso 4.2. Precisiones del diseño: un `invalid` borra la confirmación anterior, y
  la gracia no pasa de la fecha de caducidad de la licencia.
- 2026-12-16 · **Contrato de `docs/contrato-cobro.md` aprobado por Armando**, incluidas las propuestas del diseño: la petición no dice el producto (así una traducción no puede repetirlo sin comprobarlo); el precio va
  en cada forma de pago; máximo 5 formas de pago; etiquetas de hasta 60 caracteres y `value` de hasta 200; respuesta sin texto libre; `sandbox` opcional; no se siguen
  redirecciones; un «vale» no se recuerda más allá de su fecha de caducidad.
- 2026-12-16 · **Consultado para el diseño:**
  - Dodo: la validación pública solo devuelve `valid`. Las consultas que dan `product_id` exigen clave y están marcadas
    como obsoletas · https://docs.dodopayments.com/api-reference/licenses/validate-license ·
    https://docs.dodopayments.com/api-reference/licenses/get-license-key.md ·
    https://docs.dodopayments.com/api-reference/licenses/list-license-keys.md
  - LicenseSeat: el producto va en la URL y la clave pública en la cabecera. No se pudo leer el esquema completo de la
    respuesta · https://licenseseat.com/docs/api-reference/
  - Polar: prohíbe prácticas engañosas y exige información exacta del producto. No encontramos una regla específica sobre
    promesas de ahorro. El tramo final de los términos no se leyó entero ·
    https://polar.sh/docs/merchant-of-record/acceptable-use · https://polar.sh/legal/master-services-terms
  - RFC 3339, §5.6: la fecha con hora exige zona horaria · https://www.rfc-editor.org/rfc/rfc3339
  - `fetch` con `redirect: "error"` · https://developer.mozilla.org/en-US/docs/Web/API/RequestInit · comprobado en Node
    24.13.1: por defecto, una redirección 307 o 308 reenvía la licencia a la dirección nueva; con `"error"`, no.

### Paso 4.2a · El corazón del cobro propio (contrato `docs/contrato-cobro.md`)

- 2026-12-17 · **Alcance** · decisión de Armando: configuración `custom`, campo `value`, adaptador, caché, margen de gracia y
  `PAYMENT_REQUIRED`. La pregunta de `init`, los textos generados y el comando `test` van en el 4.2b.
- 2026-12-17 · **Consultado:**
  - Zod 4: `z.discriminatedUnion` y `z.url()`, que valida con `new URL()` · https://zod.dev/api. Comprobado con la versión
    instalada: `z.url()` deja pasar `https:example.com` y espacios dentro de la dirección, y `z.iso.datetime({ offset: true })`
    rechaza fechas sin segundos y días que no existen. Por eso las direcciones tienen su propia comprobación.
  - `redirect: "error"` · https://developer.mozilla.org/en-US/docs/Web/API/RequestInit
  - `AbortSignal.timeout()`: la página no aclara si corta también la lectura de la respuesta. Comprobado en un test: sí ·
    https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static
  - RFC 3339, §5.6: segundos y zona horaria obligatorios; admite `t` y `z` minúsculas ·
    https://www.rfc-editor.org/rfc/rfc3339. El segundo 60 (segundo intercalar) no se admite: cuenta como fecha que no se
    entiende.
- 2026-12-17 · **`src/billing/license-check.ts`, pieza común** de Polar y del cobro propio: caché y margen de gracia.
- 2026-12-17 · **La caché de Polar no se recorta por `expires_at`:** el SPEC §14.1 y el contrato §7 dicen que en Polar solo
  cambia la gracia. El recorte se aplica solo al cobro propio.
- 2026-12-17 · **El `ERROR` de Polar conserva su texto de hoy;** el texto nuevo del §7 es el del cobro propio.
- 2026-12-17 · **`sandbox` en el cobro propio** añade «Test mode: no real money is charged.» a las instrucciones. El contrato
  pide el aviso, pero no fija la frase.
- 2026-12-17 · **Freno provisional:** con `provider: "custom"`, `build` (y `test`, que lo usa) se detiene con un mensaje claro,
  porque los textos generados solo hablan de Polar. Es `polarOnly()` en `src/generate/describe.ts`, y se quita en el 4.2b.
  Por lo mismo, `offer` es opcional en `BillingAdapter`: el cobro propio aún no añade el aviso de precio a la descripción.
- 2026-12-17 · **El `https` en los tests** (contrato §10, punto 9): `tests/validation-server.ts` desvía
  `https://pagos.example.com` a un servidor local usando el hueco `fetch` que el adaptador de Polar ya tenía para tests. El
  producto no admite `http` en ningún caso.

### Paso 4.2b · El cobro propio, de punta a punta (contrato `docs/contrato-cobro.md`)

- 2026-12-17 · **Alcance** · decisión de Armando: la pregunta de `init`, los textos generados, `Offer` con varios precios,
  `test` y quitar el freno provisional `polarOnly()`. Las instrucciones de instalación por cliente van en el 4.2c.
- 2026-12-17 · **Consultado:**
  - `@clack/prompts`: opciones de `select` con `hint`, `initialValue` y `validate` ·
    https://bomb.sh/docs/clack/packages/prompts/
  - Vitest, `toMatchFileSnapshot`: compara con un archivo guardado; con `CI` activo no escribe archivos nuevos ·
    https://vitest.dev/guide/snapshot.html
  - Node, `--import` · https://nodejs.org/api/cli.html. La página no se leyó entera; comprobado en los tests que funciona
    dentro de `NODE_OPTIONS` y con una dirección `file:`.
- 2026-12-17 · **«Polar, idéntico a hoy»:** `tests/polar-unchanged.test.ts` compara README, `SKILL.md`, `llms.txt`,
  `llms-full.txt`, la petición a GitHub MCP Registry, las descripciones y `PAYMENT_REQUIRED` con una foto sacada antes de
  tocar el código (`tests/fixtures/polar-unchanged/`). El 4.2c cambiará la instalación: habrá que hacer la foto otra vez,
  revisando el diff.
- 2026-12-17 · **`src/billing/responses.ts`:** una sola pieza hace la parte `unlock` de `PAYMENT_REQUIRED` para el servidor
  y para el ejemplo de `llms-full.txt`, que así copia la respuesta real.
- 2026-12-17 · **Varios precios:** `9 USD or 35 PEN`; con tres o más, `9 USD, 35 PEN or 8 EUR`. Si dos formas de pago
  cuestan lo mismo, el precio sale una vez.
- 2026-12-17 · **README y `llms.txt` listan cada forma de pago con etiqueta, precio y enlace,** igual que con Polar dan su
  enlace de compra. El contrato (§6) solo los excluye de las descripciones.
- 2026-12-17 · **`value` con Polar:** también sale en el ejemplo de `llms-full.txt`, como dice el §6. Sin `value`, nada cambia.
- 2026-12-17 · **`test --with-license` con el cobro propio** distingue «la licencia no vale» de «no se pudo comprobar» y dice
  qué revisar. Nunca enseña la licencia. Con Polar, sus mensajes no cambian.
- 2026-12-17 · **El `https` en la prueba de punta a punta:** `tests/fixtures/validation-fetch.mjs` se carga desde fuera en el
  `server.js` generado y desvía la dirección al servidor local. El producto sigue sin admitir `http`.

### Paso 4.2c · «Listo para agentes»: instalación por cliente, prompt y qué hacer en cada estado

- 2026-12-17 · **Alcance** · decisión de Armando, inspirado en la guía de conexión de Nubank para IAs: instalación por
  cliente, «Prompt para tu agente» y qué hacer en cada estado, con Polar y con cobro propio, y lo mismo en los README de
  AX-Deploy.
- 2026-12-17 · **Cómo se añade un servidor MCP local (npx, stdio) en cada cliente.** Leído en la documentación oficial.
  Ninguna de estas páginas lleva fecha visible:
  - **Claude Code:** `claude mcp add --transport stdio <nombre> -- npx -y <paquete>`, con `--env CLAVE=valor` antes de
    `--transport` · https://code.claude.com/docs/en/mcp.md. **Probado** hoy con la versión 2.1.334, en una configuración
    aparte y con `rgpd-asset-check`: conecta. Si el servidor ya está añadido, volver a añadirlo con la licencia **falla**
    («already exists in local config»): antes hay que quitarlo con `claude mcp remove <nombre>`.
  - **Claude Desktop:** bloque `mcpServers` (`command`, `args`, `env`) en `claude_desktop_config.json`: macOS
    `~/Library/Application Support/Claude/`, Windows `%APPDATA%\Claude\`, Linux `~/.config/Claude/`. Hay que cerrar la app
    del todo y volver a abrirla · https://modelcontextprotocol.io/docs/develop/connect-local-servers
  - **Codex:** `codex mcp add <nombre> --env CLAVE=valor -- npx -y <paquete>` (aquí `--env` va **después** del nombre).
    Se guarda en `~/.codex/config.toml`, que comparten Codex CLI, la extensión para editores y **la app de escritorio de
    ChatGPT** · https://developers.openai.com/codex/mcp, que redirige a https://learn.chatgpt.com/docs/extend/mcp
  - **Cursor:** bloque `mcpServers` en `~/.cursor/mcp.json` (todos los proyectos) o `.cursor/mcp.json`. La tabla de campos
    marca `type: "stdio"` como obligatorio, aunque sus propios ejemplos no lo llevan: se pone. `cursor.com/docs` redirige
    ahora a la documentación de Grok Build, que mantiene esos archivos ·
    https://docs.grok.com/build/agents-window/mcp
  - **VS Code (GitHub Copilot):** bloque `mcpServers` con `type` y `tools: ["*"]` en `~/.copilot/mcp-config.json` (todos)
    o `.mcp.json` en la raíz del proyecto. `.vscode/mcp.json` (clave `servers`) y `code --add-mcp` son del modo antiguo,
    que desaparece en febrero de 2027: no se generan ·
    https://code.visualstudio.com/docs/agents/reference/mcp-configuration
  - **Windsurf se llama Devin Desktop** desde el 2026-06-02 · https://docs.devin.ai/desktop/devin-desktop-faq. Bloque
    `mcpServers` en `~/.config/devin/mcp_config.json` (Windows: `%APPDATA%\devin\mcp_config.json`) ·
    https://docs.devin.ai/desktop/devin-local/customizations · https://docs.devin.ai/cli/extensibility/mcp/configuration.
    Sin verificar: las versiones de Windsurf anteriores al cambio de nombre.
  - **ChatGPT en la web:** solo servidores remotos («ChatGPT connects to remote MCP servers») ·
    https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt. Su túnel (Secure MCP Tunnel) es
    otra conexión remota, para empresas: no lo recomendamos a compradores.
  - **App de Gemini:** su ayuda solo describe añadir servidores por dirección (URL); no menciona los locales ·
    https://support.google.com/gemini/answer/17209137
  - **Gemini CLI** (producto distinto) sí admite locales: bloque `mcpServers` en `~/.gemini/settings.json`. Se genera el
    bloque y no `gemini mcp add`, porque la página no tiene ningún ejemplo con `npx -y`. Avisa de que, para las cuentas
    gratuitas y de Google One, lo sustituyó Antigravity CLI el 2026-06-18; este último está sin verificar ·
    https://geminicli.com/docs/tools/mcp-server/
- 2026-12-17 · **Solo Claude Code se marca como probado,** y el texto dice con qué: un paquete real hecho con AX-Deploy. El
  resto dice «según su documentación oficial», con enlace y fecha, y «sin probar».
- 2026-12-17 · **`src/generate/install.ts`:** una sola lista de clientes para todos los textos. Para
  marcar otro cliente como probado basta cambiar ahí su línea.
- 2026-12-17 · **El prompt va en README y `llms-full.txt`, no en `SKILL.md`:** lo pega una persona, y `SKILL.md` lo lee el
  agente. Sus protecciones de instalación, licencia y compra sí están en `SKILL.md`, en «What to do in each state».
- 2026-12-17 · **`SKILL.md` por debajo de 4.500 caracteres** · decisión de Armando: el agente lo lee en cada uso, y esos
  tokens los paga el usuario. La instalación queda en una frase que nombra los clientes y remite al README del paquete
  (`npm view <paquete> readme`) y a `llms-full.txt`, sin comandos ni bloques. Los estados van enteros. «Paid tools» ya no
  repite lo que dicen los estados. Un test vigila el límite con un paquete de dos herramientas; con más herramientas o
  textos más largos, crece.
- 2026-12-17 · **Comprobar el paquete antes de instalar:** `npm view <paquete> name mcpName repository.url`. Comprobado con
  `rgpd-asset-check`: npm devuelve los tres datos, y `npm view <paquete> readme` da las instrucciones.
- 2026-12-17 · **Los estados se reconocen por lo que devuelve el servidor, no por suposiciones.** «Sin licencia» y «licencia
  que no vale» comparten `PAYMENT_REQUIRED`; las distingue la primera frase de `instructions_for_agent`. Las dos frases que
  busca el agente son constantes de `src/billing/responses.ts`, las mismas que usa el servidor. Los textos del servidor no
  cambian.
- 2026-12-17 · **Fotos de Polar repetidas a propósito** · con el «sí» de Armando, tras revisar las diferencias. Cambian
  README, `SKILL.md` y `llms-full.txt`; siguen igual `llms.txt`, la petición a GitHub MCP Registry, las descripciones y
  `PAYMENT_REQUIRED`.
- 2026-12-17 · **`ax-deploy` no es un servidor MCP,** sino un programa de terminal: no se «añade» a un cliente. En sus README,
  la tabla por cliente dice quién puede ejecutarlo. Que el agente ejecuta comandos, según:
  https://learn.chatgpt.com/docs/codex/cli · https://docs.grok.com/build/agents-window/agent/tools/terminal ·
  https://code.visualstudio.com/docs/agents/run/tools · https://docs.devin.ai/desktop/devin-local/overview ·
  https://code.claude.com/docs/en/desktop (pestaña Code de Claude Desktop).
- 2026-12-17 · **`npx ax-deploy test` ejecuta de verdad las herramientas gratis** con una entrada de ejemplo. El prompt pide
  al agente que avise antes si alguna envía, borra o cambia algo.

### Paso 4.3 · Guía «Trae tu propio cobro» (SPEC §14.3)

- 2026-12-17 · **`docs/cobro-propio.md` y `docs/own-billing.md`,** con el mismo contenido. Solo documentación: recetas y un
  ejemplo marcado «no mantenido». Enlazadas desde los README y desde `init`, que enseña la dirección en GitHub al elegir «Mi
  propio cobro» (`docs/` no viaja en el paquete npm).
- 2026-12-17 · **El ejemplo se ha ejecutado** en Node, con SQLite en lugar de D1 y contra nuestro `CustomAdapter`: licencia
  buena, con fecha, anulada, caducada, de otro producto, inexistente, base de datos caída y compra repetida. **No se ha probado
  en Cloudflare** ni con cuentas reales de ninguna pasarela.
- 2026-12-17 · **Fuentes:** van enlazadas en la propia guía, junto a cada dato. Leídas hoy; los 60 enlaces responden.
- 2026-12-17 · **Cambios y datos nuevos respecto a `docs/portero.md`** (que se conserva como se escribió):
  - **MercadoPago, Orders:** la `checkout_url` caduca (24 horas; 1 hora en pruebas), así que no sirve como enlace fijo: hace falta
    una página propia que cree la orden. La referencia exige `payer.email`; la guía de MercadoPago lo da como condicional ·
    https://www.mercadopago.com.ar/developers/es/reference/online-payments/checkout-pro/create-order/post ·
    https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/create-order
  - **MercadoPago, «recomienda priorizar Orders»:** hoy no lo hemos encontrado para Checkout Pro. Su índice para agentes da Orders
    por defecto solo en Argentina, Brasil y México, y para otros productos ·
    https://www.mercadopago.com.ar/developers/es/docs/llms.txt
  - **Dodo:** el aviso nuevo es `entitlement_grant.*`, y sustituye a `license_key.created` en integraciones nuevas. No trae el
    producto, sino `entitlement_id`; la licencia automática llega ya en `created`, sin `delivered` ·
    https://docs.dodopayments.com/developer-resources/webhooks/intents/entitlement-grant
  - **LicenseSeat:** una licencia caducada o anulada contesta 200 con `valid: false`; una desconocida, 404. Su plan gratuito no
    envía emails · https://licenseseat.com/docs/llms.txt
  - **Polar:** paga en España y en casi toda la Latinoamérica de la guía, pero **Brasil no está en su lista** ·
    https://polar.sh/docs/merchant-of-record/supported-countries
  - **Stripe:** a los usuarios nuevos les llama «claves secretas» a las restringidas ·
    https://docs.stripe.com/keys/restricted-api-keys. En Managed Payments, el comprador ve «Link» como vendedor ·
    https://docs.stripe.com/payments/managed-payments/how-it-works
  - **Cloudflare:** recomienda la herramienta `cf` para proyectos nuevos; `wrangler` sigue documentado. Sus condiciones prohíben
    recoger datos de tarjeta en servicios gratuitos · https://developers.cloudflare.com/d1/get-started/ ·
    https://www.cloudflare.com/terms/
  - **Supabase:** las claves `anon` y `service_role` se retiran a principios de 2027; la nueva es `sb_secret_…` ·
    https://supabase.com/docs/guides/api/api-keys
  - **Next.js:** `middleware` se llama ahora `proxy` · https://nextjs.org/docs/app/guides/backend-for-frontend
- 2026-12-17 · **Sin aclarar en la documentación,** y así lo dice la guía: si devoluciones y contracargos de MercadoPago llegan
  con el evento `Order`; si LicenseSeat exige `fingerprint` y qué contesta con una licencia de otro producto.

### Paso 4.4 · Calidad (SPEC §14.4), parte A: lo que recibe el constructor

- 2026-12-17 · **`SECURITY.md` y `.github/dependabot.yml`:** `build` los deja en `ax-dist/altas/repositorio/`, que imita la
  raíz del repositorio, con los pasos en `ax-dist/altas/repositorio.md`. Sigue sin escribir fuera de `ax-dist/`, y la carpeta
  no entra en el paquete npm. `doctor` avisa (⚠, sin bloquear) en HOL Plugins si faltan; mira la copia local, no GitHub.
- 2026-12-17 · **Consultado:**
  - `SECURITY.md`: GitHub lo acepta en `.github/`, la raíz o `docs/` ·
    https://docs.github.com/en/code-security/getting-started/adding-a-security-policy-to-your-repository ·
    https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file
  - Avisos privados: el botón «Report a vulnerability» está en la página «Advisories» y solo sale si el dueño lo activa en
    Settings → Advanced Security ·
    https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository
  - `dependabot.yml`: obligatorios `version: 2`, `updates`, `package-ecosystem`, `directory` y `schedule.interval`. Cada bloque
    necesita su manifiesto en el repositorio. Para al llegar a 5 pull requests abiertos ·
    https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference. Tiene que estar
    en la rama principal ·
    https://docs.github.com/en/code-security/concepts/supply-chain-security/about-the-dependabot-yml-file. El generado
    cumple https://www.schemastore.org/dependabot-2.0.json (no oficial).
  - HOL: `SECURITY.md` solo cuenta en la raíz. `dependabot.yml` o `.yaml` cuenta si existe y, cuando hay workflows, si vigila
    `github-actions`. 3 puntos cada uno · `checks/security.py` y `checks/operational_security.py` de
    https://github.com/hashgraph-online/hol-guard (rama `main`)
- 2026-12-17 · **`dependabot.yml` solo vigila lo que hay:** librerías si hay `package.json` (`bun` si hay `bun.lock`) y
  workflows si hay alguno.
- 2026-12-17 · **`SECURITY.md` no lleva ningún email:** manda a los avisos privados de GitHub. Sin `repository` en
  `ax.config.json` no se genera. Dice que solo se arregla la última versión: la guía pide al constructor que lo revise.
- 2026-12-17 · **Kit de Glama:** «Build steps» y «CMD arguments» salen del alta real de `rgpd-asset-check` (2026-12-14); no los
  hemos encontrado en la FAQ de Glama. En un paquete con ámbito (`@acme/x`), CMD es el comando que instala (`x`), no el
  nombre del paquete.
- 2026-12-17 · **409 de AllMCPs:** sigue sin documentar. Tras un 409 se busca la ficha con GET públicos, sin el email:
  `/search` (solo enseña las aprobadas), `/servers/<id>` (si no está aprobada, 404 con el estado entre paréntesis) y
  `/mcp/<id>/markdown` (repositorio y «Verified owner») · https://allmcps.com/api/v1/openapi.json. El identificador de una
  ficha pendiente se deduce del nombre y solo se acepta si la ficha se llama igual: puede no encontrarse, y entonces se dice.
- 2026-12-17 · **Comprobado con `rgpd-asset-check`**, sin enviar nada (el POST se contestó en local): encuentra la ficha, con
  dueño verificado, apuntando a `cognesian/ax-deploy` y todavía `pending`.
- 2026-12-17 · **Pausa de 60 segundos en el margen de gracia** · propuesta con sus riesgos y aprobada por Armando. Cambia el
  §7 del contrato, que decía «se sigue preguntando en cada llamada». Vale para Polar y para el cobro propio. Las 24 horas se
  comprueban también durante la pausa; fuera de la gracia no hay pausa, para no frenar a quien acaba de comprar. Coste: una
  licencia anulada durante una caída puede tardar hasta 60 segundos más en dejar de valer.

### Paso 4.4 · Calidad (SPEC §14.4), parte B: el repositorio de AX-Deploy

- 2026-12-17 · **`tests/readme-version.test.ts`:** la versión de `README.md` y `README.es.md` tiene que ser la de
  `package.json`. Al subir la versión hay que cambiar los tres archivos.
- 2026-12-17 · **`.github/workflows/ci.yml`:** tipos y tests en cada push y pull request, con Node 22 (el mínimo que pedimos) y
  24. Solo permiso de lectura del código, sin secretos y sin guardar la credencial de descarga. No publica nada.
- 2026-12-17 · **Acciones fijadas a su commit,** como recomienda GitHub (una etiqueta se puede mover):
  `actions/checkout` v7.0.1 y `actions/setup-node` v7.2.0, las últimas hoy ·
  https://docs.github.com/en/actions/reference/security/secure-use ·
  https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs · https://github.com/actions/checkout/releases ·
  https://github.com/actions/setup-node/releases
- 2026-12-17 · **Badge de shields.io,** como los demás, sobre la rama `main`. Al fijar el color de la fila, un fallo no sale en
  rojo: cambia el texto, de «passing» a «failing» ·
  https://shields.io/badges/git-hub-actions-workflow-status
- 2026-12-17 · **Logo de `--help`:** el dibujo de `docs/banner.svg` en 4 líneas de 53 columnas, solo en la ayuda general y en
  una terminal. No sale si la salida va a un archivo, a otro programa o a un agente, ni en ventanas estrechas o con `TERM=dumb`
  · commander, `addHelpText('before', …)`: https://github.com/tj/commander.js#custom-help
- 2026-12-17 · **`SECURITY.md` y `.github/dependabot.yml` también en este repositorio** (Armando), hechos con el mismo generador
  que usan los constructores (`src/generate/repo-kit.ts`). Dependabot vigila npm y las acciones de GitHub, así que también
  avisará de las versiones fijadas en `ci.yml`.

### Paso 4.5 · Cambios de versión de la API de Polar (SPEC §14.5)

**Decisión de Armando, 2026-12-17: la opción 3 (no fijar versión y vigilar automáticamente) y el arreglo del adaptador, los
dos en la 0.4.0.** Debajo, la investigación y las opciones tal como se le presentaron; al final, cómo se ha hecho.

**Lo que dice Polar, leído el 2026-12-17**

- **Cómo funciona:** hay tres versiones a la vez. *Next* (en preparación, puede cambiar), *Current* (la vigente, congelada) y
  *Deprecated* (la anterior, congelada). Cada trimestre avanzan un puesto y la *Deprecated* se retira ·
  https://polar.sh/docs/api-reference/versioning
- **Cuánto dura:** unos 9 meses, pero 3 son como *Next*. Ya estable, dura **unos 6 meses**. Si fijásemos hoy la vigente
  (2026-10), se retiraría **en abril de 2027**; la 2027-01, en julio de 2027.
- **Qué pasa al retirarla:** Polar contesta **404** a quien la pida. Comprobado pidiendo la 2026-01, ya retirada, con una
  licencia inventada.
- **Si no se indica versión,** Polar usa la vigente. Es lo que hacemos. Polar recomienda fijarla «en toda integración en
  producción»; su plan para actualizar supone que puedes cambiar tu programa a tiempo, y un paquete ya instalado en otro
  ordenador no lo controlamos.
- **Próximo cambio:** la 2027-01 pasa a ser la vigente el **11 de enero de 2027** · https://polar.sh/docs/changelog/api.
  La página de versiones dice «la primera semana»: manda la fecha concreta.

**Qué cambia en enero en lo que usamos: nada que nos rompa**

Comparadas las tres especificaciones (2026-04, 2026-10 y 2027-01), en el endpoint de validación ·
https://polar.sh/docs/api-reference/customer-portal/license-keys/validate ·
https://polar.sh/docs/openapi/2026-10.openapi.json · https://polar.sh/docs/openapi/2027-01.openapi.json

- **Igual:** la dirección, que no pide clave, los datos que enviamos (`key`, `organization_id`, `benefit_id`), los cuatro que
  leemos (`status`, `organization_id`, `benefit_id`, `expires_at`) y el 404 de «esta licencia no vale».
- **Nuevo, y lo ignoramos:** la respuesta dice de qué pedido o suscripción sale la licencia, y se puede preguntar por
  identificadores propios.
- **Más estricto:** ya no admite campos vacíos (`null`) al preguntar. No enviamos ninguno.
- **Sin probar:** una licencia buena con la 2027-01 (hace falta una de prueba). Con una inventada contesta igual que hoy.

**Un fallo nuestro que ha salido al mirarlo**

Nuestro adaptador entiende **cualquier 404 o 422 de Polar como «la licencia no vale»** (`src/billing/polar.ts`). Pero Polar
tiene dos 404 distintos (comprobado en el entorno de pruebas y en producción):

| Motivo del 404 | Qué contesta Polar |
|---|---|
| La licencia no vale | `{"error":"ResourceNotFound","detail":"Not found"}` |
| La versión pedida no existe o se retiró | `{"detail":"Not Found"}` |

Con el segundo pediríamos **pagar otra vez a quien ya pagó**, y perdería el margen de gracia. Hoy no puede pasar por la
versión, porque no pedimos ninguna; pasaría si fijásemos una, o si Polar moviera la dirección y contestase un 404 así. El 422
es parecido: con cuatro licencias raras (vacía, muy corta, de 512 letras y con emojis) Polar contestó 404; el 422 salió al
faltar un dato en la pregunta. Significa «no entiendo la pregunta», no «la licencia no vale».

**Opción 1 · No fijar versión y vigilar a mano**

- *Cómo:* seguimos igual. Cada trimestre, antes del cambio, alguien lee las novedades de Polar.
- *A favor:* nada que programar. Los paquetes instalados no caducan.
- *En contra:* depende de acordarse.
- *Riesgo para quien ya lo tiene instalado:* **bajo, pero de golpe.** Si Polar cambia algo de lo que usamos, falla en todos los
  paquetes el mismo día, y quizá nos enteremos por un comprador.

**Opción 2 · Fijar la versión**

- *Cómo:* cada paquete pide siempre la misma versión (cabecera `Polar-Version`).
- *A favor:* es lo que recomienda Polar. Mientras dure, sus cambios no nos afectan.
- *En contra:* cada paquete nace con fecha de caducidad, de 6 meses como mucho. Cada trimestre habría que sacar versión de
  AX-Deploy, todos los constructores republicar y todos sus compradores actualizar.
- *Riesgo para quien ya lo tiene instalado:* **alto y seguro.** Al retirarse la versión, la herramienta deja de funcionar para
  quien pagó y no actualizó. Con el código de hoy, además, le pediría pagar otra vez.
- *Variante:* si la versión fijada ya no existe, preguntar sin versión. Evita el corte, pero al retirarse queda igual que la
  opción 1, con más código.

**Opción 3 · No fijar versión y vigilar con una comprobación automática**

- *Cómo:* una tarea en GitHub Actions, **una vez por semana**, descarga las especificaciones públicas de Polar (la vigente y la
  siguiente) y compara solo lo que usamos con una copia guardada. También pregunta en el entorno de pruebas por una licencia
  inventada. Si algo cambia, falla y GitHub avisa por correo. Semanal y no trimestral, porque *Next* cambia durante el
  trimestre: así el aviso llega hasta 3 meses antes.
- *A favor:* no depende de la memoria, no necesita claves, ni servidor, ni un LLM. Los paquetes instalados no caducan.
- *En contra:* es una pieza más que mantener. Solo avisa: decidir y arreglar sigue siendo cosa nuestra. GitHub la apaga tras 60
  días sin actividad en el repositorio ·
  https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule. No prueba una
  licencia buena, porque habría que guardar una.
- *Riesgo para quien ya lo tiene instalado:* **bajo, y con aviso.** Un cambio que nos rompa seguiría llegando a todos los
  paquetes a la vez, pero habría semanas para publicar el arreglo. Quien no actualice se quedaría sin la herramienta.

**Recomendación: la opción 3, más un arreglo pequeño en el adaptador**

1. **No fijar versión.** Cambia una caducidad segura por una rotura improbable y anunciada.
2. **Vigilancia semanal,** en una tarea aparte de los tests, para que un cambio de Polar no ponga en rojo nuestro badge.
3. **Arreglar el adaptador:** «no vale» solo si Polar contesta el 404 de licencias (`ResourceNotFound`). Cualquier otro 404 o
   un 422 pasa a ser «no se pudo comprobar»: hay margen de gracia y nunca se pide pagar otra vez. Es la misma idea que ya
   aprobó Armando para el cobro propio. Cambia lo que dice el SPEC §14.1 («en Polar, un 404 sí significa no vale»). Conviene con
   cualquiera de las tres opciones y solo protege a los paquetes construidos desde entonces, así que debería entrar en la 0.4.0.

**¿Encaja con el Radar? Sí, como su primera pieza, sin construir el Radar ahora**

- Es la misma idea: mirar una fuente, comparar con lo último que vimos, avisar, y que decida una persona.
- El Radar («Ecosystem Radar», SPEC §2) sigue fuera de la v0.4. Esto vigilaría **solo Polar**, sin preparar nada para otros.
- Polar es el caso fácil, porque publica sus cambios en un formato que una máquina compara sin dudas. Glama, HOL, AllMCPs o la
  documentación de cada cliente son sobre todo páginas de texto: darían falsas alarmas y necesitan su propio diseño.
- Cuando llegue el Radar, esta comprobación pasaría a ser una de sus fuentes.

**Cómo se ha hecho el arreglo del adaptador** (`src/billing/polar.ts`)

- «No vale» con el 404 cuyo cuerpo dice `"error": "ResourceNotFound"`. Cualquier otro 404 (versión retirada, vacío, una página
  web), un 422, un 405 o un 500 es «no se pudo comprobar».
- Un 200 bien formado que dice que la licencia está revocada, desactivada, caducada o es de otra organización o beneficio sigue
  siendo «no vale»: es una respuesta que se entiende. Un estado que no conocemos o una fecha que no se lee pasan a ser «no se
  pudo comprobar»; antes eran «no vale». Estados conocidos: `granted`, `revoked` y `disabled` (`LicenseKeyStatus` en
  https://polar.sh/docs/openapi/2027-01.openapi.json, leído el 2026-12-17).
- Los tests usan las respuestas reales copiadas ese día. Comprobado además contra el entorno de pruebas de Polar: licencia
  inventada → «no vale»; la misma pregunta con la versión retirada 2026-01 → «no se pudo comprobar».
- Las fotos de `tests/fixtures/polar-unchanged/` no cambian: enseñan la respuesta sin licencia, que ni pregunta a Polar.

**Cómo se ha hecho la vigilancia** (`scripts/polar-watch.ts`, `.github/workflows/polar-watch.yml`)

- **Cuándo:** los lunes a las 7:17 UTC, y a mano desde Actions → Polar watch → Run workflow. Solo lectura, sin secretos y sin
  instalar librerías. Es un workflow aparte, así que no toca el badge de los tests.
- **Qué compara** (copia en `scripts/polar-watch.snapshot.json`): la dirección, si pide clave, los datos obligatorios, los 3 que
  enviamos, los 4 que leemos, el 404 de licencia, los códigos de respuesta y si Polar lo marca para retirar. No salta por
  textos, por campos que no usamos ni porque deje de admitir `null` en lo que enviamos. Un test comprueba que vigila lo mismo que
  usa el adaptador.
- **De dónde lo lee:** la vigente, de https://api.polar.sh/openapi.json. Esa dirección da siempre la vigente aunque se pida otra
  con `Polar-Version` (comprobado el 2026-12-17), así que la siguiente sale de
  `https://polar.sh/docs/openapi/<versión>.openapi.json`. Al cambiar de trimestre, la versión nueva se compara con la última
  guardada.
- **«Ha cambiado» y «no se ha podido mirar» van por separado.** Un corte se intenta hasta tres veces. Si aun así no se puede
  mirar, también falla: una vigilancia que calla cuando está ciega no sirve. Por eso puede saltar los primeros días de un
  trimestre, si Polar tarda en publicar la versión siguiente.
- **No cubre:** una licencia buena (habría que guardar una) ni cambios que Polar haga sin reflejarlos en su especificación, salvo
  en la respuesta a la licencia inventada.
- El script es TypeScript sin compilar: Node 24 lo ejecuta directamente · https://nodejs.org/api/typescript.html (2026-12-17). No
  va en el paquete de npm, que solo lleva `dist`.

**Dependabot en este repositorio** (Armando, 2026-12-17)

- Ignora los saltos de versión mayor de `@types/node` (nos quedamos en Node 22) y de `typescript` (el proyecto fija la 5). Las
  versiones menores y los parches siguen llegando. Opción `ignore` con `update-types` ·
  https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference (2026-12-17).
- Solo en este repositorio: el `dependabot.yml` que se genera para los constructores no cambia, porque ellos eligen sus versiones.

**SDK de MCP 2.5.0** (paso 4.6a; `@modelcontextprotocol/server` y `/client`, juntos porque comparten `core`)

- Leído el 2026-12-17: https://github.com/modelcontextprotocol/typescript-sdk/releases/tag/v2.5.0 (publicada el 2026-12-08) ·
  https://raw.githubusercontent.com/modelcontextprotocol/typescript-sdk/main/packages/server/CHANGELOG.md ·
  https://raw.githubusercontent.com/modelcontextprotocol/typescript-sdk/main/packages/client/CHANGELOG.md
- **Protocolo, stdio y `legacy: 'serve'`:** las notas no anuncian cambios. Comparado el código de los paquetes 2.4.0 y 2.5.0:
  mismas versiones del protocolo (de 2024-10-07 a 2025-11-25, y 2026-07-28), y en stdio solo se añade una espera a las
  extensiones, que no usamos.
- **Dependencia nueva, `@opentelemetry/api`** (Apache-2.0): entra en el `server.js` generado (unos 20 KB más, un 2 %) y en
  `THIRD_PARTY_NOTICES.txt`. Viene apagada y solo se activa con `openTelemetry: true`, que no pasamos.
- **`structuredContent` sin `content`:** el SDK añade ahora el texto. No nos afecta: `asResult` siempre envía los dos.
- **Tipos:** la comprobación de resultados con `ToolCallback` es opcional. No ha hecho falta cambiar código.
- Tampoco nos afectan `x-mcp-header` (es de HTTP), el validador Ajv más estricto con `$id` y `$ref` raros, `logger` ni
  las extensiones (experimentales).
- **Comprobado:** el paquete de `tests/fixtures/demo` generado con cada versión, empaquetado, instalado aparte y arrancado por
  stdio, da las mismas respuestas a `initialize`, `tools/list` y `tools/call` con cada revisión de 2024-10-07 a 2025-11-25.

### Paso 4.6 · Lo aprendido al construir una dirección de validación real

- 2026-12-22 · **De dónde sale:** de construir una dirección con Cloudflare Workers + D1 y Stripe en modo de prueba, siguiendo la guía
  como un constructor (pasos 4.6b y 4.6c). Salieron 22 fallos; se aplican todos en la guía (español e inglés), el contrato y `test`.
- 2026-12-22 · **Decisiones de Armando:**
  - El mensaje de `test` ante un «no vale» lista cuatro causas: no existe o está mal copiada; anulada (devuelta o en disputa);
    caducada; de otro producto.
  - Cualquier disputa anula la licencia, también una consulta previa del banco (`warning_…`). Se reactiva a mano, y solo si se
    cierra a favor del vendedor. La guía da el comando.
  - `cf`: la guía solo dice que su aviso no es un error y que se puede seguir con `wrangler`.
  - Un constructor con servidor propio que habla con Polar debe fijar `Polar-Version` y la `api_version` de sus avisos. AX-Deploy
    sigue sin fijarla (paso 4.5): sus paquetes instalados no se actualizan solos.
  - La guía lleva un apartado «Qué está probado», con fecha.
- 2026-12-22 · **Consultado:**
  - Stripe: reintentos, orden y reenvío · https://docs.stripe.com/webhooks. *Snapshot* y *thin* ·
    https://docs.stripe.com/event-destinations. Tarjetas de disputa · https://docs.stripe.com/testing#disputes. Estados ·
    https://docs.stripe.com/api/disputes/object. Claves · https://docs.stripe.com/keys/restricted-api-keys. `payment_status` ·
    https://docs.stripe.com/api/checkout/sessions/object
  - Cloudflare: `wrangler login` · https://developers.cloudflare.com/workers/wrangler/commands/general/. `cf` y D1 ·
    https://developers.cloudflare.com/d1/get-started/. D1 en local ·
    https://developers.cloudflare.com/d1/best-practices/local-development/. `redact_query_string` ·
    https://developers.cloudflare.com/workers/wrangler/configuration/. Email · https://developers.cloudflare.com/email-service/
  - Resend, dominio propio · https://resend.com/docs/dashboard/domains/introduction
  - Polar: versiones · https://polar.sh/docs/api-reference/current/versioning. Avisos ·
    https://polar.sh/docs/integrate/webhooks/endpoints. No dice qué pasa con los avisos de una versión retirada.
- 2026-12-22 · **Comprobado en local** con wrangler: el código de ejemplo, las tablas, el ensayo del §9.4 y los comandos de
  reactivar. `redact_query_string` sin `"enabled": true` hace fallar a `wrangler`: la guía pone los dos.

### Paso 4.6d · Preparar la 0.4.0

- 2026-12-23 · **Versión 0.4.0** en `package.json`, `package-lock.json` y los dos README. La publica Armando desde
  su Terminal (abajo).
- 2026-12-23 · **Las notas de cada versión van en `CHANGELOG.md`,** en inglés como el README principal, y la release de GitHub lleva
  el mismo texto · plan aprobado por Armando. Empieza en la 0.4.0. No va en el paquete de npm.
- 2026-12-23 · **Los README dicen qué está probado del cobro propio:** solo la receta de Stripe con Cloudflare, en modo de prueba.
  `SKILL.md`, `llms.txt` y `llms-full.txt` no cambian: ya nombran el cobro que se use y no prometen nada de más.
- 2026-12-23 · **`AGENTS.md` al día** · decisión de Armando: la v0.4 está hecha y el portero no se programa dentro de AX-Deploy.
- 2026-12-23 · **`rgpd-asset-check` sigue funcionando con Polar** (SPEC §15, paso 4.6). En una copia temporal, con el paquete 0.4.0
  hecho con `npm pack`: sus tipos, sus 43 tests, `build` y `test` en verde. Contra el sandbox de Polar, una licencia inventada no
  desbloquea `full_report`. **Sin probar:** una licencia buena con la 0.4.0.
- 2026-12-23 · **Publicada la 0.4.0** (Armando, desde su Terminal): `ax-deploy@0.4.0` en npm, como `latest` (15:55 UTC), etiqueta
  `v0.4.0` y release https://github.com/cognesian/ax-deploy/releases/tag/v0.4.0. Comprobado: npm, la etiqueta y la release llevan al
  commit `c45bbc7`, y el paquete generado de nuevo desde ese commit tiene la misma huella que el de npm.
- 2026-12-23 · **Pendiente: una licencia buena de Polar con la 0.4.0** · decisión de Armando: se prueba al reconstruir
  `rgpd-asset-check` con esta versión, que es el que cobra con Polar.
- 2027-01-02 · **`publish` explica cómo terminar si el paquete queda en npm y el registro falla** · decisión de Armando: se corrigen
  los avisos y el código de salida (1); no se espera de forma automática.
  - **Por qué pasa:** npm analiza lo publicado antes de mostrarlo, unos 5 minutos y a veces 15 o más (página del 2026-07-28), y
    `mcp-publisher publish` reintenta 4 minutos como máximo ·
    https://blog.github.com/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/ ·
    https://github.com/modelcontextprotocol/registry/blob/v1.8.41/cmd/publisher/commands/publish.go
  - **Orden oficial para terminar:** `wait-for-npm`, iniciar sesión y publicar ·
    https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/cli/commands.md. `wait-for-npm` existe desde la 1.8.29
    (2026-12-13); en el código de la 1.8.28 no está.
  - **Organizaciones:** la clave se pasa en `MCP_GITHUB_TOKEN`, que ya consta en esa documentación. `doctor` deja de proponer
    `--token`: dejaría la clave en el historial de la terminal. **Límite conocido:** la línea para pegar la clave (`read -rs`) vale en
    macOS y Linux, no en Windows.
  - **`doctor` pregunta al registro por la versión exacta** cuando ya está en npm: `GET /v0.1/servers/{serverName}/versions/{version}`,
    404 si no está. Con `include_deleted=true`, para contar también las borradas. Leído y probado el 2027-01-02 ·
    https://registry.modelcontextprotocol.io/openapi.yaml
  - **npm 12** devuelve una lista en `npm view --json` solo si la versión existe; si no, sigue dando E404. Respuestas reales de npm 11 y
    12 en `tests/fixtures/npm-responses.2027-01-02.json` · https://github.com/npm/cli/blob/latest/CHANGELOG.md

## Radar

### Pieza R0 · Alcance y diseño (SPEC §16 y §17)

Todo lo consultado se leyó el 2027-01-02, salvo que se diga otra fecha, solo con lecturas públicas.

**Decisiones de Armando, 2027-01-02**

- **Avisa y decide él.** No arregla, no publica y no cambia nada. Sin IA, sin claves nuevas y gratis.
- **Avisos por incidencias de GitHub** en este repositorio. Descartados: seguir solo con el correo de fallo (no distingue lo urgente) y
  un repositorio privado (exige guardar una clave).
- **«Urgente» solo** si se rompe algo para quien ya tiene un paquete instalado, para quien lo instala con nuestras instrucciones o para
  publicar en npm o en el registro oficial. Directorios y guía de cobro propio, «pronto» como máximo.
- **Sin poder mirar:** avisa a las 3 semanas seguidas de la misma fuente, y a las 2 en Polar. Entre el primer fallo y el tercero pasan 14
  días: cubre una caída o una obra en la web.
- **Polar watch se retira** cuando los dos vigilantes hayan coincidido en al menos dos lunes de ejecución programada. Mientras tanto no se
  toca. Las tres fuentes de Polar avisan desde el primer día.
- **Un urgente abierto** pone la ejecución en rojo cada semana hasta que lo cierre.
- **Dos lunes en prueba,** sin avisar, para las fuentes de R3 a R7, mientras empieza la pieza siguiente.
- **Conversaciones bloqueadas** en las incidencias que crea el Radar.

**Cómo funciona GitHub**

- **Crear incidencias:** basta el permiso automático de Actions con `issues: write` ·
  https://docs.github.com/en/actions/tutorials/authenticate-with-github_token. Crearlas genera notificaciones, y si falta permiso GitHub
  descarta en silencio la etiqueta y la asignación: hay que mirar la respuesta. **No confirmado:** que ese
  permiso pueda poner la etiqueta y asignar en este repositorio; se prueba en R1 · https://docs.github.com/en/rest/issues/issues#create-an-issue
- **Correo:** GitHub avisa a quien tiene la incidencia asignada, si tiene activado el correo ·
  https://docs.github.com/en/subscriptions-and-notifications/concepts/about-notifications ·
  https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications. **No confirmado:** que llegue cuando la
  crea una tarea automática. Se prueba en R1.
- **Bloquear la conversación** está dentro de `issues: write` y admite permisos automáticos de apps ·
  https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps#repository-permissions-for-issues ·
  https://docs.github.com/en/rest/issues/issues#lock-an-issue. Después solo comenta quien puede moderar o escribir ·
  https://docs.github.com/en/communities/moderating-comments-and-conversations/locking-conversations. **No confirmado:** que funcione
  con el permiso automático en este repositorio (R1) y que el robot pueda seguir editando una incidencia bloqueada (R2).
- **Horarios:** se apagan tras 60 días sin actividad y pueden retrasarse ·
  https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule. Polar watch, programado a las
  7:17 UTC, arrancó el 2026-12-21 a las 16:56 y el 2026-12-28 a las 17:55: el diseño no depende de la hora. **No confirmado:** si una
  incidencia cuenta como actividad.
- **Vigilante externo descartado:** Healthchecks.io es gratis hasta 20 tareas, pero exige cuenta y una clave · https://healthchecks.io/pricing/

**Técnica**

- **Cero dependencias nuevas,** como Polar watch: Node 24 ejecuta TypeScript directamente.
- **Varios archivos:** Node exige importar con la extensión `.ts` y hoy `tsc`, el comprobador de tipos, lo rechaza (error TS5097) ·
  https://nodejs.org/api/typescript.html (2026-12-17). Probado en una carpeta temporal con
  nuestro TypeScript: `rewriteRelativeImportExtensions` lo resuelve sin tocar cómo se compila el paquete. Se cambia en R1.
- **Un 200 no basta:** el canal de novedades de npm de GitHub (`https://github.blog/changelog/label/npm/feed/`) contesta bien, pero ya lleva
  al canal general y no filtra. Cada fuente comprueba que sigue conteniendo lo que se busca.
- **Los canales de novedades `.atom` de github.com no se usan:** los prohíbe su `robots.txt`, el archivo donde una web dice qué no deben
  leer los robots · https://github.com/robots.txt
- **AllMCPs:** su `robots.txt` pide a los robots no entrar en `/api/`, pero su documentación ofrece esa API al público. Armando acepta
  mirar dos direcciones una vez por semana; si no convence, pasa a revisión a mano · https://allmcps.com/robots.txt · https://allmcps.com/docs/api

**Fechas que afectan a AX-Deploy**

- **2027-01-11:** Polar estrena la 2027-01 como vigente · https://polar.sh/docs/changelog/api. Comparada con nuestra copia: sin diferencias.
- **2027-02-28** (objetivo, no definitivo): npm deja de admitir la publicación directa con tokens que se saltan el segundo paso. Publicar a
  mano con 2FA sigue igual · https://blog.github.com/changelog/2026-12-14-npm-ending-bypass-2fa-direct-publishing-feb-28-2027-whats-next-ga/
- **2027-03-30** (prevista): versión nueva del protocolo MCP · https://voting.modelcontextprotocol.io/p/releases/2027-03-30
- **2027-04-30:** fin de Node 22 · https://raw.githubusercontent.com/nodejs/Release/main/schedule.json
