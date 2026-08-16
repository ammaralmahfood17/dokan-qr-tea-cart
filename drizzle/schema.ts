import {
  bigint,
  boolean,
  decimal,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  unique,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const businesses = mysqlTable(
  "businesses",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    slug: varchar("slug", { length: 96 }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("BHD"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("Asia/Bahrain"),
    defaultLocale: mysqlEnum("defaultLocale", ["en", "ar"]).notNull().default("en"),
    isAcceptingOrders: boolean("isAcceptingOrders").notNull().default(true),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({ slugUnique: unique("businesses_slug_unique").on(table.slug) }),
);

export const businessMembers = mysqlTable(
  "businessMembers",
  {
    id: int("id").autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    userId: int("userId").notNull(),
    memberRole: mysqlEnum("memberRole", ["owner", "manager", "staff"]).notNull(),
    isActive: boolean("isActive").notNull().default(true),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({
    memberUnique: unique("business_members_unique").on(table.businessId, table.userId),
    userIdx: index("business_members_user_idx").on(table.userId),
  }),
);

export const serviceZones = mysqlTable(
  "serviceZones",
  {
    id: int("id").autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    kind: mysqlEnum("kind", ["table", "vehicle"]).notNull(),
    label: varchar("label", { length: 80 }).notNull(),
    qrToken: varchar("qrToken", { length: 96 }).notNull(),
    isActive: boolean("isActive").notNull().default(true),
    sortOrder: int("sortOrder").notNull().default(0),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    tokenUnique: unique("service_zones_qr_token_unique").on(table.qrToken),
    businessIdx: index("service_zones_business_idx").on(table.businessId, table.kind),
  }),
);

export const menuCategories = mysqlTable(
  "menuCategories",
  {
    id: int("id").autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    nameEn: varchar("nameEn", { length: 100 }).notNull(),
    nameAr: varchar("nameAr", { length: 100 }).notNull(),
    section: mysqlEnum("section", ["cold", "hot", "other"]).notNull().default("other"),
    sortOrder: int("sortOrder").notNull().default(0),
    isActive: boolean("isActive").notNull().default(true),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({ businessIdx: index("menu_categories_business_idx").on(table.businessId) }),
);

export const menuItems = mysqlTable(
  "menuItems",
  {
    id: int("id").autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    categoryId: int("categoryId").notNull(),
    nameEn: varchar("nameEn", { length: 140 }).notNull(),
    nameAr: varchar("nameAr", { length: 140 }).notNull(),
    descriptionEn: text("descriptionEn"),
    descriptionAr: text("descriptionAr"),
    price: decimal("price", { precision: 10, scale: 3 }).notNull(),
    imageKey: varchar("imageKey", { length: 360 }),
    imageUrl: varchar("imageUrl", { length: 500 }),
    isAvailable: boolean("isAvailable").notNull().default(true),
    sortOrder: int("sortOrder").notNull().default(0),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    businessIdx: index("menu_items_business_idx").on(table.businessId, table.categoryId),
    categoryIdx: index("menu_items_category_idx").on(table.categoryId),
  }),
);

export const modifierGroups = mysqlTable(
  "modifierGroups",
  {
    id: int("id").autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    nameEn: varchar("nameEn", { length: 120 }).notNull(),
    nameAr: varchar("nameAr", { length: 120 }).notNull(),
    minSelections: int("minSelections").notNull().default(0),
    maxSelections: int("maxSelections").notNull().default(1),
    isRequired: boolean("isRequired").notNull().default(false),
    sortOrder: int("sortOrder").notNull().default(0),
  },
  table => ({ businessIdx: index("modifier_groups_business_idx").on(table.businessId) }),
);

export const modifierOptions = mysqlTable(
  "modifierOptions",
  {
    id: int("id").autoincrement().primaryKey(),
    groupId: int("groupId").notNull(),
    nameEn: varchar("nameEn", { length: 120 }).notNull(),
    nameAr: varchar("nameAr", { length: 120 }).notNull(),
    priceDelta: decimal("priceDelta", { precision: 10, scale: 3 }).notNull().default("0.000"),
    isAvailable: boolean("isAvailable").notNull().default(true),
    sortOrder: int("sortOrder").notNull().default(0),
  },
  table => ({ groupIdx: index("modifier_options_group_idx").on(table.groupId) }),
);

export const menuItemModifierGroups = mysqlTable(
  "menuItemModifierGroups",
  {
    menuItemId: int("menuItemId").notNull(),
    modifierGroupId: int("modifierGroupId").notNull(),
  },
  table => ({
    itemIdx: index("menu_item_modifier_item_idx").on(table.menuItemId),
    groupIdx: index("menu_item_modifier_group_idx").on(table.modifierGroupId),
  }),
);

export const orders = mysqlTable(
  "orders",
  {
    id: varchar("id", { length: 40 }).primaryKey(),
    businessId: int("businessId").notNull(),
    clientOrderId: varchar("clientOrderId", { length: 64 }),
    zoneId: int("zoneId"),
    orderChannel: mysqlEnum("orderChannel", ["qr", "manual"]).notNull(),
    fulfillmentType: mysqlEnum("fulfillmentType", ["dine_in", "vehicle", "walk_in"]).notNull(),
    vehicleIdentifier: varchar("vehicleIdentifier", { length: 80 }),
    vehicleColor: varchar("vehicleColor", { length: 40 }),
    locale: mysqlEnum("locale", ["en", "ar"]).notNull().default("en"),
    status: mysqlEnum("status", ["new", "confirmed", "preparing", "ready", "delivered", "paid_cash", "cancelled", "refunded"])
      .notNull()
      .default("new"),
    paymentStatus: mysqlEnum("paymentStatus", ["unpaid", "paid_cash", "refunded", "voided"]).notNull().default("unpaid"),
    customerNote: text("customerNote"),
    subtotal: decimal("subtotal", { precision: 10, scale: 3 }).notNull(),
    total: decimal("total", { precision: 10, scale: 3 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    deliveredAt: timestamp("deliveredAt"),
    paidAt: timestamp("paidAt"),
  },
  table => ({
    activeOrdersIdx: index("orders_business_status_idx").on(table.businessId, table.status, table.createdAt),
    zoneIdx: index("orders_zone_idx").on(table.zoneId),
    clientOrderUnique: unique("orders_business_client_order_unique").on(table.businessId, table.clientOrderId),
  }),
);

export const orderItems = mysqlTable(
  "orderItems",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: varchar("orderId", { length: 40 }).notNull(),
    menuItemId: int("menuItemId").notNull(),
    nameEnSnapshot: varchar("nameEnSnapshot", { length: 140 }).notNull(),
    nameArSnapshot: varchar("nameArSnapshot", { length: 140 }).notNull(),
    unitPrice: decimal("unitPrice", { precision: 10, scale: 3 }).notNull(),
    quantity: int("quantity").notNull(),
    note: varchar("note", { length: 500 }),
    lineTotal: decimal("lineTotal", { precision: 10, scale: 3 }).notNull(),
  },
  table => ({ orderIdx: index("order_items_order_idx").on(table.orderId) }),
);

export const orderItemModifiers = mysqlTable(
  "orderItemModifiers",
  {
    id: int("id").autoincrement().primaryKey(),
    orderItemId: int("orderItemId").notNull(),
    modifierOptionId: int("modifierOptionId").notNull(),
    nameEnSnapshot: varchar("nameEnSnapshot", { length: 120 }).notNull(),
    nameArSnapshot: varchar("nameArSnapshot", { length: 120 }).notNull(),
    priceDelta: decimal("priceDelta", { precision: 10, scale: 3 }).notNull(),
  },
  table => ({ itemIdx: index("order_item_modifiers_item_idx").on(table.orderItemId) }),
);

export const cashShifts = mysqlTable(
  "cashShifts",
  {
    id: int("id").autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    openedByUserId: int("openedByUserId").notNull(),
    closedByUserId: int("closedByUserId"),
    status: mysqlEnum("status", ["open", "closed"]).notNull().default("open"),
    openingFloat: decimal("openingFloat", { precision: 10, scale: 3 }).notNull(),
    expectedCash: decimal("expectedCash", { precision: 10, scale: 3 }),
    actualCash: decimal("actualCash", { precision: 10, scale: 3 }),
    variance: decimal("variance", { precision: 10, scale: 3 }),
    openedAt: timestamp("openedAt").defaultNow().notNull(),
    closedAt: timestamp("closedAt"),
  },
  table => ({ businessIdx: index("cash_shifts_business_status_idx").on(table.businessId, table.status) }),
);

export const cashMovements = mysqlTable(
  "cashMovements",
  {
    id: int("id").autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    shiftId: int("shiftId").notNull(),
    orderId: varchar("orderId", { length: 40 }),
    movementType: mysqlEnum("movementType", ["cash_sale", "cash_in", "expense", "withdrawal", "cash_refund"])
      .notNull(),
    amount: decimal("amount", { precision: 10, scale: 3 }).notNull(),
    reason: varchar("reason", { length: 500 }),
    createdByUserId: int("createdByUserId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ shiftIdx: index("cash_movements_shift_idx").on(table.shiftId), orderIdx: index("cash_movements_order_idx").on(table.orderId) }),
);

export const cashPayments = mysqlTable(
  "cashPayments",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: varchar("orderId", { length: 40 }).notNull(),
    shiftId: int("shiftId").notNull(),
    receivedAmount: decimal("receivedAmount", { precision: 10, scale: 3 }).notNull(),
    changeDue: decimal("changeDue", { precision: 10, scale: 3 }).notNull().default("0.000"),
    receivedByUserId: int("receivedByUserId").notNull(),
    receivedAt: timestamp("receivedAt").defaultNow().notNull(),
  },
  table => ({ orderUnique: unique("cash_payments_order_unique").on(table.orderId), shiftIdx: index("cash_payments_shift_idx").on(table.shiftId) }),
);

export const auditEvents = mysqlTable(
  "auditEvents",
  {
    id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
    businessId: int("businessId").notNull(),
    actorUserId: int("actorUserId"),
    entityType: varchar("entityType", { length: 64 }).notNull(),
    entityId: varchar("entityId", { length: 80 }).notNull(),
    action: varchar("action", { length: 80 }).notNull(),
    reason: varchar("reason", { length: 500 }),
    payload: json("payload"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ businessIdx: index("audit_events_business_idx").on(table.businessId, table.createdAt), entityIdx: index("audit_events_entity_idx").on(table.entityType, table.entityId) }),
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Business = typeof businesses.$inferSelect;
export type MemberRole = "owner" | "manager" | "staff";
export type OrderStatus = "new" | "confirmed" | "preparing" | "ready" | "delivered" | "paid_cash" | "cancelled" | "refunded";
