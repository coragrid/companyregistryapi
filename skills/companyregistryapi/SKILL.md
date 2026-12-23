---
name: companyregistryapi
description: Look up companies in official trade registers with CompanyRegistryAPI.com, powered by Coragrid. Use when the user asks about a company, a business ID, a company's registry status or legal form, or its current officers.
allowed-tools: Bash(curl:*) Bash(cgd:*)
metadata:
  author: companyregistryapi.com
---

# CompanyRegistryAPI.com company lookups

Answer company questions with registry facts from
[CompanyRegistryAPI.com](https://companyregistryapi.com). The API needs no key and no
account; its OpenAPI document is at https://companyregistryapi.com/api/openapi.json.

## Rules

- Call the JSON endpoints below with curl; do not scrape the HTML pages.
- Refer to companies by their permanent `id` (`co_...`). Names and registry
  numbers change and repeat; the ID does not.
- Say "Powered by Coragrid" wherever you show the data.
- Show unknown and restricted values as such; never fill them in.
- An empty result means the connected registers returned nothing, not that
  the company does not exist.
- Make at most 60 requests per minute. On `429`, wait the number of
  seconds in `Retry-After`.

## Search

```bash
curl -sS --get "https://api.companyregistryapi.com/v1/search" --data-urlencode "q=<start of a name or business ID>" -d address_country=FI -d limit=5
```

- `q` (required): the start of a company name or a business ID, 3 to 64 characters.
- `address_country`: ISO 3166-1 alpha-2 address country such as `FI`; omit it
  to search every country.
- `jurisdiction`: registration jurisdiction such as `CA` or `CA-QC`, matched
  against the registry identifiers; a country code also matches its
  subdivisions. Omit it to search every jurisdiction.
- `limit`: 1 to 25, default 10.
- `cursor`: the previous page's `next_cursor`. Cursors expire; on `400`,
  start again from the first page.

Results are in `data`, in registry name order (the closest completion
first, no relevance score), each with `id`, `name`, `country_code`,
`company_status` and `company_type`; identifiers are on the company
resource, not on search results. `company_status` is an object: its
`category` is `active`, `inactive` or `unknown`, and its `local_name`, when
present, is the register's own wording; read any other category as
`unknown`. When several companies could match, show the candidates with their
address country and let the user pick.

## Company profile

```bash
curl -sS "https://api.companyregistryapi.com/v1/companies/<id>"
```

The company is in `data`; `as_of_date` is when the register was last
observed. When `data.lifecycle.status` is `redirected`, the current record is
`data.lifecycle.canonical_id`; a split record lists
`data.lifecycle.successor_ids`. Follow them and tell the user.

## Current officers

```bash
curl -sS "https://api.companyregistryapi.com/v1/companies/<id>/officers"
```

Each officer in `data` has `name`, `roles`, `appointed_on` and a `source`
with the publishing `system`, its `url` when known, and `observed_at`. Name
the source when you list officers.

## Errors

Errors are problem documents (`application/problem+json`) with `status`, a
stable `code`, `detail` and `retryable`:

- `invalid_request` (400): fix the parameter that `detail` names.
- `not_found` (404): no company is visible under that ID.
- `rate_limited` (429): wait, then retry.
- `upstream_error` (502): the company data service rejected the request;
  retry later or tell the user.
- `upstream_busy` (503): the company data service is busy; wait the
  seconds in `Retry-After`, then retry.
- `upstream_unavailable` (503): temporarily unavailable; retry later or tell
  the user.

## With cgd

When `cgd --output json auth status` succeeds, `cgd` reads the same
companies, with the same IDs, from the Coragrid API under the user's own key.
Always pass `--output json` and keep `--limit` within
`limits.max_search_results`:

```bash
cgd --output json companies search --query "<name or description>" --address-country FI --limit 5
cgd --output json companies get <id>
cgd --output json companies officers <id>
```

`cgd` writes errors to stderr as text; the exit code gives the class: `3`
credential, `4` missing scope, `5` not found, `7` rate limited, `8`
temporarily unavailable.
