import { describe, expect, it } from "vitest";
import { getNewQrOrderIds, newQrOrderAlertMessage } from "./staffAlerts";

describe("staff QR arrival alerts", () => {
  it("does not alert for the board's initial query but detects only newly arriving QR orders on later polls", () => {
    const firstPoll = [
      { id: "manual-1", status: "new", orderChannel: "manual" as const },
      { id: "qr-1", status: "new", orderChannel: "qr" as const },
    ];
    const initial = getNewQrOrderIds(undefined, firstPoll);
    expect(initial.arrivedIds).toEqual([]);

    const subsequent = getNewQrOrderIds(initial.currentNewQrIds, [
      ...firstPoll,
      { id: "qr-2", status: "new", orderChannel: "qr" as const },
      { id: "qr-confirmed", status: "confirmed", orderChannel: "qr" as const },
    ]);
    expect(subsequent.arrivedIds).toEqual(["qr-2"]);
  });

  it("uses a concise staff-facing alert message with correct singular and plural wording", () => {
    expect(newQrOrderAlertMessage(1)).toBe("1 new QR order requires attention.");
    expect(newQrOrderAlertMessage(2)).toBe("2 new QR orders require attention.");
  });
});
