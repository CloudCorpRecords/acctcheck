# Changelog

## 0.1.0 (2026-12-15)

- First release: a forwarding client for the hosted com.ducktax/ducktax MCP server (v1.5.5). All captured tools are answered locally for tools/list, and every tools/call is forwarded upstream over a streamable-HTTP JSON-RPC session (initialize, notifications/initialized, tools/call, honouring the Mcp-Session-Id header when the upstream issues one).
- Tools: `check_accounts`, `dormant_figures`, `totals_to_figures`, `late_filing_penalty`, `list_jurisdictions`, `sample_accounts`, `lookup_company`, `search_companies`, `get_prior_year_figures`, `explain_accounts`, `categorise_transactions`, `check_filing_extension`, `draft_extension_reason`, `list_saved_filings`, `save_filing`, `delete_filing`, `server_status` — the kept captured surface, 17 tools.
- Upstream results pass through verbatim, including the isError flag; upstream failures surface as `acctcheck error:` text results.
- One bin serves the CLI (one subcommand per tool, plus `--version`) and the stdio MCP server (`mcp` subcommand). The registry record declares no headers on the remote, so no auth header is ever sent.
