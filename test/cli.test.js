import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../cli.js", import.meta.url));
const STUB = new URL("stub-fetch.js", import.meta.url).href;
const PAGE = {
  object: "list",
  data: [
    {
      id: "co_014d2pf2dbsqqg28t5cy4tqkff",
      name: "Example \u001b[31mRobotics Oy",
      country_code: "FI",
      company_status: { local_name: "active", category: "active" },
    },
  ],
  next_cursor: "c2",
  attribution: "Powered by Coragrid",
};

function run(args, answer = {}) {
  return spawnSync(process.execPath, ["--import", STUB, CLI, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      ANSWER: JSON.stringify({ status: 200, body: PAGE, ...answer }),
    },
  });
}

test("piped output is the API's JSON", () => {
  const { status, stdout, stderr } = run([
    "search",
    "example",
    "robotics",
    "--country",
    "FI",
    "--limit",
    "5",
  ]);
  assert.equal(status, 0);
  assert.deepEqual(JSON.parse(stdout), PAGE);
  assert.equal(
    stderr,
    "GET https://api.companyregistryapi.com/v1/search?q=example+robotics&address_country=FI&limit=5\n",
  );
});

test("a terminal gets lines without control characters, and --json the JSON", () => {
  const { stdout } = run(["search", "example"], { tty: true });
  assert.match(stdout, /^co_014d2pf2dbsqqg28t5cy4tqkff {2}FI {2}active/);
  assert.match(stdout, /--cursor c2\n\nPowered by Coragrid\n$/);
  assert.ok(!stdout.includes("\u001b"));
  const json = run(["search", "example", "--json"], { tty: true });
  assert.deepEqual(JSON.parse(json.stdout), PAGE);
});

test("failures explain themselves on stderr with their own exit codes", () => {
  const failed = (status, code, retryable) =>
    run(["company", "co_1"], {
      status,
      body: { status, code, retryable, detail: "What happened." },
    });
  for (const [result, exit] of [
    [failed(400, "invalid_request", false), 2],
    [failed(404, "not_found", false), 5],
    [failed(429, "rate_limited", true), 7],
    [failed(503, "upstream_unavailable", true), 8],
    [failed(500, "surprise", false), 1],
  ]) {
    assert.equal(result.status, exit);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /What happened\./);
  }
});

test("wrong usage sends no request", () => {
  for (const args of [
    [],
    ["find", "x"],
    ["toString", "x"],
    ["search"],
    ["search", "x", "--nope"],
    ["company", "co_1", "--limit", "5"],
  ]) {
    const { status, stdout, stderr } = run(args);
    assert.equal(status, 2, args.join(" "));
    assert.equal(stdout, "");
    assert.match(stderr, /Usage:/);
    assert.doesNotMatch(stderr, /GET /);
  }
  assert.match(run(["--help"]).stdout, /Usage:/);
  assert.match(run(["--version"]).stdout, /^\d+\.\d+\.\d+\n$/);
});
