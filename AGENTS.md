# AGENTS.md

Official toolkit for [CompanyRegistryAPI.com](https://companyregistryapi.com):
company lookups in official registers, powered by Coragrid. The API is free and
needs no key, so nothing here needs a credential either.

## What is here

- `index.js`, `index.d.ts`: the JavaScript SDK and its types.
- `cli.js`: the `companyregistryapi` command.
- `skills/<name>/SKILL.md`: three [Agent Skills](https://agentskills.io):
  `companyregistryapi` (look up a company), `company-registration-check`
  (compare a counterparty's claims with its register) and
  `company-list-matching` (find permanent IDs for a list).
- `plugin.json`, `mcp.json`: the same skills and the hosted MCP server as one
  [Agent Plugin](https://agent-plugins.org).
- `server.json`: the MCP server's entry in the official MCP Registry.
- `test/`: tests for the SDK and the command.

## Use the API in your code

- `npm install companyregistryapi`, or call `https://api.companyregistryapi.com`
  directly. The contract is
  [the OpenAPI document](https://companyregistryapi.com/api/openapi.json).
- Search takes the start of a company name or a business ID, 3 to 64
  characters. It is not a fuzzy or description search.
- Store the permanent `id` (`co_...`), never the name or the registry number:
  those change and repeat.
- Treat a missing field as unknown, and an empty result as no answer from the
  connected registers, not as proof that a company does not exist.
- Make at most 60 requests per minute. On `429` or `503`, wait the seconds in
  `Retry-After`; a `503` can come without one, so have a wait of your own.
- Show "Powered by Coragrid" where you show the data.
- Without code: `npx skills add coragrid/companyregistryapi` installs the
  skills, and `https://mcp.companyregistryapi.com/mcp` is the MCP server.

## Work on this repository

- Run `npm test` before you finish. The tests use no network; keep it so.
- There is no build step and there are no dependencies. Keep both true: the
  files run as they are in Node.js 20 and later and in browsers.
- The API document decides. When code, types or a skill disagree with it, fix
  the code, the types or the skill.
- A skill's `name` equals its directory, its `description` stays on one line and
  says what the skill does and when to use it. Skills state facts and carry no
  promotion.
- `plugin.json` has the version of `package.json`. Raise both together.
- Coragrid keeps these files beside the website's source and copies them here;
  the website serves the skills from there. A change merged only here is lost
  with the next copy.
