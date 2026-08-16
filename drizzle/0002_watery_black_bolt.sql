ALTER TABLE `orders` ADD `clientOrderId` varchar(64);--> statement-breakpoint
ALTER TABLE `orders` ADD CONSTRAINT `orders_business_client_order_unique` UNIQUE(`businessId`,`clientOrderId`);