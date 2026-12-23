/** Types of the free API's documents, as https://companyregistryapi.com/api/openapi.json describes them. */

/** A known value, or one the API adds later. */
type Open<Known extends string> = Known | (string & {});

export interface ClientOptions {
  /** Another deployment's API address; production's by default. */
  baseUrl?: string;
  /** The `fetch` to call; the global one by default. */
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  /**
   * How often a retryable error answer is tried again, 0 by default. Each try
   * waits as long as `Retry-After` asks, or 1, 2, 4... seconds without it. A
   * wait over 60 seconds is thrown instead.
   */
  retries?: number;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

/** The query parameters of `GET /v1/search`, under the API's own names. */
export interface SearchOptions extends RequestOptions {
  /** ISO 3166-1 alpha-2 address country, such as `FI`; every country by default. */
  address_country?: string;
  /** Registration jurisdiction, ISO 3166-1 alpha-2 or ISO 3166-2, such as `CA` or `CA-QC`. */
  jurisdiction?: string;
  /** Results per page, 1 to 25: 10 by default, 25 in `searchAll`. */
  limit?: number;
  /** `next_cursor` of the previous page. */
  cursor?: string;
}

/** A client of the free API. Answers are the API's own documents, unchanged. */
export class CompanyRegistryAPI {
  constructor(options?: ClientOptions);
  /** One page of companies whose name or business ID starts with `query` (3 to 64 characters). */
  search(query: string, options?: SearchOptions): Promise<SearchPage>;
  /** Every matching company, one request per page as the caller reads on. */
  searchAll(
    query: string,
    options?: SearchOptions,
  ): AsyncGenerator<Company, void, undefined>;
  /** One company by its permanent ID. */
  company(id: string, options?: RequestOptions): Promise<CompanyEnvelope>;
  /** The current officers of one company, with their sources. */
  officers(id: string, options?: RequestOptions): Promise<OfficerPage>;
}

/** An answer other than the requested document. Network failures and aborts stay `fetch`'s own errors. */
export class CompanyRegistryAPIError extends Error {
  constructor(
    status: number,
    problem?: {
      detail?: string;
      code?: string;
      retryable?: boolean;
      request_id?: string;
    },
    retryAfter?: number,
  );
  /** The HTTP status. */
  status: number;
  /** The problem document's stable code; `unexpected_response` when the answer carried none. */
  code: Open<
    | "invalid_request"
    | "not_found"
    | "rate_limited"
    | "upstream_error"
    | "upstream_busy"
    | "upstream_unavailable"
    | "unexpected_response"
  >;
  /** Whether the same request may succeed later. */
  retryable: boolean;
  /** Seconds to wait before retrying, when the answer says. */
  retryAfter?: number;
  /** The request's ID, for support. */
  requestId?: string;
}

export interface SearchPage {
  object: "list";
  /** The query as searched, with whitespace collapsed. */
  query: string;
  /** The address country filter in effect; empty for every country. */
  address_countries: string[];
  /** The jurisdiction filter in effect; absent for every jurisdiction. */
  jurisdiction?: string;
  /** In registry name order, without `identifiers`. */
  data: Company[];
  /** Null on the last page. */
  next_cursor: string | null;
  /** Show it wherever you display the data. */
  attribution: string;
}

export interface CompanyEnvelope {
  data: Company;
  /** Show it wherever you display the data. */
  attribution: string;
}

/** A company as the registers describe it. Fields they do not publish are absent. */
export interface Company {
  id: string;
  object: "company";
  lifecycle: CompanyLifecycle;
  name?: string;
  summary?: string;
  /** Address country, ISO 3166-1 alpha-2. */
  country_code?: string;
  /** The object since 2026-11-10; the string before it stays a valid answer. */
  company_status?: CompanyStatus | string;
  company_type?: string;
  /** The legal form as the register publishes it. */
  legal_form?: string;
  /** Whether the register classifies the record as a branch. */
  branch?: boolean;
  industry?: string;
  business_model?: string;
  product_category?: string;
  operating_geography?: string;
  /** When the register was last observed, YYYY-MM-DD. */
  as_of_date?: string;
  classifications?: CompanyClassification[];
  /** Strongest first. On `company()` only, never on search results. */
  identifiers?: CompanyIdentifier[];
  /** On `company()` only, never on search results. */
  register_check?: RegisterCheck;
}

export interface CompanyLifecycle {
  status: Open<"active" | "redirected" | "split" | "tombstoned" | "restricted">;
  /** The current record of a redirected one. */
  canonical_id?: string;
  /** The records a split one continues as. */
  successor_ids?: string[];
}

export interface CompanyStatus {
  /** The register's own wording. */
  local_name?: string;
  /** Coragrid's reading of it; treat any other value as unknown. */
  category: Open<"active" | "inactive" | "unknown">;
}

export interface CompanyClassification {
  scheme: string;
  code: string;
  label?: string;
  is_primary: boolean;
}

export interface CompanyIdentifier {
  scheme: Open<
    "national_registry_number" | "lei" | "eu_vat_number" | "vat_number" | "tin"
  >;
  value: string;
  /** The registration jurisdiction; absent for globally unique schemes. */
  country_scope?: string;
  role?: Open<"root" | "alias">;
  /** An `ended` registration is a former number. */
  status?: Open<"active" | "ended" | "suspended" | "unknown">;
  /** YYYY, YYYY-MM or YYYY-MM-DD, as the source states it. */
  valid_from?: string;
  valid_to?: string;
  source?: string;
}

/** The check with the official register. While it is pending, read the company again for the result. */
export interface RegisterCheck {
  status: Open<
    "pending" | "completed" | "failed" | "not_verifiable" | "unavailable"
  >;
  outcome: Open<"verified" | "not_found" | "unavailable"> | null;
  checked_at: string | null;
}

export interface OfficerPage {
  object: "company_officer_list";
  requested_company_id: string;
  /** The canonical company whose officers these are. */
  company_id: string;
  data: Officer[];
  /** Whether the register lists more current officers than returned. */
  has_more: boolean;
  /** Show it wherever you display the data. */
  attribution: string;
}

export interface Officer {
  object: "company_officer";
  name: string;
  /** Role titles as the register states them. */
  roles?: string[];
  appointed_on?: string;
  resigned_on?: string;
  source: OfficerSource;
}

export interface OfficerSource {
  system: string;
  url?: string;
  title?: string;
  published_at?: string;
  observed_at?: string;
}
