import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, Globe2, LockKeyhole, MapPin, Minus, Plus, ShoppingBag, Sparkles } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useRoute } from "wouter";
import { trpc } from "@/lib/trpc";

type UiItem = { id: number; en: string; ar: string; price: number; category: "cold" | "hot" };
type UiModifierGroup = { id: number; nameEn: string; nameAr: string; minSelections: number; maxSelections: number; sortOrder: number };
type UiModifierOption = { id: number; groupId: number; nameEn: string; nameAr: string; priceDelta: string; sortOrder: number };

const iconFor = (item: UiItem) =>
  item.category === "hot"
    ? item.en === "Karak"
      ? "☕"
      : "🍮"
    : item.en.includes("Hibiscus")
      ? "🧉"
      : item.en === "Iced Tea"
        ? "🫖"
        : "🧋";

export default function CustomerMenu() {
  const [locale, setLocale] = useState<"en" | "ar">(() =>
    new URLSearchParams(window.location.search).get("lang") === "en" ? "en" : "ar",
  );
  const [cart, setCart] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [orderRef, setOrderRef] = useState("");
  const [submittedOrderId, setSubmittedOrderId] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleColor, setVehicleColor] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [modifierSelections, setModifierSelections] = useState<Record<number, number[]>>({});
  const [clientOrderId, setClientOrderId] = useState(() => crypto.randomUUID());
  const submissionLock = useRef(false);
  const [, route] = useRoute("/order/:token");
  const token = route?.token ?? "";
  const qrMenu = trpc.dokan.publicMenu.byQr.useQuery(
    { token },
    { retry: false, refetchOnWindowFocus: false },
  );

  const categoryMap = useMemo(
    () =>
      new Map(
        (qrMenu.data?.categories ?? []).map((category) => [
          category.id,
          category.section === "cold" ? ("cold" as const) : ("hot" as const),
        ]),
      ),
    [qrMenu.data?.categories],
  );
  const items: UiItem[] = useMemo(
    () =>
      (qrMenu.data?.items ?? [])
        .map((item) => ({
          id: item.id,
          en: item.nameEn,
          ar: item.nameAr,
          price: Number(item.price),
          category: categoryMap.get(item.categoryId) ?? "hot",
        }))
        .sort((a, b) =>
          a.category === b.category ? a.id - b.id : a.category === "cold" ? -1 : 1,
        ),
    [qrMenu.data?.items, categoryMap],
  );
  const modifierGroupsByItem = useMemo(() => {
    const groupsById = new Map<number, UiModifierGroup>(
      (qrMenu.data?.modifierGroups ?? []).map((group) => [group.id, group]),
    );
    const linkedGroups = new Map<number, UiModifierGroup[]>();
    for (const link of qrMenu.data?.modifierLinks ?? []) {
      const group = groupsById.get(link.modifierGroupId);
      if (group) linkedGroups.set(link.menuItemId, [...(linkedGroups.get(link.menuItemId) ?? []), group]);
    }
    Array.from(linkedGroups.values()).forEach((groups: UiModifierGroup[]) =>
      groups.sort((a: UiModifierGroup, b: UiModifierGroup) => a.sortOrder - b.sortOrder || a.id - b.id),
    );
    return linkedGroups;
  }, [qrMenu.data?.modifierGroups, qrMenu.data?.modifierLinks]);
  const modifierOptionsByGroup = useMemo(() => {
    const optionsByGroup = new Map<number, UiModifierOption[]>();
    for (const option of qrMenu.data?.modifierOptions ?? []) {
      optionsByGroup.set(option.groupId, [...(optionsByGroup.get(option.groupId) ?? []), option]);
    }
    Array.from(optionsByGroup.values()).forEach((options: UiModifierOption[]) =>
      options.sort((a: UiModifierOption, b: UiModifierOption) => a.sortOrder - b.sortOrder || a.id - b.id),
    );
    return optionsByGroup;
  }, [qrMenu.data?.modifierOptions]);
  const modifierOptionsById = useMemo(
    () => new Map<number, UiModifierOption>((qrMenu.data?.modifierOptions ?? []).map((option) => [option.id, option])),
    [qrMenu.data?.modifierOptions],
  );

  const rtl = locale === "ar";
  const label = (item: UiItem) => (rtl ? item.ar : item.en);
  const copy = rtl
    ? {
        greeting: "حياكم في استكانـه",
        sub: "امسح، اختر، وخلك مرتاح. طلبك يوصل للفريق فورًا.",
        browse: "اختار طلبك",
        cart: "سلتك",
        checkout: "تأكيد الطلب",
        cash: "الدفع نقدًا عند الاستلام",
        sent: "تم إرسال طلبك",
        sentSub: "وصل الطلب للفريق وسيتم تحضيره الآن.",
        all: "منيو استكانـه",
        newOrder: "طلب جديد",
        empty: "أضف أصنافك لتبدأ",
        ref: "رقم الطلب",
        locked: "رقم الطاولة مُثبت من رمز QR",
        add: "إضافة",
        total: "الإجمالي",
        invalid: "رمز QR غير صالح أو غير مفعل",
        loading: "يتم تحميل المنيو...",
        failed: "تعذر إرسال الطلب، جرب مرة ثانية.",
        vehicleNumber: "رقم السيارة",
        vehicleColor: "لون السيارة",
        vehicleHint: "بيانات السيارة مطلوبة لتسليم الطلب",
        customize: "خصّص طلبك",
        required: "مطلوب",
        optional: "اختياري",
        chooseOne: "اختر خيارًا واحدًا",
        chooseUpTo: "اختر حتى",
        choices: "خيارات",
        modifierRequired: "اختر الخيارات المطلوبة قبل تأكيد الطلب.",
        additional: "إضافات",
        removeItem: "إزالة الصنف",
        addItem: "زيادة الكمية",
        statusNew: "بانتظار تأكيد الفريق",
        statusConfirmed: "تم تأكيد طلبك",
        statusPreparing: "يتم تحضير طلبك الآن",
        statusReady: "طلبك جاهز",
        statusDelivered: "تم تسليم طلبك",
        statusPaid: "تم استلام الدفع، بالعافية!",
        statusCancelled: "تم إلغاء هذا الطلب",
        statusRefunded: "تم استرداد قيمة هذا الطلب",
      }
    : {
        greeting: "Welcome to Estikanh",
        sub: "Scan, choose, and relax. Your order reaches the team instantly.",
        browse: "Choose your order",
        cart: "Your order",
        checkout: "Place order",
        cash: "Pay cash on delivery",
        sent: "Your order is in",
        sentSub: "The team has received it and will prepare it now.",
        all: "Estikanh menu",
        newOrder: "Start a new order",
        empty: "Add something to begin.",
        ref: "Order reference",
        locked: "Table is fixed by this QR code",
        add: "Add",
        total: "Total",
        invalid: "This QR code is inactive or invalid",
        loading: "Loading menu...",
        failed: "We could not send the order. Please try again.",
        vehicleNumber: "Vehicle number",
        vehicleColor: "Vehicle color",
        vehicleHint: "Both details are required for delivery",
        customize: "Customize your order",
        required: "Required",
        optional: "Optional",
        chooseOne: "Choose one option",
        chooseUpTo: "Choose up to",
        choices: "choices",
        modifierRequired: "Choose all required options before placing your order.",
        additional: "Add-ons",
        removeItem: "Remove item",
        addItem: "Add one more",
        statusNew: "Waiting for the team to confirm",
        statusConfirmed: "Your order is confirmed",
        statusPreparing: "Your order is being prepared",
        statusReady: "Your order is ready",
        statusDelivered: "Your order has been delivered",
        statusPaid: "Payment received, enjoy!",
        statusCancelled: "This order was cancelled",
        statusRefunded: "This order was refunded",
      };

  const modifierLabel = (option: { nameEn: string; nameAr: string }) => (rtl ? option.nameAr : option.nameEn);
  const groupLabel = (group: { nameEn: string; nameAr: string }) => (rtl ? group.nameAr : group.nameEn);
  const selectedOptionsFor = (itemId: number) =>
    (modifierSelections[itemId] ?? [])
      .map((optionId) => modifierOptionsById.get(optionId))
      .filter((option): option is NonNullable<typeof option> => Boolean(option));
  const modifierUnitTotal = (itemId: number) =>
    selectedOptionsFor(itemId).reduce((sum, option) => sum + Number(option.priceDelta), 0);
  const itemUnitTotal = (item: UiItem) => item.price + modifierUnitTotal(item.id);
  const total = useMemo(
    () => items.reduce((sum, item) => sum + itemUnitTotal(item) * (cart[item.id] || 0), 0),
    [cart, items, modifierSelections, modifierOptionsById],
  );
  const hasValidModifiers = (itemId: number) =>
    (modifierGroupsByItem.get(itemId) ?? []).every((group) => {
      const count = selectedOptionsFor(itemId).filter((option) => option.groupId === group.id).length;
      return count >= group.minSelections && count <= group.maxSelections;
    });
  const hasIncompleteModifiers = items.some((item) => cart[item.id] > 0 && !hasValidModifiers(item.id));
  const isVehicle = qrMenu.data?.zone.kind === "vehicle";
  const tableLabel = qrMenu.data?.zone.label ?? (rtl ? "الطاولة" : "Table");
  const submitOrder = trpc.dokan.publicMenu.submit.useMutation({
    onSuccess: (result) => {
      setOrderRef(result.id.slice(0, 8).toUpperCase());
      setSubmittedOrderId(result.id);
      setSubmitted(true);
    },
    onError: () => {
      submissionLock.current = false;
    },
  });
  const orderStatus = trpc.dokan.publicMenu.orderStatus.useQuery(
    { token, orderId: submittedOrderId },
    { enabled: submitted && Boolean(submittedOrderId), refetchInterval: 6000, refetchOnWindowFocus: true },
  );
  const statusCopy: Record<string, string> = {
    new: copy.statusNew,
    confirmed: copy.statusConfirmed,
    preparing: copy.statusPreparing,
    ready: copy.statusReady,
    delivered: copy.statusDelivered,
    paid_cash: copy.statusPaid,
    cancelled: copy.statusCancelled,
    refunded: copy.statusRefunded,
  };
  const liveStatus = orderStatus.data?.status ?? "new";
  const isStoppedStatus = liveStatus === "cancelled" || liveStatus === "refunded";
  const canSubmit =
    total > 0 &&
    !hasIncompleteModifiers &&
    !submitOrder.isPending &&
    !submissionLock.current &&
    (!isVehicle || (vehicleNumber.trim() && vehicleColor.trim()));
  const changeQuantity = (itemId: number, direction: 1 | -1) => {
    setCart((previous) => {
      const nextQuantity = Math.max(0, (previous[itemId] ?? 0) + direction);
      if (nextQuantity === 0) {
        setModifierSelections((previousModifiers) => {
          const { [itemId]: _removed, ...remaining } = previousModifiers;
          return remaining;
        });
      }
      return { ...previous, [itemId]: nextQuantity };
    });
  };
  const setModifierSelection = (itemId: number, groupId: number, optionId: number, multiSelect: boolean) => {
    setModifierSelections((previous) => {
      const existing = previous[itemId] ?? [];
      const selectionsOutsideGroup = existing.filter((selectedId) => modifierOptionsById.get(selectedId)?.groupId !== groupId);
      const selectionsInGroup = existing.filter((selectedId) => modifierOptionsById.get(selectedId)?.groupId === groupId);
      const nextInGroup = multiSelect
        ? selectionsInGroup.includes(optionId)
          ? selectionsInGroup.filter((selectedId) => selectedId !== optionId)
          : [...selectionsInGroup, optionId]
        : [optionId];
      return { ...previous, [itemId]: [...selectionsOutsideGroup, ...nextInGroup] };
    });
  };
  const createOrder = () => {
    if (!canSubmit) return;
    submissionLock.current = true;
    submitOrder.mutate({
      token,
      clientOrderId,
      locale,
      customerNote: customerNote.trim() || undefined,
      ...(isVehicle
        ? { vehicleIdentifier: vehicleNumber.trim(), vehicleColor: vehicleColor.trim() }
        : {}),
      items: items
        .filter((item) => cart[item.id])
        .map((item) => ({
          menuItemId: item.id,
          quantity: cart[item.id],
          modifierOptionIds: modifierSelections[item.id] ?? [],
        })),
    });
  };

  if (qrMenu.isLoading) {
    return (
      <main className="mesh-bg grid min-h-screen place-items-center p-6" dir={rtl ? "rtl" : "ltr"}>
        <section className="glass-card p-8 text-center">
          <p className="font-display text-2xl">{copy.loading}</p>
        </section>
      </main>
    );
  }
  if (qrMenu.isError || !qrMenu.data) {
    return (
      <main className="mesh-bg grid min-h-screen place-items-center p-6" dir={rtl ? "rtl" : "ltr"}>
        <section className="glass-card max-w-md p-8 text-center">
          <LockKeyhole className="mx-auto h-10 w-10 text-rose-700" />
          <h1 className="mt-4 font-display text-3xl">{copy.invalid}</h1>
          <p className="mt-3 text-sm text-slate-500">
            {rtl ? "يرجى مسح الرمز المطبوع على الطاولة مرة أخرى." : "Please scan the printed QR code on the table again."}
          </p>
        </section>
      </main>
    );
  }
  if (submitted) {
    return (
      <main className="mesh-bg flex min-h-screen items-center justify-center p-6" dir={rtl ? "rtl" : "ltr"}>
        <section className="glass-card animate-in w-full max-w-md p-9 text-center">
          <div className={`mx-auto mb-6 grid h-16 w-16 place-items-center rounded-full ${isStoppedStatus ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
            <Check className="h-8 w-8" />
          </div>
          <p className="eyebrow">استكانـه · Estikanh</p>
          <h1 className="mt-3 font-display text-3xl text-slate-900">{copy.sent}</h1>
          <p className="mt-3 text-slate-500">{copy.sentSub}</p>
          <div className={`mt-5 rounded-xl border p-3 text-sm font-medium ${isStoppedStatus ? "border-rose-200 bg-rose-50 text-rose-800" : "border-teal-200 bg-teal-50 text-teal-800"}`}>
            {statusCopy[liveStatus] ?? copy.statusNew}
          </div>
          <div className="mt-7 rounded-2xl bg-slate-900 p-4 text-left text-white">
            <span className="text-xs uppercase tracking-[0.18em] text-teal-300">{copy.ref}</span>
            <p className="mt-1 text-xl font-semibold">#{orderRef} · {tableLabel}</p>
          </div>
          <Button
            className="mt-6 w-full"
            onClick={() => {
              submissionLock.current = false;
              setSubmitted(false);
              setSubmittedOrderId("");
              setCart({});
              setModifierSelections({});
              setCustomerNote("");
              setVehicleNumber("");
              setVehicleColor("");
              setClientOrderId(crypto.randomUUID());
            }}
          >
            {copy.newOrder}
          </Button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#fcfbf8] text-slate-900" dir={rtl ? "rtl" : "ltr"}>
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-[#fcfbf8]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-teal-900 text-amber-200">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="font-display text-lg leading-none">{qrMenu.data.business.name}</p>
              <p className="mt-1 text-xs text-slate-500">@estikanh_bh · Bahrain · Cash service</p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => setLocale(rtl ? "en" : "ar")}>
            <Globe2 className="mr-2 h-4 w-4" />
            {rtl ? "English" : "العربية"}
          </Button>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-8 px-5 py-8 lg:grid-cols-[1fr_340px]">
        <section>
          <div className="relative overflow-hidden rounded-[2rem] bg-teal-950 p-7 text-white shadow-xl shadow-teal-950/15">
            <div className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-amber-300/20 blur-2xl" />
            <p className="eyebrow text-teal-200">{tableLabel}</p>
            <h1 className="mt-2 max-w-md font-display text-4xl leading-tight">{copy.greeting}</h1>
            <p className="mt-3 max-w-md text-teal-100/80">{copy.sub}</p>
            <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm text-teal-50">
              <MapPin className="h-4 w-4" />
              <b>{tableLabel}</b>
              <span className="h-4 w-px bg-white/20" />
              <LockKeyhole className="h-3.5 w-3.5" />
              <span className="text-xs text-teal-100/75">{isVehicle ? copy.vehicleHint : copy.locked}</span>
            </div>
            {isVehicle && (
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <input
                  required
                  value={vehicleNumber}
                  onChange={(event) => setVehicleNumber(event.target.value)}
                  placeholder={copy.vehicleNumber}
                  className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white outline-none placeholder:text-teal-100/65"
                />
                <input
                  required
                  value={vehicleColor}
                  onChange={(event) => setVehicleColor(event.target.value)}
                  placeholder={copy.vehicleColor}
                  className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white outline-none placeholder:text-teal-100/65"
                />
              </div>
            )}
          </div>
          <div className="mt-8">
            <div className="mb-4 flex items-end justify-between">
              <div>
                <p className="eyebrow text-teal-700">{copy.all}</p>
                <h2 className="mt-1 font-display text-2xl">{copy.browse}</h2>
              </div>
              <span className="text-sm text-slate-500">{items.length} items</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => {
                const itemGroups = modifierGroupsByItem.get(item.id) ?? [];
                const inCart = cart[item.id] > 0;
                return (
                  <article className="menu-card flex-col" key={item.id}>
                    <div className="flex gap-3.5">
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-100 to-rose-100 text-3xl">
                        {iconFor(item)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-semibold text-slate-900">{label(item)}</h3>
                          <Badge variant="secondary" className="rounded-full text-[10px]">
                            {rtl ? (item.category === "cold" ? "بارد" : "ساخن") : item.category === "cold" ? "Cold" : "Hot"}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500">
                          {rtl ? (item.category === "cold" ? "من المشروبات الباردة" : "من المشروبات الساخنة") : item.category === "cold" ? "Cold drinks" : "Hot drinks"}
                        </p>
                        <div className="mt-3 flex items-center justify-between">
                          <span className="font-semibold text-teal-800">{itemUnitTotal(item).toFixed(3)} BHD</span>
                          {inCart ? (
                            <span className="flex items-center gap-2 rounded-full bg-teal-50 p-1">
                              <button
                                aria-label={copy.removeItem}
                                onClick={() => changeQuantity(item.id, -1)}
                                className="grid h-7 w-7 place-items-center rounded-full bg-white text-teal-800 shadow-sm"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <b className="w-4 text-center text-sm">{cart[item.id]}</b>
                              <button
                                aria-label={copy.addItem}
                                onClick={() => changeQuantity(item.id, 1)}
                                className="grid h-7 w-7 place-items-center rounded-full bg-teal-800 text-white"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          ) : (
                            <button onClick={() => changeQuantity(item.id, 1)} className="rounded-full bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                              {copy.add}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {inCart && itemGroups.length > 0 && (
                      <div className="mt-1 border-t border-slate-100 pt-4">
                        <p className="text-xs font-bold uppercase tracking-[0.12em] text-teal-800">{copy.customize}</p>
                        <div className="mt-3 space-y-4">
                          {itemGroups.map((group) => {
                            const options = modifierOptionsByGroup.get(group.id) ?? [];
                            const selectedForGroup = selectedOptionsFor(item.id).filter((option) => option.groupId === group.id);
                            const multiSelect = group.maxSelections > 1;
                            const selectionNote = multiSelect
                              ? `${copy.chooseUpTo} ${group.maxSelections} ${copy.choices}`
                              : copy.chooseOne;
                            return (
                              <fieldset key={group.id} className="rounded-xl bg-slate-50 p-3">
                                <legend className="sr-only">{groupLabel(group)}</legend>
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-sm font-semibold text-slate-800">{groupLabel(group)}</span>
                                  <span className={`text-[10px] font-bold uppercase tracking-wide ${group.minSelections > 0 ? "text-rose-700" : "text-slate-500"}`}>
                                    {group.minSelections > 0 ? copy.required : copy.optional}
                                  </span>
                                </div>
                                <p className="mt-1 text-[11px] text-slate-500">{selectionNote}</p>
                                <div className="mt-2 grid gap-2">
                                  {options.map((option) => {
                                    const checked = selectedForGroup.some((selected) => selected.id === option.id);
                                    const atLimit = !checked && multiSelect && selectedForGroup.length >= group.maxSelections;
                                    const delta = Number(option.priceDelta);
                                    return (
                                      <label
                                        key={option.id}
                                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${checked ? "border-teal-700 bg-teal-50 text-teal-950" : "border-slate-200 bg-white text-slate-700"} ${atLimit ? "cursor-not-allowed opacity-45" : ""}`}
                                      >
                                        <span className="flex items-center gap-2">
                                          <input
                                            type={multiSelect ? "checkbox" : "radio"}
                                            name={`modifier-${item.id}-${group.id}`}
                                            checked={checked}
                                            disabled={atLimit}
                                            onChange={() => setModifierSelection(item.id, group.id, option.id, multiSelect)}
                                            className="accent-teal-800"
                                          />
                                          <span>{modifierLabel(option)}</span>
                                        </span>
                                        <span className={delta > 0 ? "font-semibold text-teal-800" : "text-slate-500"}>
                                          {delta > 0 ? `+${delta.toFixed(3)} BHD` : delta < 0 ? `${delta.toFixed(3)} BHD` : ""}
                                        </span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </fieldset>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>
        <aside className="h-fit rounded-[2rem] border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-24">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-teal-700" />
            <h2 className="font-display text-xl">{copy.cart}</h2>
          </div>
          {!Object.values(cart).some((quantity) => quantity > 0) ? (
            <p className="py-12 text-center text-sm text-slate-400">{copy.empty}</p>
          ) : (
            <div className="mt-5 space-y-4">
              {items
                .filter((item) => cart[item.id])
                .map((item) => {
                  const selectedOptions = selectedOptionsFor(item.id);
                  const quantity = cart[item.id];
                  return (
                    <div key={item.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                      <div className="flex justify-between gap-3 text-sm">
                        <span>{quantity} × {label(item)}</span>
                        <b>{(itemUnitTotal(item) * quantity).toFixed(3)}</b>
                      </div>
                      {selectedOptions.length > 0 && (
                        <p className="mt-1 text-xs text-slate-500">
                          {copy.additional}: {selectedOptions.map((option) => modifierLabel(option)).join(" · ")}
                        </p>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
          <label className="mt-5 block text-xs font-semibold text-slate-500">
            {rtl ? "ملاحظة للفريق (اختياري)" : "Note for the team (optional)"}
          </label>
          <textarea
            className="mt-2 min-h-20 w-full rounded-xl border border-slate-200 p-3 text-sm"
            value={customerNote}
            onChange={(event) => setCustomerNote(event.target.value)}
            maxLength={500}
            placeholder={rtl ? "مثال: بدون سكر" : "Example: no sugar"}
          />
          <div className="mt-6 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{copy.total}</span>
              <span className="font-display text-2xl text-teal-900">{total.toFixed(3)} BHD</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">{copy.cash} · {tableLabel}</p>
            {hasIncompleteModifiers && <p className="mt-2 text-xs text-rose-700">{copy.modifierRequired}</p>}
            {submitOrder.error && <p className="mt-2 text-xs text-rose-700">{copy.failed}</p>}
            <Button disabled={!canSubmit} className="mt-5 w-full" onClick={createOrder}>
              {submitOrder.isPending ? "..." : copy.checkout}
            </Button>
          </div>
        </aside>
      </div>
    </main>
  );
}
