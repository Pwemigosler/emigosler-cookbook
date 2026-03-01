

export function splitRecipeContent(raw: string): {
  ingredients: string[];
  instructions: string[];
  notes: string;
} {
  const text = (raw ?? "").trim();
  if (!text) {
    return { ingredients: [], instructions: [], notes: "" };
  }

  // Normalize line endings and keep simple markdown-ish bullets.
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  // Find headings (case-insensitive)
  const idxIngredients = lines.findIndex((l) => /^\s*ingredients\s*:\s*$/i.test(l.trim()));
  const idxInstructions = lines.findIndex((l) => /^\s*instructions\s*:\s*$/i.test(l.trim()));
  const idxNotes = lines.findIndex((l) => /^\s*notes\s*:\s*$/i.test(l.trim()));

  // If we don't detect any headings, return everything as notes
  if (idxIngredients === -1 && idxInstructions === -1 && idxNotes === -1) {
    return { ingredients: [], instructions: [], notes: text };
  }

  const cleanItem = (s: string) =>
    s
      .replace(/^\s*[-*•]\s+/, "")
      .replace(/^\s*\d+\s*[.)]\s+/, "")
      .trim();

  // Determine section boundaries
  const startIng = idxIngredients !== -1 ? idxIngredients + 1 : -1;
  const startIns = idxInstructions !== -1 ? idxInstructions + 1 : -1;
  const startNotes = idxNotes !== -1 ? idxNotes + 1 : -1;

  // Helper to compute the next heading index after a given index
  const nextHeadingAfter = (idx: number) => {
    const candidates = [idxIngredients, idxInstructions, idxNotes]
      .filter((v) => v !== -1 && v > idx)
      .sort((a, b) => a - b);
    return candidates.length ? candidates[0] : lines.length;
  };

  // Ingredients block
  const ingredientsBlock =
    startIng !== -1 ? lines.slice(startIng, nextHeadingAfter(idxIngredients)) : [];

  // Instructions block
  const instructionsBlock =
    startIns !== -1 ? lines.slice(startIns, nextHeadingAfter(idxInstructions)) : [];

  // Notes block
  const notesBlock = startNotes !== -1 ? lines.slice(startNotes, nextHeadingAfter(idxNotes)) : [];

  const ingredients = ingredientsBlock.map((l) => cleanItem(l)).filter((l) => l.length > 0);

  const instructions = instructionsBlock.map((l) => cleanItem(l)).filter((l) => l.length > 0);

  // Notes can be bullets or plain lines; keep as a paragraph-like block.
  const notes = notesBlock
    .map((l) => cleanItem(l))
    .filter((l) => l.length > 0)
    .join("\n")
    .trim();

  return { ingredients, instructions, notes };
}

export function extractDietaryTag(raw: string | null | undefined): string | null {
  const text = raw ?? "";
  const m = text.match(/^\s*Dietary\s*:\s*([^\r\n]+)\s*(?:\r?\n|$)/i);
  return m?.[1] ? m[1].trim() : null;
}

export function stripDietaryTag(raw: string | null | undefined): string {
  const text = raw ?? "";
  return text.replace(/^\s*Dietary\s*:\s*[^\r\n]+\s*(\r?\n)+/i, "").trim();
}

export function applyDietaryTag(raw: string, dietary: string): string {
  const cleaned = stripDietaryTag(raw);
  const base = cleaned.trim();
  if (!dietary.trim()) return base;
  if (!base) return `Dietary: ${dietary.trim()}`;
  return `Dietary: ${dietary.trim()}\n\n${base}`;
}

export function extractNotesSection(raw: string | null | undefined): string {
  const parts = splitRecipeContent(raw ?? "");
  return (parts.notes ?? "").trim();
}

export function stripNotesSection(raw: string | null | undefined): string {
  const text = (raw ?? "").replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  const idxNotes = lines.findIndex((l) => /^\s*notes\s*:\s*$/i.test(l.trim()));
  if (idxNotes === -1) return (raw ?? "").trim();

  // Remove Notes: heading and everything after it
  const kept = lines.slice(0, idxNotes).join("\n").trim();
  return kept;
}

export function upsertNotesSection(raw: string, notes: string): string {
  const base = stripNotesSection(raw).trim();
  const n = (notes ?? "").trim();
  if (!n) return base;

  // Normalize bullets for storage
  const normalizedNotes = n
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line.startsWith("-") || line.startsWith("•") || line.startsWith("*")
        ? line
        : `- ${line}`
    )
    .join("\n");

  if (!base) return `Notes:\n${normalizedNotes}`;

  return `${base}\n\nNotes:\n${normalizedNotes}`;
}