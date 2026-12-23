# CompanyRegistryAPI.com for JavaScript and the command line

Search companies in official registers and read their profiles and current
officers through the free [CompanyRegistryAPI.com API](https://companyregistryapi.com/api).
Every operation is a read, and no key or account is needed.

```bash
npm install companyregistryapi
```

The package has no dependencies. It runs on Node.js 20 or later and in
browsers, and includes TypeScript types.

## JavaScript

```js
import { CompanyRegistryAPI } from "companyregistryapi";

const api = new CompanyRegistryAPI();

const page = await api.search("example", { limit: 5 });
for (const company of page.data) console.log(company.id, company.name);
console.log(page.attribution);

const [first] = page.data;
if (first) {
  const { data } = await api.company(first.id);
  const officers = await api.officers(first.id);
  console.log(data.legal_form, officers.data.length);
}
```

| Method | Answer |
| --- | --- |
| `search(query, options)` | One page of companies whose name or business ID starts with `query`, 3 to 64 characters |
| `searchAll(query, options)` | The same companies one by one, over every page (`for await`) |
| `company(id)` | One company by its permanent ID, with its identifiers |
| `officers(id)` | The company's current officers and their sources |

Answers are the API's own, unchanged, with the field names of the
[OpenAPI document](https://companyregistryapi.com/api/openapi.json). The search
options are the API's parameters: `address_country`, `jurisdiction`, `limit`
and `cursor`. Each method also takes a `signal` to cancel it. Names and
registry numbers change and repeat, so store the permanent `id`.

### Errors and limits

An error answer throws a `CompanyRegistryAPIError` with `status`, `code`,
`retryable`, `retryAfter` (seconds) and `requestId`:

```js
import { CompanyRegistryAPI, CompanyRegistryAPIError } from "companyregistryapi";

const api = new CompanyRegistryAPI({ retries: 2 });
try {
  await api.company("co_00000000000000000000000009");
} catch (error) {
  if (!(error instanceof CompanyRegistryAPIError)) throw error;
  if (error.code !== "not_found") throw error;
  console.log("No company is visible under that ID");
}
```

The API allows a [limited number of requests a minute](https://companyregistryapi.com/api)
for each address, and `searchAll` spends one per page, 25 companies unless `limit`
is smaller. With
`retries` set, a retryable answer is tried again after the wait the API asks
for; without it, the error is thrown at once.

## Command line

```bash
npx companyregistryapi search example --limit 5
npx companyregistryapi company COMPANY_ID
npx companyregistryapi officers COMPANY_ID --json
```

Replace `COMPANY_ID` with an ID from the search, such as `co_...`. Output is
text in a terminal, and the API's JSON when it is piped or `--json` is given.
`--help` lists the options. Errors go to stderr, and the exit code says what
happened:

| Code | Meaning |
| ---: | --- |
| `0` | Success, also when a search finds nothing |
| `1` | Any other failure |
| `2` | Invalid arguments; correct the command |
| `5` | No company is visible under that ID |
| `7` | Rate limited; wait and try again |
| `8` | Temporarily unavailable; try again |

## Agents

[AGENTS.md](AGENTS.md) tells a coding agent how to use the API and this
repository. The same lookups are available as agent skills
(`npx skills add coragrid/companyregistryapi`), and search and profiles also as
tools of a remote [MCP server](https://companyregistryapi.com/mcp-server) at
`https://mcp.companyregistryapi.com/mcp`.

## Attribution and license

Show "Powered by Coragrid" wherever you display the data
([terms](https://companyregistryapi.com/terms-of-service)). The code is licensed
under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option.
