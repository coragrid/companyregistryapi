---
name: company-registration-check
description: Check a counterparty's company registration against official registers with CompanyRegistryAPI.com, powered by Coragrid. Compares the claimed name, registry number, country and signatory with the registered record, its status, lifecycle and current officers, and states what the data cannot prove. Use when the user is about to sign with, pay or onboard a customer, supplier or partner, or mentions KYB or vendor due diligence.
allowed-tools: Bash(curl:*)
metadata:
  author: companyregistryapi.com
---

# Company registration check

Compare what a counterparty says about itself with what its register
published, using the free API of
[CompanyRegistryAPI.com](https://companyregistryapi.com) at
https://api.companyregistryapi.com. It needs no key and no account; its OpenAPI
document is at https://companyregistryapi.com/api/openapi.json. If the `search_companies` and
`get_company` tools of the Company Registry API are connected, use them for
steps 2 and 3: they return the same data.

## 1. Collect the claim

Ask for the registered name, the registry number and the country of
registration, and the signatory's name if a person will sign. Go on with what
you have, and report the rest as not checked.

## 2. Find the record

Search by registry number first, because names repeat:

```bash
curl -sS --get "https://api.companyregistryapi.com/v1/search" --data-urlencode "q=<registry number>" -d jurisdiction=FI -d limit=10
```

- `jurisdiction` is the country of registration, or a subdivision such as
  `CA-QC`. Set it: a company that is also registered abroad can have a second
  record there, under the same name and with other facts.
- `address_country` filters by address instead. Use it only when the country of
  registration is unknown.
- Nothing found: try a VAT number without its country prefix, then the start of
  the name without the legal form. `q` takes 3 to 64 characters and matches the
  start of a name; it does not correct spelling or accents.
- Several records fit: show them to the user and let the user pick. Results
  come in name order, not by relevance, so the first is not the best.

## 3. Read the record

```bash
curl -sS -D - "https://api.companyregistryapi.com/v1/companies/<id>"
```

Compare the fields of `data`:

| Claim | Field | How to read it |
| --- | --- | --- |
| Name | `name` | Report any difference, the legal form included |
| Number | `identifiers` | An entry whose `country_scope` names another country than the claim is a registration abroad: report **differs**, even when the value is the same. `role: root` is the number the record was created from; `status: ended` is a former number |
| Country of registration | `country_scope` of the first identifier that has one | `country_code` is the address country and can differ |
| In business | `company_status` | `category` is `active`, `inactive` or `unknown`; quote `local_name`, the register's own words |
| A company of its own | `branch` | `true` means the register calls the record a branch |
| Current record | `lifecycle.status` | `redirected`: read `canonical_id` instead. `split`: read `successor_ids`. `tombstoned`: withdrawn. `restricted`: unavailable here |
| Age of the facts | `as_of_date`, `register_check` | The day the register was last observed, and the latest check with it |

Reading a company can start a check with its register. When
`register_check.status` is `pending`, wait the seconds in the `Retry-After`
header, or a few seconds without one, and read the company once more with the
request above: the `get_company` tool would repeat its first answer.
`completed` has an `outcome`: `verified` means the register answered with the
record at `checked_at`; `not_found` means it returned no record, so tell the
user that first. Any other status leaves the facts as old as `as_of_date`.

## 4. Look for the signatory

```bash
curl -sS "https://api.companyregistryapi.com/v1/companies/<id>/officers"
```

Each officer has a `name` and, where published, `roles`, `appointed_on` and
the `source`. An empty list means no officers are available here, not that the
company has none, and `has_more: true` means the list is incomplete. Officers
are people: use their names for this check only.

## 5. Report

Give one line per claim: **matches**, **differs** (show both values) or **not
checked** (say why). Then give the company's permanent ID (`co_...`), its
`as_of_date`, the source of the officers and "Powered by Coragrid". A missing
field is unknown; never fill it in.

Always add what this check cannot show:

- that the person you deal with acts for the company, or that an officer may
  sign alone;
- owners, finances, sanctions, bank details or street address;
- that a company without a record does not exist: coverage depends on the
  connected registers.

It is a first lookup, not an official register extract. For a legal,
financial or compliance decision, the user must confirm the facts in the
company's own register.

## Limits and errors

Make at most 60 requests per minute. On `429` or `503`, wait the seconds in
`Retry-After`, or a few seconds without one, and try again, at most twice.
Errors are JSON with a `code` and a `detail`: `invalid_request` names the
parameter to fix, and `not_found` means no company is visible under that ID.
