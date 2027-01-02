# AX-Deploy

<p align="center"><img src="docs/banner.svg" width="100%" alt="AX-Deploy: turn your tools into an MCP server that AI agents find, use and pay for"></p>

<p align="center">
  <a href="https://www.npmjs.com/package/ax-deploy"><img src="https://img.shields.io/npm/v/ax-deploy?labelColor=0A111F&color=4CE8FF" alt="npm version"></a>
  <a href="https://github.com/cognesian/ax-deploy/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/cognesian/ax-deploy/ci.yml?branch=main&label=tests&labelColor=0A111F&color=4CE8FF" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-4CE8FF?labelColor=0A111F&color=4CE8FF" alt="License: Apache-2.0"></a>
  <img src="https://img.shields.io/node/v/ax-deploy?labelColor=0A111F&color=4CE8FF" alt="Node version">
  <a href="https://allmcps.com/mcp/rgpd-asset-check?verify=0bd055a6-c7ce-481b-98a2-2e0878def032"><img src="https://allmcps.com/api/badge/rgpd-asset-check" alt="AllMCPs Verified"></a>
</p>

**English** · [Español](README.es.md)

Open source CLI that turns your tools into an MCP server that agents (Claude Code, Codex, Cursor…) find, use and
pay for.

> Version 0.4.1 (January 2027). What is new: [CHANGELOG.md](CHANGELOG.md). The specification (in Spanish) is in
> [docs/SPEC.md](docs/SPEC.md).

Requires Node 22.12 or later.

## Usage

**How it works.** You declare your tools in `ax.tools.ts`; AX-Deploy packages them, tests them, publishes them and
handles payment. Nothing is made public without your confirmation.

```bash
npx ax-deploy init      # wizard: creates ax.config.json and an ax.tools.ts template
npx ax-deploy build     # generates the MCP server and its documentation in ./ax-dist
npx ax-deploy test      # starts the server and tests each tool, the payment flow and the receipt
npx ax-deploy doctor    # checks, directory by directory, what you still need to publish (changes nothing)
npx ax-deploy allmcps          # dry run: checks your data and shows you the AllMCPs categories
npx ax-deploy allmcps --send   # you pick the category from a menu, give your email and your "yes", and it is sent
npx ax-deploy publish   # dry run: checks everything and shows what would be published (publishes nothing)
```

`--category` is optional and accepts the category's slug, label or full name (e.g. `--category legal`). Without
`--category`, the dry run ends by marking the category ("categoría") as pending (`✖`): this is expected, it shows you
the list so you can choose.

### What each command does

| Command | What it does |
|---|---|
| `init` | Wizard that asks for the name, the description, whether there will be paid tools and, if so, whether you charge with Polar or with your own billing, and its public data. Which tool is free and which is paid is set afterwards in `ax.tools.ts`. |
| `build` | Produces the complete package: MCP server ready for `npx`, `server.json` (official registry), `llms.txt`, `llms-full.txt`, `SKILL.md`, `README.md` and the submission kit (Glama, HOL Plugins, GitHub MCP Registry and mcp.so). |
| `test` | Starts the server and tests the free tools, the paid tools and the receipt. |
| `doctor` | Checks which accounts the builder has and what is still missing to publish, without touching any secret. |
| `publish` | Does a dry run and asks you whether to publish; with `--confirm`, it publishes without asking (only if all checks pass). |
| `allmcps` | Does a dry run and shows you the categories and what it would send; with `--send` you pick the category, give your email and your "yes", and it submits it. Only one submission per server is allowed. |

### Step by step

**The first time:**

1. `init`: creates `ax.config.json` and the `ax.tools.ts` template, where you declare your tools.
2. `build`: generates the server and its documentation in `ax-dist/`.
3. `test`: tests the server.
4. `doctor`: tells you which accounts and logins you are missing.
5. `publish`: publishes to npm and the Official MCP Registry.
6. `allmcps`: does a dry run of the AllMCPs submission; with `--send`, it submits it.
7. Manual submissions to Glama, HOL Plugins and GitHub MCP Registry, with the guides in `ax-dist/altas/`.

**Each new version:**

