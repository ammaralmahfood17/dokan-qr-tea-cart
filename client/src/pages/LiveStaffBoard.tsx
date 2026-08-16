import { useEffect, useRef, useState } from "react";
import { BellRing, Car, CircleAlert, CircleDollarSign, Coffee, LayoutDashboard, Plus, QrCode, Table2, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/_core/hooks/useAuth";
import { DOKAN_BUSINESS_ID, startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import { getNewQrOrderIds, newQrOrderAlertMessage } from "@/lib/staffAlerts";

const nextStatus = { new: "confirmed", confirmed: "preparing", preparing: "ready", ready: "delivered" } as const;
const labelFor = (status: string) => ({ confirmed: "Confirm order", preparing: "Start preparing", ready: "Mark ready", delivered: "Mark delivered" }[status] ?? status);

function playNewQrOrderTone(context: AudioContext) {
  const startAt = context.currentTime + 0.02;
  [660, 880, 1040].forEach((frequency, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const noteStart = startAt + index * 0.14;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, noteStart);
    gain.gain.setValueAtTime(0.0001, noteStart);
    gain.gain.exponentialRampToValueAtTime(0.16, noteStart + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.11);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(noteStart);
    oscillator.stop(noteStart + 0.12);
  });
}

export function LiveStaffBoard() {
  const auth = useAuth();
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundStatus, setSoundStatus] = useState("Tap to enable notification sound");
  const [received, setReceived] = useState<Record<string, string>>({});
  const [cancelReasons, setCancelReasons] = useState<Record<string, string>>({});
  const [highlightedOrderIds, setHighlightedOrderIds] = useState<Set<string>>(new Set());
  const [alertMessage, setAlertMessage] = useState("");
  const previousNewQrIds = useRef<Set<string> | undefined>(undefined);
  const highlightTimeout = useRef<number | undefined>(undefined);
  const audioContext = useRef<AudioContext | undefined>(undefined);
  const utils = trpc.useUtils();
  const orders = trpc.dokan.staff.activeOrders.useQuery({ businessId: DOKAN_BUSINESS_ID }, { enabled: auth.isAuthenticated, retry: false, refetchInterval: 5000, refetchOnWindowFocus: true });
  const workspace = trpc.dokan.staff.workspace.useQuery({ businessId: DOKAN_BUSINESS_ID }, { enabled: auth.isAuthenticated, retry: false, refetchInterval: 10000 });
  const update = trpc.dokan.staff.updateStatus.useMutation({ onSuccess: () => utils.dokan.staff.activeOrders.invalidate({ businessId: DOKAN_BUSINESS_ID }) });
  const pay = trpc.dokan.cash.payOrder.useMutation({ onSuccess: () => { utils.dokan.staff.activeOrders.invalidate({ businessId: DOKAN_BUSINESS_ID }); utils.dokan.staff.workspace.invalidate({ businessId: DOKAN_BUSINESS_ID }); } });

  const enableSound = async () => {
    const Context = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) {
      setSoundStatus("Notification sound is not supported by this browser");
      return;
    }
    const context = audioContext.current ?? new Context();
    audioContext.current = context;
    try {
      await context.resume();
      playNewQrOrderTone(context);
      setSoundEnabled(true);
      setSoundStatus("Notification sound is on");
    } catch {
      setSoundStatus("Allow sound in your browser, then try again");
    }
  };

  useEffect(() => () => {
    if (highlightTimeout.current) window.clearTimeout(highlightTimeout.current);
    void audioContext.current?.close();
  }, []);

  useEffect(() => {
    if (!orders.data) return;
    const pollOrders = orders.data.map(({ order }) => ({ id: order.id, status: order.status, orderChannel: order.orderChannel }));
    const { currentNewQrIds, arrivedIds } = getNewQrOrderIds(previousNewQrIds.current, pollOrders);
    previousNewQrIds.current = currentNewQrIds;
    if (arrivedIds.length === 0) return;

    const message = newQrOrderAlertMessage(arrivedIds.length);
    setAlertMessage(soundEnabled ? message : `${message} ${soundStatus}.`);
    setHighlightedOrderIds(new Set(arrivedIds));
    if (highlightTimeout.current) window.clearTimeout(highlightTimeout.current);
    highlightTimeout.current = window.setTimeout(() => setHighlightedOrderIds(new Set()), 15000);
    const context = audioContext.current;
    if (soundEnabled && context) {
      void context.resume().then(() => playNewQrOrderTone(context)).catch(() => setSoundStatus("Allow sound in your browser, then try again"));
    }
  }, [orders.data, soundEnabled, soundStatus]);

  if (auth.loading) return <main className="min-h-screen grid place-items-center">Loading staff session…</main>;
  if (!auth.isAuthenticated) return <main className="mesh-bg grid min-h-screen place-items-center p-6"><section className="glass-card max-w-md p-8 text-center"><p className="eyebrow text-teal-700">Estikanh staff access</p><h1 className="mt-3 font-display text-3xl">Sign in to view service orders</h1><Button className="mt-6 rounded-xl" onClick={() => startLogin()}>Sign in as staff</Button></section></main>;
  if (orders.isLoading || workspace.isLoading) return <main className="min-h-screen grid place-items-center">Loading live orders…</main>;
  if (orders.error || workspace.error) return <main className="mesh-bg grid min-h-screen place-items-center p-6"><section className="glass-card max-w-md p-8 text-center"><h1 className="font-display text-2xl">Staff access is not configured</h1><p className="mt-3 text-sm text-slate-500">An owner must add this signed-in account to Estikanh before it can handle orders.</p></section></main>;

  const activeOrders = orders.data ?? [];
  const activeShift = workspace.data?.activeShift;
  const canManageOrders = workspace.data?.memberRole === "owner" || workspace.data?.memberRole === "manager";
  const highlightedCount = highlightedOrderIds.size;
  return <div className="ops-shell"><aside className="ops-sidebar"><div className="brand-mark"><Coffee className="h-5 w-5" /></div><nav><a className="nav-active" href="/staff"><BellRing /><span>Live orders</span></a><a href="/pos"><Plus /><span>Manual POS</span></a>{canManageOrders && <><a href="/admin"><LayoutDashboard /><span>Dashboard</span></a><a href="/admin/qr"><QrCode /><span>QR & tables</span></a></>}</nav><div className="sidebar-foot"><span className="status-dot" />Accepting orders</div></aside><main className="ops-main"><div aria-live="assertive" aria-atomic="true" className="sr-only">{alertMessage}</div><header className="ops-header"><div><p className="eyebrow text-teal-700">Live Estikanh service</p><h1 className="font-display text-3xl">Service board</h1></div><div className="flex flex-wrap gap-2"><Button variant="outline" className="rounded-xl" aria-pressed={soundEnabled} title={soundStatus} onClick={() => soundEnabled ? (setSoundEnabled(false), setSoundStatus("Notification sound is muted")) : void enableSound()}>{soundEnabled ? <Volume2 className="mr-2 h-4 w-4 text-teal-700" /> : <VolumeX className="mr-2 h-4 w-4" />}{soundEnabled ? "Sound on" : "Enable sound"}</Button><a href="/pos"><Button className="rounded-xl"><Plus className="mr-2 h-4 w-4" />Manual sale</Button></a></div></header>{highlightedCount > 0 && <section role="status" className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-amber-200 text-amber-900 motion-safe:animate-pulse"><CircleAlert className="h-5 w-5" /></span><div><p className="font-semibold">New QR order{highlightedCount === 1 ? "" : "s"} just arrived</p><p className="mt-1 text-sm text-amber-900/80">The highlighted ticket{highlightedCount === 1 ? "" : "s"} need{highlightedCount === 1 ? "s" : ""} action. {soundEnabled ? "Notification sound played." : "Enable sound above for the next alert."}</p></div></section>}<section className="order-board"><div className="board-intro"><div><span className="eyebrow text-teal-100">Refreshes every 5 seconds</span><h2>{activeOrders.length} active order{activeOrders.length === 1 ? "" : "s"}</h2></div><p>{activeShift ? `Cashier shift #${activeShift.id} is open.` : "Open a cashier shift before recording cash payments."}</p></div>{activeOrders.length === 0 ? <div className="panel mt-5 text-center text-slate-500">No active orders. New QR orders will appear here automatically.</div> : <div className="grid gap-4 xl:grid-cols-3">{activeOrders.map(({ order, zone, items }) => { const planned = nextStatus[order.status as keyof typeof nextStatus]; const tendered = Number(received[order.id] ?? 0); const isVehicle = order.fulfillmentType === "vehicle"; const cancellationReason = cancelReasons[order.id] ?? ""; const isHighlighted = highlightedOrderIds.has(order.id); return <article className={`order-ticket transition-shadow ${isHighlighted ? "border-amber-300 bg-amber-50/60 ring-2 ring-amber-300 shadow-lg shadow-amber-200/50" : ""}`} key={order.id}><div className="flex items-start justify-between"><div><span className="ticket-id">#{order.id.slice(0, 8).toUpperCase()}</span><h3 className="mt-2 flex items-center gap-2 font-display text-xl">{isVehicle ? <Car className="h-4 w-4 text-teal-700" /> : <Table2 className="h-4 w-4 text-teal-700" />}{zone?.label ?? (isVehicle ? "Vehicle order" : "Walk-in")}</h3>{isVehicle && <p className="mt-2 inline-flex rounded-lg bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-800">Vehicle: {order.vehicleIdentifier} · {order.vehicleColor}</p>}</div><div className="flex flex-col items-end gap-2"><Badge variant="secondary" className="capitalize">{order.status.replace("_", " ")}</Badge>{order.orderChannel === "qr" && <Badge className={isHighlighted ? "bg-amber-500 text-amber-950" : "bg-teal-100 text-teal-800"}>QR order</Badge>}</div></div><div className="my-5 space-y-2 border-y border-slate-100 py-4">{items.map((item) => <p className="text-sm" key={item.id}>{item.quantity}× {item.nameEnSnapshot}{item.note ? ` · ${item.note}` : ""}</p>)}</div><div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-wider text-slate-400">Cash total</p><p className="mt-1 font-display text-xl">{Number(order.total).toFixed(3)} BHD</p></div><span className="text-xs text-slate-400">{new Date(order.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div>{planned && <Button disabled={update.isPending} className="mt-5 w-full rounded-xl" onClick={() => update.mutate({ businessId: DOKAN_BUSINESS_ID, orderId: order.id, status: planned })}>{labelFor(planned)}</Button>}{order.status === "delivered" && <div className="mt-5 space-y-2"><label className="text-xs font-semibold text-slate-500" htmlFor={`cash-${order.id}`}>Cash received (BHD)</label><input id={`cash-${order.id}`} className="w-full rounded-xl border p-3" inputMode="decimal" value={received[order.id] ?? ""} onChange={(event) => setReceived((previous) => ({ ...previous, [order.id]: event.target.value }))} placeholder={Number(order.total).toFixed(3)} /><Button disabled={!activeShift || tendered < Number(order.total) || pay.isPending} className="w-full rounded-xl" onClick={() => activeShift && pay.mutate({ businessId: DOKAN_BUSINESS_ID, orderId: order.id, shiftId: activeShift.id, receivedAmount: tendered })}><CircleDollarSign className="mr-2 h-4 w-4" />Record cash payment</Button>{!activeShift && <p className="text-xs text-amber-700">Open a cashier shift to accept cash.</p>}</div>}{canManageOrders && <div className="mt-4 border-t border-slate-100 pt-4"><label className="text-xs font-semibold text-slate-500" htmlFor={`cancel-${order.id}`}>Cancellation reason</label><input id={`cancel-${order.id}`} className="mt-1 w-full rounded-xl border p-2 text-sm" value={cancellationReason} onChange={(event) => setCancelReasons((previous) => ({ ...previous, [order.id]: event.target.value }))} placeholder="Required, at least 3 characters" maxLength={500} /><Button variant="outline" disabled={update.isPending || cancellationReason.trim().length < 3} className="mt-2 w-full rounded-xl border-rose-200 text-rose-700 hover:bg-rose-50" onClick={() => update.mutate({ businessId: DOKAN_BUSINESS_ID, orderId: order.id, status: "cancelled", reason: cancellationReason.trim() })}>Cancel order</Button></div>}</article>; })}</div>}</section></main></div>;
}
