# Security policy

Mailharpoon is a pilot run by one person. This page says how to report a security problem and
what to expect.

## How to report

Please do not report a security problem in a public issue, pull request or discussion.

Use the [contact form](https://mailharpoon.vercel.app/en/kontakt), choose the topic "Other" and
start the message with "Security". Describe the problem and the steps to reproduce it as briefly as
you can; the form takes up to 5,000 characters and no attachments. We will ask for details if we
need them.

Private reporting through GitHub ("Report a vulnerability" in the Security tab) is planned. Once
it is switched on, it becomes the preferred way, and this page will say so.

## Scope

- The code in this repository.
- The hosted service at `mailharpoon.vercel.app`: the website, its API and the MCP endpoint.

Services we use, such as the hosting platform or the AI providers, are out of scope; please
report problems with them to their operators.

## Rules for testing

- No load or denial-of-service tests against the hosted service, and no automated scanning that
  sends a large number of requests.
- Do not access, change or delete data of other users, and stop as soon as you see any.
- No social engineering, phishing or physical attempts against people or accounts.
- For deeper tests, run Mailharpoon yourself (see [CONTRIBUTING.md](CONTRIBUTING.md)) and test
  your own copy.

## What to expect

- This is a pilot without guaranteed response times. We aim to answer every report.
- There is no bug bounty or other reward.
- Fixed findings may be described publicly once the fix is released, without naming you unless
  you ask us to.
