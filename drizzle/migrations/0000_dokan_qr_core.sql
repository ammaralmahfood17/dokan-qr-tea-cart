CREATE TABLE IF NOT EXISTS businesses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(96) NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'BHD',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Bahrain',
  defaultLocale ENUM('en','ar') NOT NULL DEFAULT 'en',
  isAcceptingOrders BOOLEAN NOT NULL DEFAULT TRUE,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY businesses_slug_unique (slug)
);

CREATE TABLE IF NOT EXISTS businessMembers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  userId INT NOT NULL,
  memberRole ENUM('owner','manager','staff') NOT NULL,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY business_members_unique (businessId, userId),
  KEY business_members_user_idx (userId)
);

CREATE TABLE IF NOT EXISTS serviceZones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  kind ENUM('table','vehicle') NOT NULL,
  label VARCHAR(80) NOT NULL,
  qrToken VARCHAR(96) NOT NULL,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  sortOrder INT NOT NULL DEFAULT 0,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY service_zones_qr_token_unique (qrToken),
  KEY service_zones_business_idx (businessId, kind)
);

CREATE TABLE IF NOT EXISTS menuCategories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  nameEn VARCHAR(100) NOT NULL,
  nameAr VARCHAR(100) NOT NULL,
  sortOrder INT NOT NULL DEFAULT 0,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY menu_categories_business_idx (businessId)
);

CREATE TABLE IF NOT EXISTS menuItems (
  id INT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  categoryId INT NOT NULL,
  nameEn VARCHAR(140) NOT NULL,
  nameAr VARCHAR(140) NOT NULL,
  descriptionEn TEXT,
  descriptionAr TEXT,
  price DECIMAL(10,3) NOT NULL,
  imageKey VARCHAR(360),
  imageUrl VARCHAR(500),
  isAvailable BOOLEAN NOT NULL DEFAULT TRUE,
  sortOrder INT NOT NULL DEFAULT 0,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY menu_items_business_idx (businessId, categoryId),
  KEY menu_items_category_idx (categoryId)
);

CREATE TABLE IF NOT EXISTS modifierGroups (
  id INT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  nameEn VARCHAR(120) NOT NULL,
  nameAr VARCHAR(120) NOT NULL,
  minSelections INT NOT NULL DEFAULT 0,
  maxSelections INT NOT NULL DEFAULT 1,
  isRequired BOOLEAN NOT NULL DEFAULT FALSE,
  sortOrder INT NOT NULL DEFAULT 0,
  KEY modifier_groups_business_idx (businessId)
);

CREATE TABLE IF NOT EXISTS modifierOptions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  groupId INT NOT NULL,
  nameEn VARCHAR(120) NOT NULL,
  nameAr VARCHAR(120) NOT NULL,
  priceDelta DECIMAL(10,3) NOT NULL DEFAULT 0.000,
  isAvailable BOOLEAN NOT NULL DEFAULT TRUE,
  sortOrder INT NOT NULL DEFAULT 0,
  KEY modifier_options_group_idx (groupId)
);

CREATE TABLE IF NOT EXISTS menuItemModifierGroups (
  menuItemId INT NOT NULL,
  modifierGroupId INT NOT NULL,
  KEY menu_item_modifier_item_idx (menuItemId),
  KEY menu_item_modifier_group_idx (modifierGroupId)
);

CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(40) PRIMARY KEY,
  businessId INT NOT NULL,
  zoneId INT,
  orderChannel ENUM('qr','manual') NOT NULL,
  fulfillmentType ENUM('dine_in','vehicle','walk_in') NOT NULL,
  vehicleIdentifier VARCHAR(80),
  locale ENUM('en','ar') NOT NULL DEFAULT 'en',
  status ENUM('new','confirmed','preparing','ready','delivered','paid_cash','cancelled','refunded') NOT NULL DEFAULT 'new',
  paymentStatus ENUM('unpaid','paid_cash','refunded','voided') NOT NULL DEFAULT 'unpaid',
  customerNote TEXT,
  subtotal DECIMAL(10,3) NOT NULL,
  total DECIMAL(10,3) NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deliveredAt TIMESTAMP NULL,
  paidAt TIMESTAMP NULL,
  KEY orders_business_status_idx (businessId, status, createdAt),
  KEY orders_zone_idx (zoneId)
);

CREATE TABLE IF NOT EXISTS orderItems (
  id INT AUTO_INCREMENT PRIMARY KEY,
  orderId VARCHAR(40) NOT NULL,
  menuItemId INT NOT NULL,
  nameEnSnapshot VARCHAR(140) NOT NULL,
  nameArSnapshot VARCHAR(140) NOT NULL,
  unitPrice DECIMAL(10,3) NOT NULL,
  quantity INT NOT NULL,
  note VARCHAR(500),
  lineTotal DECIMAL(10,3) NOT NULL,
  KEY order_items_order_idx (orderId)
);

CREATE TABLE IF NOT EXISTS orderItemModifiers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  orderItemId INT NOT NULL,
  modifierOptionId INT NOT NULL,
  nameEnSnapshot VARCHAR(120) NOT NULL,
  nameArSnapshot VARCHAR(120) NOT NULL,
  priceDelta DECIMAL(10,3) NOT NULL,
  KEY order_item_modifiers_item_idx (orderItemId)
);

CREATE TABLE IF NOT EXISTS cashShifts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  openedByUserId INT NOT NULL,
  closedByUserId INT,
  status ENUM('open','closed') NOT NULL DEFAULT 'open',
  openingFloat DECIMAL(10,3) NOT NULL,
  expectedCash DECIMAL(10,3),
  actualCash DECIMAL(10,3),
  variance DECIMAL(10,3),
  openedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closedAt TIMESTAMP NULL,
  KEY cash_shifts_business_status_idx (businessId, status)
);

CREATE TABLE IF NOT EXISTS cashMovements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  shiftId INT NOT NULL,
  orderId VARCHAR(40),
  movementType ENUM('cash_sale','cash_in','expense','withdrawal','cash_refund') NOT NULL,
  amount DECIMAL(10,3) NOT NULL,
  reason VARCHAR(500),
  createdByUserId INT NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY cash_movements_shift_idx (shiftId),
  KEY cash_movements_order_idx (orderId)
);

CREATE TABLE IF NOT EXISTS cashPayments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  orderId VARCHAR(40) NOT NULL,
  shiftId INT NOT NULL,
  receivedAmount DECIMAL(10,3) NOT NULL,
  changeDue DECIMAL(10,3) NOT NULL DEFAULT 0.000,
  receivedByUserId INT NOT NULL,
  receivedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY cash_payments_order_unique (orderId),
  KEY cash_payments_shift_idx (shiftId)
);

CREATE TABLE IF NOT EXISTS auditEvents (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  businessId INT NOT NULL,
  actorUserId INT,
  entityType VARCHAR(64) NOT NULL,
  entityId VARCHAR(80) NOT NULL,
  action VARCHAR(80) NOT NULL,
  reason VARCHAR(500),
  payload JSON,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY audit_events_business_idx (businessId, createdAt),
  KEY audit_events_entity_idx (entityType, entityId)
);
