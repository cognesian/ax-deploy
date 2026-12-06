# rgpd-asset-check

> **Demo con pagos de prueba.** El cobro de `full_report` usa el **sandbox de Polar** (entorno de pruebas): no se
> cobra dinero real y solo sirven licencias de prueba. Publicada en npm como `rgpd-asset-check` y en el Official MCP
> Registry como `io.github.cognesian/rgpd-asset-check`.

Herramienta de demostración de AX-Deploy (SPEC §8), nacida de la regla `RULE_ZERO_EXTERNAL_ASSET_PING`: una web no
debería hacer que el navegador del visitante contacte con terceros (y les entregue su IP) sin necesidad.

| Herramienta | Nivel | Qué devuelve |
|---|---|---|
| `quick_scan` | gratis | Dominios externos que reciben la IP del visitante al cargar la página (o en ciertas condiciones) y los que aparecen pero no se pueden confirmar. |
| `full_report` | pago: 9 USD, pago único (Polar, sandbox) | Lo anterior + proveedor, tipo de recurso, riesgo orientativo (alto/medio/bajo o «sin clasificar») y cómo alojarlo en local o corregirlo. |

## Instalar en Claude Code

```bash
claude mcp add --transport stdio rgpd-asset-check -- npx -y rgpd-asset-check
```

Después **abre una sesión nueva** de Claude Code: las herramientas de un servidor MCP recién añadido no se cargan en
una sesión que ya estaba abierta.

Llamar a `full_report` sin licencia es gratis y seguro: devuelve `PAYMENT_REQUIRED` con el precio y el enlace de
compra de Polar; la herramienta nunca cobra por sí misma. Las dos herramientas se declaran de solo lectura
(`readOnlyHint`) y con acceso a Internet (`openWorldHint`).

## Cómo funciona

1. **Descarga** (`src/fetch-page.ts`, `src/net-guard.ts`): solo `http`/`https`; 15 s como máximo en total; 5 MiB
   como máximo (también tras descomprimir); hasta 5 redirecciones, comprobando cada una. Nunca se conecta a la propia
   máquina, la red local, redes privadas ni direcciones especiales (127.x, 10.x, 172.16–31.x, 192.168.x, 169.254.x,
   100.64.x, `::1`, `fc00::/7`, `fe80::/10`…), tampoco si un nombre de dominio «público» resuelve a una de ellas: la
   comprobación se hace sobre la IP real y la conexión usa esa misma IP.
2. **Análisis** (`src/extract.ts`): solo el HTML. No se ejecuta JavaScript ni se descarga el CSS externo. Cada
   recurso se marca como:
   - `page_load`: el navegador lo pide al cargar la página (scripts, hojas de estilo, imágenes, iframes, `preconnect`…);
   - `conditional`: solo en ciertas condiciones (carga diferida, una de varias imágenes, dentro de `<noscript>`…);
   - `unconfirmed`: aparece pero no se puede confirmar (citado dentro de un script, `dns-prefetch`, scripts
     bloqueados por la herramienta de cookies, `<template>`…). Se dice, no se cuenta como fuga.
3. **Clasificación** (`src/catalog.ts`): catálogo fijo de proveedores conocidos. Un dominio que no está en el
   catálogo sale como «sin clasificar» (riesgo `unknown`); no se adivina. Si cambias el catálogo, sube
   `rulesetVersion` en `ax.config.json` (va en cada `audit_receipt`).

Límite conocido: lo que añaden los scripts al ejecutarse o el CSS externo no se ve. La respuesta lo indica siempre
en `scope`.

## Probarlo

Desde la raíz del repositorio:

```bash
npm test
```

Con AX-Deploy compilado (`npm run build`), desde esta carpeta (descarga https://example.com):

```bash
node ../../dist/cli/index.js test
```

Cobro: Polar **sandbox** (datos públicos en `ax.config.json`; ningún token).
