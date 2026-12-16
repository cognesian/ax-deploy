# Destinos de publicación y pasarelas de cobro (investigación v0.3, paso 1)

Investigación del 2026-12-11, **solo lectura**: se leyeron las páginas y documentación oficiales de cada sitio (y la API
pública de GitHub para ver actividad de repositorios). No se creó ninguna cuenta, no se inició sesión y no se envió
ningún formulario. **Todas las fuentes se consultaron el 2026-12-11.** Donde algo no se pudo comprobar, se dice.

Contexto: hoy AX-Deploy publica en npm y en el Official MCP Registry (`mcp-publisher`). Nuestro servidor es un paquete
npm que corre en el ordenador del usuario (stdio, `npx`), no un servidor alojado en internet.

Nota: la SPEC (§2) todavía pone Glama, Docker MCP Catalog, mcp.so y Lemon Squeezy en la columna «después». Antes de
programar nada de la v0.3 hay que actualizar la SPEC con lo que Armando decida a partir de este documento.

## 1. Directorios de servidores MCP

Leyenda de «¿Automatizable desde AX-Deploy?»: **Sí** = AX-Deploy puede hacerlo entero sin guardar secretos (login de
la herramienta o variable de entorno). **Nada que hacer** = el sitio lo recoge solo. **Parcial** = AX-Deploy prepara
archivos o textos, pero una persona tiene que dar el último paso. **No** = no hay vía.

