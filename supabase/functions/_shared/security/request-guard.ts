// Shared request guards for VSAS Edge Functions.
// These controls complement Supabase Auth and database RLS; they are not a replacement.

export function requestOriginAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const configured = (Deno.env.get("ALLOWED_ORIGINS") ?? Deno.env.get("ALLOWED_ORIGIN") ?? "")
    .split(",").map((value) => value.trim()).filter(Boolean);
  if (!configured.length) return false;
  return configured.includes(origin);
}

export function requireJsonRequest(req: Request): { ok: true } | { ok: false; status: number; message: string } {
  const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return { ok: false, status: 415, message: "Content-Type must be application/json." };
  }
  return { ok: true };
}

interface RateLimitClient {
  rpc(
    functionName: string,
    args: Record<string, unknown>,
  ): Promise<{ data: unknown; error: unknown }>;
}

export async function rateLimit(
  client: RateLimitClient,
  key: string,
  limit: number,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const { data, error } = await client.rpc("consume_vsas_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: 60,
  });

  if (error) {
    // Fail closed rather than silently relying on process-local state.
    return { allowed: false, retryAfter: 60 };
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row || typeof row !== "object") {
    return { allowed: false, retryAfter: 60 };
  }

  const result = row as { allowed?: unknown; retry_after?: unknown };
  if (typeof result.allowed !== "boolean") {
    return { allowed: false, retryAfter: 60 };
  }

  return {
    allowed: result.allowed,
    retryAfter:
      typeof result.retry_after === "number"
        ? result.retry_after
        : 60,
  };
}

export function clientKey(req: Request, identity = "anonymous"): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return `${identity}:${forwarded}`.slice(0, 220);
}
