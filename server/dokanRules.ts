/**
 * Returns the UTC instant that corresponds to local midnight, "today", in the
 * given IANA timezone. Used instead of `new Date().setHours(0,0,0,0)`, which
 * silently uses the server's own timezone (usually UTC) and misreports the
 * business day near midnight for timezones ahead of UTC, like Asia/Bahrain.
 */
export function businessDayStart(now: Date, timezone: string): Date {
  const dayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => dayParts.find((part) => part.type === type)?.value ?? "1970";
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));

  // Midnight in the target timezone, expressed as if it were UTC.
  const naiveMidnightUtc = Date.UTC(year, month - 1, day, 0, 0, 0);

  // Find how far the target timezone's wall clock is from UTC at that instant.
  const offsetParts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(naiveMidnightUtc));
  const offsetGet = (type: string) => offsetParts.find((part) => part.type === type)?.value ?? "0";
  const hour = Number(offsetGet("hour")) % 24;
  const wallClockAsUtc = Date.UTC(
    Number(offsetGet("year")),
    Number(offsetGet("month")) - 1,
    Number(offsetGet("day")),
    hour,
    Number(offsetGet("minute")),
    Number(offsetGet("second")),
  );
  const offsetMs = wallClockAsUtc - naiveMidnightUtc;

  return new Date(naiveMidnightUtc - offsetMs);
}

export const ORDER_STATUSES = ["new", "confirmed", "preparing", "ready", "delivered", "paid_cash", "cancelled", "refunded"] as const;
export type OrderStatusRule = (typeof ORDER_STATUSES)[number];

const permitted: Record<OrderStatusRule, OrderStatusRule[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["delivered", "cancelled"],
  delivered: ["paid_cash", "cancelled"],
  paid_cash: ["refunded"],
  cancelled: [],
  refunded: [],
};

export function canMoveOrder(from: OrderStatusRule, to: OrderStatusRule) {
  return permitted[from].includes(to);
}

export function canCancelOrder(memberRole: "owner" | "manager" | "staff") {
  return memberRole === "owner" || memberRole === "manager";
}

export function canManageCashAdjustments(memberRole: "owner" | "manager" | "staff") {
  return memberRole === "owner" || memberRole === "manager";
}

export function computeCashChange(total: number, received: number) {
  if (received < total) throw new Error("Received amount cannot be below the total.");
  return Number((received - total).toFixed(3));
}

export function isValidManualSaleZone(
  fulfillmentType: "dine_in" | "vehicle" | "walk_in",
  zone: { kind: "table" | "vehicle"; isActive: boolean } | null,
) {
  if (fulfillmentType === "walk_in") return zone === null;
  if (!zone || !zone.isActive) return false;
  return zone.kind === (fulfillmentType === "vehicle" ? "vehicle" : "table");
}

export function reconcileShift(openingFloat: number, movements: Array<{ type: "cash_sale" | "cash_in" | "expense" | "withdrawal" | "cash_refund"; amount: number }>, actualCash: number) {
  const expected = movements.reduce((total, movement) => total + (["expense", "withdrawal", "cash_refund"].includes(movement.type) ? -movement.amount : movement.amount), openingFloat);
  return { expected: Number(expected.toFixed(3)), variance: Number((actualCash - expected).toFixed(3)) };
}

export function aggregateShiftChannels(rows: Array<{ shiftId: number; channel: "qr" | "manual"; total: number | string }>) {
  return rows.reduce<Record<number, { qr: number; manual: number }>>((totals, row) => {
    const shift = totals[row.shiftId] ?? { qr: 0, manual: 0 };
    shift[row.channel] = Number((shift[row.channel] + Number(row.total)).toFixed(3));
    totals[row.shiftId] = shift;
    return totals;
  }, {});
}

type ModifierRuleGroup = {
  id: number;
  minSelections: number;
  maxSelections: number;
};

type ModifierRuleOption = {
  id: number;
  groupId: number;
  priceDelta: number | string;
};

/**
 * Validates a QR cart line against the modifier groups that are linked to its menu item.
 * The same function also returns the server-authoritative per-unit price so UI totals can
 * be compared against one consistent rule before persistence.
 */
export function validateAndPriceModifierSelection(
  basePrice: number,
  linkedGroupIds: number[],
  groups: ModifierRuleGroup[],
  options: ModifierRuleOption[],
  selectedOptionIds: number[],
) {
  if (new Set(selectedOptionIds).size !== selectedOptionIds.length) {
    throw new Error("A modifier can only be selected once.");
  }

  const groupById = new Map(groups.map((group) => [group.id, group]));
  const optionById = new Map(options.map((option) => [option.id, option]));
  const linked = new Set(linkedGroupIds);
  const selected = selectedOptionIds.map((optionId) => {
    const option = optionById.get(optionId);
    if (!option || !linked.has(option.groupId)) {
      throw new Error("A modifier does not belong to this item.");
    }
    return option;
  });

  for (const groupId of linkedGroupIds) {
    const group = groupById.get(groupId);
    if (!group) throw new Error("A modifier group is unavailable.");
    const count = selected.filter((option) => option.groupId === groupId).length;
    if (count < group.minSelections || count > group.maxSelections) {
      throw new Error("Modifier selection requirements were not met.");
    }
  }

  return Number((basePrice + selected.reduce((sum, option) => sum + Number(option.priceDelta), 0)).toFixed(3));
}
