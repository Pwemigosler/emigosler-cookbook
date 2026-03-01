// REPLACED CONTENT BEGIN
"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import {
  splitRecipeContent,
  extractDietaryTag,
  stripDietaryTag,
  applyDietaryTag,
  extractNotesSection,
  stripNotesSection,
  upsertNotesSection,
} from "../lib/recipeText";
import RecipeForm from "./components/RecipeForm";
import RecipeList from "./components/RecipeList";
import RecipeDetailsModal from "./components/RecipeDetailsModal";
import AuthPanel from "./components/AuthPanel";

type ProfileRow = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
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
  author_username?: string | null;
  author_display_name?: string | null;
};

function withTimeout<T>(thenable: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);

    Promise.resolve(thenable)
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err: unknown) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString();
}

function parseGeneratedRecipe(payload: any): { title: string; content: string } {
  // Preferred shape: { title, content }
  if (payload && typeof payload.title === "string" && typeof payload.content === "string") {
    return {
      title: payload.title.trim() || "AI Generated Recipe",
      content: payload.content.trim(),
    };
  }

  // Your current API returns: { recipe: "Title: ...\n\nIngredients: ..." }
  const recipeText: string =
    (payload && typeof payload.recipe === "string" && payload.recipe) ||
    (payload && typeof payload.text === "string" && payload.text) ||
    "";

  const lines = recipeText.split(/\r?\n/);
  let title = "AI Generated Recipe";

  // Try to pull title from first line like "Title: Something"
  const firstNonEmpty = lines.find((l) => l.trim().length > 0) ?? "";
  const m = firstNonEmpty.match(/^\s*Title\s*:\s*(.+)\s*$/i);
  if (m?.[1]) title = m[1].trim();

  // Content = everything except the leading Title line (if it exists)
  let contentLines = lines;
  if (m) {
    const firstIdx = lines.indexOf(firstNonEmpty);
    contentLines = lines.slice(firstIdx + 1);
  }

  const content = contentLines.join("\n").trim();

  return {
    title,
    content,
  };
}

