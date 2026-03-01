"use client";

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

type SplitParts = {
  ingredients: string[];
  instructions: string[];
  notes: string;
};

type Props = {
  open: boolean;
  recipe: RecipeRow | null;

  busy: boolean;

  detailsNotice: string;
  setDetailsNotice: (v: string) => void;

  onClose: () => void;

  onCopy: (text: string) => Promise<void>;
  onPrint: (r: RecipeRow) => void;

  // Ownership-aware actions
  isOwner: boolean;
  onSaveToCookbook: (r: RecipeRow) => void;

  // Optional publish/private toggle (only for owner)
  onTogglePublic?: (id: string, makePublic: boolean) => void;

  // Option B (Step 1): Likes (optional so we don't break callers)
  likeCount?: number;
  likedByMe?: boolean;
  onToggleLike?: (recipeId: string, nextLiked: boolean) => void;

  onEdit: (r: RecipeRow) => void;
  onDelete: (id: string) => void;

  formatDate: (iso: string | null | undefined) => string;
  extractDietaryTag: (content: string | null | undefined) => string | null;
  splitRecipeContent: (content: string) => SplitParts;
};

export default function RecipeDetailsModal(props: Props) {
  const {
    open,
    recipe,
    busy,
    detailsNotice,
    onClose,
    onCopy,
    onPrint,
    isOwner,
    onTogglePublic,
    likeCount,
    likedByMe,
    onToggleLike,
    onSaveToCookbook,
    onEdit,
    onDelete,
    formatDate,
    extractDietaryTag,
    splitRecipeContent,
  } = props;

  if (!open || !recipe) return null;

  const dietary = extractDietaryTag(recipe.content);

  const canLike = Boolean(recipe.is_public) && typeof onToggleLike === "function";
  const safeLikeCount = Number.isFinite(likeCount as number) ? (likeCount as number) : 0;
  const isLiked = Boolean(likedByMe);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Recipe details"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex w-full max-w-3xl max-h-[90vh] flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-200 p-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-semibold text-zinc-900">
                {recipe.title ?? "(untitled)"}
              </h2>

              {recipe.is_ai_generated ? (
                <span className="rounded-full bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white">
                  AI
                </span>
              ) : null}

              {recipe.category ? (
                <span className="rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700">
                  {recipe.category}
                </span>
              ) : null}

              {dietary ? (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                  {dietary}
                </span>
              ) : null}

              {!isOwner ? (
                <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700">
                  Community
                </span>
              ) : null}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
              <span>
                Created: {formatDate(recipe.created_at)}
                {recipe.updated_at ? ` • Updated: ${formatDate(recipe.updated_at)}` : ""}
              </span>

              {detailsNotice ? (
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">
                  {detailsNotice}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <button
              type="button"
              className="rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
              onClick={() => void onCopy(recipe.content ?? "")}
              disabled={busy}
            >
              Copy
            </button>

            <button
              type="button"
              className="rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
              onClick={() => onPrint(recipe)}
              disabled={busy}
            >
              Print
            </button>

            {canLike ? (
              <button
                type="button"
                className={`rounded-2xl border px-4 py-2 text-sm font-medium shadow-sm disabled:opacity-60 ${
                  isLiked
                    ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : "border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50"
                }`}
                onClick={() => onToggleLike(recipe.id, !isLiked)}
                disabled={busy}
                title={isLiked ? "Unlike" : "Like"}
              >
                {isLiked ? "♥ Liked" : "♡ Like"}
                <span className="ml-2 text-xs font-semibold text-zinc-500">
                  {safeLikeCount}
                </span>
              </button>
            ) : null}

            {!isOwner ? (
              <button
                type="button"
                className="rounded-2xl bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                onClick={() => onSaveToCookbook(recipe)}
                disabled={busy}
              >
                Save to my cookbook
              </button>
            ) : null}

            {isOwner ? (
              <button
                type="button"
                className="rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
                onClick={() => onEdit(recipe)}
                disabled={busy}
              >
                Edit
              </button>
            ) : null}

            {isOwner ? (
              <button
                type="button"
                className="rounded-2xl border border-red-500 bg-white px-4 py-2 text-sm font-medium text-red-600 shadow-sm hover:bg-red-50 disabled:opacity-60"
                onClick={() => onDelete(recipe.id)}
                disabled={busy}
              >
                Delete
              </button>
            ) : null}

            {isOwner && onTogglePublic ? (
              <button
                type="button"
                className="rounded-2xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
                onClick={() => onTogglePublic(recipe.id, !Boolean(recipe.is_public))}
                disabled={busy}
                title={recipe.is_public ? "Make private" : "Publish to community"}
              >
                {recipe.is_public ? "Make private" : "Publish"}
              </button>
            ) : null}

            <button
              type="button"
              className="rounded-2xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-zinc-800 disabled:opacity-60"
              onClick={onClose}
              disabled={busy}
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {recipe.content ? (
            (() => {
              const parts = splitRecipeContent(recipe.content);
              const hasStructured =
                parts.ingredients.length > 0 || parts.instructions.length > 0;

              if (!hasStructured) {
                return (
                  <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-800">
                    <pre className="whitespace-pre-wrap break-words font-sans leading-6">
                      {recipe.content}
                    </pre>
                  </div>
                );
              }

              return (
                <div className="rounded-2xl border border-zinc-200 bg-white">
                  <div className="p-4">
                    {parts.ingredients.length > 0 ? (
                      <div>
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                          Ingredients
                        </div>
                        <ul className="space-y-2 text-sm leading-6 text-zinc-800">
                          {parts.ingredients.map((item, idx) => (
                            <li key={idx} className="flex gap-2">
                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
                              <span className="min-w-0 break-words">
                                {item}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {parts.ingredients.length > 0 &&
                    parts.instructions.length > 0 ? (
                      <div className="my-4 h-px w-full bg-zinc-200" />
                    ) : null}

                    {parts.instructions.length > 0 ? (
                      <div>
                        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                          Instructions
                        </div>
                        <ol className="space-y-3 text-sm leading-6 text-zinc-800">
                          {parts.instructions.map((step, idx) => (
                            <li key={idx} className="flex gap-3">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-700">
                                {idx + 1}
                              </span>
                              <span className="min-w-0 break-words">
                                {step}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}

                    {parts.notes ? (
                      <div className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-3">
                        <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                          Notes
                        </div>
                        <div className="mt-1 whitespace-pre-wrap text-sm leading-6 text-zinc-800">
                          {parts.notes}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-500">
              (No content)
            </div>
          )}
        </div>
      </div>
    </div>
  );
}