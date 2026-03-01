import OpenAI from "openai";
import { NextResponse } from "next/server";

// Optional: make it obvious this route only supports POST
export async function GET() {
  return NextResponse.json(
    { error: "Method Not Allowed. Use POST." },
    { status: 405 }
  );
}

export async function POST(req: Request) {
  try {
    // Read env var at request-time (avoids stale values during dev reloads)
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      console.error("OPENAI_API_KEY is missing");
      return NextResponse.json(
        { error: "Server missing OPENAI_API_KEY" },
        { status: 500 }
      );
    }
    console.log("/api/generate request received");

    const openai = new OpenAI({ apiKey });

    const body = await req.json().catch(() => ({}));
    const prompt = body?.prompt;

    if (!prompt || typeof prompt !== "string") {
      return NextResponse.json({ error: "Missing prompt" }, { status: 400 });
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

    return NextResponse.json({ recipe: text });
  } catch (error: any) {
    // Log the most useful info we can
    const status = error?.status ?? error?.response?.status;
    const message = error?.message ?? "AI generation failed";

    console.error("AI ERROR:", { status, message });

    return NextResponse.json(
      { error: message, status },
      { status: 500 }
    );
  }
}