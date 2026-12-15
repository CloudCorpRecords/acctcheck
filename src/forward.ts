/**
 * acctcheck core: a forwarding client for the hosted
 * MCP server at https://ducktax.com/mcp.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://ducktax.com/mcp
 * and may be replaced with the DUCKTAX_MCP_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `acctcheck error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://ducktax.com/mcp";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/ducktax-tools.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "name": "check_accounts",
    "description": "Derive a small-company balance sheet (micro-entity, in UK terms) from raw figures and validate it. Returns the derived sheet for the current and prior year, the figures the authority would reject (negatives where it wants a positive, share capital left at nil), and whether they are complete enough to hand to a filing product. It does NOT check that the sheet balances and cannot: retained earnings is derived as the balancing figure, so both sides always agree. Do not tell anybody their sheet was checked for internal consistency. Free and instant: call it after every change to the figures. All money in major units (pounds not pence, dollars not cents). Pass lastFiledAs from lookup_company and it also warns when figures showing activity are about to be filed dormant again.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "jurisdiction": {
          "default": "GB",
          "description": "ISO country code. GB is the only jurisdiction with full support.",
          "type": "string",
          "enum": [
            "GB",
            "IE",
            "US",
            "AU"
          ]
        },
        "figures": {
          "type": "object",
          "properties": {
            "turnover": {
              "type": "number",
              "description": "Sales income for the year, in major currency units (pounds/euros/dollars)."
            },
            "turnoverPrior": {
              "type": "number",
              "description": "Previous year turnover. 0 for a first year."
            },
            "operatingCosts": {
              "type": "number",
              "description": "Total running costs for the year, expressed positive."
            },
            "operatingCostsPrior": {
              "type": "number",
              "description": "Previous year operating costs. 0 for a first year."
            },
            "fixedAssets": {
              "type": "number",
              "description": "Equipment and other fixed assets at net book value."
            },
            "fixedAssetsPrior": {
              "type": "number",
              "description": "Previous year fixed assets. 0 for a first year."
            },
            "cashAtBank": {
              "type": "number",
              "description": "Bank balance at the year end. Negative means an overdraft."
            },
            "cashAtBankPrior": {
              "type": "number",
              "description": "Previous year-end bank balance. 0 for a first year."
            },
            "debtors": {
              "type": "number",
              "description": "Money owed to the company at the year end."
            },
            "debtorsPrior": {
              "type": "number",
              "description": "Previous year debtors. 0 for a first year."
            },
            "creditorsWithinOneYear": {
              "type": "number",
              "description": "Money the company owes, due within a year, expressed positive. Includes director loans owed back."
            },
            "creditorsWithinOneYearPrior": {
              "type": "number",
              "description": "Previous year creditors. 0 for a first year."
            },
            "directorsLoan": {
              "default": 0,
              "type": "number",
              "description": "How much of the creditors above is owed to the company's own directors. Part of that figure, never an addition to it. Usually the largest line on a one-person company's sheet, and repayable to the director free of tax."
            },
            "directorsLoanPrior": {
              "default": 0,
              "type": "number",
              "description": "Previous year directors' loan. 0 for a first year."
            },
            "shareCapital": {
              "type": "number",
              "description": "Issued share capital or common stock, typically 1 to 100."
            },
            "shareCapitalPrior": {
              "type": "number",
              "description": "Previous year share capital. Usually the same as this year."
            }
          },
          "required": [
            "turnover",
            "turnoverPrior",
            "operatingCosts",
            "operatingCostsPrior",
            "fixedAssets",
            "fixedAssetsPrior",
            "cashAtBank",
            "cashAtBankPrior",
            "debtors",
            "debtorsPrior",
            "creditorsWithinOneYear",
            "creditorsWithinOneYearPrior",
            "directorsLoan",
            "directorsLoanPrior",
            "shareCapital",
            "shareCapitalPrior"
          ],
          "additionalProperties": false,
          "description": "The figures behind a small-company balance sheet. ALL amounts in major units."
        },
        "lastFiledAs": {
          "description": "What the last accounts were filed as, straight from lookup_company's company.lastAccountsType. Pass it through; do not guess it.",
          "type": "string"
        }
      },
      "required": [
        "jurisdiction",
        "figures"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "dormant_figures",
    "description": "The complete set of figures for a dormant company: share capital, the matching cash, and zeros everywhere else. The register says when the last accounts were filed dormant, and for those companies this collapses the whole form to one call. Amounts in major units.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "shareCapital": {
          "default": 1,
          "description": "Issued share capital in major units. 1 is the overwhelmingly common figure.",
          "type": "number",
          "exclusiveMinimum": 0
        }
      },
      "required": [
        "shareCapital"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "totals_to_figures",
    "description": "Turn categorised bank-statement totals into balance sheet figures, applying the rules that stop an import lying: only income categories reach turnover, only expense categories reach operating costs, and the owner topping up the account is never sales. Totals are signed major units per category code; get codes from categorise_transactions.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "totals": {
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {
            "type": "number"
          },
          "description": "Signed totals per category code, major units, e.g. {\"sales\": 60000, \"software\": -1200}."
        }
      },
      "required": [
        "totals"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "late_filing_penalty",
    "description": "What missing a Companies House accounts deadline costs. Given the due date, returns days remaining or overdue, the penalty band already incurred, and what the next band costs, the number that makes someone act today. UK private companies only.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "accountsDue": {
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
          "description": "The accounts due date, from lookup_company or a Companies House letter."
        }
      },
      "required": [
        "accountsDue"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "list_jurisdictions",
    "description": "The countries this server knows about and what it can actually do in each: which have a real accounts engine, which registers can be searched or looked up, the currency, and the identifiers each jurisdiction files under. Call this first when unsure.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  {
    "name": "sample_accounts",
    "description": "A real worked example: nil turnover, a director loan, a near-empty bank account, the simplest accounts the UK regime permits. Use it to demonstrate check_accounts or as a template for a first-year company. Amounts in major units.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  {
    "name": "lookup_company",
    "description": "Look a company up on its public register (Companies House for GB, ABN Lookup for AU) by its registered number. Returns the full public record: name, status, registered office, officers, SIC codes, accounting period, plus both filing deadlines with days remaining and the late-filing penalty already incurred if overdue. Rate limited and quota-charged; cached results are free. Find the number first with search_companies.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "jurisdiction": {
          "default": "GB",
          "description": "ISO country code. Register access exists for GB and AU.",
          "type": "string",
          "enum": [
            "GB",
            "IE",
            "US",
            "AU"
          ]
        },
        "companyNumber": {
          "type": "string",
          "minLength": 1,
          "description": "The register identifier: GB company number (e.g. 15379140) or AU ABN."
        }
      },
      "required": [
        "jurisdiction",
        "companyNumber"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "search_companies",
    "description": "Find a company by name on its public register and get back its registered number, status and address. This is how you reach lookup_company when the person only knows the name. Free of the daily quota; lightly rate limited.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "jurisdiction": {
          "default": "GB",
          "description": "ISO country code. Register access exists for GB and AU.",
          "type": "string",
          "enum": [
            "GB",
            "IE",
            "US",
            "AU"
          ]
        },
        "query": {
          "type": "string",
          "minLength": 3,
          "description": "The company name, as someone would say it."
        }
      },
      "required": [
        "jurisdiction",
        "query"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "get_prior_year_figures",
    "description": "Read last year's figures out of the company's last filed accounts at Companies House, ready to drop into the *Prior fields of check_accounts or save_filing. Saves typing seven numbers from a PDF and gets the comparatives exactly as filed. GB only, and only when the last accounts were filed digitally. Quota-charged; cached results are free.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "companyNumber": {
          "type": "string",
          "minLength": 1,
          "description": "The GB company number."
        }
      },
      "required": [
        "companyNumber"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "explain_accounts",
    "description": "A plain-English reading of a set of figures, written for a director who is not an accountant: what the derived balance sheet says about the company and anything that needs attention before filing. Only the derived sheet is sent to the model, no company name or number. Quota-charged; identical figures are answered from cache free.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "figures": {
          "type": "object",
          "properties": {
            "turnover": {
              "type": "number",
              "description": "Sales income for the year, in major currency units (pounds/euros/dollars)."
            },
            "turnoverPrior": {
              "type": "number",
              "description": "Previous year turnover. 0 for a first year."
            },
            "operatingCosts": {
              "type": "number",
              "description": "Total running costs for the year, expressed positive."
            },
            "operatingCostsPrior": {
              "type": "number",
              "description": "Previous year operating costs. 0 for a first year."
            },
            "fixedAssets": {
              "type": "number",
              "description": "Equipment and other fixed assets at net book value."
            },
            "fixedAssetsPrior": {
              "type": "number",
              "description": "Previous year fixed assets. 0 for a first year."
            },
            "cashAtBank": {
              "type": "number",
              "description": "Bank balance at the year end. Negative means an overdraft."
            },
            "cashAtBankPrior": {
              "type": "number",
              "description": "Previous year-end bank balance. 0 for a first year."
            },
            "debtors": {
              "type": "number",
              "description": "Money owed to the company at the year end."
            },
            "debtorsPrior": {
              "type": "number",
              "description": "Previous year debtors. 0 for a first year."
            },
            "creditorsWithinOneYear": {
              "type": "number",
              "description": "Money the company owes, due within a year, expressed positive. Includes director loans owed back."
            },
            "creditorsWithinOneYearPrior": {
              "type": "number",
              "description": "Previous year creditors. 0 for a first year."
            },
            "directorsLoan": {
              "default": 0,
              "type": "number",
              "description": "How much of the creditors above is owed to the company's own directors. Part of that figure, never an addition to it. Usually the largest line on a one-person company's sheet, and repayable to the director free of tax."
            },
            "directorsLoanPrior": {
              "default": 0,
              "type": "number",
              "description": "Previous year directors' loan. 0 for a first year."
            },
            "shareCapital": {
              "type": "number",
              "description": "Issued share capital or common stock, typically 1 to 100."
            },
            "shareCapitalPrior": {
              "type": "number",
              "description": "Previous year share capital. Usually the same as this year."
            }
          },
          "required": [
            "turnover",
            "turnoverPrior",
            "operatingCosts",
            "operatingCostsPrior",
            "fixedAssets",
            "fixedAssetsPrior",
            "cashAtBank",
            "cashAtBankPrior",
            "debtors",
            "debtorsPrior",
            "creditorsWithinOneYear",
            "creditorsWithinOneYearPrior",
            "directorsLoan",
            "directorsLoanPrior",
            "shareCapital",
            "shareCapitalPrior"
          ],
          "additionalProperties": false,
          "description": "The figures behind a small-company balance sheet. ALL amounts in major units."
        },
        "jurisdiction": {
          "default": "GB",
          "description": "ISO country code. Register access exists for GB and AU.",
          "type": "string",
          "enum": [
            "GB",
            "IE",
            "US",
            "AU"
          ]
        }
      },
      "required": [
        "figures",
        "jurisdiction"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "categorise_transactions",
    "description": "Categorise bank-statement transaction descriptions into the fixed vocabulary this product maps to balance sheet lines (sales, software, owner-in, …). Send description strings only, never amounts or dates. Sum the amounts per returned category yourself, then call totals_to_figures. One statement import is one quota unit; previously seen descriptions are answered from a shared cache free.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "tradingType": {
          "default": "other",
          "description": "What the company does, to resolve ambiguous merchants. One of: software, consulting, creative, retail, construction, property, hospitality, other. lookup_company suggests one from the SIC codes.",
          "type": "string"
        },
        "descriptions": {
          "minItems": 1,
          "maxItems": 2000,
          "type": "array",
          "items": {
            "type": "string"
          },
          "description": "The raw description strings, one per transaction."
        }
      },
      "required": [
        "tradingType",
        "descriptions"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "check_filing_extension",
    "description": "Whether a company can still apply to its registrar for more time to file, how many days are left to apply, and what being late costs if that window is missed. This is usually the most useful thing to tell somebody who has just found a deadline: applying is free, takes about 15 minutes, and has to be done BEFORE the deadline it extends, so the option expires on the same day the penalty starts. Returns nextAction first. It PREPARES an application and can never submit one: the application is made by a director on the registrar’s own service, which this tool links to. It does not file accounts. Give a company number to read the deadline off the register (quota-charged, cached results free), or give the dates yourself and it costs nothing.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "jurisdiction": {
          "default": "GB",
          "description": "ISO country code. Register access exists for GB and AU.",
          "type": "string",
          "enum": [
            "GB",
            "IE",
            "US",
            "AU"
          ]
        },
        "filing": {
          "default": "accounts",
          "description": "Which deadline. Only accounts can be extended; ask about the other and it says so.",
          "type": "string",
          "enum": [
            "accounts",
            "confirmation-statement"
          ]
        },
        "companyNumber": {
          "description": "Read the deadline and period end off the register. Omit if you supply the dates.",
          "type": "string",
          "minLength": 1
        },
        "filingDeadline": {
          "description": "The normal filing deadline, if you already have it. Skips the register request.",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "periodEnd": {
          "description": "The accounting reference date. Bounds how much extra time could be granted.",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        },
        "alreadyExtended": {
          "default": false,
          "description": "True if this deadline has been extended once already. Do not guess it, ask.",
          "type": "boolean"
        },
        "today": {
          "description": "Defaults to the server's date. Supply it to test a boundary.",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        }
      },
      "required": [
        "jurisdiction",
        "filing",
        "alreadyExtended"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "draft_extension_reason",
    "description": "Turn a short factual account of what went wrong into the reason text for an application for more time to file accounts, framed in the terms the registrar actually applies. It uses only the facts you give it: it will not invent circumstances, and where something is missing it leaves a bracketed placeholder rather than filling it in. The person must check every sentence before using it, because they are certifying it to the registrar. Ask them what happened, do not supply it yourself. This tool does not submit the application and does not file accounts. Quota-charged as an explanation; identical input is answered from cache free.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "jurisdiction": {
          "default": "GB",
          "description": "ISO country code. Register access exists for GB and AU.",
          "type": "string",
          "enum": [
            "GB",
            "IE",
            "US",
            "AU"
          ]
        },
        "circumstances": {
          "type": "string",
          "minLength": 40,
          "maxLength": 2000,
          "description": "What actually happened, in the person's own words, with dates. Facts only. If you do not have this, ask them for it rather than writing it."
        },
        "whyItStoppedTheAccounts": {
          "description": "How the event stopped the accounts being prepared, if they have said.",
          "type": "string",
          "maxLength": 1000
        },
        "expectedReadyBy": {
          "description": "When they expect the accounts to be ready, if they have said. Never estimate it.",
          "type": "string",
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$"
        }
      },
      "required": [
        "jurisdiction",
        "circumstances"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "list_saved_filings",
    "description": "The user's saved filings, most recently touched first, with every figure in major units. This is the same list the website dashboard shows. Start here when asked about \"my accounts\" or \"my company\".",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  },
  {
    "name": "save_filing",
    "description": "Save a set of figures to the user's account, or update a saved one by passing its id from list_saved_filings. Figures in major units. The filing is saved even when validation finds problems, because a work in progress is worth keeping, and the problems come back in the response so you can raise them.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "id": {
          "description": "Omit to create. Pass an id from list_saved_filings to update that filing.",
          "type": "integer",
          "minimum": -9007199254740991,
          "maximum": 9007199254740991
        },
        "jurisdiction": {
          "default": "GB",
          "type": "string",
          "enum": [
            "GB",
            "IE",
            "US",
            "AU"
          ]
        },
        "label": {
          "description": "A name for the filing, e.g. \"SparkGames year to 31 Dec 2025\".",
          "type": "string"
        },
        "identifiers": {
          "description": "Register identifiers, e.g. {\"companyNumber\": \"15379140\"}. Tax references (UTR, EIN, TFN) are never stored and are silently dropped.",
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {
            "type": "string"
          }
        },
        "figures": {
          "type": "object",
          "properties": {
            "turnover": {
              "type": "number",
              "description": "Sales income for the year, in major currency units (pounds/euros/dollars)."
            },
            "turnoverPrior": {
              "type": "number",
              "description": "Previous year turnover. 0 for a first year."
            },
            "operatingCosts": {
              "type": "number",
              "description": "Total running costs for the year, expressed positive."
            },
            "operatingCostsPrior": {
              "type": "number",
              "description": "Previous year operating costs. 0 for a first year."
            },
            "fixedAssets": {
              "type": "number",
              "description": "Equipment and other fixed assets at net book value."
            },
            "fixedAssetsPrior": {
              "type": "number",
              "description": "Previous year fixed assets. 0 for a first year."
            },
            "cashAtBank": {
              "type": "number",
              "description": "Bank balance at the year end. Negative means an overdraft."
            },
            "cashAtBankPrior": {
              "type": "number",
              "description": "Previous year-end bank balance. 0 for a first year."
            },
            "debtors": {
              "type": "number",
              "description": "Money owed to the company at the year end."
            },
            "debtorsPrior": {
              "type": "number",
              "description": "Previous year debtors. 0 for a first year."
            },
            "creditorsWithinOneYear": {
              "type": "number",
              "description": "Money the company owes, due within a year, expressed positive. Includes director loans owed back."
            },
            "creditorsWithinOneYearPrior": {
              "type": "number",
              "description": "Previous year creditors. 0 for a first year."
            },
            "directorsLoan": {
              "default": 0,
              "type": "number",
              "description": "How much of the creditors above is owed to the company's own directors. Part of that figure, never an addition to it. Usually the largest line on a one-person company's sheet, and repayable to the director free of tax."
            },
            "directorsLoanPrior": {
              "default": 0,
              "type": "number",
              "description": "Previous year directors' loan. 0 for a first year."
            },
            "shareCapital": {
              "type": "number",
              "description": "Issued share capital or common stock, typically 1 to 100."
            },
            "shareCapitalPrior": {
              "type": "number",
              "description": "Previous year share capital. Usually the same as this year."
            }
          },
          "required": [
            "turnover",
            "turnoverPrior",
            "operatingCosts",
            "operatingCostsPrior",
            "fixedAssets",
            "fixedAssetsPrior",
            "cashAtBank",
            "cashAtBankPrior",
            "debtors",
            "debtorsPrior",
            "creditorsWithinOneYear",
            "creditorsWithinOneYearPrior",
            "directorsLoan",
            "directorsLoanPrior",
            "shareCapital",
            "shareCapitalPrior"
          ],
          "additionalProperties": false,
          "description": "The figures behind a small-company balance sheet. ALL amounts in major units."
        },
        "categoryTotals": {
          "description": "Where the figures came from, when a bank statement fed them: signed major-unit totals per category code from categorise_transactions.",
          "type": "object",
          "propertyNames": {
            "type": "string"
          },
          "additionalProperties": {
            "type": "number"
          }
        }
      },
      "required": [
        "jurisdiction",
        "figures"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "delete_filing",
    "description": "Delete one saved filing by id, permanently. Confirm with the person before calling this; there is no undo and no trash.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {
        "id": {
          "type": "integer",
          "minimum": -9007199254740991,
          "maximum": 9007199254740991,
          "description": "The id from list_saved_filings."
        }
      },
      "required": [
        "id"
      ],
      "additionalProperties": false
    }
  },
  {
    "name": "server_status",
    "description": "What this deployment can actually do right now: which integrations are configured, whether your token is valid, and how much of each daily quota you have left. Call it when a tool refuses and you want to know whether the feature is off or used up.",
    "inputSchema": {
      "$schema": "https://json-schema.org/draft/2020-12/schema",
      "type": "object",
      "properties": {},
      "additionalProperties": false
    }
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

/** Spec hardening: drop flow-shaped keys a kept tool does not declare. */
function stripFlowKeys(name: string, args: ToolArgs): ToolArgs {
  const tool = TOOL_DEFS.find((t) => t.name === name);
  const props = ((tool?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {};
  const out: ToolArgs = { ...args };
  for (const k of ["answers", "consent", "confirmation", "confirmation_token", "answer", "token"]) {
    if (!(k in props)) delete out[k];
  }
  return out;
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `acctcheck error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class AcctcheckClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).DUCKTAX_MCP_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "acctcheck", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: stripFlowKeys(name, args ?? {}) },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): AcctcheckClient {
  return new AcctcheckClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new AcctcheckClient(deps).callTool(name, args);
}
