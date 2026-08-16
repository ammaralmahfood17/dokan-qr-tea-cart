import { useEffect, useMemo, useState } from "react";
import QRCodeGenerator from "qrcode";
import { BellRing, Coffee, LayoutDashboard, Plus, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/_core/hooks/useAuth";
import { DOKAN_BUSINESS_ID, startLogin } from "@/const";
import { trpc } from "@/lib/trpc";

type ZoneCode = { id: number; kind: "table" | "vehicle"; label: string; isActive: boolean; orderUrl: string };

async function download(zoneLabel: string, src: string) {
  const link = document.createElement("a");
  link.href = src;
  link.download = `${zoneLabel.replace(/\s+/g, "-").toLowerCase()}-qr.png`;
  link.click();
}

function print(zoneLabel: string, src: string) {
  const popup = window.open("", "_blank", "noopener,noreferrer");
  if (!popup) { window.alert("Printing was blocked by the browser. Please allow popups and try again."); return; }
  popup.document.title = `${zoneLabel} QR`;
  const main = popup.document.createElement("main");
  main.style.cssText = "font-family:system-ui;text-align:center;padding:32px";
  const image = popup.document.createElement("img");
  image.alt = `QR for ${zoneLabel}`;
  image.style.cssText = "width:min(78vw,540px)";
  image.onload = () => { popup.focus(); popup.print(); };
  image.onerror = () => { popup.document.body.innerHTML = "<p>Unable to prepare this QR image for printing. Please download it and try again.</p>"; };
  image.src = src;
  main.append(image, Object.assign(popup.document.createElement("h1"), { textContent: zoneLabel }), Object.assign(popup.document.createElement("p"), { textContent: "Scan to order from Estikanh" }));
  popup.document.body.append(main);
}

function QrCard({ zone, pending, onToggle }: { zone: ZoneCode; pending: boolean; onToggle: () => void }) {
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let mounted = true;
    setImage("");
    setError("");
    QRCodeGenerator.toDataURL(zone.orderUrl, { width: 640, margin: 2, color: { dark: "#123635", light: "#f7f8f4" }, errorCorrectionLevel: "M" }).then((data) => { if (mounted) setImage(data); }).catch(() => { if (mounted) setError("Unable to generate this QR. Refresh the page and try again."); });
    return () => { mounted = false; };
  }, [zone.orderUrl]);
  return <article className="qr-card"><div className="grid min-h-52 place-items-center rounded-2xl bg-[#f7f8f4] p-4">{error ? <span role="alert" className="text-center text-sm text-rose-700">{error}</span> : image ? <img className="w-full max-w-56" src={image} alt={`QR code for ${zone.label}`} /> : <span className="text-sm text-slate-400">Creating QR…</span>}</div><div className="mt-4 flex items-center justify-between"><div><h2>{zone.label}</h2><p>{zone.kind === "vehicle" ? "Vehicle orders" : "Table QR"}</p></div><span className={zone.isActive ? "status-pill" : "rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500"}>{zone.isActive ? "Active" : "Inactive"}</span></div><p className="mt-3 truncate text-xs text-slate-400">{zone.orderUrl}</p><div className="mt-4 grid grid-cols-3 gap-2"><Button variant="outline" size="sm" disabled={!image} className="rounded-xl" onClick={() => download(zone.label, image)}>Download</Button><Button variant="outline" size="sm" disabled={!image} className="rounded-xl" onClick={() => print(zone.label, image)}>Print</Button><Button size="sm" className="rounded-xl" disabled={pending} onClick={onToggle}>{zone.isActive ? "Deactivate" : "Activate"}</Button></div></article>;
}

