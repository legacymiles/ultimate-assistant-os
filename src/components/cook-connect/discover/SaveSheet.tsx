"use client";

// Save to a cookbook: choose one of your cookbooks (or start one) and the
// recipe goes in. Someone else's recipe, or a house recipe, is copied into the
// cookbook as your own editable version, with where it came from in its tags,
// so it is still there if the original changes or is deleted.

import { useEffect, useState } from "react";
import { useCook } from "../CookConnect";
import type { Cookbook, Recipe } from "@/lib/cook-connect/types";
import { isHouseId } from "@/lib/cook-connect/house/recipes";
import { recordActivity } from "@/lib/cook-connect/social";
import { BookIcon, CheckIcon, CloseIcon, PlusIcon } from "../icons";
import { Spinner } from "../ui";

const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}`);

/** The base columns every Cook Connect database has, so a copy saves before and after the upgrade migration. */
function copyOf(recipe: Recipe, cookbookId: string, authorId: string) {
  const tags = new Set((recipe.tags ?? []).map((t) => t.toLowerCase()));
  for (const extra of [recipe.course, recipe.cuisine?.toLowerCase(), ...(recipe.diets ?? []), ...(recipe.collections ?? [])]) {
    if (extra) tags.add(extra);
  }
  if (isHouseId(recipe.id)) tags.add("cook connect kitchen");
  return {
    id: newId(),
    cookbook_id: cookbookId,
    author_id: authorId,
    title: recipe.title,
    description: recipe.description,
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    tags: [...tags].slice(0, 12),
    image_url: recipe.image_url,
    prep_time: recipe.prep_time,
    cook_time: recipe.cook_time,
    servings: recipe.servings,
    position: 0,
  };
}

export function SaveSheet({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const { sb, userId, notify, navigate } = useCook();
  const [books, setBooks] = useState<Cookbook[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [title, setTitle] = useState("Recipes to Try");

  useEffect(() => {
    if (!userId) return;
    void sb.from("cookbooks").select("*").eq("owner_id", userId).order("updated_at", { ascending: false })
      .then(({ data }: { data: Cookbook[] | null }) => setBooks(data ?? []));
  }, [sb, userId]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const saveInto = async (book: Cookbook) => {
    if (!userId) return;
    setBusy(book.id);
    const { error } = await sb.from("recipes").insert(copyOf(recipe, book.id, userId));
    setBusy(null);
    if (error) { notify(`Couldn't save it: ${error.message}`); return; }
    setSaved(book.id);
    if (book.privacy === "public") {
      await recordActivity(sb, { kind: "recipe_added", actor_id: userId, subject_id: book.id, summary: `saved ${recipe.title} to ${book.title}` });
    }
    notify(`${recipe.title} is in ${book.title}.`);
  };

  const createAndSave = async () => {
    if (!userId || !title.trim()) return;
    setBusy("new");
    const book: Cookbook = {
      id: newId(), owner_id: userId, title: title.trim(), description: null, cover_url: null,
      privacy: "private", created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from("cookbooks").insert({
      id: book.id, owner_id: book.owner_id, title: book.title, description: null, cover_url: null, privacy: "private",
    });
    if (error) { setBusy(null); notify(`Couldn't start that cookbook: ${error.message}`); return; }
    setBooks((prev) => [book, ...(prev ?? [])]);
    await saveInto(book);
  };

  return (
    <div className="cd-sheet-wrap" role="dialog" aria-modal="true" aria-label="Save to a cookbook">
      <button type="button" aria-label="Close" className="cd-sheet-backdrop" onClick={onClose} />
      <div className="cd-sheet cd-sheet-narrow">
        <header className="cd-sheet-head">
          <div>
            <p className="cd-eyebrow">Save to a cookbook</p>
            <h2 className="cd-sheet-title">{recipe.title}</h2>
          </div>
          <button type="button" className="cd-icon-btn" onClick={onClose} aria-label="Close"><CloseIcon size={18} /></button>
        </header>

        {books === null ? (
          <p className="cd-sheet-empty"><Spinner /> Loading your cookbooks</p>
        ) : (
          <ul className="cd-books">
            {books.map((b) => (
              <li key={b.id}>
                <button type="button" className="cd-book" onClick={() => void saveInto(b)} disabled={!!busy || saved === b.id}>
                  <span className="cd-book-spine" aria-hidden="true"><BookIcon size={16} /></span>
                  <span className="cd-book-name">{b.title}<small>{b.privacy === "public" ? "Public" : "Private"}</small></span>
                  {busy === b.id ? <Spinner size={14} /> : saved === b.id ? <span className="cd-saved"><CheckIcon size={14} /> Saved</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}

        <form className="cd-add" onSubmit={(e) => { e.preventDefault(); void createAndSave(); }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="New cookbook name" placeholder="New cookbook name" />
          <button type="submit" className="cd-btn cd-btn-primary" disabled={!!busy || !title.trim()}>
            {busy === "new" ? <Spinner size={14} /> : <PlusIcon size={14} />} New cookbook
          </button>
        </form>
        {saved && (
          <footer className="cd-sheet-foot">
            <span className="cd-foot-spacer" />
            <button type="button" className="cd-btn cd-btn-ghost" onClick={() => navigate({ page: "cookbook", id: saved })}>Open the cookbook</button>
            <button type="button" className="cd-btn cd-btn-primary" onClick={onClose}>Done</button>
          </footer>
        )}
      </div>
    </div>
  );
}