| Destino | Qué es | ¿Activo? | Método de publicación | Cuenta o credencial del constructor | Página de alta | ¿Automatizable desde AX-Deploy? | Prioridad | Fuente principal (2026-12-11) |
|---|---|---|---|---|---|---|---|---|
| **Official MCP Registry** | Registro oficial de metadatos (`server.json`) de servidores MCP; lo leen otros directorios | Sí (versión v1.8.25 del 2026-12-11; sigue «en preview») | CLI `mcp-publisher` | Cuenta de GitHub (login interactivo, token en variable de entorno u OIDC en GitHub Actions) o un dominio propio | https://modelcontextprotocol.io/registry/quickstart | **Sí** (ya lo hacemos) | **P0** · ya hecho; es la base del resto | https://modelcontextprotocol.io/registry/authentication |
| **MCPfinder** | Buscador e índice de servidores MCP para agentes | Sí (actualizado 2026-12-08) | Automático: indexa el Official MCP Registry y Glama | Ninguna | No hay alta | **Nada que hacer** | P0 · gratis por estar en el registro | https://mcpfinder.dev/mcp-server-directories/ |
| **PulseMCP** | Directorio grande (≈21.400 servidores) y boletín | Web sí; **altas en pausa** desde 2026-09-03, sin fecha de vuelta | Automático desde el Official MCP Registry (cuando reabran); el formulario está cerrado | Ninguna | https://www.pulsemcp.com/submit (cerrado) | **Nada que hacer** | P0 · gratis por estar en el registro | https://www.pulsemcp.com/submit |
| **Glama** | Directorio y registro MCP con escaneo de seguridad, pasarela e inspector | Sí («Updated 2026-12-11») | Formulario manual («Add MCP Server», con sesión iniciada) con la URL del repo de GitHub; archivo `glama.json` para reclamar la propiedad | Cuenta de Glama enlazada a GitHub | https://glama.ai/mcp/servers (botón «Add Server») | **Parcial**: generar `glama.json` y comprobar licencia y README; el alta es manual. Su API es solo de lectura | **P1** · MCPfinder también lee de Glama | https://glama.ai/mcp/faq |
| **AllMCPs** | Directorio y buscador de servidores MCP | Sí (docs de la API: «Updated Dec 1, 2026») | Formulario web, **API pública** `POST /api/v1/submit` sin autenticación, o herramienta MCP `submit_mcp_server` | Ninguna para enviar; solo un **email de contacto**. Reclamar la ficha: código por email o token | https://allmcps.com/submit | **Sí** para enviar (con confirmación del constructor, porque se manda su email) | **P1** | https://allmcps.com/docs/api |
| **MCP Marketplace** (mcp-marketplace.io) | Directorio con puntuación de seguridad; permite vender servidores | Sí (contador «as of December 11, 2026») | Dice que recoge el Official MCP Registry; también formulario web | Cuenta para reclamar o vender (no queda claro si hace falta para enviar) | https://mcp-marketplace.io/submit | **Parcial**: probablemente automático vía registro; reclamar es manual | P2 | https://mcp-marketplace.io · https://mcp-marketplace.io/docs |
| **HOL Plugins** (Hashgraph Online) | Registro de plugins, skills y servidores MCP con escaneo de seguridad | Sí (PR fusionados el 2026-12-11) | Pull request a `hashgraph-online/awesome-ai-plugins` (directo o vía su web con GitHub) | Cuenta de GitHub | https://hol.org/plugins/submit | **Parcial**: abrir el PR con el `gh` del constructor; la fusión depende de su CI, un escaneo con nota ≥ 75 y revisión humana | P2 | https://raw.githubusercontent.com/hashgraph-online/awesome-ai-plugins/main/CONTRIBUTING.md |
| **GitHub MCP Registry** | Directorio de GitHub con instalación en un clic (github.com/mcp) | Sí (1.140 servidores) | **Curado a mano**: hay que pedirlo (email a partnerships@github.com o la discusión #1257); luego las versiones nuevas se sincronizan solas desde el registro oficial | Cuenta de GitHub + estar en el Official MCP Registry | https://github.com/github/github-mcp-server/discussions/1257 | **Parcial**: AX-Deploy solo puede preparar el texto de la petición; enviarla es un mensaje del constructor | P2 | https://github.com/mcp |
| **mcp.so** | Directorio MCP grande (servidores, clientes, skills) | Sí (altas diarias) | Formulario manual con sesión iniciada; gratis con revisión o **69 USD** para publicar al momento | Cuenta de mcp.so | https://mcp.so/submit | **No** (como mucho, abrir el formulario con los datos listos) | P2 | https://mcp.so/submit |
| **MCP Market** (mcpmarket.com) | Directorio de servidores, clientes y skills (≈60.000) | Responde, pero sin fecha visible | Formulario manual con la URL del repo | **No verificado** | https://mcpmarket.com/submit | **No** | P3 | https://mcpmarket.com (la página de alta devolvió error 429) |
| **Cline MCP Marketplace** | Catálogo de servidores dentro de Cline | **Dudoso**: último cambio en el repo 2025-06-24; ≈4.200 peticiones abiertas sin respuesta visible | Issue de GitHub con plantilla (logo 400×400, motivo, prueba de instalación) | Cuenta de GitHub | https://github.com/cline/mcp-marketplace | **Parcial** (`gh issue create`), pero es dudoso que se revise | P3 | https://github.com/cline/mcp-marketplace |
| **Docker MCP Catalog** | Catálogo curado de Docker (Docker Hub y Docker Desktop) | Sí, pero **revisiones casi paradas**: ≈4.460 PR abiertos; 7 fusionados desde el 2026-10-01 (cuenta propia sobre la API de GitHub; Docker no ha anunciado pausa) | Pull request a `docker/mcp-registry` con `server.yaml`; **exige un Dockerfile** en el repo (no admite paquetes npm) | Cuenta de GitHub; Docker Desktop, Go y Task para probar | https://github.com/docker/mcp-registry/blob/main/CONTRIBUTING.md | **Parcial**: generar Dockerfile y `server.yaml` y abrir el PR; aprobación manual y lenta | P3 | https://docs.docker.com/ai/mcp-catalog-and-toolkit/catalog/ |
| **Apify** | Plataforma donde el código corre como «Actor»; tienda pública con cobro por uso | Sí | CLI (`apify push`) + API (`isPublic: true`) + aceptar condiciones en su consola | Cuenta de Apify y token (`apify login` o `APIFY_TOKEN`) | https://docs.apify.com/platform/actors/publishing/publish | **Parcial**: hay que convertir el servidor en un Actor alojado en Apify (plantilla `ts-mcp-proxy`); es otro modelo (servidor remoto, cobro de Apify) | P3 · encaja con «serverless» de la v2 | https://apify.com/mcp/developers |
| **Exa** | Buscador web para IA con índice propio | Sí (página del rastreador: 2026-11-13) | **Sin alta**: solo rastrea la web (`ExaSearchBot`, respeta robots.txt) | Ninguna | No existe | **Nada que hacer** (tener repo, npm y docs públicos) | — | https://crawler.exa.ai/ |
| **Smithery** | Antes registro + alojamiento + CLI; ahora directorio de Arcade.dev | **Cerrado a publicaciones** desde el 2026-10-31: se apagaron cuentas, API, CLI y SDK | Ninguno; solo una lista curada de servidores verificados | No hay cuentas | No existe (`/new`, `/submit`, `/docs` dan 404) | **No** | — · descartar | https://smithery.ai/future |

### Resumen para decidir

- **Ya cubiertos por el Official MCP Registry, sin hacer nada más:** MCPfinder, PulseMCP (cuando reabra) y,
  probablemente, MCP Marketplace (mcp-marketplace.io). GitHub sincroniza versiones solo **después** de que te acepten.
- **Merecen trabajo en v0.3:** Glama (archivo `glama.json` + guía para el formulario; además alimenta a MCPfinder) y
  AllMCPs (la única con API de alta abierta).
- **Asistidos (AX-Deploy prepara, el constructor envía):** HOL Plugins (PR), GitHub MCP Registry (texto de la
  petición), mcp.so (formulario).
- **No compensan ahora:** Docker (exige imagen y tiene la cola atascada), Apify (otro modelo, encaja con la v2
  serverless), MCP Market, Cline. **Descartados:** Smithery (cerrado) y Exa (no hay alta).
- Abrir PR o issues, enviar formularios o mandar emails son acciones públicas: con AX-Deploy siempre tras un «sí» del
  constructor (§3.5 de la SPEC).

### Detalle y lo que no se pudo verificar

**Official MCP Registry.** Novedades de 2026 que nos afectan: publicar en el espacio de una organización
(`io.github.<org>/…`) exige ser **Owner** de la organización, y el login interactivo `mcp-publisher login github` no
sirve para organizaciones (hace falta token con `read:org` u OIDC en GitHub Actions); los binarios antiguos de
`mcp-publisher` fallan con «invalid audience» (desde v1.7.6); límites de tamaño desde v1.8.18. El esquema de
`server.json` sigue en `2025-12-11`. Lo leen agregadores por diseño (API pública `GET /v0.1/servers`). No verificado:
fecha de salida de «preview» ni la lista completa de quién lo lee.
Fuentes: https://modelcontextprotocol.io/registry/about · https://modelcontextprotocol.io/registry/authentication ·
https://modelcontextprotocol.io/registry/github-actions · https://modelcontextprotocol.io/registry/registry-aggregators ·
https://github.com/modelcontextprotocol/registry/blob/main/docs/reference/server-json/CHANGELOG.md

**GitHub MCP Registry.** Curado a mano: «onboarding a new server is still a manual curation process today» (respuesta
de GitHub marcada como aceptada el 2026-05-19 en la discusión #1257). El autoservicio que GitHub anunció en octubre de
2025 no consta que haya llegado. No verificado: página oficial en docs.github.com sobre cómo entrar (no existe; solo hay
docs de registros privados de empresa), si partnerships@github.com sigue siendo el canal, criterios y plazos.
Fuentes: https://github.com/mcp · https://github.com/github/github-mcp-server/discussions/1257 ·
https://blog.github.com/ai-and-ml/generative-ai/how-to-find-install-and-manage-mcp-servers-with-the-github-mcp-registry/

**Docker MCP Catalog.** Para servidores locales hace falta un **Dockerfile en el repo de GitHub**; Docker construye,
firma y publica la imagen `mcp/<nombre>`. Los servidores remotos no lo necesitan. Licencia Apache-2.0 aceptada. El
comando `docker mcp catalog create --from-community-registry` solo crea un catálogo en el ordenador del usuario, no
publica. No verificado: plazos de revisión actuales, si Docker ha pausado las altas y si aceptaría un Dockerfile que
solo ejecuta `npx <paquete>`.
Fuentes: https://github.com/docker/mcp-registry · https://docs.docker.com/ai/mcp-catalog-and-toolkit/faqs/ ·
https://docs.docker.com/reference/cli/docker/mcp/catalog/create/

**Glama.** El FAQ dice que sincroniza del registro oficial cada hora los servidores **remotos** (Streamable HTTP). **No
verificado si importa servidores npm/stdio como el nuestro**, ni si descubre solo un repo de GitHub que nadie ha dado de
alta. `glama.json` en la raíz del repo: `{"$schema":"https://glama.ai/mcp/schemas/server.json","maintainers":["<usuario>"]}`
(necesario si el repo es de una organización). Su API (https://glama.ai/api/mcp) es solo de lectura.
Fuentes: https://glama.ai/mcp/faq · https://glama.ai/blog/2025-07-08-what-is-glamajson · https://glama.ai/mcp/reference

**mcp.so.** El formulario exige sesión; por debajo usa un endpoint interno no documentado (no se debe usar). Mucha
gente abre issues «Submit MCP Server» en https://github.com/chatmcp/mcpso/issues, pero **no está verificado** que sea
un canal oficial.

**Smithery.** Comunicado oficial (verificado también a mano): el 2026-10-31 dejaron de funcionar «Smithery accounts
and API keys» y «The Smithery CLI and SDKs». No está documentado cómo se elige la lista curada.

**PulseMCP.** Texto oficial de /submit (verificado también a mano): altas y cambios en pausa; recomiendan publicar en
el Official MCP Registry porque «we will pick it up automatically once we are back». Su API (https://api.pulsemcp.com/v0.1)
es solo de lectura y para socios. No verificado: cuándo reabren y si ahora mismo están importando del registro.

**MCPfinder.** «No separate submission: it indexes the Official MCP Registry and Glama» (verificado también a mano).
Índice cada 6 horas. No verificado el tiempo real hasta aparecer.
Fuentes: https://mcpfinder.dev · https://github.com/mcpfinder/mcpfinder

**HOL Plugins.** Formato de la línea del PR: `- [Nombre](https://github.com/owner/repo) - MCP server: descripción`, en
orden alfabético; el CI `validate-contribution.yml` debe pasar; escaneo del código con nota mínima 75. Opciones de pago
(destacados «from $200/mo») que, según HOL, no cambian el orden. No verificado: si también importa del registro oficial.
Fuentes: https://hol.org/plugins · https://hol.org/plugins/launch-and-promote

**AllMCPs.** API verificada también a mano. Campos obligatorios: `name`, `url`, `description` (40–220 caracteres),
`category` (de `GET /api/v1/categories`), `email`. (Corrección del paso 3.5: los 40–220 caracteres son una
recomendación del formulario, no un requisito de la API; ver `docs/decisiones.md`.) Devuelve `status: "pending"` y un enlace para reclamar la ficha.
La documentación OpenAPI de `/submit` menciona cabeceras `Deprecation`/`Sunset`: no se vio fecha de retirada, pero hay
que vigilarlo. No verificado: límites de uso y plazo de revisión.
Fuentes: https://allmcps.com/submit · https://allmcps.com/api/v1/openapi.json

**«MCP Marketplace».** El nombre es ambiguo; hay tres candidatos (tabla). En mcp-marketplace.io las páginas oficiales se
contradicen (la portada dice que ya están los del registro; la documentación describe un formulario). No verificado:
frecuencia de sincronización ni comisiones. De mcpmarket.com no se pudo leer la página de alta (error 429); los plazos y
precios que circulan (4–6 semanas gratis, 29 USD rápido) solo aparecen en un blog de terceros.

**Apify.** Un servidor MCP en Apify es un Actor en modo «Standby» servido por HTTP en
`https://<usuario>--<actor>.apify.actor/mcp`; un paquete npm stdio se envuelve con la plantilla `ts-mcp-proxy`. Cobro
por evento con comisión de Apify del 20 %. Contradicción sin resolver en sus docs: la guía de monetización dice que los
Actors en Standby aún no admiten «agentic payments», mientras la página para desarrolladores MCP recomienda Standby y
monetizar. No verificado: si hay revisión humana y si las condiciones de la tienda se pueden aceptar por API.
Fuentes: https://docs.apify.com/actors/publishing/monetize.md · https://apify.com/templates/ts-mcp-proxy ·
https://docs.apify.com/api/v2/act-put

**Exa.** Ni el FAQ, ni la página del rastreador, ni el índice de la documentación mencionan enviar URLs o dar de alta
servidores. Se confirma la sospecha de Armando.
Fuentes: https://crawler.exa.ai/ · https://exa.ai/docs/admin/faqs.md · https://docs.exa.ai/llms.txt

## 2. Pasarelas de cobro

La pregunta: ¿puede el servidor, que corre en el ordenador del comprador, validar la licencia **sin llevar dentro una
clave secreta**, como hacemos con Polar (`POST /v1/customer-portal/license-keys/validate`, sin autenticación)?

Apartado corregido el 2026-12-16 con la investigación de [portero.md](portero.md), que tiene el detalle y las fuentes.
La decisión final es «Trae tu propio cobro» (`docs/SPEC.md` §14): no habrá servidor nuestro.

| Pasarela | ¿Activa? | ¿Licencias propias? | Cómo se valida | ¿Sin clave secreta desde el ordenador del comprador? | ¿Necesita un servidor del constructor? | Fuente (2026-12-11, salvo otra fecha) |
|---|---|---|---|---|---|---|
| **Polar** (referencia, la que usamos) | Sí | Sí | `POST https://api.polar.sh/v1/customer-portal/license-keys/validate` con `key` + `organization_id` | **Sí** | No | Ver `docs/decisiones.md`, paso 0.4 |
| **Lemon Squeezy** | **Cierra.** Sin altas nuevas desde el 2026-11-16; deja de cobrar el **2027-03-31**, sin prórroga | Sí | License API: `POST https://api.lemonsqueezy.com/v1/licenses/validate` (`license_key`); también `activate` / `deactivate` | **Sí** (los ejemplos oficiales no llevan cabecera de autorización) | No | https://docs.lemonsqueezy.com/api/license-api · https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy |
| **Dodo Payments** | Sí | Sí | `POST /licenses/validate` con `license_key`; responde solo `valid`, sin decir de qué producto es | **Sí** | No | https://docs.dodopayments.com/api-reference/licenses/validate-license (2026-12-16) |
| **Freemius** | Sí | Sí | Activación de la licencia por su API pública | **Sí** (al activar) | No | https://freemius.com/help/api/licenses/activate/ (2026-12-16) |
| **Stripe** | Sí | **No** | No hay licencias. La clave publicable (`pk_`) no sirve para leer pagos; comprobar un pago, una suscripción o los «entitlements» exige la clave secreta (`sk_` o restringida `rk_`) | **No** | **Sí**, o un servicio de licencias que se conecte a su Stripe | https://docs.stripe.com/keys · https://docs.stripe.com/billing/entitlements |
| **MercadoPago** | Sí | **No** | Comprobar un pago (`GET /v1/payments/{id}`) o una suscripción (`GET /preapproval/{id}`) exige el Access Token, que es secreto | **No** | **Sí** | https://www.mercadopago.com.ar/developers/es/docs/your-integrations/credentials · https://www.mercadopago.com.ar/developers/es/reference/payments/_payments_id/get |

**Conclusión (corregida el 2026-12-16):**

- **Polar no es la única opción sin servidor.** Dodo Payments y Freemius también validan sin clave secreta.
- **Con Stripe** hay servicios de licencias que evitan el servidor (LicenseManager y LicenseSeat), a cambio de depender
  de un tercero. Si no, hace falta un servidor **del constructor** que guarde la clave secreta.
- **Con MercadoPago** no se encontró ningún servicio que lo conecte directamente: hace falta un servidor del constructor.
- **Lemon Squeezy** funcionaría técnicamente, pero no admite cuentas nuevas y cierra el 2027-03-31: **descartado**.

Detalles y lo no verificado:

- **Lemon Squeezy:** la documentación no dice literalmente «no requiere clave»; se deduce de los ejemplos oficiales y
  de su guía, que da por hecho que la activación ocurre dentro de la app del cliente y recomienda comprobar `store_id`
  / `product_id` en la respuesta (igual que hacemos con `benefitId` en Polar). No se probó contra la API. Su anuncio
  remite a Stripe Managed Payments, que llama «not a like-for-like replacement», y no dice qué pasa con la License API
  ni con las licencias ya emitidas tras el cierre. Cierre verificado también a mano.
  Fuentes: https://docs.lemonsqueezy.com/api/license-api/validate-license-key · https://docs.lemonsqueezy.com/guides/tutorials/license-keys
- **Stripe:** novedad del 2026-08-26: las Customer Sessions pueden mostrar los «entitlements» del comprador en el lado
  del cliente, pero la sesión se crea en el servidor con la clave secreta y su `client_secret` caduca, así que sigue
  haciendo falta servidor. Que Stripe Managed Payments no incluye licencias solo lo dicen blogs de terceros; en
  docs.stripe.com no se encontró ninguna función de licencias.
  Fuentes: https://docs.stripe.com/changelog/dahlia/2026-08-26/customer-session-improvements ·
  https://docs.stripe.com/api/customer_sessions/create · https://docs.stripe.com/payments/managed-payments/changelog
- **Añadido el 2026-12-16:** con Stripe Managed Payments, Stripe es *merchant of record*: vende legalmente al comprador
  y responde del IVA en más de 80 países. Solo para productos digitales y vendedores de 39 países: España sí,
  Latinoamérica no. Cuesta un 3,5 % más, aparte de la tarifa de pagos. Fuentes (2026-12-16):
  https://docs.stripe.com/payments/managed-payments · https://docs.stripe.com/payments/managed-payments/eligibility ·
  https://stripe.com/es/pricing
- **MercadoPago:** el 2026-12-11 solo se revisó la documentación de Argentina (.com.ar).
  Fuente: https://www.mercadopago.com.ar/developers/es/reference/subscriptions/_preapproval_id/get
  **Añadido el 2026-12-16:** Checkout Pro tiene una API nueva, **Orders** (`POST /v1/orders`), que MercadoPago recomienda
  priorizar sobre la anterior (Preferences). Funciona en 7 países (Argentina, Brasil, Chile, Colombia, México, Perú y
  Uruguay); España no está. Diferencias por país en [portero.md](portero.md), apartado 4. Fuente (2026-12-16):
  https://www.mercadopago.com.ar/developers/es/docs/checkout-pro-orders/create-order
