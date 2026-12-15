# AX-Deploy

<p align="center"><img src="docs/banner.svg" width="100%" alt="AX-Deploy: convierte tus herramientas en un servidor MCP que los agentes de IA encuentran, usan y pagan"></p>

<p align="center">
  <a href="https://www.npmjs.com/package/ax-deploy"><img src="https://img.shields.io/npm/v/ax-deploy?labelColor=0A111F&color=4CE8FF" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-4CE8FF?labelColor=0A111F&color=4CE8FF" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/node/v/ax-deploy?labelColor=0A111F&color=4CE8FF" alt="Node version">
  <a href="https://allmcps.com/mcp/rgpd-asset-check?verify=0bd055a6-c7ce-481b-98a2-2e0878def032"><img src="https://allmcps.com/api/badge/rgpd-asset-check" alt="AllMCPs Verified"></a>
</p>

[English](README.md) · **Español**

CLI open source que convierte tus herramientas en un servidor MCP que los agentes (Claude Code, Codex, Cursor…)
encuentran, usan y pagan.

> Versión 0.3.0 (diciembre de 2026). La especificación está en [docs/SPEC.md](docs/SPEC.md).

Necesita Node 22.12 o posterior.

## Uso

**Cómo funciona.** Declaras tus herramientas en `ax.tools.ts`; AX-Deploy las empaqueta, las prueba, las publica y
gestiona el cobro. Nada se hace público sin tu confirmación.

```bash
npx ax-deploy init      # asistente: crea ax.config.json y una plantilla ax.tools.ts
npx ax-deploy build     # genera el servidor MCP y su documentación en ./ax-dist
npx ax-deploy test      # arranca el servidor y prueba cada herramienta, el cobro y el recibo
npx ax-deploy doctor    # comprueba, destino por destino, qué te falta para publicar (no cambia nada)
npx ax-deploy allmcps          # ensayo: comprueba tus datos y te enseña las categorías de AllMCPs
npx ax-deploy allmcps --send   # eliges la categoría en un menú, das tu email y tu «sí», y se envía
npx ax-deploy publish   # ensayo: comprueba todo y muestra qué se publicaría (no publica nada)
```

`--category` es opcional y acepta el slug, la etiqueta o el nombre completo de la categoría (p. ej.
`--category legal`). Sin `--category`, el ensayo termina marcando «categoría» como pendiente (`✖`): es lo esperado,
te enseña la lista para que elijas.

### Qué hace cada comando

| Comando | Qué hace |
|---|---|
| `init` | Asistente que pregunta el nombre, la descripción, si habrá herramientas de pago y, en ese caso, los datos del producto de Polar. Qué herramienta es gratis y cuál de pago se marca después en `ax.tools.ts`. |
| `build` | Fabrica el paquete completo: servidor MCP listo para `npx`, `server.json` (registro oficial), `llms.txt`, `llms-full.txt`, `SKILL.md`, `README.md` y el kit de altas (Glama, HOL Plugins, GitHub MCP Registry y mcp.so). |
| `test` | Arranca el servidor y prueba las herramientas gratis, las de pago y el recibo. |
| `doctor` | Revisa qué cuentas tiene el constructor y qué le falta para publicar, sin tocar ningún secreto. |
| `publish` | Ensaya y te pregunta si publicar; con `--confirm`, publica sin preguntar (solo si todas las comprobaciones pasan). |
| `allmcps` | Ensaya y te enseña las categorías y lo que enviaría; con `--send` eliges la categoría, das tu email y tu «sí», y la envía. Solo se admite un alta por servidor. |

### Paso a paso

**La primera vez:**

1. `init`: crea `ax.config.json` y la plantilla `ax.tools.ts`, donde declaras tus herramientas.
2. `build`: genera el servidor y su documentación en `ax-dist/`.
3. `test`: prueba el servidor.
4. `doctor`: te dice qué cuentas e inicios de sesión te faltan.
5. `publish`: publica en npm y en el Official MCP Registry.
6. `allmcps`: ensaya el alta en AllMCPs; con `--send`, la envía.
7. Altas manuales de Glama, HOL Plugins y GitHub MCP Registry, con las guías de `ax-dist/altas/`.

**Cada versión nueva:**

1. Sube la versión (`version`) en `ax.config.json`.
2. `build`
3. `test`
4. `publish`
5. En Glama, actualiza la versión fijada en «Build steps» (`npm install -g <paquete>@<versión>`).

### Límites actuales

