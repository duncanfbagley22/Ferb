import { describe, expect, it } from "vitest";
import {
  effectiveMethod,
  methodOptions,
  newItemPayload,
  supportsDirection,
  type ItemRow,
  type NewItemForm,
} from "./index";

const form: NewItemForm = {
  name: "  Floss  ",
  subareaId: "s-teeth",
  isQuantity: false,
  binarySubtype: "success",
  quantitySubtype: "amount",
  direction: "minimum",
  unitId: "u-steps",
  method: "check",
};

describe("methodOptions", () => {
  it("offers methods that fit the tracking type", () => {
    expect(methodOptions("binary", null)).toEqual(["check", "nfc"]);
    expect(methodOptions("quantity", "amount")).toEqual(["number"]);
    expect(methodOptions("quantity", "duration")).toEqual(["timer", "number"]);
    expect(methodOptions("quantity", "time_target")).toEqual(["number", "nfc"]);
  });

  it("direction applies to amount and duration only", () => {
    expect(supportsDirection("amount")).toBe(true);
    expect(supportsDirection("duration")).toBe(true);
    expect(supportsDirection("time_target")).toBe(false);
    expect(supportsDirection(null)).toBe(false);
  });
});

describe("newItemPayload", () => {
  it("needs a name and a subarea", () => {
    expect(newItemPayload({ ...form, name: "   " })).toBeNull();
    expect(newItemPayload({ ...form, subareaId: null })).toBeNull();
  });

  it("builds a binary item and clears quantity-only fields", () => {
    expect(newItemPayload(form)).toEqual({
      name: "Floss",
      subarea_id: "s-teeth",
      tracking_type: "binary",
      binary_subtype: "success",
      quantity_subtype: null,
      direction: null,
      unit_id: null,
      method: "check",
    });
  });

  it("builds an amount item with direction and unit", () => {
    const p = newItemPayload({ ...form, isQuantity: true, direction: "maximum", method: "number" });
    expect(p).toMatchObject({
      tracking_type: "quantity",
      binary_subtype: null,
      quantity_subtype: "amount",
      direction: "maximum",
      unit_id: "u-steps",
      method: "number",
    });
  });

  it("drops the unit for durations and direction for time targets", () => {
    const duration = newItemPayload({ ...form, isQuantity: true, quantitySubtype: "duration", method: "timer" });
    expect(duration).toMatchObject({ unit_id: null, direction: "minimum", method: "timer" });
    const time = newItemPayload({ ...form, isQuantity: true, quantitySubtype: "time_target", method: "number" });
    expect(time).toMatchObject({ unit_id: null, direction: null });
  });

  it("falls back to a valid method when the chosen one doesn't fit", () => {
    const p = newItemPayload({ ...form, isQuantity: true, quantitySubtype: "amount", method: "timer" });
    expect(p?.method).toBe("number");
  });
});

describe("effectiveMethod", () => {
  const base: ItemRow = {
    id: "i",
    subarea_id: "s",
    name: "x",
    tracking_type: "binary",
    binary_subtype: "success",
    quantity_subtype: null,
    direction: null,
    unit_id: null,
    is_priority: false,
    archived_at: null,
    created_at: "2026-12-01T00:00:00Z",
  };
  it("uses the stored method, else derives one", () => {
    expect(effectiveMethod({ ...base, method: "nfc" })).toBe("nfc");
    expect(effectiveMethod(base)).toBe("check");
    expect(effectiveMethod({ ...base, tracking_type: "quantity", quantity_subtype: "duration" })).toBe("timer");
    expect(effectiveMethod({ ...base, tracking_type: "quantity", quantity_subtype: "amount" })).toBe("number");
  });
});
