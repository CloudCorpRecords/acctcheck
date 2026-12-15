# acctcheck

UK company accounts checker: filing figures, penalties and company lookups via a public-records API. acctcheck is a local forwarding client for the hosted MCP service at ducktax.com: it answers `tools/list` on your own machine from the captured tool definitions and forwards every call to the service, returning the answers exactly as they come back.

## The tools

- **`check_accounts`** — Derive a small-company balance sheet (micro-entity, in UK terms) from raw figures and validate it. Required: `jurisdiction`, `figures`.
- **`dormant_figures`** — The complete set of figures for a dormant company: share capital, the matching cash, and zeros everywhere else. Required: `shareCapital`.
- **`totals_to_figures`** — Turn categorised bank-statement totals into balance sheet figures, applying the rules that stop an import lying: only income categories reach turnover, only expense categories reach operating costs, and the owner topping up the account is never sales. Required: `totals`.
- **`late_filing_penalty`** — What missing a Companies House accounts deadline costs. Required: `accountsDue`.
- **`list_jurisdictions`** — The countries this server knows about and what it can actually do in each: which have a real accounts engine, which registers can be searched or looked up, the currency, and the identifiers each jurisdiction files under.
- **`sample_accounts`** — A real worked example: nil turnover, a director loan, a near-empty bank account, the simplest accounts the UK regime permits.
- **`lookup_company`** — Look a company up on its public register (Companies House for GB, ABN Lookup for AU) by its registered number. Required: `jurisdiction`, `companyNumber`.
- **`search_companies`** — Find a company by name on its public register and get back its registered number, status and address. Required: `jurisdiction`, `query`.
- **`get_prior_year_figures`** — Read last year's figures out of the company's last filed accounts at Companies House, ready to drop into the *Prior fields of check_accounts or save_filing. Required: `companyNumber`.
- **`explain_accounts`** — A plain-English reading of a set of figures, written for a director who is not an accountant: what the derived balance sheet says about the company and anything that needs attention before filing. Required: `figures`, `jurisdiction`.
- **`categorise_transactions`** — Categorise bank-statement transaction descriptions into the fixed vocabulary this product maps to balance sheet lines (sales, software, owner-in, …). Required: `tradingType`, `descriptions`.
- **`check_filing_extension`** — Whether a company can still apply to its registrar for more time to file, how many days are left to apply, and what being late costs if that window is missed. Required: `jurisdiction`, `filing`, `alreadyExtended`.
- **`draft_extension_reason`** — Turn a short factual account of what went wrong into the reason text for an application for more time to file accounts, framed in the terms the registrar actually applies. Required: `jurisdiction`, `circumstances`.
- **`list_saved_filings`** — The user's saved filings, most recently touched first, with every figure in major units.
- **`save_filing`** — Save a set of figures to the user's account, or update a saved one by passing its id from list_saved_filings. Required: `jurisdiction`, `figures`.
- **`delete_filing`** — Delete one saved filing by id, permanently. Required: `id`.
- **`server_status`** — What this deployment can actually do right now: which integrations are configured, whether your token is valid, and how much of each daily quota you have left.

## Install and run

As an MCP server via npm:

```bash
npx -y @reneturcios/acctcheck mcp
```

MCP client configuration:

```json
{
  "mcpServers": {
    "acctcheck": {
      "command": "npx",
      "args": ["-y", "@reneturcios/acctcheck", "mcp"]
    }
  }
}
```

As a container:

```bash
docker run -i ghcr.io/cloudcorprecords/acctcheck
docker run --rm ghcr.io/cloudcorprecords/acctcheck check_accounts '<json-args>'
```

## CLI

One binary serves both the command line and the MCP server. Each tool is a subcommand taking a single JSON string with that tool's arguments:

```bash
acctcheck check_accounts '{"jurisdiction":"GB","figures":{}}'
acctcheck dormant_figures '{"shareCapital":1}'
acctcheck --version
```

Exit codes: `0` when the forwarded call succeeds, `1` when the upstream result is an error, and `2` for usage problems such as an unknown subcommand or a malformed JSON argument.

## Configuration

- `DUCKTAX_MCP_URL` — Overrides the upstream endpoint. The default is the pinned hosted endpoint, `https://ducktax.com/mcp`. (The override variable is a reconstruction added by this rebuild.)

The upstream registry record declares no headers on its remote, so acctcheck sends no authentication header of any kind — the calls are keyless.

Upstream failures — a JSON-RPC error from the service, a non-2xx response, an unreadable body, or a request that fails outright — are reported to the caller as an error result whose text starts with `acctcheck error:`.

## How forwarding works

The first forwarded call opens a session: an `initialize` request (protocol version `2025-03-26`), followed by a `notifications/initialized` notification, then the `tools/call` itself. If the service answers the initialize request with an `Mcp-Session-Id` header, that value is carried on every later request, and the open session is reused for the rest of the process. Replies are accepted either as plain JSON or as server-sent events. Successful results pass through verbatim, including any `isError` flag and any extra fields the service includes. The kept captured surface is 17 tools.

## Development

```bash
npm install
npm run build   # tsc -> dist/ (dist/cli.js is the bin)
npm test        # tsx --test test/*.test.ts — stubbed upstream, no network
npm run dev     # run the CLI from source
```

The test suite checks the served tool list against the captured fixture, exercises the session handshake and its reuse, asserts that no `Authorization` header is sent under any environment, and verifies that arguments go upstream untouched and results come back untouched.

## License

MIT — see `LICENSE`. Copyright (c) 2026 Rene Turcios.
