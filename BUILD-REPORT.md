# BUILD REPORT — acctcheck

Clean-room rebuild of `com.ducktax/ducktax` v1.5.5
(remote-only MCP server at `https://ducktax.com/mcp`), regenerated
2026-12-15 as a forwarding client for Publish Wave 42 (the
original build tree was deleted by the 2026-11-27 storage
cleanup; this tree was regenerated from the surviving spec
and parity fixture). Package: `@reneturcios/acctcheck`
0.1.0, registry name `io.github.CloudCorpRecords/acctcheck`.

## Surface built

Kept captured surface: **17 tools built** (the fixture authority; any spec-omitted tools are absent).

| Tool | Required fields as served |
|------|---------------------------|
| `check_accounts` | jurisdiction, figures |
| `dormant_figures` | shareCapital |
| `totals_to_figures` | totals |
| `late_filing_penalty` | accountsDue |
| `list_jurisdictions` | — |
| `sample_accounts` | — |
| `lookup_company` | jurisdiction, companyNumber |
| `search_companies` | jurisdiction, query |
| `get_prior_year_figures` | companyNumber |
| `explain_accounts` | figures, jurisdiction |
| `categorise_transactions` | tradingType, descriptions |
| `check_filing_extension` | jurisdiction, filing, alreadyExtended |
| `draft_extension_reason` | jurisdiction, circumstances |
| `list_saved_filings` | — |
| `save_filing` | jurisdiction, figures |
| `delete_filing` | id |
| `server_status` | — |

Each served tool carries exactly the keys
`description, inputSchema, name`, exactly as captured. The tool literals
were generated programmatically from
`harness/fixtures/ducktax-tools.json` by
`publish/wave42-work/gen_wave42.py` (parse + re-serialise,
template substitution into `src/forward.ts`) — never
retyped — and a post-generation check (the
registration-integrity test suite, plus the parity
harness) confirmed the served literals deep-equal the
fixture's 17 tool objects, in order. Tools are
registered via the MCP SDK low-level Server API
(`ListToolsRequestSchema` / `CallToolRequestSchema`
handlers), not McpServer+zod.

## Fixture conflicts

**None.** The spec and the fixture agree on the tools'
names, descriptions, required fields and property shapes.

## Labelled reconstructions (from the spec's Wire section)

- Upstream endpoint pinned: `https://ducktax.com/mcp`.
- Env override `DUCKTAX_MCP_URL` — labelled reconstruction.
- The registry record declares NO headers on the remote:
  no auth header is ever sent, under any environment.
  Tests assert that no `Authorization` header (and no
  `X-API-Key` header) is sent with an empty environment,
  with a key-style variable present, and with
  `AUTHORIZATION` / `API_KEY` variables present.
- Error rendering `acctcheck error:` text for upstream
  failures — labelled reconstruction.
- Upstream results pass through verbatim, including
  `isError` and extra fields. tools/call is forwarded as
  streamable-HTTP JSON-RPC: initialize (protocolVersion
  `2025-03-26`) → notifications/initialized → tools/call,
  honouring `Mcp-Session-Id` when issued; plain-JSON and
  SSE replies are both parsed. The forwarding core takes
  an injectable fetch; tests stub the upstream — no live
  network calls in tests.

## Deviations

None.

<!-- VERIFICATION: completed by fill_report.py after prep + gates -->
