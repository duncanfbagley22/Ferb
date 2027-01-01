/** Writes for items, subareas and units. Needs the Supabase env vars, like queries.ts. */
import { ferb } from "@/lib/supabase";
import { dayFromISO } from "./days";
import { logColumns } from "./logging";
import type { Area, ItemRow, SubareaRow, TargetRow, UnitRow } from "./rows";
import { newItemPayload, type NewItemForm } from "./labels";
import {
  endingUpdates,
  newTargetPayload,
  type TargetForm,
  type TargetItemContext,
} from "./targets";

/** Changes when a log happened and its value (editing a log from a period's list). */
export async function updateLog(
  logId: string,
  at: Date,
  value: number | null,
): Promise<void> {
  const { error } = await ferb().from("logs").update(logColumns(at, value)).eq("id", logId);
  if (error) throw new Error(`Updating log failed: ${error.message}`);
}

/** Removes one log. The screen asks for confirmation before calling this. */
export async function deleteLog(logId: string): Promise<void> {
  const { error } = await ferb().from("logs").delete().eq("id", logId);
  if (error) throw new Error(`Deleting log failed: ${error.message}`);
}

/** Saves changes to an item. Priority is part of the edit form, so it's passed along. */
export async function updateItem(
  itemId: string,
  form: NewItemForm,
  isPriority: boolean,
): Promise<void> {
  const payload = newItemPayload(form);
  if (!payload) throw new Error("The item needs a name and a subarea.");
  const { error } = await ferb()
    .from("items")
    .update({ ...payload, is_priority: isPriority })
    .eq("id", itemId);
  if (error) throw new Error(`Saving item failed: ${error.message}`);
}

/** Hides an item (and, through it, its targets) without deleting anything; restore any time. */
export async function setItemArchived(itemId: string, archived: boolean): Promise<void> {
  const { error } = await ferb()
    .from("items")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", itemId);
  if (error) throw new Error(`Updating item failed: ${error.message}`);
}

export async function updateTarget(
  targetId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  const { error } = await ferb().from("targets").update(changes).eq("id", targetId);
  if (error) throw new Error(`Saving target failed: ${error.message}`);
}

export async function setTargetArchived(targetId: string, archived: boolean): Promise<void> {
  await updateTarget(targetId, { archived_at: archived ? new Date().toISOString() : null });
}

/** Sets a target aside until a moment ("Not today", "Not until…"), or brings it back with null. */
export async function setSnooze(targetId: string, until: Date | null): Promise<void> {
  await updateTarget(targetId, { snoozed_until: until ? until.toISOString() : null });
}

/** Skips a target's current period (counts as missed). `skippedOn` is the list as loaded. */
export async function addSkip(
  targetId: string,
  skippedOn: string[],
  dayISO: string,
): Promise<void> {
  await updateTarget(targetId, { skipped_on: [...skippedOn, dayISO] });
}

/** Undoes a skip made on `dayISO` (the latest one, if it appears more than once). */
export async function removeSkip(
  targetId: string,
  skippedOn: string[],
  dayISO: string,
): Promise<void> {
  const index = skippedOn.lastIndexOf(dayISO);
  if (index < 0) return;
  const next = skippedOn.filter((_, i) => i !== index);
  await updateTarget(targetId, { skipped_on: next });
}

/** Removes a target and its logs. The screen asks for confirmation before calling this. */
export async function deleteTarget(targetId: string): Promise<void> {
  const { error } = await ferb().from("targets").delete().eq("id", targetId);
  if (error) throw new Error(`Deleting target failed: ${error.message}`);
}

/** Renames a subarea; a name already used in the same area is refused. */
export async function renameSubarea(
  subarea: SubareaRow,
  title: string,
  all: SubareaRow[],
): Promise<void> {
  const name = title.trim();
  if (name === "" || name === subarea.title) return;
  const taken = all.some(
    (s) =>
      s.id !== subarea.id &&
      s.area === subarea.area &&
      s.title.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new Error(`${subarea.area} already has a subarea called ${name}.`);
  const { error } = await ferb().from("subareas").update({ title: name }).eq("id", subarea.id);
  if (error) throw new Error(`Renaming subarea failed: ${error.message}`);
}

/** Deletes a custom subarea that no item uses (the screen checks this first). */
export async function deleteSubarea(subareaId: string): Promise<void> {
  const { error } = await ferb().from("subareas").delete().eq("id", subareaId);
  if (error) throw new Error(`Deleting subarea failed: ${error.message}`);
}

export async function createItem(form: NewItemForm): Promise<ItemRow> {
  const payload = newItemPayload(form);
  if (!payload) throw new Error("The item needs a name and a subarea.");
  const { data, error } = await ferb().from("items").insert(payload).select().single();
  if (error) throw new Error(`Saving item failed: ${error.message}`);
  return data as ItemRow;
}

/**
 * Saves a new target, then cuts the item's earlier targets off the day before it starts.
 * The insert goes first, so a failure never leaves the item without a target.
 */
export async function createTarget(
  form: TargetForm,
  ctx: TargetItemContext,
  itemTargets: TargetRow[],
): Promise<TargetRow> {
  const payload = newTargetPayload(form, ctx);
  if (!payload) throw new Error("The target needs a goal value.");

  const { data, error } = await ferb().from("targets").insert(payload).select().single();
  if (error) throw new Error(`Saving target failed: ${error.message}`);

  for (const update of endingUpdates(itemTargets, dayFromISO(form.startISO))) {
    const { error: endError } = await ferb()
      .from("targets")
      .update({ duration_days: update.duration_days })
      .eq("id", update.id);
    if (endError) {
      throw new Error(
        `The new target was saved, but ending the previous one failed: ${endError.message}`,
      );
    }
  }
  return data as TargetRow;
}

/**
 * Adds a custom subarea to an area. If one with the same name (ignoring case) already
 * exists in that area, returns it instead of making a duplicate.
 */
export async function createSubarea(
  area: Area,
  title: string,
  existing: SubareaRow[],
): Promise<SubareaRow> {
  const name = title.trim();
  if (name === "") throw new Error("The subarea needs a name.");
  const match = existing.find(
    (s) => s.area === area && s.title.toLowerCase() === name.toLowerCase(),
  );
  if (match) return match;

  const nextOrder = Math.max(0, ...existing.map((s) => s.sort_order)) + 1;
  const { data, error } = await ferb()
    .from("subareas")
    .insert({ area, title: name, sort_order: nextOrder })
    .select()
    .single();
  if (error) throw new Error(`Saving subarea failed: ${error.message}`);
  return data as SubareaRow;
}

/**
 * Adds a custom unit. A name matching an existing unit (built-in or custom, ignoring case)
 * returns that unit instead.
 */
export async function createUnit(
  name: string,
  existing: UnitRow[],
): Promise<UnitRow> {
  const trimmed = name.trim();
  if (trimmed === "") throw new Error("The unit needs a name.");
  const match = existing.find((u) => u.name.toLowerCase() === trimmed.toLowerCase());
  if (match) return match;

  const { data, error } = await ferb()
    .from("units")
    .insert({ name: trimmed })
    .select()
    .single();
  if (error) throw new Error(`Saving unit failed: ${error.message}`);
  return data as UnitRow;
}
