#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { CompanyRegistryAPI, CompanyRegistryAPIError } from "./index.js";

const HELP = `Look up companies in official registers through the free CompanyRegistryAPI.com API.

Usage:
  companyregistryapi search <text>     Companies whose name or business ID starts with the text
  companyregistryapi company <id>      One company by its permanent ID (co_...)
  companyregistryapi officers <id>     A company's current officers and their sources

Search options:
  --country <code>        Address country, such as FI
  --jurisdiction <code>   Registration jurisdiction, such as CA or CA-QC
  --limit <1-25>          Results per page, 10 by default
  --cursor <cursor>       The next page: next_cursor of the previous one

Options:
  --json                  Print the API's JSON, the default when output is not a terminal
  -h, --help              Print this help
  -v, --version           Print the version

Exit codes:
  0 success, 2 invalid arguments, 5 no company visible under that ID, 7 rate limited,
  8 temporarily unavailable, 1 any other failure

No key is needed. Documentation: https://companyregistryapi.com/api
`;

const SEARCH_OPTIONS = {
  country: { type: "string" },
  jurisdiction: { type: "string" },
  limit: { type: "string" },
  cursor: { type: "string" },
};
const EXIT_CODES = { invalid_request: 2, not_found: 5, rate_limited: 7 };
const TIMEOUT_MS = 30_000;

class UsageError extends Error {}

// A reader that stops early, such as `head`, is not a failure.
process.stdout.on("error", (error) => {
  if (error.code !== "EPIPE") throw error;
});

try {
  const output = await run(process.argv.slice(2));
  process.stdout.write(output);
} catch (error) {
  process.exitCode = report(error);
}

async function run(args) {
  const { values, positionals } = parse(args);
  if (values.help) return HELP;
  if (values.version) {
    const manifest = readFileSync(new URL("package.json", import.meta.url));
    return `${JSON.parse(manifest).version}\n`;
  }
  const [command, ...words] = positionals;
  const text = words.join(" ");
  const read = { __proto__: null, search, company, officers }[command];
  if (!read) {
    throw new UsageError(
      command ? `Unknown command: ${command}` : "Name a command.",
    );
  }
  if (!text) throw new UsageError(`${command} needs one more argument.`);
  const misplaced = Object.keys(SEARCH_OPTIONS).find((name) => values[name]);
  if (command !== "search" && misplaced) {
    throw new UsageError(`--${misplaced} belongs to search.`);
  }
  const api = new CompanyRegistryAPI();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const [document, lines] = await read(api, text, values, signal);
  if (values.json || !process.stdout.isTTY) {
    return `${JSON.stringify(document, null, 2)}\n`;
  }
  // Register text goes to a terminal: control characters must not reach it.
  return `${[...lines, "", document.attribution].join("\n")}\n`.replace(
    /[^\P{Cc}\n]/gu,
    " ",
  );
}

function parse(args) {
  try {
    return parseArgs({
      args,
      allowPositionals: true,
      options: {
        ...SEARCH_OPTIONS,
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
}

async function search(api, text, values, signal) {
  const page = await api.search(text, {
    address_country: values.country,
    jurisdiction: values.jurisdiction,
    limit: values.limit,
    cursor: values.cursor,
    signal,
  });
  const lines = page.data.map((company) =>
    [
      company.id,
      company.country_code ?? "--",
      (status(company) ?? "unknown").padEnd(8),
      company.name ?? "(no name)",
    ].join("  "),
  );
  if (lines.length === 0) lines.push("No matching companies.");
  if (page.next_cursor)
    lines.push("", `Next page: --cursor ${page.next_cursor}`);
  return [page, lines];
}

async function company(api, id, _values, signal) {
  const envelope = await api.company(id, { signal });
  const { data } = envelope;
  const { lifecycle, register_check: check } = data;
  const rows = [
    ["Name", data.name],
    ["ID", data.id],
    ["Record", lifecycle.status],
    ["Current ID", lifecycle.canonical_id],
    ["Successors", lifecycle.successor_ids?.join(", ")],
    ["Status", status(data)],
    ["Register's status", data.company_status?.local_name],
    ["Country", data.country_code],
    ["Legal form", data.legal_form ?? data.company_type],
    ...(data.identifiers ?? []).map((identifier) => [
      identifier.scheme,
      [identifier.value, identifier.country_scope, identifier.status]
        .filter(Boolean)
        .join(", "),
    ]),
    ["Observed", data.as_of_date],
    [
      "Register check",
      check &&
        [check.outcome ?? check.status, check.checked_at]
          .filter(Boolean)
          .join(", "),
    ],
  ];
  const lines = rows
    .filter(([, value]) => value)
    .map(([label, value]) => `${label.padEnd(26)}${value}`);
  return [envelope, lines];
}

async function officers(api, id, _values, signal) {
  const page = await api.officers(id, { signal });
  const lines = page.data.map((officer) =>
    [
      officer.name,
      officer.roles?.join(", "),
      officer.appointed_on && `since ${officer.appointed_on}`,
      `source: ${officer.source.url ?? officer.source.system}`,
    ]
      .filter(Boolean)
      .join("; "),
  );
  if (lines.length === 0) lines.push("No current officers are listed.");
  if (page.has_more) lines.push("", "The register lists more officers.");
  return [page, lines];
}

/** Coragrid's reading of the status; older answers carry a plain string. */
function status({ company_status: value }) {
  return typeof value === "string" ? value : value?.category;
}

/** Explains a failure on stderr and returns the exit code. */
function report(error) {
  if (error instanceof UsageError) {
    process.stderr.write(`${error.message}\n\n${HELP}`);
    return 2;
  }
  if (error instanceof CompanyRegistryAPIError) {
    const hints = [
      error.code,
      error.requestId,
      error.retryAfter && `retry after ${error.retryAfter} s`,
    ].filter(Boolean);
    process.stderr.write(`${error.message} (${hints.join(", ")})\n`);
    return EXIT_CODES[error.code] ?? (error.retryable ? 8 : 1);
  }
  // `fetch` hides why a connection failed in its cause, which has a code but
  // no message when the host has several addresses and none answers.
  const { cause } = error;
  process.stderr.write(`${cause?.message || cause?.code || error.message}\n`);
  return error.name === "TimeoutError" || cause ? 8 : 1;
}
