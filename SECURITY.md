# Security policy

Mailharpoon is a private, non-commercial project (see the
[imprint](https://mailharpoon.vercel.app/en/impressum)). This page says how to report a security
problem and what to expect.

## How to report

Please do not report a security problem in a public issue, pull request or discussion.

Use the [contact form](https://mailharpoon.vercel.app/en/kontakt), choose the topic "Something else" and
start the message with "Security". Describe the problem and the steps to reproduce it as briefly as
you can; the form takes up to 5,000 characters and no attachments. We will ask for details if we
need them.

The form forwards your message by e-mail through a delivery service; it is not stored on our
server. Do not send passwords, keys, other people's data or personal data you do not need. If you
need to share sensitive details, say so in your first message and we will agree another way. Your
e-mail address and name are used only to answer the report.

Private reporting through GitHub ("Report a vulnerability" in the Security tab) is planned. Once
it is switched on, it becomes the preferred way, and this page will say so.

## Scope

- The code in this repository.
- The hosted service at `mailharpoon.vercel.app`: the website, its API and the MCP endpoint.

Services we use, such as the hosting platform or the AI providers, are out of scope; please
report problems with them to their operators.

## Rules for testing

- No load or denial-of-service tests against the hosted service. Automated scanning of the hosted
  service is not allowed without asking.
- Do not use the hosted service to fetch, probe or attack systems you do not own. Test address
  handling (for example server-side request forgery) only against your own copy.
- Do not access, change or delete data of other users, and stop as soon as you see any.
- No social engineering, phishing or physical attempts against people or accounts.
- For deeper tests, run Mailharpoon yourself (see [CONTRIBUTING.md](CONTRIBUTING.md)) and test
  your own copy.

These rules are not a legal authorisation and not a promise to refrain from legal action. We
cannot speak for third parties such as the hosting platform or AI providers. Testing the hosted
service is at your own risk; for deeper tests run your own copy.

## What to expect

- This is a pilot. We try to answer reports; there is no obligation or deadline.
- There is no bug bounty or other reward.
- Fixed findings may be described publicly once the fix is released. We do not name you unless
  you ask us to; if you ask, we credit you.
