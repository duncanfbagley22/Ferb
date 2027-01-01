"use client";

import { useState } from "react";
import Segmented from "@/components/Segmented";
import {
  AREA_TITLES,
  BINARY_SUBTYPES,
  DIRECTIONS,
  METHOD_TITLES,
  QUANTITY_SUBTYPES,
  capitalize,
  itemFormFromRow,
  measurementChanged,
  methodOptions,
  newItemPayload,
  supportsDirection,
  type Area,
  type BinarySubtype,
  type Direction,
  type ItemRow,
  type QuantitySubtype,
  type TrackingMethod,
} from "@/lib/ferb";
import {
  createItem,
  createSubarea,
  createUnit,
  setItemArchived,
  updateItem,
} from "@/lib/ferb/mutations";
import type { FerbData } from "@/lib/ferb/queries";

const field =
  "rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700";

/**
 * Creates an item, or edits one when `editing` is given. Editing can rename, move, flag as
 * priority, change the logging method or archive freely; changing how it's measured asks first
 * if the item already has targets.
 */
export default function ItemForm({
  area,
  data,
  reload,
  editing,
  onCreated,
  onSaved,
  onArchived,
}: {
  area: Area;
  data: FerbData;
  reload: () => Promise<void>;
  editing?: ItemRow;
  onCreated?: (item: ItemRow) => void;
  onSaved?: () => void;
  onArchived?: () => void;
}) {
  const initial = editing ? itemFormFromRow(editing) : null;

  const [name, setName] = useState(initial?.name ?? "");
  const [subareaId, setSubareaId] = useState<string | null>(initial?.subareaId ?? null);
  const [isQuantity, setIsQuantity] = useState(initial?.isQuantity ?? false);
  const [binarySubtype, setBinarySubtype] = useState<BinarySubtype>(initial?.binarySubtype ?? "success");
  const [quantitySubtype, setQuantitySubtype] = useState<QuantitySubtype>(initial?.quantitySubtype ?? "amount");
  const [direction, setDirection] = useState<Direction>(initial?.direction ?? "minimum");
  const [unitId, setUnitId] = useState<string | null>(initial?.unitId ?? null);
  const [method, setMethod] = useState<TrackingMethod>(initial?.method ?? "check");
  const [isPriority, setIsPriority] = useState(editing?.is_priority ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subareas = data.subareas
    .filter((s) => s.area === area)
    .sort((a, b) => a.sort_order - b.sort_order);
  const units = data.units;
  // Until something is picked, the area's first subarea and the first unit are used.
  const chosenSubareaId = subareaId ?? subareas[0]?.id ?? null;
  const chosenUnitId = unitId ?? units.find((u) => u.name === "steps")?.id ?? units[0]?.id ?? null;

  const options = methodOptions(isQuantity ? "quantity" : "binary", isQuantity ? quantitySubtype : null);
  const chosenMethod = options.includes(method) ? method : options[0];

  const form = {
    name,
    subareaId: chosenSubareaId,
    isQuantity,
    binarySubtype,
    quantitySubtype,
    direction,
    unitId: chosenUnitId,
    method: chosenMethod,
  };

  async function addSubarea() {
    const title = window.prompt(`New subarea in ${AREA_TITLES[area]}`);
    if (!title) return;
    try {
      const created = await createSubarea(area, title, data.subareas);
      await reload();
      setSubareaId(created.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function addUnit() {
    const unitName = window.prompt("New unit (for example pushups or glasses)");
    if (!unitName) return;
    try {
      const created = await createUnit(unitName, data.units);
      await reload();
      setUnitId(created.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const payload = newItemPayload(form);
    if (!payload) return;

    if (editing) {
      const targets = data.targets.filter((t) => t.item_id === editing.id);
      if (targets.length > 0 && measurementChanged(editing, payload)) {
        const logs = targets.reduce((n, t) => n + (data.logsByTarget.get(t.id)?.length ?? 0), 0);
        const ok = window.confirm(
          `This item has ${targets.length} target${targets.length === 1 ? "" : "s"} and ${logs} log${logs === 1 ? "" : "s"}. Changing how it’s measured can make their numbers not line up. Change anyway?`,
        );
        if (!ok) return;
      }
    }

    setBusy(true);
    try {
      if (editing) {
        await updateItem(editing.id, form, isPriority);
        await reload();
        onSaved?.();
      } else {
        const created = await createItem(form);
        onCreated?.(created);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  async function archive() {
    if (!editing) return;
    setBusy(true);
    try {
      await setItemArchived(editing.id, true);
      onArchived?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <input
        className={field}
        placeholder="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus={!editing}
      />

      <p className="text-sm text-zinc-500">Area: {AREA_TITLES[area]}</p>

      <label className="flex flex-col gap-1 text-sm text-zinc-500">
        Subarea
        <div className="flex gap-2">
          <select
            className={`${field} flex-1 text-base text-foreground`}
            value={chosenSubareaId ?? ""}
            onChange={(e) => setSubareaId(e.target.value)}
          >
            {subareas.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <button type="button" onClick={addSubarea} className={`${field} text-base text-foreground`}>
            + New
          </button>
        </div>
      </label>

      {editing && (
        <label className="flex items-center justify-between gap-3">
          Priority
          <input
            type="checkbox"
            checked={isPriority}
            onChange={(e) => setIsPriority(e.target.checked)}
            className="h-5 w-5"
          />
        </label>
      )}

      <Segmented
        label="Tracking type"
        options={[
          { value: "binary", title: "Binary" },
          { value: "quantity", title: "Quantity" },
        ]}
        value={isQuantity ? "quantity" : "binary"}
        onChange={(v) => setIsQuantity(v === "quantity")}
      />

      {isQuantity ? (
        <>
          <Segmented
            label="Quantity type"
            options={QUANTITY_SUBTYPES}
            value={quantitySubtype}
            onChange={setQuantitySubtype}
          />
          {supportsDirection(quantitySubtype) && (
            <Segmented label="Direction" options={DIRECTIONS} value={direction} onChange={setDirection} />
          )}
          {quantitySubtype === "amount" && (
            <label className="flex flex-col gap-1 text-sm text-zinc-500">
              Unit
              <div className="flex gap-2">
                <select
                  className={`${field} flex-1 text-base text-foreground`}
                  value={chosenUnitId ?? ""}
                  onChange={(e) => setUnitId(e.target.value)}
                >
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {capitalize(u.name)}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={addUnit} className={`${field} text-base text-foreground`}>
                  + New
                </button>
              </div>
            </label>
          )}
        </>
      ) : (
        <Segmented
          label="Binary type"
          options={BINARY_SUBTYPES}
          value={binarySubtype}
          onChange={setBinarySubtype}
        />
      )}

      {options.length > 1 && (
        <div className="flex flex-col gap-1 text-sm text-zinc-500">
          Log with
          <Segmented
            label="Log with"
            options={options.map((m) => ({ value: m, title: METHOD_TITLES[m] }))}
            value={chosenMethod}
            onChange={setMethod}
          />
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        type="submit"
        disabled={busy || name.trim() === "" || chosenSubareaId == null}
        className="rounded-lg bg-foreground px-3 py-2 font-medium text-background disabled:opacity-50"
      >
        {busy ? "Saving…" : "Save"}
      </button>

      {editing && (
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={archive}
            disabled={busy}
            className="rounded-lg border border-zinc-300 px-3 py-2 dark:border-zinc-700"
          >
            Archive item
          </button>
          <p className="text-xs text-zinc-500">
            Hides it and its targets from your lists. Restore any time from Settings → Archived.
          </p>
        </div>
      )}
    </form>
  );
}
