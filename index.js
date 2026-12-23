/** Statuses that may succeed later when the answer is not a problem document. */
const RETRYABLE = [429, 502, 503, 504];
/** Seconds: a longer requested wait is reported to the caller instead. */
const LONGEST_WAIT = 60;

/** An answer other than the requested document. */
export class CompanyRegistryAPIError extends Error {
  constructor(status, problem, retryAfter) {
    super(problem?.detail ?? `The API answered with HTTP status ${status}.`);
    this.name = "CompanyRegistryAPIError";
    this.status = status;
    this.code = problem?.code ?? "unexpected_response";
    this.retryable = problem?.retryable ?? RETRYABLE.includes(status);
    this.retryAfter = retryAfter;
    this.requestId = problem?.request_id;
  }
}

/** A client of the free API. Answers are the API's own documents, unchanged. */
export class CompanyRegistryAPI {
  #baseUrl;
  #fetch;
  #retries;

  constructor({
    baseUrl = "https://api.companyregistryapi.com",
    fetch = globalThis.fetch,
    retries = 0,
  } = {}) {
    this.#baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.#fetch = fetch;
    this.#retries = retries;
  }

  /** One page of companies whose name or business ID starts with `query`. */
  search(query, { signal, ...parameters } = {}) {
    // A missing name must not become a search for "undefined".
    const search = new URLSearchParams({ q: query ?? "" });
    for (const [name, value] of Object.entries(parameters)) {
      if (value !== undefined && value !== null) search.set(name, value);
    }
    return this.#get(`/v1/search?${search}`, signal);
  }

  /** Every matching company, one request per page as the caller reads on. */
  async *searchAll(query, { limit = 25, cursor, ...options } = {}) {
    do {
      const page = await this.search(query, { ...options, limit, cursor });
      yield* page.data;
      cursor = page.next_cursor;
    } while (cursor);
  }

  /** One company by its permanent ID. */
  company(id, { signal } = {}) {
    return this.#get(`/v1/companies/${encodeURIComponent(id)}`, signal);
  }

  /** The current officers of one company, with their sources. */
  officers(id, { signal } = {}) {
    return this.#get(
      `/v1/companies/${encodeURIComponent(id)}/officers`,
      signal,
    );
  }

  async #get(path, signal) {
    // Browsers refuse a `fetch` that is called as a method of another object.
    const fetch = this.#fetch;
    for (let attempt = 0; ; attempt += 1) {
      const response = await fetch(this.#baseUrl + path, { signal });
      const body = parse(await response.text());
      if (response.ok && body) return body;
      const seconds = Number(response.headers.get("retry-after"));
      const error = new CompanyRegistryAPIError(
        response.status,
        body,
        seconds > 0 ? seconds : undefined,
      );
      const delay = error.retryAfter ?? 2 ** attempt;
      if (
        !error.retryable ||
        attempt >= this.#retries ||
        delay > LONGEST_WAIT
      ) {
        throw error;
      }
      await wait(delay, signal);
    }
  }
}

/** The JSON object in `text`; undefined for anything else, such as HTML. */
function parse(text) {
  try {
    const value = JSON.parse(text);
    return typeof value === "object" && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Resolves after `seconds`; rejects at once when `signal` aborts. */
function wait(seconds, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, seconds * 1000);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
