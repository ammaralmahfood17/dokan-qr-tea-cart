import { describe, expect, it } from "vitest";
import {
  aggregateShiftChannels,
  businessDayStart,
  canCancelOrder,
  canManageCashAdjustments,
  canMoveOrder,
  computeCashChange,
  isValidManualSaleZone,
  reconcileShift,
  validateAndPriceModifierSelection,
} from "./dokanRules";

describe("dokan operational rules", () => {
  it("computes the business day boundary in the store's own timezone, not the server's", () => {
    // 01:30 Bahrain time (UTC+3) on Aug 16 is still Aug 15 in UTC.
    const almostMidnightBahrain = new Date("2026-08-15T22:30:00.000Z");
    expect(businessDayStart(almostMidnightBahrain, "Asia/Bahrain").toISOString()).toBe("2026-08-15T21:00:00.000Z");

    // 13:00 Bahrain time on Aug 17 -> business day start is midnight Aug 17 Bahrain.
    const middayBahrainNextDay = new Date("2026-08-17T10:00:00.000Z");
    expect(businessDayStart(middayBahrainNextDay, "Asia/Bahrain").toISOString()).toBe("2026-08-16T21:00:00.000Z");

    // UTC business should match the naive server-local calculation.
    expect(businessDayStart(new Date("2026-08-16T05:00:00.000Z"), "UTC").toISOString()).toBe("2026-08-16T00:00:00.000Z");
  });

  it("only allows the defined service pipeline", () => {
    expect(canMoveOrder("new", "confirmed")).toBe(true);
    expect(canMoveOrder("ready", "preparing")).toBe(false);
    expect(canMoveOrder("paid_cash", "refunded")).toBe(true);
  });

  it("limits cancellation and sensitive cash activity to managers and owners", () => {
    expect(canCancelOrder("owner")).toBe(true);
    expect(canCancelOrder("manager")).toBe(true);
    expect(canCancelOrder("staff")).toBe(false);
    expect(canManageCashAdjustments("owner")).toBe(true);
    expect(canManageCashAdjustments("manager")).toBe(true);
    expect(canManageCashAdjustments("staff")).toBe(false);
  });

  it("calculates cash change and rejects underpayment", () => {
    expect(computeCashChange(1.2, 2)).toBe(0.8);
    expect(computeCashChange(1.1, 1.1)).toBe(0);
    expect(() => computeCashChange(2, 1.9)).toThrow("below the total");
  });

  it("requires the correct active service zone for manual table and vehicle sales", () => {
    expect(isValidManualSaleZone("walk_in", null)).toBe(true);
    expect(isValidManualSaleZone("walk_in", { kind: "table", isActive: true })).toBe(false);
    expect(isValidManualSaleZone("dine_in", { kind: "table", isActive: true })).toBe(true);
    expect(isValidManualSaleZone("dine_in", { kind: "vehicle", isActive: true })).toBe(false);
    expect(isValidManualSaleZone("vehicle", { kind: "vehicle", isActive: true })).toBe(true);
    expect(isValidManualSaleZone("vehicle", { kind: "vehicle", isActive: false })).toBe(false);
  });

  it("reconciles QR and manual cash sales alongside operational movements", () => {
    expect(reconcileShift(10, [
      { type: "cash_sale", amount: 4.5 },
      { type: "cash_in", amount: 2 },
      { type: "expense", amount: 1 },
      { type: "cash_refund", amount: 0.5 },
    ], 15)).toEqual({ expected: 15, variance: 0 });
  });

  it("attributes QR and manual cash totals independently for every cashier shift", () => {
    expect(aggregateShiftChannels([
      { shiftId: 1, channel: "qr", total: "1.100" },
      { shiftId: 1, channel: "manual", total: 0.8 },
      { shiftId: 1, channel: "qr", total: 0.2 },
      { shiftId: 2, channel: "manual", total: 2 },
    ])).toEqual({ 1: { qr: 1.3, manual: 0.8 }, 2: { qr: 0, manual: 2 } });
  });

  it("prices validated single- and multi-select modifiers with millime precision", () => {
    expect(validateAndPriceModifierSelection(1, [10, 11], [
      { id: 10, minSelections: 1, maxSelections: 1 },
      { id: 11, minSelections: 0, maxSelections: 2 },
    ], [
      { id: 100, groupId: 10, priceDelta: "0.100" },
      { id: 101, groupId: 11, priceDelta: "0.050" },
      { id: 102, groupId: 11, priceDelta: 0.025 },
    ], [100, 101, 102])).toBe(1.175);
  });

  it("rejects incomplete, duplicated, and unlinked modifier choices", () => {
    const groups = [{ id: 10, minSelections: 1, maxSelections: 1 }];
    const options = [{ id: 100, groupId: 10, priceDelta: 0 }];
    expect(() => validateAndPriceModifierSelection(1, [10], groups, options, [])).toThrow("requirements");
    expect(() => validateAndPriceModifierSelection(1, [10], groups, options, [100, 100])).toThrow("only be selected once");
    expect(() => validateAndPriceModifierSelection(1, [10], groups, options, [999])).toThrow("does not belong");
  });
});
