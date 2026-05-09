const API_URL = "https://lite-api.jup.ag/swap/v1/quote";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DEFAULT_OUTPUT_MINT = "AVF9F4C4j8b1Kh4BmNHqybDaHgnZpJ7W7yLvL7hUpump";

function readIntEnv(name, fallback, min = 0) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(
      `${name} must be an integer >= ${min}; received ${JSON.stringify(raw)}`,
    );
  }

  return value;
}

function readAmountEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  if (!/^[1-9]\d*$/.test(raw)) {
    throw new Error(
      `${name} must be a positive integer string; received ${JSON.stringify(raw)}`,
    );
  }

  return raw;
}

function readStringEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  const value = raw.trim();
  if (value === "") {
    throw new Error(`${name} must not be blank`);
  }

  return value;
}

function readBooleanEnv(name, fallback = false) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;

  return /^(1|true|yes)$/i.test(raw);
}

const config = {
  iterations: readIntEnv("ITERATIONS", 100, 1),
  delayMs: readIntEnv("DELAY_MS", 250),
  outputMint: readStringEnv("OUTPUT_MINT", DEFAULT_OUTPUT_MINT),
  amount: readAmountEnv("AMOUNT", "1000000"),
  slippageBps: readIntEnv("SLIPPAGE_BPS", 50),
  maxAccounts: readIntEnv("MAX_ACCOUNTS", 50, 1),
  timeoutMs: readIntEnv("TIMEOUT_MS", 10_000, 1),
  failOnError: readBooleanEnv("FAIL_ON_ERROR"),
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const elapsedMs = (startedAt) =>
  Math.round((performance.now() - startedAt) * 100) / 100;

function quoteUrl() {
  const params = new URLSearchParams({
    inputMint: USDC_MINT,
    outputMint: config.outputMint,
    amount: config.amount,
    slippageBps: String(config.slippageBps),
    maxAccounts: String(config.maxAccounts),
  });

  return `${API_URL}?${params}`;
}

function shortDetail(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 240 ? `${text.slice(0, 237)}...` : text;
}

function formatRoute(routePlan) {
  const labels = routePlan.map((step) => step?.swapInfo?.label).filter(Boolean);

  return labels.length > 0 ? labels.join(" -> ") : "unknown route";
}

async function fetchQuote(attempt) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  const startedAt = performance.now();

  try {
    const response = await fetch(quoteUrl(), {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    const text = await response.text();
    const latencyMs = elapsedMs(startedAt);

    if (!response.ok) {
      return {
        ok: false,
        attempt,
        latencyMs,
        status: response.status,
        reason: `http_${response.status}`,
        detail: shortDetail(text),
      };
    }

    let quote;
    try {
      quote = JSON.parse(text);
    } catch (error) {
      return {
        ok: false,
        attempt,
        latencyMs,
        status: response.status,
        reason: "invalid_json",
        detail: error.message,
      };
    }

    if (quote.error || quote.errorCode) {
      return {
        ok: false,
        attempt,
        latencyMs,
        status: response.status,
        reason: "jupiter_error",
        detail: shortDetail(quote.error ?? quote.errorCode),
      };
    }

    if (!Array.isArray(quote.routePlan) || quote.routePlan.length === 0) {
      return {
        ok: false,
        attempt,
        latencyMs,
        status: response.status,
        reason: "missing_route_plan",
        detail: shortDetail(quote),
      };
    }

    if (!/^\d+$/.test(String(quote.outAmount))) {
      return {
        ok: false,
        attempt,
        latencyMs,
        status: response.status,
        reason: "invalid_out_amount",
        detail: shortDetail(quote),
      };
    }

    return {
      ok: true,
      attempt,
      latencyMs,
      status: response.status,
      outAmount: quote.outAmount,
      route: formatRoute(quote.routePlan),
    };
  } catch (error) {
    const latencyMs = elapsedMs(startedAt);
    const isTimeout = error?.name === "AbortError";

    return {
      ok: false,
      attempt,
      latencyMs,
      reason: isTimeout ? "timeout" : "fetch_error",
      detail: isTimeout
        ? `timed out after ${config.timeoutMs}ms`
        : (error?.message ?? String(error)),
    };
  } finally {
    clearTimeout(timeout);
  }
}

function increment(map, key) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function formatCounts(map) {
  if (map.size === 0) return "none";

  return [...map.entries()]
    .sort(([left], [right]) => String(left).localeCompare(String(right)))
    .map(([key, count]) => `${key}: ${count}`)
    .join(", ");
}

function formatOutAmountStats(outAmounts) {
  if (outAmounts.length === 0) return "none";

  const values = outAmounts.map(BigInt);
  const min = values.reduce((current, value) =>
    value < current ? value : current,
  );
  const max = values.reduce((current, value) =>
    value > current ? value : current,
  );
  const total = values.reduce((current, value) => current + value, 0n);
  const avg = total / BigInt(values.length);

  return `min: ${min}, max: ${max}, avg: ${avg}`;
}

async function main() {
  const failuresByReason = new Map();
  const statuses = new Map();
  const outAmounts = [];

  console.log("Jupiter quote loop test");
  console.log(`url: ${API_URL}`);
  console.log(`inputMint: ${USDC_MINT}`);
  console.log(`outputMint: ${config.outputMint}`);
  console.log(
    `iterations: ${config.iterations}, delayMs: ${config.delayMs}, amount: ${config.amount}, slippageBps: ${config.slippageBps}, maxAccounts: ${config.maxAccounts}, timeoutMs: ${config.timeoutMs}`,
  );
  console.log("");

  for (let attempt = 1; attempt <= config.iterations; attempt += 1) {
    const result = await fetchQuote(attempt);

    if (result.status !== undefined) {
      increment(statuses, result.status);
    }

    if (result.ok) {
      outAmounts.push(result.outAmount);
      console.log(
        `[${attempt}/${config.iterations}] ok ${result.latencyMs}ms status=${result.status} outAmount=${result.outAmount} route=${result.route}`,
      );
    } else {
      increment(failuresByReason, result.reason);
      const status =
        result.status === undefined ? "" : ` status=${result.status}`;
      console.log(
        `[${attempt}/${config.iterations}] fail ${result.latencyMs}ms${status} reason=${result.reason} detail=${result.detail}`,
      );
    }

    if (attempt < config.iterations && config.delayMs > 0) {
      await sleep(config.delayMs);
    }
  }

  const failureCount = [...failuresByReason.values()].reduce(
    (sum, count) => sum + count,
    0,
  );
  const successCount = config.iterations - failureCount;
  const failureRate = ((failureCount / config.iterations) * 100).toFixed(2);

  console.log("");
  console.log("Summary");
  console.log(`successes: ${successCount}`);
  console.log(`failures: ${failureCount}`);
  console.log(`failureRate: ${failureRate}%`);
  console.log(`statusCounts: ${formatCounts(statuses)}`);
  console.log(`failureReasons: ${formatCounts(failuresByReason)}`);
  console.log(`outAmountStats: ${formatOutAmountStats(outAmounts)}`);

  if (config.failOnError && failureCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
