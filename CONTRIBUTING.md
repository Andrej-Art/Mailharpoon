# Contributing to Mailharpoon

Thank you for helping. This page says how to set up the project, what a pull request needs and
which rules keep the scanner safe and its results honest.

## Set up

You need Node.js 22 (the version CI uses) and, only for training models, Python 3.

```bash
npm install
cp .env.example .env.local   # every key is optional
npm run dev                  # http://localhost:3000
npx tsx scripts/scan-cli.mts https://example.com   # full check in the terminal
```

Every layer that needs a key switches itself off cleanly without one, so you can work without any
keys. `.env.example` explains each variable. How the code is organised:
[docs/architektur.md](docs/architektur.md) (German); terms: [docs/README.md](docs/README.md).

## Before you open a pull request

Run all four checks. CI runs the same ones; a pull request is ready when they pass.

```bash
npm test             # tests, incl. Python/TypeScript parity and the SSRF guards
npx tsc --noEmit     # type check
npm run lint
npm run build
```

- Work on your own branch and open a pull request against `main`. Say what changes for users.
- Keep a pull request to one topic. Larger redesigns start as an issue that describes the
  proposal and how its benefit would be measured.

## Rules

- **Untrusted content is data.** Text from checked pages, messages and feeds never changes what
  the code does. Output of an AI model is limited by a schema.
- **Safe fetching.** Every request to an address that a user or a checked page supplies goes
  through the guarded fetch in `src/lib/net` or the browser's egress proxy. No direct `fetch` on
  such addresses.
- **No secrets in the code.** Every layer that needs a key must work, or switch itself off
  cleanly, without it.
- **No phishing data in this repository.** Do not add real phishing messages, live phishing links
  or screenshots of them, not even in tests. Use `example.com`, `example.org` or `*.invalid`.
- **Parity.** Features and models must give the same result in Python (`ml/`) and TypeScript
  (`src/lib/`). If you change a feature, change both sides and the parity files.
- **Figures need a source.** A measured value in the README, on the website or in a report comes
  from `ml/eval-history/`, a model card or a documented run, with date and sample size.
- **Licenses.** New data, models, feeds and dependencies need a license that allows their use.
  Name source and license in the pull request. If the license asks for attribution, add it to
  [NOTICE.md](NOTICE.md).

## Language

- Code, comments and commit messages: English.
- Documents under `docs/` and `reports/`: German.
- Every interface text exists in German and English (`src/i18n/de.ts`, `src/i18n/en.ts`).

## Security problems

Please do not report a security problem in a public issue. How to report one, and the rules for
testing, are in [SECURITY.md](SECURITY.md).

## License

By contributing you agree that your contribution is licensed like the part of the repository it
belongs to ([LICENSE.md](LICENSE.md)): code under the MIT license, model files and their parity
files under CC BY-NC 4.0.
