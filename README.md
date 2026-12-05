# AX-Deploy

CLI open source que convierte tus herramientas en un servidor MCP que los agentes (Claude Code, Codex, Cursor…)
encuentran, usan y pagan.

> En construcción (v1). La especificación está en [docs/SPEC.md](docs/SPEC.md).

## Uso

```bash
npx ax-deploy init      # asistente: crea ax.config.json y una plantilla ax.tools.ts
npx ax-deploy build     # genera el servidor MCP y su documentación en ./ax-dist
npx ax-deploy test      # arranca el servidor y prueba cada herramienta, el cobro y el recibo
npx ax-deploy publish   # ensayo: comprueba todo y muestra qué se publicaría (no publica nada)
```

`publish` solo publica en npm y en el Official MCP Registry con `--confirm` o si respondes «sí» en la terminal, y
nunca si alguna comprobación falla. Antes necesitas `npm login` y `mcp-publisher login github`.

## Desarrollo

```bash
npm install
npm run typecheck
npm test
```

Licencia: [Apache-2.0](LICENSE).