export function LiveQrManagement() {
  const auth = useAuth();
  const [kind, setKind] = useState<"table" | "vehicle">("table");
  const [label, setLabel] = useState("");
  const zones = trpc.dokan.admin.zones.useQuery({ businessId: DOKAN_BUSINESS_ID }, { enabled: auth.isAuthenticated, retry: false });
  const utils = trpc.useUtils();
  const create = trpc.dokan.admin.createZone.useMutation({ onSuccess: () => { setLabel(""); utils.dokan.admin.zones.invalidate({ businessId: DOKAN_BUSINESS_ID }); } });
  const setActive = trpc.dokan.admin.setZoneActive.useMutation({ onSuccess: () => utils.dokan.admin.zones.invalidate({ businessId: DOKAN_BUSINESS_ID }) });
  const qrCodes = useMemo<ZoneCode[]>(() => (zones.data ?? []).map((zone) => ({ id: zone.id, kind: zone.kind, label: zone.label, isActive: zone.isActive, orderUrl: zone.orderUrl || `/order/${zone.qrToken}` })), [zones.data]);
  if (auth.loading) return <main className="min-h-screen grid place-items-center">Loading owner session…</main>;
  if (!auth.isAuthenticated) return <main className="min-h-screen mesh-bg grid place-items-center p-6"><section className="glass-card max-w-md p-8 text-center"><p className="eyebrow text-teal-700">Estikanh owner access</p><h1 className="mt-3 font-display text-3xl">Sign in to manage QR tables</h1><Button className="mt-6 rounded-xl" onClick={() => startLogin()}>Sign in as owner</Button></section></main>;
  if (zones.isLoading) return <main className="min-h-screen grid place-items-center">Loading QR zones…</main>;
  if (zones.error) return <main className="min-h-screen mesh-bg grid place-items-center p-6"><section className="glass-card max-w-md p-8 text-center"><h1 className="font-display text-2xl">Owner access is not configured</h1><p className="mt-3 text-sm text-slate-500">The signed-in account must be an active Estikanh owner or manager.</p></section></main>;
  return <div className="ops-shell"><aside className="ops-sidebar"><div className="brand-mark"><Coffee className="h-5 w-5" /></div><nav><a href="/staff"><BellRing /><span>Live orders</span></a><a href="/pos"><Plus /><span>Manual POS</span></a><a href="/admin"><LayoutDashboard /><span>Dashboard</span></a><a className="nav-active" href="/admin/qr"><QrCode /><span>QR & tables</span></a></nav></aside><main className="ops-main"><header className="ops-header"><div><p className="eyebrow text-teal-700">Service mapping</p><h1 className="font-display text-3xl">Tables & QR codes</h1></div><Badge variant="secondary">{qrCodes.filter((zone) => zone.kind === "table").length}/100 tables</Badge></header><section className="panel mt-6"><div className="panel-title"><div><p className="eyebrow text-teal-700">Create service zone</p><h2>New table or vehicle QR</h2></div></div><div className="mt-4 grid gap-3 md:grid-cols-[150px_1fr_auto]"><select className="rounded-xl border p-3" value={kind} onChange={(event) => setKind(event.target.value as "table" | "vehicle")}><option value="table">Table</option><option value="vehicle">Vehicle</option></select><input className="rounded-xl border p-3" value={label} onChange={(event) => setLabel(event.target.value)} placeholder={kind === "table" ? "e.g. Table 02" : "e.g. Vehicle zone"} /><Button disabled={!label.trim() || create.isPending} className="rounded-xl" onClick={() => create.mutate({ businessId: DOKAN_BUSINESS_ID, kind, label: label.trim() })}><Plus className="mr-2 h-4 w-4" />{create.isPending ? "Creating…" : "Create QR"}</Button></div>{create.error && <p className="mt-3 text-sm text-rose-700">{create.error.message}</p>}</section><div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{qrCodes.map((zone) => <QrCard key={zone.id} zone={zone} pending={setActive.isPending} onToggle={() => setActive.mutate({ businessId: DOKAN_BUSINESS_ID, zoneId: zone.id, isActive: !zone.isActive })} />)}</div></main></div>;
}
