/**
 * Display names and form rules for items, ported from TrackingType.swift and AddItemView.swift.
 * Pure data and functions, so the rules are testable apart from the screens.
 */
import type {
  BinarySubtype,
  ItemRow,
  TrackingMethod,
} from "./rows";
import type { Direction, QuantitySubtype, TrackingType } from "./types";

export const BINARY_SUBTYPES: { value: BinarySubtype; title: string }[] = [
  { value: "success", title: "Did it" },
  { value: "avoidance", title: "Avoided it" },
  { value: "state_check", title: "State check" },
];

export const QUANTITY_SUBTYPES: { value: QuantitySubtype; title: string }[] = [
  { value: "amount", title: "Amount" },
  { value: "duration", title: "Duration" },
  { value: "time_target", title: "Time target" },
];

/** A cap is "at most", a target is "at least". */
export const DIRECTIONS: { value: Direction; title: string }[] = [
  { value: "minimum", title: "Target" },
  { value: "maximum", title: "Cap" },
];

export const METHOD_TITLES: Record<TrackingMethod, string> = {
  check: "Check",
  number: "Number",
  timer: "Timer",
  nfc: "NFC",
};

/** Cap/target direction only applies to amount and duration, not a clock-time target. */
export function supportsDirection(subtype: QuantitySubtype | null): boolean {
  return subtype === "amount" || subtype === "duration";
}

/** Methods that make sense for an item with this kind of tracking. */
export function methodOptions(
  trackingType: TrackingType,
  quantitySubtype: QuantitySubtype | null,
): TrackingMethod[] {
  if (trackingType !== "quantity") return ["check", "nfc"];
  switch (quantitySubtype) {
    case "duration":
      return ["timer", "number"];
    case "time_target":
      return ["number", "nfc"];
    default:
      return ["number"];
  }
}

/** The stored method, or a sensible default for items that don't have one. */
export function effectiveMethod(item: ItemRow): TrackingMethod {
  if (item.method) return item.method;
  if (item.tracking_type !== "quantity") return "check";
  return item.quantity_subtype === "duration" ? "timer" : "number";
}

/** "Amount · Target · Number" style description of how an item is measured and logged. */
export function itemTypeSummary(item: ItemRow): string {
  const type =
    item.tracking_type === "binary"
      ? (BINARY_SUBTYPES.find((s) => s.value === item.binary_subtype)?.title ?? "Did it")
      : (QUANTITY_SUBTYPES.find((s) => s.value === item.quantity_subtype)?.title ?? "Amount");
  const direction = DIRECTIONS.find((d) => d.value === item.direction)?.title;
  return [type, direction, METHOD_TITLES[effectiveMethod(item)]]
    .filter(Boolean)
    .join(" · ");
}

/** The form values that would recreate an existing item (for the edit screen). */
export function itemFormFromRow(item: ItemRow): NewItemForm {
  return {
    name: item.name,
    subareaId: item.subarea_id,
    isQuantity: item.tracking_type === "quantity",
    binarySubtype: item.binary_subtype ?? "success",
    quantitySubtype: item.quantity_subtype ?? "amount",
    direction: item.direction ?? "minimum",
    unitId: item.unit_id,
    method: effectiveMethod(item),
  };
}

/**
 * True when an edit changes how the item is measured (not just its name, subarea,
 * priority or logging method). Existing targets and logs may stop lining up then.
 */
export function measurementChanged(
  item: ItemRow,
  next: NonNullable<ReturnType<typeof newItemPayload>>,
): boolean {
  return (
    item.tracking_type !== next.tracking_type ||
    item.binary_subtype !== next.binary_subtype ||
    item.quantity_subtype !== next.quantity_subtype ||
    item.direction !== next.direction ||
    item.unit_id !== next.unit_id
  );
}

export function capitalize(text: string): string {
  return text.length === 0 ? text : text[0].toUpperCase() + text.slice(1);
}

export interface NewItemForm {
  name: string;
  subareaId: string | null;
  isQuantity: boolean;
  binarySubtype: BinarySubtype;
  quantitySubtype: QuantitySubtype;
  direction: Direction;
  /** Only used for amount items. */
  unitId: string | null;
  method: TrackingMethod;
}

/**
 * The row to insert for a new item, or null if the form isn't ready to save.
 * Fields that don't apply to the chosen type are left null, which is what the
 * database's check constraints require.
 */
export function newItemPayload(form: NewItemForm) {
  const name = form.name.trim();
  if (name === "" || form.subareaId == null) return null;

  const trackingType: TrackingType = form.isQuantity ? "quantity" : "binary";
  const subtype = form.isQuantity ? form.quantitySubtype : null;
  const options = methodOptions(trackingType, subtype);

  return {
    name,
    subarea_id: form.subareaId,
    tracking_type: trackingType,
    binary_subtype: form.isQuantity ? null : form.binarySubtype,
    quantity_subtype: subtype,
    direction: supportsDirection(subtype) ? form.direction : null,
    unit_id: subtype === "amount" ? form.unitId : null,
    method: options.includes(form.method) ? form.method : options[0],
  };
}
