# Evaluation of the MCP server

`evaluation.xml` holds ten questions with one fixed answer each. They show whether a language model that knows nothing but
the two tools `check_url` and `check_message` can use them: pick the right one, pass the right arguments and read the result.
They do not measure how well Mailharpoon detects phishing.

The questions need no network and no key: links only with `depth: "fast"`, messages without links, the AI analysis off. All
links use reserved names and addresses (RFC 2606, RFC 5737), and all messages are invented. Keep it that way when you add one;
this repository is public.

## Check the answers

```bash
npx vitest run src/lib/__tests__/mcp-evaluation.test.ts
```

The test derives every answer by calling the tools and compares it with the file. It runs with `npm test`, so a change to the
checks that makes an answer wrong is noticed. No model is involved.

## Run the evaluation with a model

This calls a paid API with your own key and is never part of the CI. The format is the one of the `mcp-builder` skill, whose
script `scripts/evaluation.py` starts the server and asks the questions
([skill](https://github.com/anthropics/skills/tree/main/skills/mcp-builder), setup in `reference/evaluation.md`). From the
root of this repository, after `npm install`:

```bash
python /path/to/mcp-builder/scripts/evaluation.py evals/mcp/evaluation.xml -m <model id> -t stdio -c npx -a tsx scripts/mcp-stdio.mts
```

Name the model with `-m`: the script's default is an old one. Do not set `MCP_AI`. If you publish a result, name the model, the date and the number of questions.
