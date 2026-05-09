# Jupiter Quote Loop Test

This script repeatedly checks whether Jupiter can quote a route from USDC to a configurable output mint.

Default output mint:

```text
AVF9F4C4j8b1Kh4BmNHqybDaHgnZpJ7W7yLvL7hUpump
```

It uses Jupiter Lite quote API with `maxAccounts=50` and prints per-attempt results plus a final failure-rate summary.

## Requirements

- Bun `1.3.13` or newer

Check your Bun version:

```bash
bun --version
```

## Run

Run the default 100-attempt test:

```bash
bun index.js
```

Run a short smoke test:

```bash
ITERATIONS=3 DELAY_MS=100 bun index.js
```

Exit nonzero if any attempt fails:

```bash
FAIL_ON_ERROR=1 bun index.js
```

Test a different output mint:

```bash
OUTPUT_MINT=CGEDT9QZDvvH5GmVkWJH2BXiMJqMJySC9ihWyr7Spump bun index.js
```

## Configuration

Configure the test with environment variables:

| Variable | Default | Description |
| --- | ---: | --- |
| `ITERATIONS` | `100` | Number of quote requests to run. |
| `DELAY_MS` | `250` | Delay between requests in milliseconds. |
| `OUTPUT_MINT` | `AVF9F4C4j8b1Kh4BmNHqybDaHgnZpJ7W7yLvL7hUpump` | Token mint to quote from USDC into. |
| `AMOUNT` | `1000000` | Input USDC amount in base units. `1000000` is 1 USDC. |
| `SLIPPAGE_BPS` | `50` | Slippage in basis points. |
| `MAX_ACCOUNTS` | `50` | Jupiter `maxAccounts` quote parameter. |
| `TIMEOUT_MS` | `10000` | Per-request timeout in milliseconds. |
| `FAIL_ON_ERROR` | unset | Set to `1`, `true`, or `yes` to exit nonzero if any request fails. |

Example:

```bash
OUTPUT_MINT=CGEDT9QZDvvH5GmVkWJH2BXiMJqMJySC9ihWyr7Spump ITERATIONS=100 DELAY_MS=500 TIMEOUT_MS=15000 FAIL_ON_ERROR=1 bun index.js
```

## Output

Each attempt prints:

- `ok` or `fail`
- latency
- HTTP status when available
- output amount and route on success
- failure reason and detail on failure

The final summary includes:

- success count
- failure count
- failure rate
- HTTP status counts
- failure reason counts
- min, max, and average `outAmount`
