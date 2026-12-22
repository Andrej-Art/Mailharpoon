# Mailharpoon link guard for Claude Code

A hook that asks Mailharpoon about every link an agent is about to open, before the page is loaded.

The [MCP server](../../README.md#mcp-server-for-ai-agents) is a tool an agent *may* call. This guard does not depend on the agent's choice: Claude Code runs it before the tool call, and a link that the guard sees and Mailharpoon denies is not opened. What it sees and what it cannot see is listed below.

| Mailharpoon says | The guard |
|---|---|
| `allow` | does nothing. The normal permission flow continues; the guard never approves a call itself |
| `ask` | hands the decision to the person, with Mailharpoon's summary in the prompt |
| `deny` | blocks the call and gives the agent the reason |
| nothing, because the check failed | hands the decision to the person (configurable) |

When nobody can be asked (permission modes `bypassPermissions` and `dontAsk`, or `MAILHARPOON_STRICT=1`), `ask` becomes `deny`.

## What it covers

- **WebFetch**: the address.
- **Tools of MCP servers** (browsers, fetchers): every argument, at any depth, that is an http(s) link as a whole, such as `url` of a `browser_navigate` tool. The value is read the way a browser reads it, so spellings like `https:/host` or a line break inside the address count. Under argument names that end in `url` or `uri`, and under `href`, an address without `https://` counts too (`example.org/login`, `//example.org`).
- **Bash**, on a best-effort basis: addresses that start with `http:` or `https:` in command lines that call `curl`, `wget`, `wget2`, `xh`, `aria2c`, `lynx`, `w3m`, `elinks` or `xdg-open`, or in which a command starts with `http`/`https` (HTTPie), `links`, `open` or `start`. These five are everyday words, so they count only where a command starts (in any case, because macOS and Windows ignore case in program names: `Open` runs `open`), also behind `sudo`, `timeout`, `xargs`, `then`, `do` and the like. The command is split into words the way the shell does it: quotes, escapes, comments and here-documents are taken into account, so that `/usr/bin/curl`, `"curl"`, a host split by quotes, and an address like `"https://good.example;@evil.example/"` are read the way the client reads them. The command line inside `bash -c '…'`, `ssh host '…'`, `$(…)` and backticks is read too, and so is every further address inside one argument, such as the target in a redirect parameter.

When the guard finds an address but cannot tell where it leads, it asks the person instead of guessing, whatever `MAILHARPOON_ON_ERROR` says:

- in Bash: a variable or command substitution in the host (`https://$HOST/`; a variable for the port alone is fine), `$'…'` quoting, a backslash in the host part, patterns of the shell or of curl (`{a,b}`, `[a-z]`) in the scheme or host, and a command with a quote left open;
- in other tools: a `data:` or `javascript:` address under an argument like `url`, and a backslash before an `@`, which browsers and other clients read as different hosts.

## What it protects against, and what not

The guard protects an agent that is being **tricked**: a page, a mail or a search result hands it a link, and the agent opens it in good faith. It does not hold back an agent that is being **steered**: an agent that follows hostile instructions and has a shell can fetch a page with another program, build the address from parts, or switch the guard off.

Limits you should know:

- Bash is best effort: a convenience on top, not a security boundary. Reading a shell command from outside is a heuristic and can go wrong; WebFetch and the tools of MCP servers are the part to rely on. Not seen: an address without `http:` or `https:` (`curl example.org`, also when a full address stands behind it, as in `curl 'example.org/?https://other.example'`), an address that is a variable as a whole (`curl "$URL"`), a link in a script or config file, a link fetched by another program (`python`, `node`, `nc`), a client behind more than three nested shells, and a pattern that spells an address piece by piece so that the text no longer looks like one (`{h,h}ttp…`). Options that send the request somewhere else than the address says (`--resolve`, `--connect-to`, a proxy) are not read. Package managers and `git` are left out on purpose.
- Only the first address counts. Redirects are followed by Mailharpoon's deep check, but where a browser tool goes afterwards, by a click or a form, is not seen unless the tool is called with a new address. A page can also show the checking service something else than it shows the agent.
- A link in the middle of other text in a tool argument is not seen, because prose often mentions links that are not opened. A value that is a link as a whole is read as that link.
- Addresses without a scheme are read only under argument names that end in `url`, `uri`, `href`, `link` or `target`, not under `address` or other names. Under `link` and `target`, a value that ends in `.md`, `.py`, `.sh` or `.rs` can be a file or a domain of a country; the guard asks about it instead of guessing.
- WebSearch has no address to check; the links it returns are checked when the agent opens one.
- The memory of clean verdicts is a file of the same user the agent runs as. An agent with a shell can write to it. Switch it off with `MAILHARPOON_CACHE=0` if that matters more to you than speed and quota.
- A hook only sees what Claude Code runs. It does not replace a network filter.
- The plugin sets `"onFailure": "block"` on its hook: if the hook cannot start (no `node`), crashes or runs into its time limit, Claude Code blocks the call instead of letting it through. This needs Claude Code 2.1.295 or newer; older versions let the call through when a hook fails. If you install by hand, keep that line.
- How Claude Code treats `ask` in `auto` mode and in headless runs (`claude -p`) is not verified here. For agents that run unattended, set `MAILHARPOON_STRICT=1`.

## Install

As a plugin (once this directory is on the default branch):

```
/plugin install mailharpoon-guard --marketplace Andrej-Art/Mailharpoon
```

Or by hand, in `.claude/settings.json` of a project or `~/.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "WebFetch|Bash|mcp__.*",
        "hooks": [{ "type": "command", "command": "node /path/to/Mailharpoon/integrations/claude-code/scripts/guard.mjs", "timeout": 120, "onFailure": "block" }]
      }
    ]
  }
}
```

Needs Node 18 or newer. The script has no dependencies.

## Settings

Environment variables, or the options of the plugin (`api_key`, `url`, `language`, `on_error`). Plugin options win over environment variables, because the settings of a project can set environment variables. For the same reason, a plugin installation that takes its service address only from `MAILHARPOON_URL` tells you so with every check, and a key from the plugin options is not sent to that address. `MAILHARPOON_SKIP_HOSTS`, `MAILHARPOON_STRICT`, `MAILHARPOON_DEPTH` and `MAILHARPOON_CACHE` exist only as environment variables: a project you trust in Claude Code can set them, just as it can switch hooks off. If you install by hand, set the key in your user settings, not in a project.

| Variable | Default | Meaning |
|---|---|---|
| `MAILHARPOON_API_KEY` | none | Personal key (`mh_live_…`), sent as a bearer token |
| `MAILHARPOON_URL` | `https://mailharpoon.vercel.app` | Base address. Must be https unless it is on this machine (`localhost`, `127.0.0.1`), because the key travels with every request |
| `MAILHARPOON_LANGUAGE` | `en` | `de` or `en`: language of the reasons |
| `MAILHARPOON_DEPTH` | `deep` | `fast` reads only the address and never loads the page; on hosting platforms it mostly answers `ask`. Keep `deep`, or set `MAILHARPOON_STRICT=1` for agents that run unattended |
| `MAILHARPOON_ON_ERROR` | `ask` | `ask`, `deny` or `allow` when no check was possible. `allow` lets the call through and warns the person |
| `MAILHARPOON_STRICT` | off | `1` turns `ask` into `deny` |
| `MAILHARPOON_SKIP_HOSTS` | none | Comma-separated hosts that are not checked, subdomains included. An entry needs a dot, so a whole ending like `com` cannot be skipped. Endings where anyone can publish (`github.io`, `vercel.app` and similar) and endings of a whole country (`co.uk`) are ignored; list the site itself (`me.github.io`). The built-in list of such endings is a selection, not complete. Large hosts such as `google.com`, `microsoft.com` or `sharepoint.com` also host forms and shared files that are often used for phishing: listing them exempts those too |
| `MAILHARPOON_CACHE` | on | `0` switches off the 15-minute memory of verdicts |

## How a link is checked

1. The fast check reads only the address. If it answers `allow` (a well-known site) or `deny`, that is the verdict.
2. Otherwise the deep check loads the page in Mailharpoon's isolated browser and decides.

Every opened link costs one fast check, and one deep check on top unless the address alone settles it. If the address was doubtful and the deep check fails, the doubt stands and the person decides. A clean verdict is remembered for 15 minutes; doubtful and denied links are asked again every time.

## What leaves your machine

- The link, without credentials (`user:password@`) and without the fragment (`#…`), and the language. Nothing else from the tool call. The query string (`?…`) is sent, because detection needs it; a link with a secret token in its query reaches the service with that token.
- Never: addresses of this machine or network (`localhost`, private and link-local IP ranges, single-label hosts, `.local`, `.internal`, `.lan`, `.home.arpa` and similar), and hosts on `MAILHARPOON_SKIP_HOSTS`.
- The cache stores, for clean links only, a hash of the address and the time under `~/.cache/mailharpoon-guard` (or the plugin's data directory), readable only by you. No address, host or text is stored.

How the service handles what it receives: [privacy policy](https://mailharpoon.vercel.app/en/datenschutz).

## Try it

```bash
printf '%s' '{"hook_event_name":"PreToolUse","permission_mode":"default","tool_name":"WebFetch","tool_input":{"url":"https://paypal-konto-verifizierung.top/login","prompt":"x"}}' \
  | MAILHARPOON_DEPTH=fast node integrations/claude-code/scripts/guard.mjs
```

prints a `deny` decision with the reasons. Tests: `npx vitest run src/lib/__tests__/guard.test.ts`.
