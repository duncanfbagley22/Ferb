/**
 * Database row shapes (snake_case, as returned by Supabase) and the pure mappers that
 * turn them into the inputs the period logic expects. No Supabase import here, so this
 * file is easy to test.
 */
import { dayFromISO } from "./days";
import type {
  Direction,
  ItemInfo,
  LogInput,
  QuantitySubtype,
  TargetInput,
  TimeDirection,
  ToleranceKind,
  TrackingType,
  WindowKind,
} from "./types";

export type Area = "surface" | "structure" | "internal" | "regulation";
export type BinarySubtype = "success" | "avoidance" | "state_check";
export type TrackingMethod = "check" | "number" | "timer" | "nfc";

export interface SubareaRow {
  id: string;
  /** null = built-in default */
  user_id: string | null;
  area: Area;
  title: string;
  sort_order: number;
  is_default: boolean;
}

export interface UnitRow {
  id: string;
  user_id: string | null;
  name: string;
  is_builtin: boolean;
}

export interface ItemRow {
  id: string;
  subarea_id: string;
  name: string;
  tracking_type: TrackingType;
  binary_subtype: BinarySubtype | null;
  quantity_subtype: QuantitySubtype | null;
  direction: Direction | null;
  unit_id: string | null;
  is_priority: boolean;
  /** null = derive from the tracking type (see effectiveMethod) */
  method?: TrackingMethod | null;
  archived_at: string | null;
  created_at: string;
}

export interface TargetRow {
  id: string;
  item_id: string;
  /** 'YYYY-MM-DD' */
  start_date: string;
  duration_days: number | null;
  cadence_days: number;
  window_kind: WindowKind;
  target_value: number | null;
  tolerance_value: number | null;
  tolerance_kind: ToleranceKind | null;
  time_direction: TimeDirection;
  once_per_day: boolean;
  /** 'YYYY-MM-DD' strings */
  skipped_on: string[];
  snoozed_until: string | null;
  show_from_minutes: number | null;
  badge_until_done: boolean;
  ended_at: string | null;
  archived_at: string | null;
  timer_started_at: string | null;
  timer_accumulated_seconds: number;
  reward: string | null;
  created_at: string;
}

export interface LogRow {
  id: string;
  target_id: string;
  logged_at: string;
  /** 'YYYY-MM-DD' */
  local_date: string;
  local_minutes: number;
  value: number | null;
}

export function itemInfoFromRow(row: ItemRow): ItemInfo {
  return {
    trackingType: row.tracking_type,
    quantitySubtype: row.quantity_subtype,
    direction: row.direction,
  };
}

export function targetInputFromRow(row: TargetRow, item: ItemRow): TargetInput {
  return {
    startDay: dayFromISO(row.start_date),
    durationDays: row.duration_days,
    intervalDays: row.cadence_days,
    windowKind: row.window_kind,
    value: row.target_value,
    tolerance: row.tolerance_value,
    toleranceKind: row.tolerance_kind ?? "absolute",
    timeDirection: row.time_direction,
    oncePerDay: row.once_per_day,
    skippedOn: row.skipped_on.map(dayFromISO),
    snoozedUntilMs: row.snoozed_until ? Date.parse(row.snoozed_until) : null,
    showFromMinutes: row.show_from_minutes,
    badgeNudge: row.badge_until_done,
    item: itemInfoFromRow(item),
  };
}

export function logInputFromRow(row: LogRow): LogInput {
  return {
    day: dayFromISO(row.local_date),
    minutes: row.local_minutes,
    value: row.value,
  };
}

/** Archived on its own, or because its item is archived. */
export function isTargetHidden(target: TargetRow, item: ItemRow): boolean {
  return target.archived_at != null || item.archived_at != null;
}
