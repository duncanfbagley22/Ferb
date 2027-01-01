/**
 * Reads and writes against Supabase. Kept out of index.ts on purpose: importing this file
 * needs the Supabase env vars, which the unit tests don't have.
 */
import { ferb } from "@/lib/supabase";
import { logColumns } from "./logging";
import type {
  ItemRow,
  LogRow,
  SubareaRow,
  TargetRow,
  UnitRow,
} from "./rows";

export interface FerbData {
  subareas: SubareaRow[];
  units: UnitRow[];
  items: ItemRow[];
  targets: TargetRow[];
  /** Logs grouped by target id. */
  logsByTarget: Map<string, LogRow[]>;
}

const PAGE = 1000; // PostgREST returns at most 1000 rows per request

/** Reads every row of a table, paging past the 1000-row limit. */
async function fetchAll<T>(table: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await ferb()
      .from(table)
      .select("*")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Loading ${table} failed: ${error.message}`);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function loadFerbData(): Promise<FerbData> {
  const [subareas, units, items, targets, logs] = await Promise.all([
    fetchAll<SubareaRow>("subareas"),
    fetchAll<UnitRow>("units"),
    fetchAll<ItemRow>("items"),
    fetchAll<TargetRow>("targets"),
    fetchAll<LogRow>("logs"),
  ]);

  const logsByTarget = new Map<string, LogRow[]>();
  for (const log of logs) {
    const list = logsByTarget.get(log.target_id);
    if (list) list.push(log);
    else logsByTarget.set(log.target_id, [log]);
  }
  return { subareas, units, items, targets, logsByTarget };
}

/**
 * Records a log for a target. The local date and clock minutes are worked out here, in the
 * browser's time zone, so the period logic never has to know about time zones.
 */
export async function insertLog(
  targetId: string,
  value: number | null,
  at: Date = new Date(),
): Promise<string> {
  const { data, error } = await ferb()
    .from("logs")
    .insert({ target_id: targetId, ...logColumns(at, value) })
    .select("id")
    .single();
  if (error) throw new Error(`Saving log failed: ${error.message}`);
  return (data as { id: string }).id;
}
