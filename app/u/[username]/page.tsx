"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "../../../lib/supabaseClient";
import { extractDietaryTag, splitRecipeContent } from "../../../lib/recipeText";

type ProfileRow = {
  id: string;
  username: string;
  display_name: string | null;
};

type RecipeRow = {
  id: string;
  created_at: string;
  updated_at?: string | null;
  title: string | null;
  content: string | null;
  is_ai_generated: boolean | null;
  category?: string | null;
  dietary?: string | null;
  notes?: string | null;
  user_id?: string | null;
  is_public?: boolean | null;
  copied_from?: string | null;
};

function formatDate(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

function withTimeout<T>(thenable: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);

    thenable
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export default function UserProfilePage() {
  const params = useParams();
  const username = useMemo(() => {
    const raw = (params?.username ?? "") as string | string[];
    return Array.isArray(raw) ? raw[0] : raw;
  }, [params]);

  const [status, setStatus] = useState<string>("Loading…");
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [recipes, setRecipes] = useState<RecipeRow[]>([]);
  const [busy, setBusy] = useState<boolean>(false);

  useEffect(() => {
    let alive = true;

    async function run() {
      if (!username) return;

      setBusy(true);
      setStatus("Loading profile…");

      try {
        // 1) Find profile row by username
        const { data: profileRow, error: profileErr } = await withTimeout(
          supabase
            .from("profiles")
            .select("id, username, display_name")
            .eq("username", username)
            .maybeSingle(),
          10_000,
          "Load profile"
        );

        if (!alive) return;

        if (profileErr) {
          setProfile(null);
          setRecipes([]);
          setStatus(`Profile load failed: ${profileErr.message}`);
          return;
        }

        if (!profileRow) {
          setProfile(null);
          setRecipes([]);
          setStatus("User not found.");
          return;
        }

        setProfile(profileRow as ProfileRow);
        setStatus("Loading public recipes…");

        // 2) Load that user's public recipes
        const { data: recipeRows, error: recipeErr } = await withTimeout(
          supabase
            .from("recipes")
            .select("id, created_at, updated_at, title, content, is_ai_generated, category, dietary, notes, user_id, is_public, copied_from")
            .eq("user_id", profileRow.id)
            .eq("is_public", true)
            .order("created_at", { ascending: false })
            .limit(50),
          10_000,
          "Load public recipes"
        );

        if (!alive) return;

        if (recipeErr) {
          setRecipes([]);
          setStatus(`Recipe load failed: ${recipeErr.message}`);
          return;
        }

        setRecipes((recipeRows ?? []) as RecipeRow[]);
        setStatus(`Loaded ${recipeRows?.length ?? 0} public recipes.`);
      } catch (e: any) {
        if (!alive) return;
        setProfile(null);
        setRecipes([]);
        setStatus(`Load crashed: ${e?.message ?? String(e)}`);
      } finally {
        if (!alive) return;
        setBusy(false);
      }
    }

    void run();

    return () => {
      alive = false;
    };
  }, [username]);

  const displayName = (profile?.display_name ?? "").trim();
  const handle = profile?.username ? `@${profile.username}` : "";

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-50 to-white px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Link href="/" className="text-sm font-medium text-zinc-900 hover:underline">
            ← Back to cookbook
          </Link>

          <div className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-600 shadow-sm">
            Status: <span className="font-medium">{status}</span>
          </div>
        </div>

        <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-1">
            <h1 className="text-3xl font-bold tracking-tight text-zinc-900">
              {displayName || handle || "User"}
            </h1>
            <div className="text-sm text-zinc-600">{handle}</div>
          </div>

          <div className="mt-4 text-sm text-zinc-600">
            Showing up to 50 public recipes.
          </div>
        </div>

        <div className="mt-6 rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-zinc-900">Public recipes</h2>

          {recipes.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-6 text-sm text-zinc-600">
              No public recipes yet.
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-4">
              {recipes.map((r) => {
                const diet = (r.dietary ?? "").trim() || (extractDietaryTag(r.content) ?? "");
                const parts = r.content ? splitRecipeContent(r.content) : null;

                return (
                  <div key={r.id} className="rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-semibold text-zinc-900 sm:text-lg">
                            {r.title ?? "(untitled)"}
                          </h3>

                          {r.category ? (
                            <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700">
                              {r.category}
                            </span>
                          ) : null}

                          {diet ? (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                              {diet}
                            </span>
                          ) : null}

                          {r.is_ai_generated ? (
                            <span className="rounded-full bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white">
                              AI
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-1 text-xs text-zinc-500">
                          Created: {formatDate(r.created_at)}
                          {r.updated_at ? ` • Updated: ${formatDate(r.updated_at)}` : ""}
                        </div>

                        <div className="mt-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
                          {r.content ? (
                            <div className="max-h-24 overflow-hidden whitespace-pre-wrap break-words">
                              {r.content}
                            </div>
                          ) : (
                            <div className="text-zinc-500">(No content)</div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        className="rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
                        onClick={() => {
                          const url = new URL(window.location.origin);
                          url.pathname = "/";
                          url.searchParams.set("open", r.id);
                          window.location.href = url.toString();
                        }}
                        title="Open this recipe in the main app"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Option B (Step 1): Likes helpers
async function loadLikesForRecipeIds(recipeIds: string[]) {
  if (!authUserId) return;

  const ids = Array.from(new Set(recipeIds.filter((id) => (id ?? "").trim().length > 0)));
  if (ids.length === 0) return;

  try {
    const { data, error } = await withTimeout(
      supabase
        .from("recipe_likes")
        .select("recipe_id, user_id")
        .in("recipe_id", ids),
      10_000,
      "Load likes"
    );

    if (error) {
      // Non-fatal
      setStatus((prev) => `${prev} (Likes load failed: ${error.message})`);
      return;
    }

    const rows = (data ?? []) as Array<{ recipe_id: string; user_id: string }>;

    const counts: Record<string, number> = {};
    const mine: Record<string, boolean> = {};

    for (const id of ids) {
      counts[id] = 0;
      mine[id] = false;
    }

    for (const row of rows) {
      const rid = (row.recipe_id ?? "").toString();
      if (!rid) continue;
      counts[rid] = (counts[rid] ?? 0) + 1;
      if (row.user_id === authUserId) mine[rid] = true;
    }

    setLikeCounts((prev) => ({ ...prev, ...counts }));
    setLikedByMe((prev) => ({ ...prev, ...mine }));
  } catch (e: any) {
    setStatus((prev) => `${prev} (Likes load crashed: ${e?.message ?? String(e)})`);
  }
}

async function toggleLike(recipeId: string, nextLiked: boolean) {
  if (!authUserId) {
    setStatus("Please log in to like recipes.");
    return;
  }

  const id = (recipeId ?? "").trim();
  if (!id) return;

  setIsSaving(true);

  try {
    if (nextLiked) {
      const { error } = await withTimeout(
        supabase.from("recipe_likes").insert({ recipe_id: id, user_id: authUserId }),
        10_000,
        "Like"
      );

      if (error) {
        setStatus(`Like failed: ${error.message}`);
        return;
      }

      setStatus("Liked");
    } else {
      const { error } = await withTimeout(
        supabase
          .from("recipe_likes")
          .delete()
          .eq("recipe_id", id)
          .eq("user_id", authUserId),
        10_000,
        "Unlike"
      );

      if (error) {
        setStatus(`Unlike failed: ${error.message}`);
        return;
      }

      setStatus("Unliked");
    }

    await loadLikesForRecipeIds([id]);
  } catch (e: any) {
    setStatus(`Like toggle crashed: ${e?.message ?? String(e)}`);
  } finally {
    setIsSaving(false);
  }
}