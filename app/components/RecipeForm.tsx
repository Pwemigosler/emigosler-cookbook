"use client";

type Props = {
  editingId: string | null;

  title: string;
  setTitle: (v: string) => void;

  content: string;
  setContent: (v: string) => void;

  notes: string;
  setNotes: (v: string) => void;

  isAiGenerated: boolean;
  setIsAiGenerated: (v: boolean) => void;

  autoSaveAi: boolean;
  setAutoSaveAi: (v: boolean) => void;

  keepFormAfterSave: boolean;
  setKeepFormAfterSave: (v: boolean) => void;

  draftReady: boolean;

  category: string;
  setCategory: (v: string) => void;

  categoryTouched: boolean;
  setCategoryTouched: (v: boolean) => void;

  dietary: string;
  setDietary: (v: string) => void;

  hasCategory: boolean;
  showCategoryError: boolean;

  busy: boolean;
  isSaving: boolean;
  isGenerating: boolean;
  isLoadingList: boolean;

  status: string;

  CATEGORY_OPTIONS: string[];
  DIETARY_OPTIONS: string[];

  onSave: () => void;
  onGenerate: () => void;
  onRefresh: () => void;
  onClear: () => void;
  onCancelEdit: () => void;

  setStatus: (v: string) => void;
};

export default function RecipeForm(props: Props) {
  const {
    editingId,

    title,
    setTitle,

    content,
    setContent,

    notes,
    setNotes,

    isAiGenerated,
    setIsAiGenerated,

    autoSaveAi,
    setAutoSaveAi,

    keepFormAfterSave,
    setKeepFormAfterSave,

    draftReady,

    category,
    setCategory,

    setCategoryTouched,

    dietary,
    setDietary,

    hasCategory,
    showCategoryError,

    busy,
    isSaving,
    isGenerating,
    isLoadingList,

    status,

    CATEGORY_OPTIONS,
    DIETARY_OPTIONS,

    onSave,
    onGenerate,
    onRefresh,
    onClear,
    onCancelEdit,

    setStatus,
  } = props;

  return (
    <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900">
            {editingId ? "Edit recipe" : "Add a recipe"}
          </h2>
          <p className="mt-1 text-sm text-zinc-600">
            {editingId
              ? "Update the title or content and save your changes."
              : "Write your own recipe or generate one with AI."}
          </p>
        </div>

        {editingId ? (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
            Editing
          </span>
        ) : null}
      </div>

      <div className="mt-5">
        <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Category
        </label>
        <select
          className={`w-full rounded-2xl border bg-white px-4 py-3 text-sm text-zinc-900 shadow-sm focus:border-zinc-300 ${
            showCategoryError ? "border-red-500" : "border-zinc-200"
          }`}
          value={category}
          onChange={(e) => {
            const v = e.target.value;
            setCategory(v);
            setCategoryTouched(true);
            if (v) setStatus(`Category set to: ${v}. AI generation will use this.`);
          }}
          onBlur={() => setCategoryTouched(true)}
        >
          <option value="">Select category</option>
          {CATEGORY_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>

        <div className={`mt-1 text-xs ${showCategoryError ? "text-red-600" : "text-zinc-500"}`}>
          Category is required for saving and for AI generation.
          {showCategoryError ? " Please select one." : ""}
        </div>

        <label className="mb-2 mt-4 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Dietary
        </label>
        <select
          className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 shadow-sm focus:border-zinc-300"
          value={dietary}
          onChange={(e) => {
            const v = e.target.value;
            setDietary(v);
            if (v) setStatus(`Dietary set to: ${v}. AI generation will follow this.`);
          }}
        >
          {DIETARY_OPTIONS.map((opt) => (
            <option key={opt} value={opt === "None" ? "" : opt}>
              {opt}
            </option>
          ))}
        </select>
        <div className="mt-1 text-xs text-zinc-500">
          Optional. If set, AI generation will follow it. When you save, we store it in the recipe text as “Dietary: …”.
        </div>

        <label className="mb-2 mt-4 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Title
        </label>
        <input
          className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 shadow-sm outline-none ring-0 placeholder:text-zinc-400 focus:border-zinc-300 focus:outline-none"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Example: Instant Pot Pulled Pork"
        />

        <label className="mb-2 mt-4 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Content
        </label>
        <textarea
          className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 shadow-sm outline-none placeholder:text-zinc-400 focus:border-zinc-300"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={10}
          placeholder="Ingredients + steps…"
        />

        <label className="mb-2 mt-4 block text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Notes
        </label>
        <textarea
          className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 shadow-sm outline-none placeholder:text-zinc-400 focus:border-zinc-300"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="Optional notes (tips, substitutions, what worked, what to avoid)…"
        />
        <div className="mt-1 text-xs text-zinc-500">
          Notes are saved under a “Notes:” section in the recipe.
        </div>

        <label className="mt-4 flex items-center gap-2 text-sm text-zinc-700">
          <input
            type="checkbox"
            checked={isAiGenerated}
            onChange={(e) => {
              const checked = e.target.checked;
              setIsAiGenerated(checked);
              if (!checked) {
                // draftReady is controlled in parent, but leaving this here does not break anything
              }
            }}
          />
          This recipe was generated with AI
        </label>

        <label className="mt-2 flex items-center gap-2 text-sm text-zinc-700">
          <input type="checkbox" checked={autoSaveAi} onChange={(e) => setAutoSaveAi(e.target.checked)} />
          Auto-save AI recipes
        </label>
        <div className="mt-1 text-xs text-zinc-500">
          If enabled, clicking Generate will save immediately. Otherwise, Generate fills the form and you click Add recipe.
        </div>

        <label className="mt-3 flex items-center gap-2 text-sm text-zinc-700">
          <input
            type="checkbox"
            checked={keepFormAfterSave}
            onChange={(e) => setKeepFormAfterSave(e.target.checked)}
          />
          Keep form text after save
        </label>
        <div className="mt-1 text-xs text-zinc-500">
          Helpful for testing duplicate guard or saving a similar recipe with small edits.
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <button
            className="rounded-2xl bg-zinc-900 px-4 py-3 text-sm font-medium text-white shadow-sm hover:bg-zinc-800 disabled:opacity-60"
            onClick={onSave}
            type="button"
            disabled={busy || !hasCategory}
            title={!hasCategory ? "Select a category first" : ""}
          >
            {isSaving ? (editingId ? "Updating…" : "Saving…") : editingId ? "Save changes" : "Add recipe"}
          </button>

          <button
            className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
            onClick={onGenerate}
            type="button"
            disabled={busy || !hasCategory}
            title={!hasCategory ? "Select a category first" : ""}
          >
            {isGenerating ? "Generating…" : autoSaveAi ? "Generate + Save" : "Generate"}
          </button>

          <button
            className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
            onClick={onRefresh}
            type="button"
            disabled={busy}
          >
            {isLoadingList ? "Loading…" : "Refresh"}
          </button>

          <button
            className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm font-medium text-zinc-900 shadow-sm hover:bg-zinc-50 disabled:opacity-60"
            type="button"
            onClick={onClear}
            disabled={busy}
          >
            Clear
          </button>
        </div>

        {editingId ? (
          <div className="mt-3">
            <button
              className="w-full rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-60"
              type="button"
              onClick={onCancelEdit}
              disabled={busy}
            >
              Cancel edit
            </button>
          </div>
        ) : null}

        <div className="mt-5 rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Status</div>
              <div className="mt-1 font-medium text-zinc-900">{status}</div>
            </div>
            {draftReady ? (
              <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-medium text-white">
                Draft Ready
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}