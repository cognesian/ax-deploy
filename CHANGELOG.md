# Changelog

What changes in each version of AX-Deploy, for people who build tools with it.

## 0.4.1 · Clearer publishing

For people who publish with AX-Deploy. **Packages you have already published do not need to be rebuilt**: `build`
generates the same files, except for the AX-Deploy version number in `THIRD_PARTY_NOTICES.txt`.

npm can take several minutes to show a new version, and the Official MCP Registry may reject it until then. AX-Deploy does not
wait for you, but now it explains what happened and how to finish:

- **`publish`**: if the package reaches npm but the registry fails, it says so, lists the steps to finish and exits with code 1.
  Before, it said that nothing had been published and exited with code 0.
- **`publish` again with a version that is already on npm**: it tells you when to finish the registry and when to raise the version.
- **Signing in to the registry**: the instructions depend on whether your GitHub account is personal or an organization. The command
  for organizations works on macOS and Linux, not on Windows.
- **`doctor`**: it warns you if your version is on npm but missing from the registry.
- **Without a connection**, `publish` shows the network error instead of an unrelated npm message.

## 0.4.0 · Bring your own billing

**Packages you have already published do not change by themselves.** To get these improvements, update AX-Deploy
(`npm install --save-dev ax-deploy@latest`), run `build` and `test`, and publish a new version of your package. If you use
Polar, you do not need to change your `ax.config.json`.

### Charge with the service you want

- **Your own billing**, as an alternative to Polar. You provide your payment links and a **validation address**: a web address
  of yours that answers whether a license is valid. AX-Deploy hosts nothing and never asks for your keys. `init` now asks
  which of the two you want.
- **Several payment options** for the same product, from 1 to 5, each with its label, price and link. The agent shows them all
  and the user chooses. One-time payment only.
- **`value`**, an optional field in `defineTool()`: one or two sentences on why the paid tool is worth it. It appears next to
  the price in the `PAYMENT_REQUIRED` response, also with Polar.
- **A guide**, [Bring your own billing](https://github.com/cognesian/ax-deploy/blob/main/docs/own-billing.md), with recipes and a
  prompt for your agent. We corrected it after building a real address by following it. **Only the Stripe with Cloudflare
  recipe has been tested**, in test mode and without real money. MercadoPago, Dodo, LicenseSeat, the Next.js option and delivery
  by email have not: see
  [what has been tested](https://github.com/cognesian/ax-deploy/blob/main/docs/own-billing.md#12-what-has-been-tested).

The limit does not change: the license is checked on the buyer's computer, and anyone who edits the installed code can bypass
the check.

### Fairer to people who already paid

- **24-hour margin**, also with Polar: if a license was already confirmed and the service stops answering, the tool keeps
  working for up to 24 hours. The margin lives in memory: it is lost when the MCP server restarts.
- **Polar: "could not check" is no longer confused with "not valid".** Before, some Polar errors could end up
  asking people who had already paid to buy again.
- **`test --with-license` explains what is wrong** with your own billing: the license does not exist or was copied wrong, it is
  revoked, it has expired, it is for another product, or your address does not answer as it should.

### Better packages for agents and directories

- The generated README and `llms-full.txt` give the exact installation for each client (Claude Code, Claude Desktop, Codex, Cursor,
  VS Code, Devin Desktop and Gemini CLI) and a prompt to paste in the agent. Only Claude Code has been tested; the others
  follow their official documentation.
- `SKILL.md` and `llms-full.txt` tell the agent what to do if the tool is not installed, has no valid license or fails.
- `build` prepares `SECURITY.md` and `.github/dependabot.yml` for your repository, in `ax-dist/altas/repositorio/`. You copy them;
  `doctor` warns if they are missing.
- The Glama kit gives the exact "Build steps" and "CMD arguments" values.
- `allmcps` explains what to do when AllMCPs already has a listing with that name, and `--category` says that it accepts the slug,
  the label or the full name.

### Inside AX-Deploy

- MCP SDK 2.5.0.
- Types and tests run on GitHub on every change, with Node 22 and 24.
- A weekly check warns us if Polar changes the part of its API that we use.

## Earlier versions

0.3.0 and earlier have no notes here. Their history is in the
[commits](https://github.com/cognesian/ax-deploy/commits/main).
