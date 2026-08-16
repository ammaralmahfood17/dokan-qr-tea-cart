import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  auditEvents, businesses, businessMembers, cashMovements, cashPayments, cashShifts,
  menuCategories, menuItemModifierGroups, menuItems, modifierGroups, modifierOptions, orderItemModifiers, orderItems, orders, serviceZones, users,
  type MemberRole, type OrderStatus,
} from "../drizzle/schema";
import { getDb } from "./db";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { storagePut } from "./storage";
import { businessDayStart, canCancelOrder, canManageCashAdjustments, canMoveOrder, computeCashChange, isValidManualSaleZone, reconcileShift, aggregateShiftChannels, validateAndPriceModifierSelection } from "./dokanRules";

const businessInput = z.object({ businessId: z.number().int().positive() });
const statusSchema = z.enum(["new", "confirmed", "preparing", "ready", "delivered", "paid_cash", "cancelled", "refunded"]);

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database is unavailable." });
  return db;
}

async function membership(userId: number, businessId: number, roles: MemberRole[] = ["owner", "manager", "staff"]) {
  const db = await dbOrThrow();
  const row = await db.select().from(businessMembers).where(and(eq(businessMembers.businessId, businessId), eq(businessMembers.userId, userId), eq(businessMembers.isActive, true))).limit(1);
  if (!row[0] || !roles.includes(row[0].memberRole)) throw new TRPCError({ code: "FORBIDDEN", message: "You do not have permission for this business." });
  return { db, member: row[0] };
}

async function audit(db: Awaited<ReturnType<typeof dbOrThrow>>, businessId: number, actorUserId: number | null, entityType: string, entityId: string, action: string, reason?: string, payload?: Record<string, unknown>) {
  await db.insert(auditEvents).values({ businessId, actorUserId: actorUserId ?? undefined, entityType, entityId, action, reason, payload });
}