- Solo TypeScript.
- Solo modo local (`npx`, MCP por stdio).
- Solo Polar para cobrar (ver [Herramientas de pago](#herramientas-de-pago)).
- La licencia se comprueba en el ordenador del comprador: quien edite el código instalado puede saltarse la
  comprobación.

## Problemas que resuelven tus herramientas

Agentes y personas buscan una herramienta por su problema («¿mi web filtra la IP de mis visitantes?»), no por su
nombre. Da a cada herramienta, en `ax.tools.ts`, las preguntas o síntomas que resuelve, con las palabras de tus
usuarios (de 1 a 10 frases de una línea, máximo 200 caracteres cada una, en cualquier idioma):

```ts
defineTool({
  name: 'quick_scan',
  // …
  problems: [
    "Does my website leak its visitors' IP addresses to third parties?",
    '¿Mi web filtra la IP de sus visitantes a terceros (RGPD)?',
  ],
})
```

`build` ordena README.md, SKILL.md y llms.txt por ellos (problema → herramienta, después la instalación con
ejemplos reales de `npx` para Claude Code y otros clientes MCP, y después cada herramienta) y genera además
`llms-full.txt`: toda la documentación en un archivo para agentes, con el esquema JSON de entrada de cada
herramienta y el formato exacto de las respuestas. Los problemas van también en la descripción de SKILL.md, que es lo
que leen los agentes para elegir una skill, y en la descripción de cada herramienta en el servidor MCP (`tools/list`),
uno por línea bajo «Problems it solves:». Sin `problems`, se usa la primera frase de la descripción.

## Herramientas de pago

En `ax.config.json`, `billing` lleva los datos públicos de Polar y el **precio** (el mismo que tiene tu producto en
Polar; en la v1, solo pago único):

```json
"billing": {
  "provider": "polar",
  "organizationId": "…",
  "checkoutUrl": "https://…",
  "price": { "amount": 9, "currency": "USD", "type": "one_time" }
}
```

AX-Deploy añade solo, a la descripción de cada herramienta de pago (y a SKILL.md, llms.txt, llms-full.txt, README y
la respuesta `PAYMENT_REQUIRED`), el precio, que se cobra con Polar y que **llamarla sin licencia es gratis y seguro**: solo
devuelve `PAYMENT_REQUIRED` con el enlace de compra, y la herramienta nunca cobra por sí misma. Así el agente no
tiene que pedir permiso al usuario solo para ver el precio.

Opcionalmente, cada herramienta puede declarar las anotaciones MCP (`annotations: { readOnlyHint: true }` si solo
consulta, `openWorldHint` si habla con Internet…). Son pistas para el cliente; AX-Deploy no las adivina.

## Publicar

`publish` solo publica en npm y en el Official MCP Registry con `--confirm` o si respondes «sí» en la terminal, y
nunca si alguna comprobación falla. Antes necesitas `npm login` y `mcp-publisher login github`.

### Glama

Con `"maintainers": ["<tu usuario de GitHub>"]` en `ax.config.json`, `build` deja en `ax-dist/altas/` el
`glama.json` (cópialo a la raíz de tu repositorio; obligatorio si el repo es de una organización) y `glama.md`, con
los requisitos comprobados y los datos del formulario «Add MCP Server» de https://glama.ai/mcp/servers. El alta la
haces tú: Glama no tiene API de alta. Esta carpeta no entra en el paquete npm.

### HOL Plugins, GitHub MCP Registry y mcp.so

`build` deja además en `ax-dist/altas/` una guía por directorio, para que hagas tú el alta (AX-Deploy no envía
nada): `hol-plugins.md` (la línea exacta y los pasos del pull request a `hashgraph-online/awesome-ai-plugins`),
`github-mcp-registry.md` (el texto de la petición de alta y dónde publicarlo) y `mcp-so.md` (los datos del
formulario). Cada guía lista sus requisitos comprobados sin red. Los directorios listan **el repositorio entero**:
pon cada herramienta en su propio repositorio público (`build` y `doctor` avisan si está en una subcarpeta).

### AllMCPs

`ax-deploy allmcps` da de alta tu servidor en [AllMCPs](https://allmcps.com) por su API pública. La categoría se elige
en el menú con `--send` o con `--category` (opcional).
Por defecto es un **ensayo**: comprueba tus datos, consulta la lista de categorías de AllMCPs y muestra exactamente
qué se enviaría. Con `--send` (en una terminal) te pide el email de contacto en ese momento, muestra todo lo que se va
a enviar, email incluido, y solo lo envía tras tu «sí» expreso. El email no se guarda en ningún archivo. AllMCPs deja
la ficha pendiente y devuelve un enlace para reclamarla.

## Demostración

[`rgpd-asset-check`](https://github.com/cognesian/rgpd-asset-check) es una herramienta real empaquetada con
AX-Deploy, en su propio repositorio: comprueba
qué dominios de terceros reciben la IP de los visitantes de una web (RGPD). Está publicada en npm como
`rgpd-asset-check` y en el Official MCP Registry como `io.github.cognesian/rgpd-asset-check`. **Es una demo con
pagos de prueba**: la herramienta de pago (9 USD, pago único) cobra en el sandbox de Polar, sin dinero real.

Para probarla en Claude Code:

```bash
claude mcp add --transport stdio rgpd-asset-check -- npx -y rgpd-asset-check
```

Después **abre una sesión nueva** de Claude Code: las herramientas de un servidor MCP recién añadido no se cargan en
una sesión que ya estaba abierta.

## Desarrollo

```bash
npm install
npm run typecheck
npm test
```

Licencia: [Apache-2.0](LICENSE).