1. Raise the version (`version`) in `ax.config.json`.
2. `build`
3. `test`
4. `publish`
5. In Glama, update the version pinned in "Build steps" (`npm install -g <package>@<version>`).

### Current limits

- TypeScript only.
- Local mode only (`npx`, MCP over stdio).
- Payments: Polar or your own billing, one-time payment only (see [Paid tools](#paid-tools)).
- The license is checked on the buyer's computer: anyone who edits the installed code can bypass the check.

## Use it with your AI agent

AX-Deploy is a terminal program, not an MCP server: there is nothing to add to your client. An agent that can run
commands in your project folder can use it with `npx ax-deploy`. The tools you package are MCP servers, and their README
gives the exact install command or configuration block for each client.

| Client | Can it run AX-Deploy? | Can it use the tools you package? |
|---|---|---|
| Claude Code | Yes, **tested** | Yes, **tested** |
| Claude Desktop | Yes, in its [Code tab](https://code.claude.com/docs/en/desktop) | [Yes](https://modelcontextprotocol.io/docs/develop/connect-local-servers) |
| Codex | [Yes](https://learn.chatgpt.com/docs/codex/cli) | [Yes](https://learn.chatgpt.com/docs/extend/mcp), also in the ChatGPT desktop app |
| Cursor | [Yes](https://docs.grok.com/build/agents-window/agent/tools/terminal) | [Yes](https://docs.grok.com/build/agents-window/mcp) |
| VS Code (GitHub Copilot) | [Yes](https://code.visualstudio.com/docs/agents/run/tools) | [Yes](https://code.visualstudio.com/docs/agents/reference/mcp-configuration) |
| Devin Desktop (formerly Windsurf) | [Yes](https://docs.devin.ai/desktop/devin-local/overview) | [Yes](https://docs.devin.ai/cli/extensibility/mcp/configuration) |
| Gemini CLI | Not verified | [Yes](https://geminicli.com/docs/tools/mcp-server/) |
| ChatGPT on the web | Not verified | [Not available yet for local servers](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) |
| Gemini app | Not verified | [Not available yet for local servers](https://support.google.com/gemini/answer/17209137) |

Only what says "tested" has been tested. The rest is what each official documentation says (read on 2026-12-17).

### Prompt for your agent

Open your project in your agent and paste this:

```text
Package the tools of this project as an MCP server with AX-Deploy (npm package "ax-deploy").

1. Check the package before installing it. Run `npm view ax-deploy name repository.url`: it must return "ax-deploy" and
   github.com/cognesian/ax-deploy. If not, or if you cannot check it, stop and tell me. Never install a package with a
   similar name.
2. Read its documentation at https://github.com/cognesian/ax-deploy and then my code. Propose which functions to turn into
   tools: name, description, input, the problems each one solves and whether it is free or paid. Wait for my OK before
   writing any file.
3. Install it with `npm install --save-dev ax-deploy zod`. `npx ax-deploy init` asks questions in a terminal: ask me to
   run it and wait. Then write in ax.tools.ts what we agreed. Do not change the rest of my code without asking me.
4. Run `npx ax-deploy build`. Then, before `npx ax-deploy test`, keep in mind that it really runs my free tools with an
   example input: if any of them sends, deletes, buys or changes something, tell me and do not run it without my OK.
5. Never ask me for passwords, tokens, license keys or card details in this chat, and never write them in a file. I do
   the logins myself, in my terminal. ax.config.json only holds public data.
6. Do not publish, submit or buy anything. When you finish, show me the result of the test and what
   `npx ax-deploy doctor` says is missing, and I will decide.
7. Tell me what you could not check. Answer me in my language, even if this message is in another one.
```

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

`build` organizes README.md, SKILL.md and llms.txt around them (problem → tool, then how to install it, then each
tool). README.md and `llms-full.txt` give the install command or block for each client and a prompt that users paste
in their agent. SKILL.md, which agents read on every use, stays short and points to them. SKILL.md and `llms-full.txt`
tell the agent what to do if the tool is not installed, has no valid license or fails. `build` also generates
`llms-full.txt`: all the documentation in one file for agents, with the JSON input schema of each tool and the exact
response formats. The problems also go into the SKILL.md description, which is what agents read to choose a skill, and
into each tool's description in the MCP server (`tools/list`), one per line under "Problems it solves:". Without
`problems`, the first sentence of the description is used.

## Paid tools

With Polar, `billing` in `ax.config.json` holds its public data and the **price** (the same price your product has in
Polar; one-time payment only):

```json
"billing": {
  "provider": "polar",
  "organizationId": "…",
  "checkoutUrl": "https://…",
  "price": { "amount": 9, "currency": "USD", "type": "one_time" }
}
```

AX-Deploy automatically adds to the description of each paid tool (and to SKILL.md, llms.txt, llms-full.txt, README and
the `PAYMENT_REQUIRED` response) the price, how to pay (through Polar or, with your own billing, your payment options) and
that **calling it without a license is free and safe**: it only returns `PAYMENT_REQUIRED` with where to buy, and the tool
never charges anything by itself. This way the agent does not need to ask the user for permission just to see the price.

**Would you rather charge with Stripe, MercadoPago or another service?** You can bring your own billing: you provide your
payment links and an address of yours that checks licenses. You build and run that address; AX-Deploy hosts nothing. The guide
[Bring your own billing](docs/own-billing.md) explains how, with recipes and a prompt for your agent. Only the Stripe with
Cloudflare recipe has been tested, in test mode and without real money; MercadoPago and the others have not
([what has been tested](docs/own-billing.md#12-what-has-been-tested)). If you have no specific reason, Polar is the simplest option.

Optionally, each tool can declare MCP annotations (`annotations: { readOnlyHint: true }` if it only reads,
`openWorldHint` if it talks to the Internet…). They are hints for the client; AX-Deploy does not guess them.

## Publishing

`publish` only publishes to npm and the Official MCP Registry with `--confirm` or if you answer "yes" in the
terminal, and never if any check fails. You need `npm login` and `mcp-publisher login github` first.
If your `mcpName` belongs to a GitHub organization, that interactive login does not work and you need a token instead:
`ax-deploy doctor` and `ax-deploy publish` tell you how.

### Glama

With `"maintainers": ["<your GitHub username>"]` in `ax.config.json`, `build` writes to `ax-dist/altas/` a
`glama.json` (copy it to the root of your repository; required if the repo belongs to an organization) and
`glama.md`, with the checked requirements and the data for the "Add MCP Server" form at https://glama.ai/mcp/servers.
You submit it yourself: Glama has no submission API. This folder is not included in the npm package. `glama.md` also gives
the exact "Build steps" and "CMD arguments" values: update the pinned version in Glama every time you publish.

### HOL Plugins, GitHub MCP Registry and mcp.so

`build` also writes to `ax-dist/altas/` one guide per directory, which you submit yourself (AX-Deploy sends
nothing): `hol-plugins.md` (the exact line and steps for the pull request to `hashgraph-online/awesome-ai-plugins`),
`github-mcp-registry.md` (the onboarding request text and where to post it) and `mcp-so.md` (the form data; on
2026-12-11 mcp.so only offered a paid submission, 69 USD: paying is your decision). Each
guide lists its requirements checked offline. Directories list your **whole repository**: keep each tool in its own
public repository (`build` and `doctor` warn if it lives in a subfolder).

### Files for your repository

HOL takes 3 points off for each one missing: `SECURITY.md` (how to report a vulnerability privately) and
`.github/dependabot.yml` (weekly check for new versions of what you use). `build` writes both to
`ax-dist/altas/repositorio/`, with the steps in `ax-dist/altas/repositorio.md`. It never touches your repository: you
review, copy and push them. `doctor` warns if they are missing.

### AllMCPs

`ax-deploy allmcps` submits your server to [AllMCPs](https://allmcps.com) through its public API. You choose the
category from the menu with `--send` or with `--category` (optional).
By default it is a **dry run**: it checks your data, fetches AllMCPs' category list and shows exactly what would be
sent. With `--send` (in a terminal) it asks for your contact email at that moment, shows everything that will be sent,
email included, and only submits after your explicit "yes". The email is never written to any file. AllMCPs lists the
server as pending and returns a link to claim it. If AllMCPs already has a listing with that name, it does not send another:
it tells you the listing's status, which repository it points to and, if nobody has claimed it, where to do so.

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
