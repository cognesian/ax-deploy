# rgpd-asset-check

**English** · [Español](README.es.md)

> **Demo with test payments.** Payment for `full_report` uses the **Polar sandbox** (test environment): no real
> money is charged and only test licenses work. Published on npm as `rgpd-asset-check` and in the Official MCP
> Registry as `io.github.cognesian/rgpd-asset-check`.

AX-Deploy demo tool (SPEC §8), born from the rule `RULE_ZERO_EXTERNAL_ASSET_PING`: a website should not make the
visitor's browser contact third parties (and hand them the visitor's IP address) without need.

| Tool | Tier | What it returns |
|---|---|---|
| `quick_scan` | free | External domains that receive the visitor's IP when the page loads (or under certain conditions) and those that appear but cannot be confirmed. |
| `full_report` | paid: 9 USD, one-time payment (Polar, sandbox) | The above + provider, resource type, indicative risk (high/medium/low or "unclassified") and how to host it locally or fix it. |

## Install in Claude Code

```bash
claude mcp add --transport stdio rgpd-asset-check -- npx -y rgpd-asset-check
```

Then **open a new Claude Code session**: the tools of a newly added MCP server are not loaded into a session that
was already open.

Calling `full_report` without a license is free and safe: it returns `PAYMENT_REQUIRED` with the price and the Polar
checkout link; the tool never charges anything by itself. Both tools are declared read-only (`readOnlyHint`) and
with Internet access (`openWorldHint`).

## How it works

1. **Download** (`src/fetch-page.ts`, `src/net-guard.ts`): `http`/`https` only; 15 s maximum in total; 5 MiB
   maximum (also after decompression); up to 5 redirects, each one checked. It never connects to the machine
   itself, the local network, private networks or special-purpose addresses (127.x, 10.x, 172.16–31.x, 192.168.x,
   169.254.x, 100.64.x, `::1`, `fc00::/7`, `fe80::/10`…), not even if a "public" domain name resolves to one of
   them: the check is done on the real IP address and the connection uses that same address.
2. **Analysis** (`src/extract.ts`): the HTML only. No JavaScript is executed and external CSS is not downloaded.
   Each resource is marked as:
   - `page_load`: the browser requests it when the page loads (scripts, stylesheets, images, iframes,
     `preconnect`…);
   - `conditional`: only under certain conditions (lazy loading, one of several images, inside `<noscript>`…);
   - `unconfirmed`: it appears but cannot be confirmed (mentioned inside a script, `dns-prefetch`, scripts blocked
     by the cookie tool, `<template>`…). It is reported, not counted as a leak.

   Scripts delayed by WP Rocket ("Delay JavaScript execution": `type="text/rocketlazyloadscript"` and
   `data-rocket-src`) run on the visitor's first interaction: they are reported as `conditional`.
3. **Google Tag Manager** (`src/gtm.ts`, since v0.2): if the HTML loads a GTM container,
   `https://www.googletagmanager.com/gtm.js?id=GTM-…` is downloaded with the same protections as the page (URL
   built from the ID, never taken from the page) and its data block is read as JSON, **without executing it**. From
   it come the configured services (Google Analytics 4, Universal Analytics, Google Ads, Floodlight, custom HTML and
   image tags, custom templates), with their IDs and the domains they send data to. Since triggers and consent are
   not evaluated, those domains are reported as `conditional` (if the container is certainly loaded) or
   `unconfirmed` (if it cannot be confirmed which container loads). Paused tags and unrecognized types are listed,
   but contribute no domains. If the file does not have the expected format, it is reported as `unreadable` and
   nothing is inferred (the format is not documented by Google: see `docs/decisiones.md`, in Spanish).
4. **Classification** (`src/catalog.ts`): fixed catalog of known providers. A domain that is not in the catalog is
   reported as "unclassified" (risk `unknown`); nothing is guessed. If you change the catalog, bump
   `rulesetVersion` in `ax.config.json` (it goes into every `audit_receipt`).

Known limit: what other scripts add when they run, and external CSS, are not seen. The response always says so in
`scope`.

## Try it

From the repository root:

```bash
npm test
```

With AX-Deploy compiled (`npm run build`), from this folder (downloads https://example.com):

```bash
node ../../dist/cli/index.js test
```

Payments: Polar **sandbox** (public data in `ax.config.json`; no token).
