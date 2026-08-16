export type StaffAlertOrder = {
  id: string;
  status: string;
  orderChannel: "qr" | "manual";
};

/** Returns only QR orders that appeared after the board's last successful poll. */
export function getNewQrOrderIds(previousNewQrIds: Set<string> | undefined, orders: StaffAlertOrder[]) {
  const currentNewQrIds = new Set(
    orders
      .filter((order) => order.orderChannel === "qr" && order.status === "new")
      .map((order) => order.id),
  );
  if (!previousNewQrIds) return { currentNewQrIds, arrivedIds: [] as string[] };
  return {
    currentNewQrIds,
    arrivedIds: Array.from(currentNewQrIds).filter((orderId) => !previousNewQrIds.has(orderId)),
  };
}

export function newQrOrderAlertMessage(count: number) {
  return `${count} new QR ${count === 1 ? "order requires" : "orders require"} attention.`;
}
