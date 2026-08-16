import { useState } from "react";
import { CircleDollarSign, Coffee, LayoutDashboard, Plus, QrCode, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/_core/hooks/useAuth";
import { DOKAN_BUSINESS_ID, startLogin } from "@/const";
import { trpc } from "@/lib/trpc";

type PosMode = "table" | "vehicle" | "walk_in";

export function LiveManualSalesPos() {
  const auth = useAuth();
  const [mode, setMode] = useState<PosMode>("table");
  const [zoneId, setZoneId] = useState<number>();
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleColor, setVehicleColor] = useState("");
  const [cart, setCart] = useState<Record<number, number>>({});
  const [received, setReceived] = useState("");

  const workspace = trpc.dokan.staff.workspace.useQuery(
    { businessId: DOKAN_BUSINESS_ID },
    { enabled: auth.isAuthenticated, retry: false, refetchOnWindowFocus: false },
  );
  const sale = trpc.dokan.cash.recordManualSale.useMutation({
    onSuccess: () => {
      setCart({});
      setReceived("");
      setVehicleNumber("");
      setVehicleColor("");
      workspace.refetch();
    },
  });

  if (auth.loading) return <main className="min-h-screen grid place-items-center">Loading staff session…</main>;
  if (!auth.isAuthenticated) {
    return <main className="min-h-screen mesh-bg grid place-items-center p-6"><section className="glass-card max-w-md p-8 text-center"><p className="eyebrow text-teal-700">Estikanh staff access</p><h1 className="mt-3 font-display text-3xl">Sign in to use POS</h1><p className="mt-3 text-sm text-slate-500">Cash sales are restricted to authenticated staff and recorded in the audit trail.</p><Button className="mt-6 rounded-xl" onClick={() => startLogin()}>Sign in as staff</Button></section></main>;
  }
  if (workspace.isLoading) return <main className="min-h-screen grid place-items-center">Loading Estikanh POS…</main>;
  if (workspace.error || !workspace.data) {
    return <main className="min-h-screen mesh-bg grid place-items-center p-6"><section className="glass-card max-w-md p-8 text-center"><h1 className="font-display text-2xl">Staff access is not configured</h1><p className="mt-3 text-sm text-slate-500">An owner must add this signed-in account to Estikanh before it can record cash operations.</p></section></main>;
  }

  const { items, zones, activeShift, memberRole } = workspace.data;
  const canManage = memberRole !== "staff";
  const relevantZones = zones.filter((zone) => zone.kind === (mode === "vehicle" ? "vehicle" : "table"));
  const total = items.reduce((sum, item) => sum + Number(item.price) * (cart[item.id] ?? 0), 0);
  const receivedAmount = Number(received || 0);
  const hasVehicleDetails = mode !== "vehicle" || (vehicleNumber.trim().length > 0 && vehicleColor.trim().length > 0);
  const hasRequiredZone = mode === "walk_in" || Boolean(zoneId);
  const canRecord = Boolean(activeShift) && total > 0 && receivedAmount >= total && hasRequiredZone && hasVehicleDetails;

  function chooseMode(nextMode: PosMode) {
    setMode(nextMode);
    setZoneId(undefined);
  }

  function recordSale() {
    if (!activeShift || !canRecord) return;
    sale.mutate({
      businessId: DOKAN_BUSINESS_ID,
      shiftId: activeShift.id,
      zoneId: mode === "walk_in" ? undefined : zoneId,
      fulfillmentType: mode === "walk_in" ? "walk_in" : mode === "vehicle" ? "vehicle" : "dine_in",
      vehicleIdentifier: mode === "vehicle" ? vehicleNumber : undefined,
      vehicleColor: mode === "vehicle" ? vehicleColor : undefined,
      receivedAmount,
      items: Object.entries(cart).filter(([, quantity]) => quantity > 0).map(([id, quantity]) => ({ menuItemId: Number(id), quantity })),
    });
  }

  return <div className="ops-shell"><aside className="ops-sidebar"><div className="brand-mark"><Coffee className="h-5 w-5" /></div><nav><a href="/staff"><BellRing /><span>Live orders</span></a><a className="nav-active" href="/pos"><Plus /><span>Manual POS</span></a>{canManage && <><a href="/admin"><LayoutDashboard /><span>Dashboard</span></a><a href="/admin/qr"><QrCode /><span>QR & tables</span></a></>}</nav></aside><main className="ops-main"><header className="ops-header"><div><p className="eyebrow text-teal-700">Authenticated cash entry</p><h1 className="font-display text-3xl">Manual POS</h1></div><Badge variant="secondary">{activeShift ? `Shift #${activeShift.id} open` : "Open a cashier shift first"}</Badge></header><div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]"><section className="panel"><div className="flex flex-wrap gap-2">{(["table", "vehicle", "walk_in"] as const).map((value) => <button key={value} className={`chip ${mode === value ? "chip-active" : ""}`} onClick={() => chooseMode(value)}>{value === "walk_in" ? "Walk-in" : value[0].toUpperCase() + value.slice(1)}</button>)}</div>{mode !== "walk_in" && <select aria-label={mode === "vehicle" ? "Vehicle zone" : "Table"} className="mt-5 w-full rounded-xl border p-3" value={zoneId ?? ""} onChange={(event) => setZoneId(Number(event.target.value) || undefined)}><option value="">Select {mode === "vehicle" ? "vehicle zone" : "table"}</option>{relevantZones.map((zone) => <option key={zone.id} value={zone.id}>{zone.label}</option>)}</select>}{mode === "vehicle" && <div className="mt-3 grid gap-3 sm:grid-cols-2"><input className="rounded-xl border p-3" value={vehicleNumber} onChange={(event) => setVehicleNumber(event.target.value)} placeholder="Vehicle number" /><input className="rounded-xl border p-3" value={vehicleColor} onChange={(event) => setVehicleColor(event.target.value)} placeholder="Vehicle color" /></div>}<div className="mt-6 grid gap-3 sm:grid-cols-2">{items.map((item) => <button className="pos-item" key={item.id} onClick={() => setCart((previous) => ({ ...previous, [item.id]: (previous[item.id] ?? 0) + 1 }))}><span>{item.nameAr}</span><b>{Number(item.price).toFixed(3)} BHD</b></button>)}</div></section><aside className="panel"><p className="eyebrow text-teal-700">Cash sale</p><h2 className="mt-1 font-display text-2xl">{mode === "walk_in" ? "Walk-in" : mode === "vehicle" ? "Vehicle" : "Table"}</h2><div className="mt-5 space-y-2 border-y py-4 text-sm">{items.filter((item) => cart[item.id]).map((item) => <div className="flex justify-between" key={item.id}><span>{cart[item.id]}× {item.nameAr}</span><b>{(Number(item.price) * cart[item.id]).toFixed(3)}</b></div>)}</div><label className="mt-5 block text-xs font-semibold text-slate-500">Cash received (BHD)</label><input className="mt-2 w-full rounded-xl border p-3 text-lg" inputMode="decimal" value={received} onChange={(event) => setReceived(event.target.value)} placeholder="0.000" /><div className="mt-4 flex justify-between"><span>Total</span><strong className="font-display text-2xl">{total.toFixed(3)} BHD</strong></div><div className="mt-2 flex justify-between text-sm text-teal-700"><span>Change due</span><b>{Math.max(0, receivedAmount - total).toFixed(3)} BHD</b></div>{sale.error && <p className="mt-3 text-sm text-rose-700">{sale.error.message}</p>}<Button disabled={!canRecord || sale.isPending} className="mt-6 w-full rounded-xl" onClick={recordSale}><CircleDollarSign className="mr-2 h-4 w-4" />{sale.isPending ? "Recording…" : "Record cash sale"}</Button></aside></div></main></div>;
}
