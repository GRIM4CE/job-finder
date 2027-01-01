import type { Database } from "../database-connection.ts";

export type ModelCallFeature =
  | "agency_check"
  | "board_sorting"
  | "bullet_grading"
  | "contract_check"
  | "deep_read"
  | "deep_read_on_save"
  | "knockout_check"
  | "listing_reading"
  | "location_check"
  | "profile_filtering"
  | "resume_review"
  | "role_suggestion"
  | "scoring"
  | "skill_name_grouping";

export type ModelCallProvider = "anthropic" | "typesafe";

export type ModelCallRow = {
  readonly id: number;
  readonly feature: ModelCallFeature;
  readonly provider: ModelCallProvider;
  readonly model: string;
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly cache_write_tokens: number | null;
  readonly cache_read_tokens: number | null;
  readonly cost_microdollars: number;
  readonly posting_id: number | null;
  readonly created_at: string;
};

// A token count the provider did not give is undefined.
export type NewModelCall = {
  readonly feature: ModelCallFeature;
  readonly provider: ModelCallProvider;
  readonly model: string;
  readonly inputTokens: number | undefined;
  readonly outputTokens: number | undefined;
  // Only an answer from Anthropic gives the two counts of its prompt cache.
  readonly cacheWriteTokens?: number | undefined;
  readonly cacheReadTokens?: number | undefined;
  readonly costMicrodollars: number;
  readonly postingId: number | undefined;
  readonly createdAt: string;
};

export function recordModelCall(
  database: Database,
  call: NewModelCall,
): ModelCallRow {
  return database
    .prepare(
      `INSERT INTO model_call
         (feature, provider, model, input_tokens, output_tokens,
          cache_write_tokens, cache_read_tokens, cost_microdollars,
          posting_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      call.feature,
      call.provider,
      call.model,
      call.inputTokens ?? null,
      call.outputTokens ?? null,
      call.cacheWriteTokens ?? null,
      call.cacheReadTokens ?? null,
      call.costMicrodollars,
      call.postingId ?? null,
      call.createdAt,
    ) as ModelCallRow;
}

// Times are stored as ISO 8601 UTC text, so comparing them as text compares
// them in time.
function monthBounds(now: Date): { start: string; end: string } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1)).toISOString(),
    end: new Date(Date.UTC(year, month + 1, 1)).toISOString(),
  };
}

// In millionths of a dollar.
export function sumMonthSpend(database: Database, now: Date): number {
  const { start, end } = monthBounds(now);
  const row = database
    .prepare(
      `SELECT coalesce(sum(cost_microdollars), 0) AS spend
         FROM model_call
        WHERE created_at >= ? AND created_at < ?`,
    )
    .get(start, end) as { spend: number };
  return row.spend;
}

export function countMonthCalls(
  database: Database,
  now: Date,
  feature: ModelCallFeature,
): number {
  const { start, end } = monthBounds(now);
  const row = database
    .prepare(
      `SELECT count(*) AS call_count FROM model_call
        WHERE feature = ? AND created_at >= ? AND created_at < ?`,
    )
    .get(feature, start, end) as { call_count: number };
  return row.call_count;
}

// The time of the feature's newest call, when that call wrote to the prompt
// cache or read from it.
export function findLatestCacheUse(
  database: Database,
  feature: ModelCallFeature,
): string | undefined {
  const row = database
    .prepare(
      `SELECT created_at,
              coalesce(cache_write_tokens, 0) + coalesce(cache_read_tokens, 0)
                AS cached_tokens
         FROM model_call
        WHERE feature = ?
        ORDER BY created_at DESC, id DESC
        LIMIT 1`,
    )
    .get(feature) as { created_at: string; cached_tokens: number } | undefined;
  return row !== undefined && row.cached_tokens > 0
    ? row.created_at
    : undefined;
}
