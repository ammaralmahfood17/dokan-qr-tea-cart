CREATE TABLE `auditEvents` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`actorUserId` int,
	`entityType` varchar(64) NOT NULL,
	`entityId` varchar(80) NOT NULL,
	`action` varchar(80) NOT NULL,
	`reason` varchar(500),
	`payload` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `auditEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `businessMembers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`userId` int NOT NULL,
	`memberRole` enum('owner','manager','staff') NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `businessMembers_id` PRIMARY KEY(`id`),
	CONSTRAINT `business_members_unique` UNIQUE(`businessId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `businesses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(160) NOT NULL,
	`slug` varchar(96) NOT NULL,
	`currency` varchar(3) NOT NULL DEFAULT 'BHD',
	`timezone` varchar(64) NOT NULL DEFAULT 'Asia/Bahrain',
	`defaultLocale` enum('en','ar') NOT NULL DEFAULT 'en',
	`isAcceptingOrders` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `businesses_id` PRIMARY KEY(`id`),
	CONSTRAINT `businesses_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `cashMovements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`shiftId` int NOT NULL,
	`orderId` varchar(40),
	`movementType` enum('cash_sale','cash_in','expense','withdrawal','cash_refund') NOT NULL,
	`amount` decimal(10,3) NOT NULL,
	`reason` varchar(500),
	`createdByUserId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `cashMovements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cashPayments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` varchar(40) NOT NULL,
	`shiftId` int NOT NULL,
	`receivedAmount` decimal(10,3) NOT NULL,
	`changeDue` decimal(10,3) NOT NULL DEFAULT '0.000',
	`receivedByUserId` int NOT NULL,
	`receivedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `cashPayments_id` PRIMARY KEY(`id`),
	CONSTRAINT `cash_payments_order_unique` UNIQUE(`orderId`)
);
--> statement-breakpoint
CREATE TABLE `cashShifts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`openedByUserId` int NOT NULL,
	`closedByUserId` int,
	`status` enum('open','closed') NOT NULL DEFAULT 'open',
	`openingFloat` decimal(10,3) NOT NULL,
	`expectedCash` decimal(10,3),
	`actualCash` decimal(10,3),
	`variance` decimal(10,3),
	`openedAt` timestamp NOT NULL DEFAULT (now()),
	`closedAt` timestamp,
	CONSTRAINT `cashShifts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `menuCategories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`nameEn` varchar(100) NOT NULL,
	`nameAr` varchar(100) NOT NULL,
	`sortOrder` int NOT NULL DEFAULT 0,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `menuCategories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `menuItemModifierGroups` (
	`menuItemId` int NOT NULL,
	`modifierGroupId` int NOT NULL
);
--> statement-breakpoint
CREATE TABLE `menuItems` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`categoryId` int NOT NULL,
	`nameEn` varchar(140) NOT NULL,
	`nameAr` varchar(140) NOT NULL,
	`descriptionEn` text,
	`descriptionAr` text,
	`price` decimal(10,3) NOT NULL,
	`imageKey` varchar(360),
	`imageUrl` varchar(500),
	`isAvailable` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `menuItems_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `modifierGroups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`nameEn` varchar(120) NOT NULL,
	`nameAr` varchar(120) NOT NULL,
	`minSelections` int NOT NULL DEFAULT 0,
	`maxSelections` int NOT NULL DEFAULT 1,
	`isRequired` boolean NOT NULL DEFAULT false,
	`sortOrder` int NOT NULL DEFAULT 0,
	CONSTRAINT `modifierGroups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `modifierOptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`groupId` int NOT NULL,
	`nameEn` varchar(120) NOT NULL,
	`nameAr` varchar(120) NOT NULL,
	`priceDelta` decimal(10,3) NOT NULL DEFAULT '0.000',
	`isAvailable` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	CONSTRAINT `modifierOptions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orderItemModifiers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderItemId` int NOT NULL,
	`modifierOptionId` int NOT NULL,
	`nameEnSnapshot` varchar(120) NOT NULL,
	`nameArSnapshot` varchar(120) NOT NULL,
	`priceDelta` decimal(10,3) NOT NULL,
	CONSTRAINT `orderItemModifiers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orderItems` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` varchar(40) NOT NULL,
	`menuItemId` int NOT NULL,
	`nameEnSnapshot` varchar(140) NOT NULL,
	`nameArSnapshot` varchar(140) NOT NULL,
	`unitPrice` decimal(10,3) NOT NULL,
	`quantity` int NOT NULL,
	`note` varchar(500),
	`lineTotal` decimal(10,3) NOT NULL,
	CONSTRAINT `orderItems_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `orders` (
	`id` varchar(40) NOT NULL,
	`businessId` int NOT NULL,
	`zoneId` int,
	`orderChannel` enum('qr','manual') NOT NULL,
	`fulfillmentType` enum('dine_in','vehicle','walk_in') NOT NULL,
	`vehicleIdentifier` varchar(80),
	`locale` enum('en','ar') NOT NULL DEFAULT 'en',
	`status` enum('new','confirmed','preparing','ready','delivered','paid_cash','cancelled','refunded') NOT NULL DEFAULT 'new',
	`paymentStatus` enum('unpaid','paid_cash','refunded','voided') NOT NULL DEFAULT 'unpaid',
	`customerNote` text,
	`subtotal` decimal(10,3) NOT NULL,
	`total` decimal(10,3) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`deliveredAt` timestamp,
	`paidAt` timestamp,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `serviceZones` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessId` int NOT NULL,
	`kind` enum('table','vehicle') NOT NULL,
	`label` varchar(80) NOT NULL,
	`qrToken` varchar(96) NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `serviceZones_id` PRIMARY KEY(`id`),
	CONSTRAINT `service_zones_qr_token_unique` UNIQUE(`qrToken`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`name` text,
	`email` varchar(320),
	`loginMethod` varchar(64),
	`role` enum('user','admin') NOT NULL DEFAULT 'user',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_openId_unique` UNIQUE(`openId`)
);
--> statement-breakpoint
CREATE INDEX `audit_events_business_idx` ON `auditEvents` (`businessId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `audit_events_entity_idx` ON `auditEvents` (`entityType`,`entityId`);--> statement-breakpoint
CREATE INDEX `business_members_user_idx` ON `businessMembers` (`userId`);--> statement-breakpoint
CREATE INDEX `cash_movements_shift_idx` ON `cashMovements` (`shiftId`);--> statement-breakpoint
CREATE INDEX `cash_movements_order_idx` ON `cashMovements` (`orderId`);--> statement-breakpoint
CREATE INDEX `cash_payments_shift_idx` ON `cashPayments` (`shiftId`);--> statement-breakpoint
CREATE INDEX `cash_shifts_business_status_idx` ON `cashShifts` (`businessId`,`status`);--> statement-breakpoint
CREATE INDEX `menu_categories_business_idx` ON `menuCategories` (`businessId`);--> statement-breakpoint
CREATE INDEX `menu_item_modifier_item_idx` ON `menuItemModifierGroups` (`menuItemId`);--> statement-breakpoint
CREATE INDEX `menu_item_modifier_group_idx` ON `menuItemModifierGroups` (`modifierGroupId`);--> statement-breakpoint
CREATE INDEX `menu_items_business_idx` ON `menuItems` (`businessId`,`categoryId`);--> statement-breakpoint
CREATE INDEX `menu_items_category_idx` ON `menuItems` (`categoryId`);--> statement-breakpoint
CREATE INDEX `modifier_groups_business_idx` ON `modifierGroups` (`businessId`);--> statement-breakpoint
CREATE INDEX `modifier_options_group_idx` ON `modifierOptions` (`groupId`);--> statement-breakpoint
CREATE INDEX `order_item_modifiers_item_idx` ON `orderItemModifiers` (`orderItemId`);--> statement-breakpoint
CREATE INDEX `order_items_order_idx` ON `orderItems` (`orderId`);--> statement-breakpoint
CREATE INDEX `orders_business_status_idx` ON `orders` (`businessId`,`status`,`createdAt`);--> statement-breakpoint
CREATE INDEX `orders_zone_idx` ON `orders` (`zoneId`);--> statement-breakpoint
CREATE INDEX `service_zones_business_idx` ON `serviceZones` (`businessId`,`kind`);