export default function Home() {
  // Auth / profile state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(false);

  // Profile editor
  const [showProfileEditor, setShowProfileEditor] = useState<boolean>(false);
  const [profileUsernameDraft, setProfileUsernameDraft] = useState<string>("");
  const [profileDisplayNameDraft, setProfileDisplayNameDraft] = useState<string>("");

  // Form state
  const [title, setTitle] = useState<string>("");
  const [content, setContent] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [isAiGenerated, setIsAiGenerated] = useState<boolean>(false);
  const [autoSaveAi, setAutoSaveAi] = useState<boolean>(false);
  const [keepFormAfterSave, setKeepFormAfterSave] = useState<boolean>(false);
  const [draftReady, setDraftReady] = useState<boolean>(false);
  const [lastGeneratedHash, setLastGeneratedHash] = useState<string | null>(null);

  const [recipes, setRecipes] = useState<RecipeRow[]>([]);
  const [communityRecipes, setCommunityRecipes] = useState<RecipeRow[]>([]);
  const [status, setStatus] = useState<string>("Ready");
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  // Editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("");
  const [categoryTouched, setCategoryTouched] = useState<boolean>(false);

  // Dietary tag selection (stored in DB column; keep legacy content tagging for backward compatibility)
  const [dietary, setDietary] = useState<string>("");

  const [autoSaveDraftLocal, setAutoSaveDraftLocal] = useState<boolean>(true);

  // A) List organization controls
  const [listCategoryFilter, setListCategoryFilter] = useState<string>("");
  const [listDietaryFilter, setListDietaryFilter] = useState<string>("");
  const [listSearch, setListSearch] = useState<string>("");
  type ListView = "my" | "community";
  const [listView, setListView] = useState<ListView>("my");

  const CATEGORY_OPTIONS = ["Dinner", "Dessert", "Bread", "Soup", "Breakfast", "Snack", "Holiday"];
  const DIETARY_OPTIONS = [
    "None",
    "Keto",
    "Low Carb",
    "Gluten-Free",
    "Dairy-Free",
    "Vegan",
    "Vegetarian",
    "Paleo",
    "Whole30",
  ];

  const hasCategory = category.trim().length > 0;
  const showCategoryError = categoryTouched && !hasCategory;

  function ensureCategoryOrExplain(): boolean {
    if (category.trim()) return true;
    setCategoryTouched(true);
    setStatus("Category is required. Please select a category first.");
    return false;
  }

  function ensureLoggedInOrExplain(): boolean {
    if (!authReady) {
      setStatus("Auth is still loading. Try again in a second.");
      return false;
    }
    if (authUserId) return true;
    setStatus("You must be logged in to save, edit, or delete recipes.");
    return false;
  }

  // Restore draft when logged in (so the Auth screen doesn't look like it is "pre-filled")
  // IMPORTANT: dependency array must stay the same size between renders.
  useEffect(() => {
    if (!authUserId) return;

    const saved = localStorage.getItem("recipe_draft_v2");
    if (!saved) return;

    try {
      const parsed = JSON.parse(saved);
      setTitle(parsed.title ?? "");
      setContent(parsed.content ?? "");
      setNotes(parsed.notes ?? "");
      setCategory(parsed.category ?? "");
      setDietary(parsed.dietary ?? "");
      setIsAiGenerated(parsed.isAiGenerated ?? false);
      setStatus("Restored local draft.");
    } catch {
      // If the stored JSON is corrupted, clear it so it doesn't keep breaking restores.
      localStorage.removeItem("recipe_draft_v2");
    }
  }, [authUserId]);

  // Auto-save draft locally
  useEffect(() => {
    if (!autoSaveDraftLocal) return;

    const payload = {
      title,
      content,
      notes,
      category,
      dietary,
      isAiGenerated,
    };

    const timeout = setTimeout(() => {
      localStorage.setItem("recipe_draft_v2", JSON.stringify(payload));
    }, 500);

    return () => clearTimeout(timeout);
  }, [title, content, notes, category, dietary, isAiGenerated, autoSaveDraftLocal]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const hasChanges = title.trim() || content.trim();
    if (!hasChanges) return;

    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [title, content]);

  // Auth session tracking
  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!alive) return;

        if (error) {
          setAuthUserId(null);
          setAuthReady(true);
          setStatus(`Auth session error: ${error.message}`);
          return;
        }

        setAuthUserId(data.session?.user?.id ?? null);
        setAuthReady(true);
      } catch (e: any) {
        if (!alive) return;
        setAuthUserId(null);
        setAuthReady(true);
        setStatus(`Auth session crashed: ${e?.message ?? String(e)}`);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUserId(session?.user?.id ?? null);
      setAuthReady(true);
    });

    return () => {
      alive = false;
      try {
        sub.subscription.unsubscribe();
      } catch {}
    };
  }, []);

  async function loadProfile(userId: string) {
    setIsLoadingProfile(true);
    try {
      const { data, error } = await withTimeout(
        supabase
          .from("profiles")
          .select("id, username, display_name, avatar_url, created_at, updated_at")
          .eq("id", userId)
          .maybeSingle(),
        10_000,
        "Load profile"
      );

      if (error) {
        setProfile(null);
        setStatus(`Profile load failed: ${error.message}`);
        return;
      }

      // No profile row yet is OK. We'll prompt the user to create one.
      if (!data) {
        setProfile(null);
        setProfileUsernameDraft("");
        setProfileDisplayNameDraft("");
        setStatus("No profile found yet. Click Edit profile to set your username.");
        return;
      }

      setProfile((data ?? null) as ProfileRow | null);
      setProfileUsernameDraft((data?.username ?? "").toString());
      setProfileDisplayNameDraft((data?.display_name ?? "").toString());
    } catch (e: any) {
      setProfile(null);
      setStatus(`Profile load crashed: ${e?.message ?? String(e)}`);
    } finally {
      setIsLoadingProfile(false);
    }
  }

  useEffect(() => {
    if (!authUserId) {
      setProfile(null);
      return;
    }
    void loadProfile(authUserId);
  }, [authUserId]);

  async function saveProfileEdits() {
    if (!ensureLoggedInOrExplain()) return;

    const username = profileUsernameDraft.trim();
    const displayName = profileDisplayNameDraft.trim();

    if (!username) {
      setStatus("Username is required.");
      return;
    }

    // basic username sanity
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      setStatus("Username must be 3-20 characters: letters, numbers, underscore only.");
      return;
    }

    setIsSaving(true);
    setStatus("Saving profile...");

    try {
      const { error } = await withTimeout(
        supabase
          .from("profiles")
          .upsert(
            {
              id: authUserId,
              username,
              display_name: displayName ? displayName : null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          ),
        10_000,
        "Upsert profile"
      );

      if (error) {
        setStatus(`Profile save failed: ${error.message}`);
        return;
      }

      setStatus("Profile saved.");
      setShowProfileEditor(false);
      if (authUserId) {
        await loadProfile(authUserId);
      }
    } catch (e: any) {
      setStatus(`Profile save crashed: ${e?.message ?? String(e)}`);
    } finally {
      setIsSaving(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setAuthUserId(null);
    setProfile(null);
    setRecipes([]);

    // Clear in-memory draft fields so the next user/session starts clean.
    setEditingId(null);
    setTitle("");
    setContent("");
    setNotes("");
    setIsAiGenerated(false);
    setAutoSaveAi(false);
    setDraftReady(false);
    setCategory("");
    setDietary("");
    setCategoryTouched(false);

    setStatus("Signed out.");
  }

  // Recipe details modal (Option A): click a recipe to open a modern details view
  const [detailsRecipeId, setDetailsRecipeId] = useState<string | null>(null);
  const [detailsNotice, setDetailsNotice] = useState<string>("");

  const detailsRecipe = useMemo(() => {
    if (!detailsRecipeId) return null;
    const all = [...recipes, ...communityRecipes];
    return all.find((r) => r.id === detailsRecipeId) ?? null;
  }, [detailsRecipeId, recipes, communityRecipes]);

  function openDetails(id: string) {
    setDetailsNotice("");
    setDetailsRecipeId(id);
  }

  function closeDetails() {
    setDetailsNotice("");
    setDetailsRecipeId(null);
  }

  // Close modal on Escape
  useEffect(() => {
    if (!detailsRecipeId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDetails();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailsRecipeId]);

  // Prevent background page scrolling when the modal is open
  useEffect(() => {
    if (!detailsRecipeId) return;

    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;

    document.body.style.overflow = "hidden";

    try {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`;
      }
    } catch {}

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
    };
  }, [detailsRecipeId]);

  const busy = useMemo(() => isLoadingList || isSaving || isGenerating, [isLoadingList, isSaving, isGenerating]);

  // A) Filtered view for list
  const filteredRecipes = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    const cat = listCategoryFilter.trim();
    const diet = listDietaryFilter.trim();

    return recipes.filter((r) => {
      if (cat && (r.category ?? "") !== cat) return false;

      if (diet) {
        const detected = (r.dietary ?? "").trim() || (extractDietaryTag(r.content) ?? "");
        if ((detected ?? "") !== diet) return false;
      }

      if (!q) return true;

      const t = (r.title ?? "").toLowerCase();
      const c = (r.content ?? "").toLowerCase();
      return t.includes(q) || c.includes(q);
    });
  }, [recipes, listCategoryFilter, listDietaryFilter, listSearch]);

  const filteredCommunityRecipes = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    const cat = listCategoryFilter.trim();
    const diet = listDietaryFilter.trim();

    return communityRecipes.filter((r) => {
      if (cat && (r.category ?? "") !== cat) return false;

      if (diet) {
        const detected = (r.dietary ?? "").trim() || (extractDietaryTag(r.content) ?? "");
        if ((detected ?? "") !== diet) return false;
      }

      if (!q) return true;

      const t = (r.title ?? "").toLowerCase();
      const c = (r.content ?? "").toLowerCase();
      return t.includes(q) || c.includes(q);
    });
  }, [communityRecipes, listCategoryFilter, listDietaryFilter, listSearch]);

  async function copyTextToClipboard(text: string): Promise<boolean> {
    const value = text ?? "";

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch {}

    try {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.top = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  function escapeHtml(input: string) {
    return (input ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function buildPrintableRecipeHtml(r: RecipeRow) {
    const titleText = r.title ?? "(untitled)";
    const contentText = r.content ?? "";
    const notesText = (r.notes ?? "").trim();

    const parts = splitRecipeContent(contentText);
    const hasStructured = parts.ingredients.length > 0 || parts.instructions.length > 0;

    const ingredientsHtml =
      parts.ingredients.length > 0
        ? `<h2>Ingredients</h2><ul>${parts.ingredients.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`
        : `<h2>Ingredients</h2><p class="muted">(No ingredients detected)</p>`;

    const instructionsHtml =
      parts.instructions.length > 0
        ? `<h2>Instructions</h2><ol>${parts.instructions.map((s) => `<li>${escapeHtml(s)}</li>`).join("")}</ol>`
        : `<h2>Instructions</h2><p class="muted">(No instructions detected)</p>`;

    const finalNotes = notesText || parts.notes || "";
    const notesHtml = finalNotes ? `<h2>Notes</h2><p>${escapeHtml(finalNotes)}</p>` : "";

    const bodyHtml = hasStructured
      ? `${ingredientsHtml}<hr/>${instructionsHtml}${notesHtml ? `<hr/>${notesHtml}` : ""}`
      : `<h2>Recipe</h2><pre>${escapeHtml(contentText)}</pre>`;

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(titleText)} - Print</title>
  <style>
    :root { color-scheme: light; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 32px; color: #111; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    .meta { margin: 0 0 24px; color: #555; font-size: 12px; }
    h2 { margin: 24px 0 10px; font-size: 14px; text-transform: uppercase; letter-spacing: .08em; color: #444; }
    ul, ol { margin: 0; padding-left: 20px; }
    li { margin: 6px 0; line-height: 1.5; }
    pre { white-space: pre-wrap; word-break: break-word; background: #f6f6f6; border: 1px solid #ddd; padding: 12px; border-radius: 12px; line-height: 1.5; }
    hr { border: 0; border-top: 1px solid #ddd; margin: 20px 0; }
    .muted { color: #666; font-size: 13px; margin: 0; }
    @media print {
      body { padding: 0.5in; }
      hr { page-break-after: avoid; }
      h2 { page-break-after: avoid; }
      ul, ol { page-break-before: avoid; }
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(titleText)}</h1>
  <p class="meta">Printed: ${escapeHtml(new Date().toLocaleString())}</p>
  ${bodyHtml}
</body>
</html>`;
  }

  function printRecipeOnly(r: RecipeRow) {
    try {
      const html = buildPrintableRecipeHtml(r);

      try {
        const iframe = document.createElement("iframe");
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        iframe.style.visibility = "hidden";
        iframe.srcdoc = html;

        iframe.onload = () => {
          try {
            const win = iframe.contentWindow;
            if (!win) {
              setStatus("Print failed: could not access print frame.");
              document.body.removeChild(iframe);
              return;
            }

            setTimeout(() => {
              try {
                win.focus();
                win.print();
                setStatus("Opened print dialog.");
              } catch (e: any) {
                setStatus(`Print failed: ${e?.message ?? String(e)}`);
              } finally {
                setTimeout(() => {
                  try {
                    document.body.removeChild(iframe);
                  } catch {}
                }, 500);
              }
            }, 200);
          } catch (e: any) {
            setStatus(`Print failed: ${e?.message ?? String(e)}`);
            try {
              document.body.removeChild(iframe);
            } catch {}
          }
        };

        document.body.appendChild(iframe);
        return;
      } catch {}

      const w = window.open("", "_blank");
      if (!w) {
        setStatus("Print blocked by browser. Allow popups for localhost and try again.");
        return;
      }

      setTimeout(() => {
        try {
          w.document.open();
          w.document.write(html);
          w.document.close();

          setTimeout(() => {
            try {
              w.focus();
              w.print();
              setStatus("Opened print dialog.");
            } catch (e: any) {
              setStatus(`Print failed: ${e?.message ?? String(e)}`);
            }
          }, 250);
        } catch (e: any) {
          setStatus(`Print failed: ${e?.message ?? String(e)}`);
        }
      }, 50);
    } catch (e: any) {
      setStatus(`Print failed: ${e?.message ?? String(e)}`);
    }
  }

  async function existsDuplicateInDb(opts: { title: string; content: string | null; isAi: boolean }): Promise<boolean> {
    const t = opts.title.trim();
    const c = opts.content;

    const base = supabase
      .from("recipes")
      .select("id")
      .eq("user_id", authUserId)
      .eq("title", t)
      .eq("is_ai_generated", opts.isAi)
      .limit(1);

    const query = c === null ? base.is("content", null) : base.eq("content", c);

    const { data, error } = await withTimeout(query, 10_000, "Duplicate check");
    if (error) {
      setStatus(`Warning: duplicate check failed: ${error.message}`);
      return false;
    }

    return (data ?? []).length > 0;
  }

  async function loadRecipes() {
    if (!authUserId) {
      setRecipes([]);
      setCommunityRecipes([]);
      setStatus("Please sign in to view your cookbook.");
      return;
    }

    setIsLoadingList(true);
    setStatus("Loading recipes...");

    try {
      const { data, error } = await withTimeout(
        supabase
          .from("recipes")
          .select(
            "id, created_at, updated_at, title, content, is_ai_generated, category, dietary, notes, user_id, is_public, copied_from"
          )
          .or(`user_id.eq.${authUserId},is_public.eq.true`)
          .order("created_at", { ascending: false })
          .limit(50),
        10_000,
        "Load recipes"
      );

      if (error) {
        setRecipes([]);
        setCommunityRecipes([]);
        setStatus(`Load failed: ${error.message}`);
        return;
      }

      const rows = (data ?? []) as RecipeRow[];

      // Option A prep: enrich recipes with author info (username/display name)
      // We do this with a second query so it works even if no FK relationship is configured.
      const userIds = Array.from(
        new Set(
          rows
            .map((r) => (r.user_id ?? "").trim())
            .filter((id) => id.length > 0)
        )
      );

      const authorById = new Map<string, { username: string | null; display_name: string | null }>();

      if (userIds.length > 0) {
        const { data: profileRows, error: profileErr } = await withTimeout(
          supabase
            .from("profiles")
            .select("id, username, display_name")
            .in("id", userIds),
          10_000,
          "Load authors"
        );

        if (profileErr) {
          // Non-fatal: recipes can still load without author labels.
          setStatus((prev) => `${prev} (Author lookup failed: ${profileErr.message})`);
        } else {
          (profileRows ?? []).forEach((p: any) => {
            const id = (p?.id ?? "").toString();
            if (!id) return;
            authorById.set(id, {
              username: (p?.username ?? null) as string | null,
              display_name: (p?.display_name ?? null) as string | null,
            });
          });
        }
      }

      const enrichedRows: RecipeRow[] = rows.map((r) => {
        const a = r.user_id ? authorById.get(r.user_id) : undefined;
        return {
          ...r,
          author_username: a?.username ?? null,
          author_display_name: a?.display_name ?? null,
        };
      });

      // Split into two clear groups:
      // 1) My Cookbook (my private recipes + my copies)
      // 2) Community Recipes (public recipes not created by me)
      const myRecipes = enrichedRows.filter((r) => (r.user_id ?? "") === authUserId);
      const publicCommunity = enrichedRows.filter(
        (r) => r.is_public && (r.user_id ?? "") !== authUserId
      );

      setRecipes(myRecipes);
      setCommunityRecipes(publicCommunity);

      setStatus(
        `Loaded ${myRecipes.length} in My Cookbook • ${publicCommunity.length} in Community`
      );
    } catch (err: any) {
      setStatus(`Load crashed: ${err?.message ?? String(err)}`);
    } finally {
      setIsLoadingList(false);
    }
  }

  async function addOrUpdateRecipe() {
    if (!ensureLoggedInOrExplain()) return;

    if (!title.trim()) {
      setStatus("Please enter a title first.");
      return;
    }

    if (!ensureCategoryOrExplain()) return;

    setIsSaving(true);
    setStatus(editingId ? "Updating recipe..." : "Saving recipe...");

    try {
      const t = title.trim();

      // Legacy: keep notes in content as well so older rows still render correctly
      const mergedWithNotes = upsertNotesSection(content, notes);
      const contentWithDietary = applyDietaryTag(mergedWithNotes, dietary === "None" ? "" : dietary);
      const c = contentWithDietary.trim() ? contentWithDietary.trim() : null;

      const dietaryDb = dietary && dietary !== "None" ? dietary : null;
      const notesDb = notes.trim() ? notes.trim() : null;

      if (editingId) {
        // ownership enforcement already handled by RLS; keep local guard too
        const target = recipes.find((r) => r.id === editingId);
        if (target?.user_id && authUserId && target.user_id !== authUserId) {
          setStatus("You can only edit recipes you created.");
          return;
        }

        const { error } = await withTimeout(
          supabase
            .from("recipes")
            .update({
              title: t,
              content: c,
              is_ai_generated: isAiGenerated,
              updated_at: new Date().toISOString(),
              category: category || null,
              dietary: dietaryDb,
              notes: notesDb,
              })
            .eq("id", editingId),
          10_000,
          "Update recipe"
        );

        if (error) {
          setStatus(`Update failed: ${error.message}`);
          return;
        }

        setStatus("Updated! Reloading list...");
        setDraftReady(false);
      } else {
        const isDup = await existsDuplicateInDb({ title: t, content: c, isAi: isAiGenerated });
        if (isDup) {
          setDraftReady(false);
          setStatus("Duplicate detected: that exact recipe already exists. Edit it instead of saving a copy.");
          return;
        }

        const { error } = await withTimeout(
          supabase.from("recipes").insert([
            {
              title: t,
              content: c,
              is_ai_generated: isAiGenerated,
              category: category || null,
              dietary: dietaryDb,
              notes: notesDb,
              user_id: authUserId,
              is_public: false,
              copied_from: null,
            },
          ]),
          10_000,
          "Insert recipe"
        );

        if (error) {
          setStatus(`Save failed: ${error.message}`);
          return;
        }

        setStatus("Saved! Reloading list...");
        setDraftReady(false);
      }

      if (!keepFormAfterSave) {
        setTitle("");
        setContent("");
        setNotes("");
        setIsAiGenerated(false);
        setAutoSaveAi(false);
        setDraftReady(false);
        setCategory("");
        setDietary("");
        setCategoryTouched(false);
      }

      setEditingId(null);

      await loadRecipes();
    } catch (err: any) {
      setStatus(`${editingId ? "Update" : "Save"} crashed: ${err?.message ?? String(err)}`);
    } finally {
      setIsSaving(false);
    }
  }

  async function togglePublicForRecipe(id: string, makePublic: boolean) {
    if (!ensureLoggedInOrExplain()) return;

    const target = recipes.find((r) => r.id === id);
    if (!target) {
      setStatus("Toggle failed: recipe not found in your cookbook.");
      return;
    }

    // Only the owner can change visibility
    if (target.user_id && authUserId && target.user_id !== authUserId) {
      setStatus("You can only change visibility for recipes you created.");
      return;
    }

    setIsSaving(true);
    setStatus(makePublic ? "Publishing recipe..." : "Making recipe private...");

    try {
      const { error } = await withTimeout(
        supabase
          .from("recipes")
          .update({
            is_public: makePublic,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id),
        10_000,
        "Toggle public"
      );

      if (error) {
        setStatus(`Visibility update failed: ${error.message}`);
        return;
      }

      setDetailsNotice(makePublic ? "Published" : "Private");
      setTimeout(() => setDetailsNotice(""), 1500);

      setStatus(
        makePublic
          ? "Recipe is now public (community)."
          : "Recipe is now private (your cookbook only)."
      );

      await loadRecipes();
    } catch (e: any) {
      setStatus(`Visibility update crashed: ${e?.message ?? String(e)}`);
    } finally {
      setIsSaving(false);
    }
  }

  async function saveToMyCookbook(source: RecipeRow) {
    if (!ensureLoggedInOrExplain()) return;

    if (!source?.id) {
      setStatus("Save failed: missing recipe id.");
      return;
    }
    // You don't need to copy your own recipe.
    if (source.user_id && authUserId && source.user_id === authUserId) {
      setStatus("That recipe is already in your cookbook.");
      setDetailsNotice("Already yours");
      setTimeout(() => setDetailsNotice(""), 1500);
      return;
    }

    setIsSaving(true);
    setStatus("Saving to your cookbook...");

    try {
      // Prevent duplicate copies of the same community recipe
      const { data: existing, error: existingErr } = await withTimeout(
        supabase
          .from("recipes")
          .select("id")
          .eq("user_id", authUserId)
          .eq("copied_from", source.id)
          .limit(1),
        10_000,
        "Check existing copy"
      );

      if (existingErr) {
        setStatus(`Save failed: ${existingErr.message}`);
        return;
      }

      if ((existing ?? []).length > 0) {
        setStatus("You already saved this recipe to your cookbook.");
        setDetailsNotice("Already saved");
        setTimeout(() => setDetailsNotice(""), 1500);
        return;
      }

      // Copy fields as-is. Keep it private by default.
      const { error: insertErr } = await withTimeout(
        supabase.from("recipes").insert([
          {
            title: source.title ?? "(untitled)",
            content: source.content ?? null,
            is_ai_generated: Boolean(source.is_ai_generated),
            category: source.category ?? null,
            dietary: source.dietary ?? null,
            notes: (source.notes ?? "").trim() ? source.notes : null,
            user_id: authUserId,
            is_public: false,
            copied_from: source.id,
          },
        ]),
        10_000,
        "Insert copied recipe"
      );

      if (insertErr) {
        setStatus(`Save failed: ${insertErr.message}`);
        return;
      }

      setStatus("Saved to your cookbook.");
      setDetailsNotice("Saved");
      setTimeout(() => setDetailsNotice(""), 1500);

      await loadRecipes();
    } catch (e: any) {
      setStatus(`Save crashed: ${e?.message ?? String(e)}`);
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteRecipe(id: string) {
    if (!ensureLoggedInOrExplain()) return;

    const target = recipes.find((r) => r.id === id);
    if (target?.user_id && authUserId && target.user_id !== authUserId) {
      setStatus("You can only delete recipes you created.");
      return;
    }

    const ok = window.confirm("Delete this recipe? This cannot be undone.");
    if (!ok) return;

    setIsSaving(true);
    setStatus("Deleting recipe...");

    try {
      const { error } = await withTimeout(supabase.from("recipes").delete().eq("id", id), 10_000, "Delete recipe");

      if (error) {
        setStatus(`Delete failed: ${error.message}`);
        return;
      }

      if (editingId === id) {
        setEditingId(null);
        if (!keepFormAfterSave) {
          setTitle("");
          setContent("");
          setNotes("");
          setIsAiGenerated(false);
          setAutoSaveAi(false);
          setDraftReady(false);
          setCategory("");
          setDietary("");
          setCategoryTouched(false);
        }
      }

      setStatus("Deleted! Reloading list...");
      await loadRecipes();
    } catch (err: any) {
      setStatus(`Delete crashed: ${err?.message ?? String(err)}`);
    } finally {
      setIsSaving(false);
    }
  }

  function startEdit(r: RecipeRow) {
    if (!ensureLoggedInOrExplain()) return;
    if (r.user_id && authUserId && r.user_id !== authUserId) {
      setStatus("You can only edit recipes you created.");
      return;
    }

    setEditingId(r.id);
    setDetailsRecipeId(r.id);
    setTitle(r.title ?? "");

    const detectedDiet = (r.dietary ?? "").trim() || (extractDietaryTag(r.content) ?? "");
    setDietary(detectedDiet ?? "");

    const extractedNotes = (r.notes ?? "").trim() || extractNotesSection(r.content);
    setNotes(extractedNotes);

    const withoutDietary = stripDietaryTag(r.content);
    setContent(stripNotesSection(withoutDietary));

    setIsAiGenerated(Boolean(r.is_ai_generated));
    setAutoSaveAi(false);
    setDraftReady(false);
    setCategory(r.category ?? "");
    setCategoryTouched(false);
    setStatus(`Editing: ${r.title ?? "(untitled)"}`);

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setDetailsRecipeId(null);

    if (!keepFormAfterSave) {
      setTitle("");
      setContent("");
      setNotes("");
      setIsAiGenerated(false);
      setAutoSaveAi(false);
      setDraftReady(false);
      setCategory("");
      setDietary("");
      setCategoryTouched(false);
    }
    setDraftReady(false);
    setStatus("Edit cancelled.");
  }

  async function generateWithAI() {
    if (!ensureLoggedInOrExplain()) return;
    if (!ensureCategoryOrExplain()) return;

    setIsGenerating(true);
    setStatus("Generating recipe with AI...");

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) {
        setStatus("Session missing or expired. Please sign in again.");
        return;
      }

      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: (() => {
          const chosenCategory = category.trim();
          const chosenDietary = (dietary ?? "").trim();

          const promptParts: string[] = [];

          promptParts.push("You are writing ONE recipe for a family cookbook. You MUST follow the rules below.");
          promptParts.push("RULES:");
          promptParts.push("- The recipe MUST clearly match the given category. Do NOT switch categories.");
          if (chosenDietary && chosenDietary !== "None") {
            promptParts.push(`- The recipe MUST comply with the dietary requirement: ${chosenDietary}. Do NOT violate it.`);
          }
          promptParts.push("- Output MUST be plain text ONLY. No markdown, no extra commentary, no JSON.");
          promptParts.push(
            "- Output MUST be EXACTLY in this format and headings must match exactly:\n\nTitle: ...\n\nIngredients:\n- ...\n\nInstructions:\n1. ...\n\nNotes:\n- ..."
          );

          promptParts.push("");
          promptParts.push(`Category: ${chosenCategory}`);

          if (chosenDietary && chosenDietary !== "None") {
            promptParts.push(`Dietary: ${chosenDietary}`);
          }

          if (title.trim()) {
            promptParts.push(`Recipe idea/title: ${title.trim()}`);
            promptParts.push(
              "If the idea/title conflicts with the category or dietary requirement, prioritize category and dietary and adjust the recipe title accordingly."
            );
          } else {
            promptParts.push("Generate a creative recipe title that fits the category.");
          }

          const prompt = promptParts.join("\n");
          return JSON.stringify({ prompt });
        })(),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`API returned ${response.status}${text ? `: ${text}` : ""}`);
      }

      const payload = await response.json();
      const parsed = parseGeneratedRecipe(payload);

      setTitle(parsed.title);

      const extracted = extractNotesSection(parsed.content);
      setNotes(extracted);
      setContent(stripNotesSection(parsed.content));
      setIsAiGenerated(true);

      const newHash = `${parsed.title.trim()}::${parsed.content.trim()}::${category.trim()}::${dietary.trim()}`;
      if (lastGeneratedHash === newHash) {
        setStatus("Same recipe already generated. Modify the prompt to get a different result.");
        return;
      }
      setLastGeneratedHash(newHash);

      if (!autoSaveAi) {
        setDraftReady(true);
        setStatus("AI recipe generated. Review it, then click Add recipe to save.");
        return;
      }

      setDraftReady(false);
      setStatus("AI recipe generated. Saving it...");

      const t = parsed.title.trim() || "AI Generated Recipe";
      const mergedWithNotes = upsertNotesSection(stripNotesSection(parsed.content), notes || extractNotesSection(parsed.content));
      const contentWithDietary = applyDietaryTag(mergedWithNotes, dietary === "None" ? "" : dietary);
      const c = contentWithDietary.trim() ? contentWithDietary.trim() : null;

      const isDup = await existsDuplicateInDb({ title: t, content: c, isAi: true });
      if (isDup) {
        setDraftReady(false);
        setStatus("Duplicate detected: this AI recipe is already saved. Try tweaking the prompt.");
        return;
      }

      const dietaryDb = dietary && dietary !== "None" ? dietary : null;
      const notesDb = notes.trim() ? notes.trim() : null;

      const { error } = await withTimeout(
        supabase.from("recipes").insert([
          {
            title: t,
            content: c,
            is_ai_generated: true,
            category: category || null,
            dietary: dietaryDb,
            notes: notesDb,
            user_id: authUserId,
            is_public: false,
            copied_from: null,
          },
        ]),
        10_000,
        "Insert AI recipe"
      );

      if (error) {
        setStatus(`AI generated, but save failed: ${error.message}`);
        return;
      }

      setDraftReady(false);
      setStatus("AI recipe generated and saved! Reloading list...");
      await loadRecipes();
    } catch (err: any) {
      setStatus(`AI generation failed: ${err?.message ?? String(err)}`);
    } finally {
      setIsGenerating(false);
    }
  }

  // Load recipes when logged in
  useEffect(() => {
    if (!authUserId) return;
    void loadRecipes();
  }, [authUserId]);

  // While auth is loading
  if (!authReady) {
    return (
      <div className="min-h-screen bg-zinc-50 px-4 py-10 sm:px-6">
        <div className="mx-auto w-full max-w-3xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
          <div className="text-sm text-zinc-600">Loading auth…</div>
        </div>
      </div>
    );
  }

  // If not signed in, show AuthPanel only
  if (!authUserId) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-zinc-50 to-white px-4 py-10 sm:px-6">
        <div className="mx-auto w-full max-w-5xl">
          <div className="mb-8">
            <h1 className="text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl">Emig-Osler Cookbook</h1>
            <p className="mt-2 max-w-2xl text-base text-zinc-600 sm:text-lg">
              Sign in to access your private cookbook. Public community recipes are still “logged-in only.”
            </p>
          </div>

          <AuthPanel
            onAuthSuccess={() => {
              setStatus("Signed in. Loading your cookbook...");
            }}
          />

          <div className="mx-auto mt-6 max-w-md text-xs text-zinc-500">
            <p>
              Status: <span className="font-medium">{status}</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-50 to-white px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-5xl">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-600 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>{profile?.username ? `Logged in as ${profile.username}` : "Logged in"}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowProfileEditor(true)}
                className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-700 hover:bg-zinc-50"
              >
                Edit profile
              </button>
              <button
                onClick={() => void signOut()}
                className="rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-800"
              >
                Sign out
              </button>
            </div>
          </div>

          <h1 className="mt-4 text-4xl font-bold tracking-tight text-zinc-900 sm:text-5xl">Emig-Osler Cookbook</h1>
          <p className="mt-2 max-w-2xl text-base text-zinc-600 sm:text-lg">
            Your personal AI-powered digital cookbook. Add family recipes, generate new ones, and keep everything in one clean place.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white">{busy ? "Working…" : "Ready"}</span>

            <div className="inline-flex overflow-hidden rounded-full border border-zinc-200 bg-white shadow-sm">
              <button
                type="button"
                onClick={() => setListView("my")}
                className={
                  "px-3 py-1 text-xs " +
                  (listView === "my"
                    ? "bg-zinc-900 text-white"
                    : "text-zinc-700 hover:bg-zinc-50")
                }
              >
                My cookbook
              </button>
              <button
                type="button"
                onClick={() => setListView("community")}
                className={
                  "px-3 py-1 text-xs " +
                  (listView === "community"
                    ? "bg-zinc-900 text-white"
                    : "text-zinc-700 hover:bg-zinc-50")
                }
              >
                Community
              </button>
            </div>

            <span className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-600">
              {(listView === "my" ? filteredRecipes.length : filteredCommunityRecipes.length)} shown • {listView === "my" ? recipes.length : communityRecipes.length} saved
            </span>
            <span className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-600">Showing up to 50</span>
          </div>
        </div>

        {/* Profile editor modal */}
        {showProfileEditor && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-zinc-900">Edit profile</h2>
                <button
                  onClick={() => setShowProfileEditor(false)}
                  className="rounded-md px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100"
                >
                  Close
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <label className="block text-sm text-zinc-700">Username</label>
                  <input
                    value={profileUsernameDraft}
                    onChange={(e) => setProfileUsernameDraft(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                    placeholder="username"
                  />
                  <p className="mt-1 text-xs text-zinc-500">3-20 chars: letters, numbers, underscore.</p>
                </div>

                <div>
                  <label className="block text-sm text-zinc-700">Display name (optional)</label>
                  <input
                    value={profileDisplayNameDraft}
                    onChange={(e) => setProfileDisplayNameDraft(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                    placeholder="Patrick"
                  />
                </div>

                <div className="text-xs text-zinc-600">
                  {isLoadingProfile ? "Loading profile…" : profile ? `Last updated: ${formatDate(profile.updated_at)}` : ""}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    onClick={() => setShowProfileEditor(false)}
                    className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => void saveProfileEdits()}
                    disabled={isSaving}
                    className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {isSaving ? "Saving…" : "Save"}
                  </button>
                </div>
              </div>

              <div className="mt-4 text-xs text-zinc-500">
                Status: <span className="font-medium">{status}</span>
              </div>
            </div>
          </div>
        )}

        {/* Main layout */}
        <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
          <RecipeForm
            editingId={editingId}
            title={title}
            setTitle={setTitle}
            content={content}
            setContent={setContent}
            notes={notes}
            setNotes={setNotes}
            isAiGenerated={isAiGenerated}
            setIsAiGenerated={setIsAiGenerated}
            autoSaveAi={autoSaveAi}
            setAutoSaveAi={setAutoSaveAi}
            keepFormAfterSave={keepFormAfterSave}
            setKeepFormAfterSave={setKeepFormAfterSave}
            draftReady={draftReady}
            category={category}
            setCategory={setCategory}
            categoryTouched={categoryTouched}
            setCategoryTouched={setCategoryTouched}
            dietary={dietary}
            setDietary={setDietary}
            hasCategory={hasCategory}
            showCategoryError={showCategoryError}
            busy={busy}
            isSaving={isSaving}
            isGenerating={isGenerating}
            isLoadingList={isLoadingList}
            status={status}
            CATEGORY_OPTIONS={CATEGORY_OPTIONS}
            DIETARY_OPTIONS={DIETARY_OPTIONS}
            onSave={() => void addOrUpdateRecipe()}
            onGenerate={() => void generateWithAI()}
            onRefresh={() => void loadRecipes()}
            onClear={() => {
              setEditingId(null);
              setTitle("");
              setContent("");
              setNotes("");
              setIsAiGenerated(false);
              setAutoSaveAi(false);
              setDraftReady(false);
              setStatus("Form cleared.");
              localStorage.removeItem("recipe_draft_v2");
              setCategory("");
              setDietary("");
              setCategoryTouched(false);
            }}
            onCancelEdit={cancelEdit}
            setStatus={setStatus}
          />

          <RecipeList
            recipes={listView === "my" ? recipes : communityRecipes}
            filteredRecipes={listView === "my" ? filteredRecipes : filteredCommunityRecipes}
            busy={busy}
            CATEGORY_OPTIONS={CATEGORY_OPTIONS}
            DIETARY_OPTIONS={DIETARY_OPTIONS}
            listCategoryFilter={listCategoryFilter}
            setListCategoryFilter={setListCategoryFilter}
            listDietaryFilter={listDietaryFilter}
            setListDietaryFilter={setListDietaryFilter}
            listSearch={listSearch}
            setListSearch={setListSearch}
            openDetails={openDetails}
            startEdit={startEdit}
            deleteRecipe={(id) => void deleteRecipe(id)}
            formatDate={formatDate}
            extractDietaryTag={(c) => extractDietaryTag(c)}
          />
        </div>
      </div>

      {/* Recipe details modal */}
      <RecipeDetailsModal
        open={Boolean(detailsRecipeId && detailsRecipe)}
        recipe={detailsRecipe}
        busy={busy}
        detailsNotice={detailsNotice}
        setDetailsNotice={setDetailsNotice}
        onClose={closeDetails}
        onCopy={async (text) => {
          const ok = await copyTextToClipboard(text ?? "");
          if (ok) {
            setDetailsNotice("Copied!");
            setStatus("Copied recipe to clipboard.");
            setTimeout(() => setDetailsNotice(""), 1500);
          } else {
            setDetailsNotice("Copy failed");
            setStatus("Copy failed. Your browser may be blocking clipboard access.");
            setTimeout(() => setDetailsNotice(""), 2500);
          }
        }}
        onPrint={(r) => printRecipeOnly(r)}
        isOwner={Boolean(detailsRecipe?.user_id && authUserId && detailsRecipe.user_id === authUserId)}
        onSaveToCookbook={(r) => void saveToMyCookbook(r)}
        onEdit={(r) => {
          startEdit(r);
          closeDetails();
        }}
        onDelete={(id) => void deleteRecipe(id)}
        onTogglePublic={(id, makePublic) => void togglePublicForRecipe(id, makePublic)}
        formatDate={formatDate}
        extractDietaryTag={(c) => extractDietaryTag(c)}
        splitRecipeContent={splitRecipeContent}
      />
    </div>
  );
}
// REPLACED CONTENT END
