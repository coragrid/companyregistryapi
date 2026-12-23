---
name: company-list-matching
description: Match a list of company names or registry numbers to permanent company IDs and official register records with CompanyRegistryAPI.com, powered by Coragrid. Keeps within the free API's rate limit and marks uncertain rows for review instead of guessing. Use when the user has a CSV, spreadsheet or CRM export of customers, suppliers or prospects to identify, deduplicate or complete with registry data.
allowed-tools: Bash(curl:*)
compatibility: The program needs Python 3 and internet access.
metadata:
  author: companyregistryapi.com
---

# Company list matching

Give every row of the user's list a permanent company ID (`co_...`), or say
that it needs a person. The free API of
[CompanyRegistryAPI.com](https://companyregistryapi.com) at
https://api.companyregistryapi.com needs no key and no account; its OpenAPI
document is at https://companyregistryapi.com/api/openapi.json.

## Before you start

- There is no batch endpoint: each row costs one or two requests, and the limit
  is 60 requests per minute for the whole network address. Tell the user the
  expected time, two to four minutes per 100 rows, and ask before a list of more
  than 500 rows.
- Match lists the user already has. The API terms do not allow copying a
  substantial part of the records to build a competing service or to
  redistribute them as a dataset, or spreading requests over addresses to pass
  the limit.
- Ask for the country and the registry number columns if they exist. A number
  identifies a company; a name often does not.
- Try five rows first and show the result.

## Match

Prepare a CSV file with the columns `name`, `number` and `country` (ISO 3166-1
alpha-2, the address country); `number` and `country` may be empty. Save this
program as `match.py` and run `python3 match.py list.csv matches.jsonl`. It
writes one JSON line per row, and a second run continues after the last
finished row.

```python
import csv, json, os, sys, time, unicodedata
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen

SEARCH = "https://api.companyregistryapi.com/v1/search"


def search(query, country):
    if len(query) < 3:
        return [], True  # too short to search, so not known to be missing
    params = {"q": query[:64], "limit": 25}
    if country:
        params["address_country"] = country
    for _ in range(5):
        time.sleep(1.1)
        try:
            with urlopen(f"{SEARCH}?{urlencode(params)}", timeout=30) as response:
                page = json.load(response)
                return page["data"], page["next_cursor"] is not None
        except HTTPError as error:
            if error.code not in (429, 503):
                raise
            time.sleep(int(error.headers.get("Retry-After") or 30))
    sys.exit("The API stayed busy. Run this again later; finished rows are kept.")


def key(name):
    text = unicodedata.normalize("NFKD", name).casefold()
    return "".join(letter for letter in text if letter.isalnum())


def match(row):
    name, number, country = ((row.get(k) or "").strip() for k in ("name", "number", "country"))
    found, more = [], True
    # When the first finds nothing: the name after a number, or the name without its legal form.
    for query in (number, name) if number else (name, name.rpartition(" ")[0]):
        if query and not found:
            found, more = search(query, country)
            by_number = query == number
    same = found if found and by_number else [c for c in found if key(c.get("name", "")) == key(name)]
    # A search also finds longer numbers, so the one hit must have the row's name too.
    named = not name or any(key(c.get("name", "")) == key(name) for c in same)
    if len(same) == 1 and not more and by_number == bool(number) and named:
        return "matched", same
    return ("review" if found or more else "not_found"), (same or found)[:5]


with open(sys.argv[1], newline="", encoding="utf-8-sig") as source:
    rows = list(csv.DictReader(source))
done = sum(1 for _ in open(sys.argv[2], encoding="utf-8")) if os.path.exists(sys.argv[2]) else 0
with open(sys.argv[2], "a", encoding="utf-8") as target:
    for row in rows[done:]:
        status, companies = match(row)
        keep = ("id", "name", "country_code", "company_status", "legal_form")
        companies = [{k: c[k] for k in keep if k in c} for c in companies]
        print(json.dumps({"row": row, "status": status, "companies": companies}, ensure_ascii=False), file=target, flush=True)
```

## Read the result

- `matched`: one record fits the row's number and name, or the one of the two
  that the row has. Names are compared without case, accents and punctuation. A
  search also finds longer numbers that start with this one, so for a row
  without a name compare the record's `identifiers`.
- `review`: several records fit, only similar names were found, the number and
  the name do not lead to the same record (a new name, a VAT number, a lost
  leading zero), or the value is too short to search (`companies` is empty). Results come in name
  order, not by relevance, so never take the first. Decide with the country,
  `legal_form` and `company_status`, or ask the user. The same name in two
  registers can be one company and its foreign registration.
- `not_found`: the connected registers returned nothing. It is not proof that
  the company does not exist. A search matches the start of a name and does not
  correct spelling or accents (`Skoda` does not find `Škoda`), so check the row
  for a typing error, a missing accent or a trade name.

Read a matched company only when the user needs more than its ID, name and
status, such as its registry numbers or activity codes:

```bash
curl -sS "https://api.companyregistryapi.com/v1/companies/<id>"
```

When `data.lifecycle.status` is `redirected`, store
`data.lifecycle.canonical_id`; a `split` record lists
`data.lifecycle.successor_ids`. These requests count against the same limit.

## Report

Say how many rows were matched, need review and were not found. Store the
permanent ID with each row: names and registry numbers change, the ID does not.
Leave missing values empty, and say "Powered by Coragrid" where you show the
data.