export const dokanRouter = router({
  publicMenu: router({
    byQr: publicProcedure.input(z.object({ token: z.string().min(12) })).query(async ({ input }) => {
      const db = await dbOrThrow();
      const zone = await db.select().from(serviceZones).where(and(eq(serviceZones.qrToken, input.token), eq(serviceZones.isActive, true))).limit(1);
      if (!zone[0]) throw new TRPCError({ code: "NOT_FOUND", message: "This QR code is not active." });
      const business = await db.select().from(businesses).where(and(eq(businesses.id, zone[0].businessId), eq(businesses.isAcceptingOrders, true))).limit(1);
      if (!business[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Orders are currently unavailable." });
      const categories = await db.select().from(menuCategories).where(and(eq(menuCategories.businessId, business[0].id), eq(menuCategories.isActive, true))).orderBy(asc(menuCategories.sortOrder));
      const activeCategoryIds = categories.map((entry) => entry.id);
      const items = activeCategoryIds.length ? await db.select().from(menuItems).where(and(eq(menuItems.businessId, business[0].id), eq(menuItems.isAvailable, true), inArray(menuItems.categoryId, activeCategoryIds))).orderBy(asc(menuItems.sortOrder)) : [];
      const itemIds = items.map((item) => item.id);
      const links = itemIds.length ? await db.select().from(menuItemModifierGroups).where(inArray(menuItemModifierGroups.menuItemId, itemIds)) : [];
      const groupIds = Array.from(new Set(links.map((link) => link.modifierGroupId)));
      const groups = groupIds.length ? await db.select().from(modifierGroups).where(and(eq(modifierGroups.businessId, business[0].id), inArray(modifierGroups.id, groupIds))).orderBy(asc(modifierGroups.sortOrder)) : [];
      const options = groupIds.length ? await db.select().from(modifierOptions).where(and(inArray(modifierOptions.groupId, groupIds), eq(modifierOptions.isAvailable, true))).orderBy(asc(modifierOptions.sortOrder)) : [];
      return { business: business[0], zone: zone[0], categories, items, modifierLinks: links, modifierGroups: groups, modifierOptions: options };
    }),
    submit: publicProcedure.input(z.object({
      token: z.string().min(12), clientOrderId: z.string().uuid(), locale: z.enum(["en", "ar"]), vehicleIdentifier: z.string().trim().max(80).optional(), vehicleColor: z.string().trim().max(40).optional(), customerNote: z.string().trim().max(500).optional(),
      items: z.array(z.object({ menuItemId: z.number().int().positive(), quantity: z.number().int().min(1).max(20), note: z.string().trim().max(500).optional(), modifierOptionIds: z.array(z.number().int().positive()).max(20).optional() })).min(1).max(50),
    })).mutation(async ({ input }) => {
      const db = await dbOrThrow();
      const zoneRows = await db.select().from(serviceZones).where(and(eq(serviceZones.qrToken, input.token), eq(serviceZones.isActive, true))).limit(1);
      const zone = zoneRows[0];
      if (!zone) throw new TRPCError({ code: "NOT_FOUND", message: "This QR code is inactive." });
      if (zone.kind === "vehicle" && (!input.vehicleIdentifier || !input.vehicleColor)) throw new TRPCError({ code: "BAD_REQUEST", message: "Vehicle number and color are required." });
      const businessRows = await db.select().from(businesses).where(and(eq(businesses.id, zone.businessId), eq(businesses.isAcceptingOrders, true))).limit(1);
      if (!businessRows[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "Orders are paused." });
      const existingOrder = await db.select().from(orders).where(and(eq(orders.businessId, zone.businessId), eq(orders.clientOrderId, input.clientOrderId))).limit(1);
      if (existingOrder[0]) return { id: existingOrder[0].id, status: existingOrder[0].status, total: existingOrder[0].total };
      const ids = input.items.map(item => item.menuItemId);
      const menu = await db.select().from(menuItems).where(and(eq(menuItems.businessId, zone.businessId), inArray(menuItems.id, ids), eq(menuItems.isAvailable, true)));
      if (menu.length !== ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "One or more menu items are unavailable." });
      const categoryIds = Array.from(new Set(menu.map((item) => item.categoryId)));
      const activeCategories = categoryIds.length ? await db.select({ id: menuCategories.id }).from(menuCategories).where(and(eq(menuCategories.businessId, zone.businessId), eq(menuCategories.isActive, true), inArray(menuCategories.id, categoryIds))) : [];
      if (activeCategories.length !== categoryIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "One or more menu items are unavailable." });
      const menuMap = new Map(menu.map(item => [item.id, item]));
      const links = await db.select().from(menuItemModifierGroups).where(inArray(menuItemModifierGroups.menuItemId, ids));
      const groupIds = Array.from(new Set(links.map((link) => link.modifierGroupId)));
      const groups = groupIds.length ? await db.select().from(modifierGroups).where(and(eq(modifierGroups.businessId, zone.businessId), inArray(modifierGroups.id, groupIds))) : [];
      const groupMap = new Map(groups.map((group) => [group.id, group]));
      const selectedOptionIds = Array.from(new Set(input.items.flatMap((entry) => entry.modifierOptionIds ?? [])));
      const options = selectedOptionIds.length ? await db.select().from(modifierOptions).where(and(inArray(modifierOptions.id, selectedOptionIds), eq(modifierOptions.isAvailable, true))) : [];
      if (options.length !== selectedOptionIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "One or more modifier choices are unavailable." });
      const optionMap = new Map(options.map((option) => [option.id, option]));
      const linkedGroups = new Map<number, number[]>();
      for (const link of links) linkedGroups.set(link.menuItemId, [...(linkedGroups.get(link.menuItemId) ?? []), link.modifierGroupId]);
      const preparedItems = input.items.map((entry) => {
        const selectedIds = entry.modifierOptionIds ?? [];
        const allowedGroupIds = linkedGroups.get(entry.menuItemId) ?? [];
        const menuItem = menuMap.get(entry.menuItemId)!;
        let unitPrice: number;
        try {
          unitPrice = validateAndPriceModifierSelection(Number(menuItem.price), allowedGroupIds, groups, options, selectedIds);
        } catch (error) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Modifier selection requirements were not met." });
        }
        const selected = selectedIds.map((optionId) => optionMap.get(optionId)!);
        return { ...entry, menuItem, selected, unitPrice };
      });
      const subtotal = preparedItems.reduce((sum, entry) => sum + entry.unitPrice * entry.quantity, 0);
      const id = randomUUID();
      try {
        await db.transaction(async (tx) => {
          await tx.insert(orders).values({ id, businessId: zone.businessId, clientOrderId: input.clientOrderId, zoneId: zone.id, orderChannel: "qr", fulfillmentType: zone.kind === "vehicle" ? "vehicle" : "dine_in", vehicleIdentifier: input.vehicleIdentifier, vehicleColor: input.vehicleColor, locale: input.locale, customerNote: input.customerNote, subtotal: subtotal.toFixed(3), total: subtotal.toFixed(3) });
          for (const entry of preparedItems) {
            const inserted = await tx.insert(orderItems).values({ orderId: id, menuItemId: entry.menuItem.id, nameEnSnapshot: entry.menuItem.nameEn, nameArSnapshot: entry.menuItem.nameAr, unitPrice: entry.unitPrice.toFixed(3), quantity: entry.quantity, note: entry.note, lineTotal: (entry.unitPrice * entry.quantity).toFixed(3) });
            const orderItemId = Number(inserted[0].insertId);
            if (entry.selected.length) await tx.insert(orderItemModifiers).values(entry.selected.map((option) => ({ orderItemId, modifierOptionId: option.id, nameEnSnapshot: option.nameEn, nameArSnapshot: option.nameAr, priceDelta: option.priceDelta })));
          }
          await tx.insert(auditEvents).values({ businessId: zone.businessId, entityType: "order", entityId: id, action: "qr_order_created", payload: { orderChannel: "qr", zoneId: zone.id, vehicleIdentifier: input.vehicleIdentifier, vehicleColor: input.vehicleColor } });
        });
      } catch (error) {
        const racedOrder = await db.select().from(orders).where(and(eq(orders.businessId, zone.businessId), eq(orders.clientOrderId, input.clientOrderId))).limit(1);
        if (racedOrder[0]) return { id: racedOrder[0].id, status: racedOrder[0].status, total: racedOrder[0].total };
        throw error;
      }
      return { id, status: "new" as const, total: subtotal.toFixed(3) };
    }),
    orderStatus: publicProcedure.input(z.object({ token: z.string().min(12), orderId: z.string().uuid() })).query(async ({ input }) => {
      const db = await dbOrThrow();
      const zoneRows = await db.select().from(serviceZones).where(eq(serviceZones.qrToken, input.token)).limit(1);
      const zone = zoneRows[0];
      if (!zone) throw new TRPCError({ code: "NOT_FOUND", message: "This QR code is inactive." });
      const orderRows = await db.select({ status: orders.status, updatedAt: orders.updatedAt }).from(orders).where(and(eq(orders.id, input.orderId), eq(orders.businessId, zone.businessId))).limit(1);
      if (!orderRows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      return orderRows[0];
    }),
  }),
  staff: router({
    workspace: protectedProcedure.input(businessInput).query(async ({ ctx, input }) => {
      const { db, member } = await membership(ctx.user.id, input.businessId);
      const [items, zones, shifts] = await Promise.all([
        db.select().from(menuItems).where(and(eq(menuItems.businessId, input.businessId), eq(menuItems.isAvailable, true))).orderBy(asc(menuItems.sortOrder)),
        db.select().from(serviceZones).where(and(eq(serviceZones.businessId, input.businessId), eq(serviceZones.isActive, true))).orderBy(asc(serviceZones.kind), asc(serviceZones.sortOrder)),
        db.select().from(cashShifts).where(and(eq(cashShifts.businessId, input.businessId), eq(cashShifts.status, "open"))).limit(1),
      ]);
      return { items, zones, activeShift: shifts[0] ?? null, memberRole: member.memberRole };
    }),
    activeOrders: protectedProcedure.input(businessInput).query(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId);
      const active = await db.select({ order: orders, zone: serviceZones }).from(orders).leftJoin(serviceZones, eq(orders.zoneId, serviceZones.id)).where(and(eq(orders.businessId, input.businessId), inArray(orders.status, ["new", "confirmed", "preparing", "ready", "delivered"]))).orderBy(asc(orders.createdAt));
      const activeIds = active.map(({ order }) => order.id);
      const items = activeIds.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, activeIds)) : [];
      const byOrderId = new Map<string, typeof items>();
      for (const item of items) byOrderId.set(item.orderId, [...(byOrderId.get(item.orderId) ?? []), item]);
      return active.map((entry) => ({ ...entry, items: byOrderId.get(entry.order.id) ?? [] }));
    }),
    updateStatus: protectedProcedure.input(businessInput.extend({ orderId: z.string().uuid(), status: z.enum(["confirmed", "preparing", "ready", "delivered", "cancelled"]), reason: z.string().trim().min(3).max(500).optional() })).mutation(async ({ ctx, input }) => {
      const { db, member } = await membership(ctx.user.id, input.businessId);
      if (input.status === "cancelled" && !canCancelOrder(member.memberRole)) throw new TRPCError({ code: "FORBIDDEN", message: "Only an owner or manager can cancel an order." });
      const rows = await db.select().from(orders).where(and(eq(orders.id, input.orderId), eq(orders.businessId, input.businessId))).limit(1);
      const order = rows[0];
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      if (["cancelled", "refunded"].includes(input.status) && !input.reason) throw new TRPCError({ code: "BAD_REQUEST", message: "A reason is required." });
      if (!canMoveOrder(order.status, input.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "This order transition is not allowed." });
      await db.transaction(async (tx) => {
        await tx.update(orders).set({ status: input.status, paymentStatus: input.status === "cancelled" ? "voided" : order.paymentStatus, deliveredAt: input.status === "delivered" ? new Date() : order.deliveredAt }).where(eq(orders.id, input.orderId));
        await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "order", entityId: input.orderId, action: `status_${input.status}`, reason: input.reason, payload: { orderChannel: order.orderChannel } });
      });
      return { success: true };
    }),
    manualOrder: protectedProcedure.input(businessInput.extend({ zoneId: z.number().int().positive().optional(), fulfillmentType: z.enum(["dine_in", "vehicle", "walk_in"]), vehicleIdentifier: z.string().trim().max(80).optional(), vehicleColor: z.string().trim().max(40).optional(), note: z.string().trim().max(500).optional(), items: z.array(z.object({ menuItemId: z.number().int(), quantity: z.number().int().min(1).max(20), note: z.string().max(500).optional() })).min(1) })).mutation(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId);
      const zoneRows = input.zoneId ? await db.select().from(serviceZones).where(and(eq(serviceZones.id, input.zoneId), eq(serviceZones.businessId, input.businessId))).limit(1) : [];
      if (!isValidManualSaleZone(input.fulfillmentType, zoneRows[0] ? { kind: zoneRows[0].kind, isActive: zoneRows[0].isActive } : null)) throw new TRPCError({ code: "BAD_REQUEST", message: input.fulfillmentType === "walk_in" ? "Walk-in orders cannot be assigned to a service zone." : "The selected service zone is invalid for this order type." });
      const items = await db.select().from(menuItems).where(and(eq(menuItems.businessId, input.businessId), inArray(menuItems.id, input.items.map(i => i.menuItemId)), eq(menuItems.isAvailable, true)));
      if (items.length !== input.items.length) throw new TRPCError({ code: "BAD_REQUEST", message: "An item is unavailable." });
      const itemMap = new Map(items.map(i => [i.id, i])); const total = input.items.reduce((sum, i) => sum + Number(itemMap.get(i.menuItemId)!.price) * i.quantity, 0); const id = randomUUID();
      if (input.fulfillmentType === "vehicle" && (!input.vehicleIdentifier || !input.vehicleColor)) throw new TRPCError({ code: "BAD_REQUEST", message: "Vehicle number and color are required." });
      await db.transaction(async (tx) => {
        await tx.insert(orders).values({ id, businessId: input.businessId, zoneId: input.zoneId, orderChannel: "manual", fulfillmentType: input.fulfillmentType, vehicleIdentifier: input.vehicleIdentifier, vehicleColor: input.vehicleColor, locale: "en", customerNote: input.note, subtotal: total.toFixed(3), total: total.toFixed(3) });
        await tx.insert(orderItems).values(input.items.map(i => { const item = itemMap.get(i.menuItemId)!; return { orderId: id, menuItemId: item.id, nameEnSnapshot: item.nameEn, nameArSnapshot: item.nameAr, unitPrice: item.price, quantity: i.quantity, note: i.note, lineTotal: (Number(item.price) * i.quantity).toFixed(3) }; }));
        await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "order", entityId: id, action: "manual_order_created", payload: { orderChannel: "manual" } });
      });
      return { id };
    }),
  }),
  cash: router({
    recordManualSale: protectedProcedure.input(businessInput.extend({
      shiftId: z.number().int().positive(), zoneId: z.number().int().positive().optional(), fulfillmentType: z.enum(["dine_in", "vehicle", "walk_in"]), vehicleIdentifier: z.string().trim().max(80).optional(), vehicleColor: z.string().trim().max(40).optional(), receivedAmount: z.number().positive(),
      items: z.array(z.object({ menuItemId: z.number().int().positive(), quantity: z.number().int().min(1).max(20) })).min(1).max(50),
    })).mutation(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId);
      if (input.fulfillmentType === "vehicle" && (!input.vehicleIdentifier || !input.vehicleColor)) throw new TRPCError({ code: "BAD_REQUEST", message: "Vehicle number and color are required." });
      const shift = await db.select().from(cashShifts).where(and(eq(cashShifts.id, input.shiftId), eq(cashShifts.businessId, input.businessId), eq(cashShifts.status, "open"))).limit(1);
      if (!shift[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "An open cashier shift is required." });
      const zoneRows = input.zoneId ? await db.select().from(serviceZones).where(and(eq(serviceZones.id, input.zoneId), eq(serviceZones.businessId, input.businessId))).limit(1) : [];
      if (!isValidManualSaleZone(input.fulfillmentType, zoneRows[0] ? { kind: zoneRows[0].kind, isActive: zoneRows[0].isActive } : null)) throw new TRPCError({ code: "BAD_REQUEST", message: input.fulfillmentType === "walk_in" ? "Walk-in sales cannot be assigned to a service zone." : "The selected service zone is invalid for this order type." });
      const ids = input.items.map(item => item.menuItemId);
      const menu = await db.select().from(menuItems).where(and(eq(menuItems.businessId, input.businessId), inArray(menuItems.id, ids), eq(menuItems.isAvailable, true)));
      if (menu.length !== ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "One or more items are unavailable." });
      const menuMap = new Map(menu.map(item => [item.id, item]));
      const total = input.items.reduce((sum, item) => sum + Number(menuMap.get(item.menuItemId)!.price) * item.quantity, 0);
      let change: number; try { change = computeCashChange(total, input.receivedAmount); } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Received amount cannot be below the total." }); }
      const id = randomUUID();
      await db.transaction(async (tx) => {
        await tx.insert(orders).values({ id, businessId: input.businessId, zoneId: input.zoneId, orderChannel: "manual", fulfillmentType: input.fulfillmentType, vehicleIdentifier: input.vehicleIdentifier, vehicleColor: input.vehicleColor, locale: "en", subtotal: total.toFixed(3), total: total.toFixed(3), status: "paid_cash", paymentStatus: "paid_cash", paidAt: new Date(), deliveredAt: new Date() });
        await tx.insert(orderItems).values(input.items.map(item => { const menuItem = menuMap.get(item.menuItemId)!; return { orderId: id, menuItemId: menuItem.id, nameEnSnapshot: menuItem.nameEn, nameArSnapshot: menuItem.nameAr, unitPrice: menuItem.price, quantity: item.quantity, lineTotal: (Number(menuItem.price) * item.quantity).toFixed(3) }; }));
        await tx.insert(cashPayments).values({ orderId: id, shiftId: input.shiftId, receivedAmount: input.receivedAmount.toFixed(3), changeDue: change.toFixed(3), receivedByUserId: ctx.user.id });
        await tx.insert(cashMovements).values({ businessId: input.businessId, shiftId: input.shiftId, orderId: id, movementType: "cash_sale", amount: total.toFixed(3), createdByUserId: ctx.user.id });
        await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "order", entityId: id, action: "manual_cash_sale_recorded", payload: { orderChannel: "manual", shiftId: input.shiftId, received: input.receivedAmount, change } });
      });
      return { id, total: total.toFixed(3), change: change.toFixed(3) };
    }),
    openShift: protectedProcedure.input(businessInput.extend({ openingFloat: z.number().min(0).max(100000) })).mutation(async ({ ctx, input }) => { const { db } = await membership(ctx.user.id, input.businessId, ["owner", "manager", "staff"]); const open = await db.select().from(cashShifts).where(and(eq(cashShifts.businessId, input.businessId), eq(cashShifts.status, "open"))).limit(1); if (open[0]) throw new TRPCError({ code: "CONFLICT", message: "An open shift already exists." }); let shiftId = 0; await db.transaction(async (tx) => { const result = await tx.insert(cashShifts).values({ businessId: input.businessId, openedByUserId: ctx.user.id, openingFloat: input.openingFloat.toFixed(3) }); shiftId = Number(result[0].insertId); await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "shift", entityId: String(shiftId), action: "shift_opened" }); }); return { shiftId }; }),
    recordMovement: protectedProcedure.input(businessInput.extend({ shiftId: z.number().int(), type: z.enum(["cash_in", "expense", "withdrawal"]), amount: z.number().positive(), reason: z.string().trim().min(3).max(500) })).mutation(async ({ ctx, input }) => { const { db, member } = await membership(ctx.user.id,input.businessId,["owner","manager"]); if (!canManageCashAdjustments(member.memberRole)) throw new TRPCError({ code: "FORBIDDEN", message: "Only an owner or manager can adjust cash." }); await db.transaction(async (tx) => { await tx.insert(cashMovements).values({ businessId: input.businessId, shiftId: input.shiftId, movementType: input.type, amount: input.amount.toFixed(3), reason: input.reason, createdByUserId: ctx.user.id }); await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "shift", entityId: String(input.shiftId), action: input.type, reason: input.reason }); }); return { success:true }; }),
    payOrder: protectedProcedure.input(businessInput.extend({ orderId: z.string().uuid(), shiftId: z.number().int().positive(), receivedAmount: z.number().positive() })).mutation(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId);
      const shift = await db.select().from(cashShifts).where(and(eq(cashShifts.id, input.shiftId), eq(cashShifts.businessId, input.businessId), eq(cashShifts.status, "open"))).limit(1);
      if (!shift[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "An open cashier shift is required." });
      const row = await db.select().from(orders).where(and(eq(orders.id, input.orderId), eq(orders.businessId, input.businessId))).limit(1);
      const order = row[0];
      if (!order || order.status !== "delivered") throw new TRPCError({ code: "BAD_REQUEST", message: "Only delivered orders can be paid." });
      const total = Number(order.total);
      let change: number;
      try { change = computeCashChange(total, input.receivedAmount); } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "Received amount cannot be below the total." }); }
      await db.transaction(async (tx) => {
        await tx.insert(cashPayments).values({ orderId: order.id, shiftId: input.shiftId, receivedAmount: input.receivedAmount.toFixed(3), changeDue: change.toFixed(3), receivedByUserId: ctx.user.id });
        await tx.insert(cashMovements).values({ businessId: input.businessId, shiftId: input.shiftId, orderId: order.id, movementType: "cash_sale", amount: total.toFixed(3), createdByUserId: ctx.user.id });
        await tx.update(orders).set({ status: "paid_cash", paymentStatus: "paid_cash", paidAt: new Date() }).where(eq(orders.id, order.id));
        await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "order", entityId: order.id, action: "cash_paid", payload: { orderChannel: order.orderChannel, shiftId: input.shiftId, received: input.receivedAmount, change } });
      });
      return { change: change.toFixed(3) };
    }),
    refundOrder: protectedProcedure.input(businessInput.extend({ orderId: z.string().uuid(), shiftId: z.number().int().positive(), reason: z.string().trim().min(3).max(500) })).mutation(async ({ ctx, input }) => {
      const { db, member } = await membership(ctx.user.id, input.businessId, ["owner", "manager"]);
      if (!canManageCashAdjustments(member.memberRole)) throw new TRPCError({ code: "FORBIDDEN", message: "Only an owner or manager can refund cash." });
      const shift = await db.select().from(cashShifts).where(and(eq(cashShifts.id, input.shiftId), eq(cashShifts.businessId, input.businessId), eq(cashShifts.status, "open"))).limit(1);
      if (!shift[0]) throw new TRPCError({ code: "BAD_REQUEST", message: "An open cashier shift is required." });
      const row = await db.select().from(orders).where(and(eq(orders.id, input.orderId), eq(orders.businessId, input.businessId))).limit(1);
      const order = row[0];
      if (!order || order.status !== "paid_cash") throw new TRPCError({ code: "BAD_REQUEST", message: "Only paid cash orders can be refunded." });
      await db.transaction(async (tx) => {
        await tx.insert(cashMovements).values({ businessId: input.businessId, shiftId: input.shiftId, orderId: order.id, movementType: "cash_refund", amount: order.total, reason: input.reason, createdByUserId: ctx.user.id });
        await tx.update(orders).set({ status: "refunded", paymentStatus: "refunded" }).where(eq(orders.id, order.id));
        await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "order", entityId: order.id, action: "cash_refunded", reason: input.reason, payload: { orderChannel: order.orderChannel, shiftId: input.shiftId, amount: order.total } });
      });
      return { success: true };
    }),
    closeShift: protectedProcedure.input(businessInput.extend({ shiftId: z.number().int().positive(), actualCash: z.number().min(0) })).mutation(async ({ ctx, input }) => {
      const { db, member } = await membership(ctx.user.id, input.businessId, ["owner", "manager"]);
      if (!canManageCashAdjustments(member.memberRole)) throw new TRPCError({ code: "FORBIDDEN", message: "Only an owner or manager can close a cashier shift." });
      const shiftRows = await db.select().from(cashShifts).where(and(eq(cashShifts.id, input.shiftId), eq(cashShifts.businessId, input.businessId), eq(cashShifts.status, "open"))).limit(1);
      const shift = shiftRows[0];
      if (!shift) throw new TRPCError({ code: "NOT_FOUND", message: "Open shift not found." });
      const movements = await db.select().from(cashMovements).where(and(eq(cashMovements.shiftId, input.shiftId), eq(cashMovements.businessId, input.businessId)));
      const { expected, variance } = reconcileShift(
        Number(shift.openingFloat),
        movements.map((movement) => ({ type: movement.movementType, amount: Number(movement.amount) })),
        input.actualCash,
      );
      await db.transaction(async (tx) => {
        await tx.update(cashShifts).set({ status: "closed", closedByUserId: ctx.user.id, actualCash: input.actualCash.toFixed(3), expectedCash: expected.toFixed(3), variance: variance.toFixed(3), closedAt: new Date() }).where(eq(cashShifts.id, input.shiftId));
        await tx.insert(auditEvents).values({ businessId: input.businessId, actorUserId: ctx.user.id, entityType: "shift", entityId: String(input.shiftId), action: "shift_closed", payload: { expected, actual: input.actualCash, variance } });
      });
      return { expected: expected.toFixed(3), variance: variance.toFixed(3) };
    }),
  }),
  admin: router({
    menu: protectedProcedure.input(businessInput).query(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId, ["owner", "manager"]);
      const [categories, items] = await Promise.all([
        db.select().from(menuCategories).where(eq(menuCategories.businessId, input.businessId)).orderBy(asc(menuCategories.sortOrder)),
        db.select().from(menuItems).where(eq(menuItems.businessId, input.businessId)).orderBy(asc(menuItems.sortOrder)),
      ]);
      return { categories, items };
    }),
    members: protectedProcedure.input(businessInput).query(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId, ["owner"]);
      return db.select({ id: businessMembers.id, userId: businessMembers.userId, memberRole: businessMembers.memberRole, isActive: businessMembers.isActive, name: users.name, email: users.email }).from(businessMembers).innerJoin(users, eq(businessMembers.userId, users.id)).where(eq(businessMembers.businessId, input.businessId)).orderBy(asc(businessMembers.createdAt));
    }),
    setMemberRole: protectedProcedure.input(businessInput.extend({ userId: z.number().int().positive(), memberRole: z.enum(["owner", "manager", "staff"]), isActive: z.boolean() })).mutation(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId, ["owner"]);
      const target = await db.select().from(businessMembers).where(and(eq(businessMembers.businessId, input.businessId), eq(businessMembers.userId, input.userId))).limit(1);
      if (!target[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Business member not found." });
      if (target[0].userId === ctx.user.id && (!input.isActive || input.memberRole !== "owner")) throw new TRPCError({ code: "BAD_REQUEST", message: "An owner cannot remove or demote their own final access." });
      if (target[0].memberRole === "owner" && (!input.isActive || input.memberRole !== "owner")) {
        const owners = await db.select({ count: sql<number>`count(*)` }).from(businessMembers).where(and(eq(businessMembers.businessId, input.businessId), eq(businessMembers.memberRole, "owner"), eq(businessMembers.isActive, true)));
        if (Number(owners[0]?.count ?? 0) <= 1) throw new TRPCError({ code: "BAD_REQUEST", message: "At least one active owner is required." });
      }
      await db.update(businessMembers).set({ memberRole: input.memberRole, isActive: input.isActive }).where(and(eq(businessMembers.businessId, input.businessId), eq(businessMembers.userId, input.userId)));
      await audit(db, input.businessId, ctx.user.id, "business_member", String(input.userId), "member_role_updated", undefined, { memberRole: input.memberRole, isActive: input.isActive });
      return { success: true };
    }),
    addMember: protectedProcedure.input(businessInput.extend({ email: z.string().trim().email().max(320), memberRole: z.enum(["owner", "manager", "staff"]) })).mutation(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId, ["owner"]);
      const user = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
      if (!user[0]) throw new TRPCError({ code: "NOT_FOUND", message: "This email has not signed in yet. Ask the person to sign in before adding them." });
      const existing = await db.select().from(businessMembers).where(and(eq(businessMembers.businessId, input.businessId), eq(businessMembers.userId, user[0].id))).limit(1);
      if (existing[0]) await db.update(businessMembers).set({ memberRole: input.memberRole, isActive: true }).where(eq(businessMembers.id, existing[0].id));
      else await db.insert(businessMembers).values({ businessId: input.businessId, userId: user[0].id, memberRole: input.memberRole, isActive: true });
      await audit(db, input.businessId, ctx.user.id, "business_member", String(user[0].id), "member_linked", undefined, { memberRole: input.memberRole });
      return { userId: user[0].id };
    }),
    zones: protectedProcedure.input(businessInput).query(async ({ctx,input}) => {
      const { db } = await membership(ctx.user.id, input.businessId, ["owner", "manager"]);
      const forwardedHost = String(ctx.req.headers["x-forwarded-host"] ?? ctx.req.headers.host ?? "").split(",")[0].trim();
      const forwardedProto = String(ctx.req.headers["x-forwarded-proto"] ?? ctx.req.protocol ?? "https").split(",")[0].trim();
      const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : "";
      const zones = await db.select().from(serviceZones).where(eq(serviceZones.businessId, input.businessId)).orderBy(asc(serviceZones.kind), asc(serviceZones.sortOrder));
      return zones.map((zone) => ({ ...zone, orderUrl: `${origin}/order/${zone.qrToken}` }));
    }),
    createZone: protectedProcedure.input(businessInput.extend({kind:z.enum(["table","vehicle"]),label:z.string().trim().min(1).max(80)})).mutation(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);if(input.kind==="table"){const count=await db.select({count:sql<number>`count(*)`}).from(serviceZones).where(and(eq(serviceZones.businessId,input.businessId),eq(serviceZones.kind,"table")));if(Number(count[0]?.count??0)>=100) throw new TRPCError({code:"BAD_REQUEST",message:"A business can have at most 100 tables."});}const qrToken=randomUUID().replace(/-/g,"");const result=await db.insert(serviceZones).values({businessId:input.businessId,kind:input.kind,label:input.label,qrToken});const id=Number(result[0].insertId);await audit(db,input.businessId,ctx.user.id,"zone",String(id),"zone_created");return{id,qrToken};}),
    setZoneActive: protectedProcedure.input(businessInput.extend({zoneId:z.number().int(),isActive:z.boolean()})).mutation(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);const zoneRows=await db.select().from(serviceZones).where(and(eq(serviceZones.id,input.zoneId),eq(serviceZones.businessId,input.businessId))).limit(1);const zone=zoneRows[0];if(!zone) throw new TRPCError({code:"NOT_FOUND",message:"Zone not found."});if(zone.kind==="table"&&!input.isActive&&zone.isActive){const activeCount=await db.select({count:sql<number>`count(*)`}).from(serviceZones).where(and(eq(serviceZones.businessId,input.businessId),eq(serviceZones.kind,"table"),eq(serviceZones.isActive,true)));if(Number(activeCount[0]?.count??0)<=1) throw new TRPCError({code:"BAD_REQUEST",message:"At least one active table is required."});}await db.update(serviceZones).set({isActive:input.isActive}).where(and(eq(serviceZones.id,input.zoneId),eq(serviceZones.businessId,input.businessId)));await audit(db,input.businessId,ctx.user.id,"zone",String(input.zoneId),input.isActive?"zone_activated":"zone_deactivated");return{success:true};}),
    createCategory: protectedProcedure.input(businessInput.extend({nameEn:z.string().trim().min(1).max(100),nameAr:z.string().trim().min(1).max(100),section:z.enum(["cold","hot","other"]).default("other")})).mutation(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);const result=await db.insert(menuCategories).values({businessId:input.businessId,nameEn:input.nameEn,nameAr:input.nameAr,section:input.section});const id=Number(result[0].insertId);await audit(db,input.businessId,ctx.user.id,"menu_category",String(id),"category_created");return{id};}),
    setCategorySection: protectedProcedure.input(businessInput.extend({categoryId:z.number().int().positive(),section:z.enum(["cold","hot","other"])})).mutation(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);await db.update(menuCategories).set({section:input.section}).where(and(eq(menuCategories.id,input.categoryId),eq(menuCategories.businessId,input.businessId)));await audit(db,input.businessId,ctx.user.id,"menu_category",String(input.categoryId),"category_section_updated",undefined,{section:input.section});return{success:true};}),
    setCategoryActive: protectedProcedure.input(businessInput.extend({categoryId:z.number().int().positive(),isActive:z.boolean()})).mutation(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);await db.update(menuCategories).set({isActive:input.isActive}).where(and(eq(menuCategories.id,input.categoryId),eq(menuCategories.businessId,input.businessId)));await audit(db,input.businessId,ctx.user.id,"menu_category",String(input.categoryId),input.isActive?"category_shown":"category_hidden");return{success:true};}),
    renameCategory: protectedProcedure.input(businessInput.extend({categoryId:z.number().int().positive(),nameEn:z.string().trim().min(1).max(100),nameAr:z.string().trim().min(1).max(100)})).mutation(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);await db.update(menuCategories).set({nameEn:input.nameEn,nameAr:input.nameAr}).where(and(eq(menuCategories.id,input.categoryId),eq(menuCategories.businessId,input.businessId)));await audit(db,input.businessId,ctx.user.id,"menu_category",String(input.categoryId),"category_renamed");return{success:true};}),
    saveMenuItem: protectedProcedure.input(businessInput.extend({id:z.number().int().optional(),categoryId:z.number().int(),nameEn:z.string().trim().min(1).max(140),nameAr:z.string().trim().min(1).max(140),descriptionEn:z.string().max(2000).optional(),descriptionAr:z.string().max(2000).optional(),price:z.number().positive(),isAvailable:z.boolean()})).mutation(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);const values={businessId:input.businessId,categoryId:input.categoryId,nameEn:input.nameEn,nameAr:input.nameAr,descriptionEn:input.descriptionEn,descriptionAr:input.descriptionAr,price:input.price.toFixed(3),isAvailable:input.isAvailable};if(input.id){await db.update(menuItems).set(values).where(and(eq(menuItems.id,input.id),eq(menuItems.businessId,input.businessId)));await audit(db,input.businessId,ctx.user.id,"menu_item",String(input.id),"menu_item_updated");return{id:input.id};}const result=await db.insert(menuItems).values(values);const id=Number(result[0].insertId);await audit(db,input.businessId,ctx.user.id,"menu_item",String(id),"menu_item_created");return{id};}),
    uploadMenuImage: protectedProcedure.input(businessInput.extend({fileName:z.string().max(120),contentType:z.string().regex(/^image\/(png|jpeg|webp)$/),base64:z.string().min(20)})).mutation(async({ctx,input})=>{await membership(ctx.user.id,input.businessId,["owner","manager"]);const data=Buffer.from(input.base64.replace(/^data:image\/\w+;base64,/,""),"base64");if(data.byteLength>4_000_000) throw new TRPCError({code:"PAYLOAD_TOO_LARGE",message:"Images must be 4MB or smaller."});return storagePut(`businesses/${input.businessId}/menu/${input.fileName}`,data,input.contentType);}),
    dashboard: protectedProcedure.input(businessInput).query(async({ctx,input})=>{const {db}=await membership(ctx.user.id,input.businessId,["owner","manager"]);const businessRow=await db.select({timezone:businesses.timezone}).from(businesses).where(eq(businesses.id,input.businessId)).limit(1);const today=businessDayStart(new Date(),businessRow[0]?.timezone??"Asia/Bahrain");const dayOrders=await db.select().from(orders).where(and(eq(orders.businessId,input.businessId),sql`${orders.createdAt} >= ${today}`));const paid=dayOrders.filter(o=>o.paymentStatus==="paid_cash");const total=paid.reduce((sum,o)=>sum+Number(o.total),0);const paidIds=paid.map(order=>order.id);const paidItems=paidIds.length?await db.select().from(orderItems).where(inArray(orderItems.orderId,paidIds)):[];const topItems=Object.values(paidItems.reduce<Record<string,{nameEn:string;nameAr:string;quantity:number;sales:number}>>((acc,item)=>{const key=String(item.menuItemId??item.nameEnSnapshot);const current=acc[key]??{nameEn:item.nameEnSnapshot,nameAr:item.nameArSnapshot,quantity:0,sales:0};current.quantity+=item.quantity;current.sales+=Number(item.lineTotal);acc[key]=current;return acc;},{})).sort((a,b)=>b.quantity-a.quantity).slice(0,10);const channels={qr:paid.filter(order=>order.orderChannel==="qr").length,manual:paid.filter(order=>order.orderChannel==="manual").length};const exceptionLog=await db.select().from(auditEvents).where(and(eq(auditEvents.businessId,input.businessId),inArray(auditEvents.action,["status_cancelled","status_refunded"]))).orderBy(desc(auditEvents.createdAt)).limit(20);const shifts=await db.select().from(cashShifts).where(eq(cashShifts.businessId,input.businessId)).orderBy(desc(cashShifts.openedAt)).limit(10);const paymentChannels=await db.select({shiftId:cashPayments.shiftId,channel:orders.orderChannel,total:orders.total}).from(cashPayments).innerJoin(orders,eq(cashPayments.orderId,orders.id)).where(eq(orders.businessId,input.businessId));const shiftChannels=aggregateShiftChannels(paymentChannels);const paidOrders=paid.map(order=>({id:order.id,total:order.total,orderChannel:order.orderChannel,fulfillmentType:order.fulfillmentType,vehicleIdentifier:order.vehicleIdentifier,paidAt:order.paidAt})).sort((a,b)=>new Date(b.paidAt??0).getTime()-new Date(a.paidAt??0).getTime());return{sales:total.toFixed(3),orderCount:dayOrders.length,paidCount:paid.length,channels,shiftChannels,topItems,exceptions:exceptionLog,shifts,paidOrders};}),
    attachMenuImage: protectedProcedure.input(businessInput.extend({ menuItemId: z.number().int().positive(), imageKey: z.string().min(1).max(360), imageUrl: z.string().url().max(500) })).mutation(async ({ ctx, input }) => {
      const { db } = await membership(ctx.user.id, input.businessId, ["owner", "manager"]);
      const item = await db.select().from(menuItems).where(and(eq(menuItems.id, input.menuItemId), eq(menuItems.businessId, input.businessId))).limit(1);
      if (!item[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Menu item not found." });
      await db.update(menuItems).set({ imageKey: input.imageKey, imageUrl: input.imageUrl }).where(eq(menuItems.id, input.menuItemId));
      await audit(db, input.businessId, ctx.user.id, "menu_item", String(input.menuItemId), "menu_image_attached");
      return { success: true };
    }),
  }),
});
