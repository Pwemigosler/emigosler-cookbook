"use client";

import Link from "next/link";

type RecipeRow = {
  id: string;
  created_at: string;
  updated_at?: string | null;
  title: string | null;
  content: string | null;
  is_ai_generated: boolean | null;
  category?: string | null;

  // Option A: author identity for community UX
  author_username?: string | null;
  author_display_name?: string | null;
};

type Props = {
  recipes: RecipeRow[];
  filteredRecipes: RecipeRow[];
  busy: boolean;

  CATEGORY_OPTIONS: string[];
  DIETARY_OPTIONS: string[];

  listCategoryFilter: string;
  setListCategoryFilter: (v: string) => void;

  listDietaryFilter: string;
  setListDietaryFilter: (v: string) => void;

  listSearch: string;
  setListSearch: (v: string) => void;

  openDetails: (id: string) => void;
  startEdit: (r: RecipeRow) => void;
  deleteRecipe: (id: string) => void;

  formatDate: (iso: string | null | undefined) => string;
  extractDietaryTag: (content: string | null | undefined) => string | null;
};

export default function RecipeList(props: Props) {
  const {
    recipes,
    filteredRecipes,
    busy,
    CATEGORY_OPTIONS,
    DIETARY_OPTIONS,
    listCategoryFilter,
    setListCategoryFilter,
    listDietaryFilter,
    setListDietaryFilter,
    listSearch,
    setListSearch,
    openDetails,
    startEdit,
    deleteRecipe,
    formatDate,
    extractDietaryTag,
  } = props;

  return (
    <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900">Latest recipes</h2>
          <p className="mt-1 text-sm text-zinc-600">Your newest recipes appear first.</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Filter</label>

            <select
              className="rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-800 shadow-sm focus:border-zinc-300"
              value={listCategoryFilter}
              onChange={(e) => setListCategoryFilter(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            <select
              className="rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-800 shadow-sm focus:border-zinc-300"
              value={listDietaryFilter}
              onChange={(e) => setListDietaryFilter(e.target.value)}
              aria-label="Filter by dietary"
              title="Filter by dietary"
            >
              <option value="">All dietary</option>
              {DIETARY_OPTIONS.filter((d) => d !== "None").map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <input
            className="w-full rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-800 shadow-sm placeholder:text-zinc-400 focus:border-zinc-300 sm:w-56"
            placeholder="Search title or content"
            value={listSearch}
            onChange={(e) => setListSearch(e.target.value)}
          />

          <div className="rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-600">
            Showing up to 50
          </div>
        </div>
      </div>

      {filteredRecipes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-6 text-sm text-zinc-600">
          No recipes match your filter. Try “All categories”, “All dietary”, or clear search.
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filteredRecipes.map((r) => {
            const diet = extractDietaryTag(r.content);

            const authorUsername = (r.author_username ?? "").trim();
            const authorDisplay = (r.author_display_name ?? "").trim();
            const hasAuthor = Boolean(authorUsername || authorDisplay);

            return (
              <div
                key={r.id}
                id={`recipe-${r.id}`}
                className="group rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm transition hover:-translate-y-[1px] hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDetails(r.id)}
                        className="min-w-0 text-left"
                        aria-label="Open recipe details"
                      >
                        <h3 className="truncate text-base font-semibold text-zinc-900 sm:text-lg">
                          {r.title ?? "(untitled)"}
                        </h3>
                      </button>

                      {r.is_ai_generated ? (
                        <span className="rounded-full bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white">
                          AI
                        </span>
                      ) : null}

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
                    </div>

                    {/* Option A: Author line (clickable) */}
                    {hasAuthor ? (
                      <div className="mt-1 text-xs text-zinc-500">
                        by{" "}
                        {authorUsername ? (
                          <Link
                            href={`/u/${encodeURIComponent(authorUsername)}`}
                            className="font-medium text-zinc-900 hover:underline"
                            title={`View @${authorUsername}`}
                          >
                            @{authorUsername}
                          </Link>
                        ) : (
                          <span className="font-medium text-zinc-900">{authorDisplay}</span>
                        )}
                      </div>
                    ) : null}

                    <div className="mt-1 text-xs text-zinc-500">
                      Created: {formatDate(r.created_at)}
                      {r.updated_at ? ` • Updated: ${formatDate(r.updated_at)}` : ""}
                    </div>

                    <div className="mt-3 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
                      {r.content ? (
                        <div className="max-h-20 overflow-hidden whitespace-pre-wrap break-words">
                          {r.content}
                        </div>
                      ) : (
                        <div className="text-zinc-500">(No content)</div>
                      )}

                      <button
                        type="button"
                        onClick={() => openDetails(r.id)}
                        className="mt-2 text-xs font-medium text-zinc-900 hover:underline"
                      >
                        View details
                      </button>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 pt-1">
                    <button
                      className="rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
                      type="button"
                      onClick={() => startEdit(r)}
                      disabled={busy}
                    >
                      Edit
                    </button>

                    <button
                      className="rounded-2xl border border-red-500 bg-white px-4 py-2 text-sm font-medium text-red-600 shadow-sm hover:bg-red-50 disabled:opacity-60"
                      type="button"
                      onClick={() => deleteRecipe(r.id)}
                      disabled={busy}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 text-xs text-zinc-500">
        {filteredRecipes.length} shown • {recipes.length} saved
      </div>
    </div>
  );
}