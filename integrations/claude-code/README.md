# Mailharpoon link guard for Claude Code

A hook that asks Mailharpoon about every link an agent is about to open, before the page is loaded.

The [MCP server](../../README.md#mcp-server-for-ai-agents) is a tool an agent *may* call. This guard does not depend on the agent's choice: Claude Code runs it before the tool call, and a link Mailharpoon denies is never opened.

| Mailharpoon says | The guard |
|---|---|
| `allow` | does nothing. The normal permission flow continues; the guard never approves a call itself |
| `ask` | hands the decision to the person, with Mailharpoon's summary in the prompt |
| `deny` | blocks the call and gives the agent the reason |
| nothing, because the check failed | hands the decision to the person (configurable) |

When nobody can be asked (permission modes `bypassPermissions` and `dontAsk`, or `MAILHARPOON_STRICT=1`), `ask` becomes `deny`.

## What it covers

- **WebFetch**: the address.
- **Tools of MCP servers** (browsers, fetchers): every argument, at any depth, that is an http(s) link as a whole, such as `url` of a `browser_navigate` tool.
- **Bash**: links that start with `http://` or `https://` in commands that call `curl`, `wget`, `http`/`https` (HTTPie), `xh`, `aria2c`, `lynx`, `w3m`, `links`, `elinks`, `open`, `xdg-open` or `start`, also with a path in front (`/usr/bin/curl`).

Limits you should know:

- Bash is best effort. Not seen: an address without `http://` or `https://` (`curl example.org`), a link built from variables or hidden in a script file, and a link fetched by another program (`python`, `node`, `nc`). Package managers and `git` are left out on purpose.
- An address in an argument that also contains other text is not seen, because prose often mentions links that are not opened.
- WebSearch has no address to check; the links it returns are checked when the agent opens one.
- A hook only sees what Claude Code runs. It does not replace a network filter.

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
        "hooks": [{ "type": "command", "command": "node /path/to/Mailharpoon/integrations/claude-code/scripts/guard.mjs", "timeout": 120 }]
      }
    ]
  }
}
```

Needs Node 18 or newer. The script has no dependencies.

## Settings

Environment variables, or the options of the plugin (`api_key`, `url`, `language`, `on_error`):

| Variable | Default | Meaning |
|---|---|---|
| `MAILHARPOON_API_KEY` | none | Personal key (`mh_live_…`), sent as a bearer token |
| `MAILHARPOON_URL` | `https://mailharpoon.vercel.app` | Base address. Must be https unless it is a local server |
| `MAILHARPOON_LANGUAGE` | `en` | `de` or `en`: language of the reasons |
| `MAILHARPOON_DEPTH` | `deep` | `fast` reads only the address and never loads the page |
| `MAILHARPOON_ON_ERROR` | `ask` | `ask`, `deny` or `allow` when no check was possible. `allow` lets the call through and warns the person |
| `MAILHARPOON_STRICT` | off | `1` turns `ask` into `deny` |
| `MAILHARPOON_SKIP_HOSTS` | none | Comma-separated hosts that are not checked, subdomains included |
| `MAILHARPOON_CACHE` | on | `0` switches off the 15-minute memory of verdicts |

## How a link is checked

1. The fast check reads only the address. If it answers `allow` (a well-known site) or `deny`, that is the verdict.
2. Otherwise the deep check loads the page in Mailharpoon's isolated browser and decides.

Every opened link costs one fast check, and one deep check on top unless the address alone settles it. If the address was doubtful and the deep check fails, the doubt stands and the person decides. A clean verdict is remembered for 15 minutes; doubtful and denied links are asked again every time.

## What leaves your machine

- The link, without credentials (`user:password@`) and without the fragment (`#…`), and the language. Nothing else from the tool call.
- Never: addresses of this machine or network (`localhost`, private and link-local IP ranges, single-label hosts, `.local`, `.internal`, `.lan`, `.home.arpa` and similar), and hosts on `MAILHARPOON_SKIP_HOSTS`.
- The cache stores, for clean links only, a hash of the address and the time under `~/.cache/mailharpoon-guard` (or the plugin's data directory), readable only by you. No address, host or text is stored.

How the service handles what it receives: [privacy policy](https://mailharpoon.vercel.app/en/datenschutz).

## Try it

```bash
printf '%s' '{"hook_event_name":"PreToolUse","permission_mode":"default","tool_name":"WebFetch","tool_input":{"url":"https://paypal-konto-verifizierung.top/login","prompt":"x"}}' \
  | MAILHARPOON_DEPTH=fast node integrations/claude-code/scripts/guard.mjs
```

prints a `deny` decision with the reasons. Tests: `npx vitest run src/lib/__tests__/guard.test.ts`.
