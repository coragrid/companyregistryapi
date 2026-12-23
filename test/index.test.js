import assert from "node:assert/strict";
import { test } from "node:test";

import { CompanyRegistryAPI, CompanyRegistryAPIError } from "../index.js";

const PAGE = { object: "list", data: [{ id: "co_1" }], next_cursor: null };

/** A client whose `fetch` gives these answers in turn and records each URL. */
function client(answers, options) {
  const urls = [];
  const api = new CompanyRegistryAPI({
    baseUrl: "https://api.test/",
    fetch: async (url) => {
      urls.push(url);
      const [body, init] = answers.shift();
      const text = typeof body === "string" ? body : JSON.stringify(body);
      return new Response(text, init);
    },
    ...options,
  });
  return { api, urls };
}

test("requests follow the contract and answers come back unchanged", async () => {
  const { api, urls } = client([[PAGE], [{ data: {} }], [{ data: [] }]]);
  const options = { address_country: "FI", limit: 5, cursor: undefined };
  assert.deepEqual(await api.search("Åland & co", options), PAGE);
  await api.company("co_1");
  await api.officers("../co_1");
  assert.deepEqual(urls, [
    "https://api.test/v1/search?q=%C3%85land+%26+co&address_country=FI&limit=5",
    "https://api.test/v1/companies/co_1",
    "https://api.test/v1/companies/..%2Fco_1/officers",
  ]);
});

test("searchAll follows next_cursor and requests a page only when it is read", async () => {
  const { api, urls } = client([[{ ...PAGE, next_cursor: "c2" }], [PAGE]]);
  const companies = api.searchAll("example", { limit: undefined });
  await companies.next();
  assert.equal(urls.length, 1);
  await companies.next();
  assert.equal((await companies.next()).done, true);
  assert.deepEqual(urls, [
    "https://api.test/v1/search?q=example&limit=25",
    "https://api.test/v1/search?q=example&limit=25&cursor=c2",
  ]);
});

test("a problem document becomes a typed error", async () => {
  const problem = {
    status: 429,
    detail: "Slow down.",
    code: "rate_limited",
    retryable: true,
    request_id: "req_1",
  };
  const { api } = client([
    [problem, { status: 429, headers: { "retry-after": "7" } }],
  ]);
  await assert.rejects(api.search("example"), (error) => {
    assert.ok(error instanceof CompanyRegistryAPIError);
    assert.equal(error.message, "Slow down.");
    const { status, code, retryable, retryAfter, requestId } = error;
    assert.deepEqual(
      [status, code, retryable, retryAfter, requestId],
      [429, "rate_limited", true, 7, "req_1"],
    );
    return true;
  });
});

test("an answer that is not JSON is an error, whatever its status", async () => {
  const { api } = client([
    ["<html>", { status: 502 }],
    ["<html>", { status: 200 }],
  ]);
  const code = "unexpected_response";
  await assert.rejects(api.company("co_1"), { code, retryable: true });
  await assert.rejects(api.company("co_1"), { code, retryable: false });
});

test("retries wait for Retry-After or an abort, and only for retryable answers", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const busy = [
    { code: "upstream_busy", retryable: true },
    { status: 503, headers: { "retry-after": "5" } },
  ];
  const { api, urls } = client([busy, [PAGE]], { retries: 1 });
  const page = api.search("example");
  await new Promise(setImmediate);
  t.mock.timers.tick(4_999);
  await new Promise(setImmediate);
  assert.equal(urls.length, 1);
  t.mock.timers.tick(1);
  assert.deepEqual(await page, PAGE);

  const controller = new AbortController();
  const stopped = client([busy], { retries: 1 });
  const waiting = stopped.api.company("co_1", { signal: controller.signal });
  await new Promise(setImmediate);
  controller.abort(new Error("Stopped."));
  await assert.rejects(waiting, { message: "Stopped." });

  const missing = [{ code: "not_found", retryable: false }, { status: 404 }];
  const long = [busy[0], { status: 503, headers: { "retry-after": "600" } }];
  for (const answer of [missing, long]) {
    const refused = client([answer], { retries: 3 });
    await assert.rejects(refused.api.company("co_1"), CompanyRegistryAPIError);
    assert.equal(refused.urls.length, 1);
  }
});
