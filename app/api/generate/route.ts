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
    return {
      allowed: true,
      remaining: Math.max(0, limit - current.count),
      resetAt: current.resetAt,
    };
  }
}

// Swappable later (e.g. Upstash/Redis) by replacing this implementation.
const rateLimiter: RateLimiter = new InMemoryRateLimiter();
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour

const SYSTEM_PROMPT =
  "You are a professional chef. Follow the user's request and return ONLY a recipe in the exact format below. Do not add commentary, headings, or extra sections.\n\nTitle: <recipe title>\nCategory: <one short category, e.g. Breakfast, Dinner, Dessert, Snack>\nDietary: <comma-separated tags, e.g. Vegetarian, Vegan, Gluten-Free, Dairy-Free, Low-Carb, None>\nServings: <number>\n\nIngredients:\n- <ingredient>\n- <ingredient>\n\nInstructions:\n1. <step>\n2. <step>\n\nTips:\n- <optional tip>\n- <optional tip>\n";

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

function isUsingOllama(): boolean {
  const flag = (process.env.USE_OLLAMA ?? "").toLowerCase();
  // Treat "1", "true", "yes" as enabled.
  return flag === "1" || flag === "true" || flag === "yes";
}

type OllamaChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type OllamaChatResponse = {
  message?: { role?: string; content?: string };
};

async function generateWithOllama(prompt: string): Promise<string> {
  const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(/\/$/, "");
  const model = process.env.OLLAMA_MODEL ?? "llama3.2";

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: prompt },
      ] satisfies OllamaChatMessage[],
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    const err: any = new Error(`Ollama error: ${res.status}`);
    err.status = res.status;
    err.body = bodyText;
    throw err;
  }

  const json = (await res.json()) as OllamaChatResponse;
  return json.message?.content ?? "";
}

async function generateWithOpenAI(prompt: string): Promise<string> {
  // Read env var at request-time (avoids stale values during dev reloads)
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    console.error("OPENAI_API_KEY is missing");
    throw Object.assign(new Error("Missing OPENAI_API_KEY"), { status: 500 });
  }

  const openai = new OpenAI({ apiKey });

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.7,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: prompt },
    ],
  });

  return completion.choices[0]?.message?.content ?? "";
}

// Optional: make it obvious this route only supports POST
export async function GET() {
  return NextResponse.json({ error: "Method Not Allowed. Use POST." }, { status: 405 });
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

    console.log("/api/generate request received");

    const body = await req.json().catch(() => ({}));
    const prompt = body?.prompt;

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }
    if (prompt.length > 3000) {
      return NextResponse.json({ error: "Prompt too long." }, { status: 400 });
    }

    const text = isUsingOllama()
      ? await generateWithOllama(prompt)
      : await generateWithOpenAI(prompt);

    return NextResponse.json(
      { recipe: text },
      { status: 200, headers: rateLimitHeaders(limitResult) }
    );
  } catch (error: any) {
    // Log the most useful info we can
    const status = error?.status ?? error?.response?.status;
    const message = error?.message ?? "AI generation failed";

    console.error("AI ERROR:", { status, message, body: error?.body });

    // If we have a meaningful upstream status, surface a sane status code.
    // (We still keep the client message generic.)
    const httpStatus =
      typeof status === "number" && status >= 400 && status < 600 ? status : 500;

    return NextResponse.json({ error: "Failed to generate recipe." }, { status: httpStatus });
  }
}
