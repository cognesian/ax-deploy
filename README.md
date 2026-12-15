# AX-Deploy

[![AllMCPs Verified](https://allmcps.com/api/badge/rgpd-asset-check)](https://allmcps.com/mcp/rgpd-asset-check?verify=0bd055a6-c7ce-481b-98a2-2e0878def032)

**English** · [Español](README.es.md)

Open source CLI that turns your tools into an MCP server that agents (Claude Code, Codex, Cursor…) find, use and
pay for.

> Version 0.3.0 (December 2026). The specification (in Spanish) is in [docs/SPEC.md](docs/SPEC.md).

Requires Node 22.12 or later.

## Usage

**What it does.** AX-Deploy turns a builder's tools into a product that agents (Claude Code, Cursor, Codex…) find,
use and pay for.

```bash
npx ax-deploy init      # wizard: creates ax.config.json and an ax.tools.ts template
npx ax-deploy build     # generates the MCP server and its documentation in ./ax-dist
npx ax-deploy test      # starts the server and tests each tool, the payment flow and the receipt
npx ax-deploy doctor    # checks, directory by directory, what you still need to publish (changes nothing)
npx ax-deploy allmcps --category <slug>   # dry run of the AllMCPs submission (sends nothing; add --send to submit)
npx ax-deploy publish   # dry run: checks everything and shows what would be published (publishes nothing)
```

### What each command does

| Command | What it does |
|---|---|
| `init` | Wizard that asks for the name, the description, whether there will be paid tools and, if so, the Polar product data. Which tool is free and which is paid is set afterwards in `ax.tools.ts`. |
| `build` | Produces the complete package: MCP server ready for `npx`, `server.json` (official registry), `llms.txt`, `llms-full.txt`, `SKILL.md`, `README.md` and the submission kit (Glama, HOL Plugins, GitHub MCP Registry and mcp.so). |
| `test` | Starts the server and tests the free tools, the paid tools and the receipt. |
| `doctor` | Checks which accounts the builder has and what is still missing to publish, without touching any secret. |
| `publish` | Publishes to npm and the Official MCP Registry. By default it is only a dry run; it publishes only with confirmation. |
| `allmcps` | Submits the tool to AllMCPs through its API. By default it is only a dry run. |

### Current limits

- TypeScript only.
- Local mode only (`npx`, MCP over stdio).
- Polar only for payments (see [Paid tools](#paid-tools)).
- The license is checked on the buyer's computer: anyone who edits the installed code can bypass the check.

## Problems your tools solve

Agents and people look for a tool by its problem ("does my website leak my visitors' IP?"), not by its name. Give
each tool, in `ax.tools.ts`, the questions or symptoms it solves, in your users' own words (1–10 one-line phrases,
up to 200 characters each, any language):

```ts
defineTool({
  name: 'quick_scan',
  // …
  problems: [
    "Does my website leak its visitors' IP addresses to third parties?",
    'Is my site GDPR compliant if it loads Google Fonts or other external resources?',
  ],
})
```

`build` organizes README.md, SKILL.md and llms.txt around them (problem → tool, then install with real `npx`
examples for Claude Code and other MCP clients, then each tool) and also generates `llms-full.txt`: all the
documentation in one file for agents, with the JSON input schema of each tool and the exact response formats. The
problems also go into the SKILL.md description, which is what agents read to choose a skill, and into each tool's
description in the MCP server (`tools/list`), one per line under "Problems it solves:". Without `problems`, the
first sentence of the description is used.

## Paid tools

In `ax.config.json`, `billing` holds the public Polar data and the **price** (the same price your product has in
Polar; in v1, one-time payment only):

```json
"billing": {
  "provider": "polar",
  "organizationId": "…",
  "checkoutUrl": "https://…",
  "price": { "amount": 9, "currency": "USD", "type": "one_time" }
}
```

AX-Deploy automatically adds to the description of each paid tool (and to SKILL.md, llms.txt, llms-full.txt, README and
the `PAYMENT_REQUIRED` response) the price, the fact that payment goes through Polar, and that **calling it without a
license is free and safe**: it only returns `PAYMENT_REQUIRED` with the checkout link, and the tool never charges
anything by itself. This way the agent does not need to ask the user for permission just to see the price.

Optionally, each tool can declare MCP annotations (`annotations: { readOnlyHint: true }` if it only reads,
`openWorldHint` if it talks to the Internet…). They are hints for the client; AX-Deploy does not guess them.

## Publishing

`publish` only publishes to npm and the Official MCP Registry with `--confirm` or if you answer "yes" in the
terminal, and never if any check fails. You need `npm login` and `mcp-publisher login github` first.

### Glama

With `"maintainers": ["<your GitHub username>"]` in `ax.config.json`, `build` writes to `ax-dist/altas/` a
`glama.json` (copy it to the root of your repository; required if the repo belongs to an organization) and
`glama.md`, with the checked requirements and the data for the "Add MCP Server" form at https://glama.ai/mcp/servers.
You submit it yourself: Glama has no submission API. This folder is not included in the npm package.

### HOL Plugins, GitHub MCP Registry and mcp.so

`build` also writes to `ax-dist/altas/` one guide per directory, which you submit yourself (AX-Deploy sends
nothing): `hol-plugins.md` (the exact line and steps for the pull request to `hashgraph-online/awesome-ai-plugins`),
`github-mcp-registry.md` (the onboarding request text and where to post it) and `mcp-so.md` (the form data; on
2026-12-11 mcp.so only offered a paid submission, 69 USD: paying is your decision). Each
guide lists its requirements checked offline. Directories list your **whole repository**: keep each tool in its own
public repository (`build` and `doctor` warn if it lives in a subfolder).

### AllMCPs

`ax-deploy allmcps --category <slug>` submits your server to [AllMCPs](https://allmcps.com) through its public API.
By default it is a **dry run**: it checks your data, fetches AllMCPs' category list and shows exactly what would be
sent. With `--send` (in a terminal) it asks for your contact email at that moment, shows everything that will be sent,
email included, and only submits after your explicit "yes". The email is never written to any file. AllMCPs lists the
server as pending and returns a link to claim it.

## Demo

[`rgpd-asset-check`](https://github.com/cognesian/rgpd-asset-check) is a real tool packaged with AX-Deploy, in its own
repository: it checks which
third-party domains receive the IP address of a website's visitors (GDPR). It is published on npm as
`rgpd-asset-check` and in the Official MCP Registry as `io.github.cognesian/rgpd-asset-check`. **It is a demo with
test payments**: the paid tool (9 USD, one-time payment) charges in the Polar sandbox, with no real money.

To try it in Claude Code:

```bash
claude mcp add --transport stdio rgpd-asset-check -- npx -y rgpd-asset-check
```

Then **open a new Claude Code session**: the tools of a newly added MCP server are not loaded into a session that
was already open.

## Development

```bash
npm install
npm run typecheck
npm test
```

License: [Apache-2.0](LICENSE).
