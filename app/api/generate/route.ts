import OpenAI from "openai";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
};

interface RateLimiter {
  check(key: string, limit: number, windowMs: number): RateLimitResult;
}

class InMemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();

  check(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    const current = this.buckets.get(key);

    if (!current || now >= current.resetAt) {
      const resetAt = now + windowMs;
      this.buckets.set(key, { count: 1, resetAt });
      return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
    }

    if (current.count >= limit) {
      return { allowed: false, remaining: 0, resetAt: current.resetAt };
    }

    current.count += 1;
    this.buckets.set(key, current);
    return { allowed: true, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
  }
}

// Swappable later (e.g. Upstash/Redis) by replacing this implementation.
const rateLimiter: RateLimiter = new InMemoryRateLimiter();
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour

function getRequestIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization") ?? "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m?.[1]?.trim() || null;
}

async function authenticateUser(req: Request): Promise<{ userId: string } | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("Supabase env vars missing for API auth.");
    return null;
  }

  const token = getBearerToken(req);
  if (!token) return null;

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    console.error("Supabase auth validation failed:", error?.message ?? "No user");
    return null;
  }

  return { userId: data.user.id };
}

function applyRateLimit(userId: string, ip: string): RateLimitResult {
  const userResult = rateLimiter.check(`user:${userId}`, RATE_LIMIT, RATE_WINDOW_MS);
  if (!userResult.allowed) return userResult;
  return rateLimiter.check(`ip:${ip}`, RATE_LIMIT, RATE_WINDOW_MS);
}

function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const retryAfterSec = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  return {
    "Retry-After": String(retryAfterSec),
    "X-RateLimit-Limit": String(RATE_LIMIT),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.floor(result.resetAt / 1000)),
  };
}

// Optional: make it obvious this route only supports POST
export async function GET() {
  return NextResponse.json(
    { error: "Method Not Allowed. Use POST." },
    { status: 405 }
  );
}

export async function POST(req: Request) {
  try {
    const auth = await authenticateUser(req);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req);
    const limitResult = applyRateLimit(auth.userId, ip);
    if (!limitResult.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429, headers: rateLimitHeaders(limitResult) }
      );
    }

    // Read env var at request-time (avoids stale values during dev reloads)
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      console.error("OPENAI_API_KEY is missing");
      return NextResponse.json(
        { error: "Internal server error." },
        { status: 500 }
      );
    }
    console.log("/api/generate request received");

    const openai = new OpenAI({ apiKey });

    const body = await req.json().catch(() => ({}));
    const prompt = body?.prompt;

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    if (prompt.length > 3000) {
      return NextResponse.json({ error: "Prompt too long." }, { status: 400 });
    }

    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.7,
      messages: [
        {
          role: "system",
          content:
            "You are a professional chef. Return recipes in this format:\n\nTitle: <recipe title>\n\nIngredients:\n- item\n- item\n\nInstructions:\n1. Step\n2. Step\n",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
    });

    const text = completion.choices[0]?.message?.content ?? "";

    return NextResponse.json(
      { recipe: text },
      { status: 200, headers: rateLimitHeaders(limitResult) }
    );
  } catch (error: any) {
    // Log the most useful info we can
    const status = error?.status ?? error?.response?.status;
    const message = error?.message ?? "AI generation failed";

    console.error("AI ERROR:", { status, message });

    return NextResponse.json(
      { error: "Failed to generate recipe." },
      { status: 500 }
    );
  }
}
