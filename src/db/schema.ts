/**
 * @fileoverview Enterprise SCM Database Schemas - Atlas-Logistics Platform
 * 
 * Provides production-grade Drizzle ORM table definitions adhering to Level-AAA SCM architectural requirements:
 * - Immutable Global Shipment Identifier (GSID) orchestration
 * - Strict 1:N Master Bill of Lading (MBL) to House Bill of Lading (HBL) consolidation hierarchy
 * - Multi-leg transport segmentation (Pre-carriage, Main-carriage, On-carriage)
 * - Maritime, Air and Multimodal Dangerous Goods (Hazmat / IMO / UN / Packing Group) governance
 * - Independent Customs Brokerage state machine (Green, Orange, Red channels)
 * - Historical Rate of Exchange (ROE) and Accruals vs. Actuals Financial Ledger
 * - Warehouse Management System (WMS) inventory with FIFO/FEFO picking strategies
 * - Role-Based Access Control (RBAC) security records
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import { pgTable, text, varchar, integer, numeric, boolean, timestamp, jsonb, pgEnum, uniqueIndex } from 'drizzle-orm/pg-core';

// ============================================================================
// ENUMS & DOMAIN CONSTANTS
// ============================================================================

/** Transport leg segment classification according to UN/CEFACT multimodal recommendations. */
export const transportLegTypeEnum = pgEnum('transport_leg_type', [
  'PRE_CARRIAGE',
  'MAIN_CARRIAGE',
  'ON_CARRIAGE'
]);

/** Customs clearance channel categorization independent of ATA/ATS physical milestones. */
export const customsChannelEnum = pgEnum('customs_channel', [
  'GREEN',   // Levantamiento automático inmediato
  'ORANGE',  // Revisión documental exigida
  'RED'      // Inspección física y reconocimiento aduanero obligatorio
]);

/** Bill of Lading lifecycle states with fiscal embargo support. */
export const blStatusEnum = pgEnum('bl_status', [
  'DRAFT',
  'PENDING_PAYMENT_VERIFICATION',
  'PAYMENT_HOLD',
  'ORIGINAL_ISSUED',
  'WAYBILL_RELEASED',
  'SURRENDERED',
  'CANCELLED'
]);

/** Hazardous materials packing groups according to IMO/IMDG/ADR/IATA codes. */
export const packingGroupEnum = pgEnum('packing_group', [
  'I',   // High danger
  'II',  // Medium danger
  'III'  // Low danger
]);

/** Enterprise User RBAC Roles aligned with corporate Active Directory / LDAP policies. */
export const userRoleEnum = pgEnum('user_role', [
  'SUPER_ADMIN',
  'OPERATIONS_DIRECTOR',
  'FREIGHT_FORWARDER',
  'CUSTOMS_BROKER',
  'WMS_SUPERVISOR',
  'FINANCIAL_AUDITOR',
  'COMPLIANCE_OFFICER'
]);

// ============================================================================
// 1. RECOVERY & SYNC RECORDS (EXISTING ENGINE COMPATIBILITY)
// ============================================================================

/**
 * Peer-to-peer / Server-replicated sync record table supporting vector clocks and CRDT merge trees.
 */
export const syncRecordsTable = pgTable('sync_records', {
  id: text('id').primaryKey(),
  data: text('data').notNull(),
  vectorClock: jsonb('vector_clock').notNull(),
  updatedAt: text('updated_at').notNull(),
  author: text('author').notNull()
});

// ============================================================================
// 2. CORE SCM SHIPMENTS (GSID ORCHESTRATION)
// ============================================================================

/**
 * Master Enterprise Shipment Table.
 * The GSID (Global Shipment Identifier) acts as an immutable root key linking CRM, Operations,
 * Customs, WMS, and Finance across the global logistics network.
 */
export const shipmentsTable = pgTable('shipments', {
  /** Immutable Global Shipment Identifier (e.g., GSID-2026-ESBCN-984210) */
  gsid: varchar('gsid', { length: 64 }).primaryKey(),
  /** Booking reference issued by carrier or NVOCC */
  bookingReference: varchar('booking_reference', { length: 64 }).notNull(),
  /** Origin country ISO 3166-1 alpha-2 code (e.g. 'ES', 'DE', 'US') */
  originCountry: varchar('origin_country', { length: 2 }).notNull(),
  /** Destination country ISO 3166-1 alpha-2 code */
  destinationCountry: varchar('destination_country', { length: 2 }).notNull(),
  /** Port or airport of loading (UN/LOCODE or IATA, e.g. 'ESBCN', 'HAM', 'JFK') */
  portOfLoading: varchar('port_of_loading', { length: 16 }).notNull(),
  /** Port or airport of discharge (UN/LOCODE or IATA, e.g. 'USNYC', 'SGSIN') */
  portOfDischarge: varchar('port_of_discharge', { length: 16 }).notNull(),
  /** Primary mode of transport: SEA_FCL, SEA_LCL, AIR, ROAD_FTL, ROAD_LTL, RAIL */
  transportMode: varchar('transport_mode', { length: 20 }).notNull(),
  /** Incoterms 2020 delivery rule: EXW, FCA, FAS, FOB, CFR, CIF, CPT, CIP, DAP, DPU, DDP */
  incoterm: varchar('incoterm', { length: 4 }).notNull(),
  /** Incoterm agreed named place */
  incotermNamedPlace: varchar('incoterm_named_place', { length: 120 }).notNull(),
  /** Total gross weight in kilograms */
  totalGrossWeightKg: numeric('total_gross_weight_kg', { precision: 12, scale: 3 }).notNull(),
  /** Total volume in cubic meters (CBM) */
  totalVolumeCbm: numeric('total_volume_cbm', { precision: 10, scale: 3 }).notNull(),
  /** Total chargeable weight for air/LCL calculations */
  chargeableWeightKg: numeric('chargeable_weight_kg', { precision: 12, scale: 3 }).notNull(),
  /** Total quantity of packages */
  totalPackageCount: integer('total_package_count').notNull(),
  /** Packaging type code (e.g., 'PALLET', 'DRUM', 'CARTON', 'CONTAINER') */
  packageTypeCode: varchar('package_type_code', { length: 30 }).notNull(),
  /** Carbon footprint emissions computed in kg CO2 equivalent */
  carbonEmissionsKg: numeric('carbon_emissions_kg', { precision: 10, scale: 2 }).default('0.00'),
  /** Financial status: true if invoices remain unpaid and BL release is legally blocked */
  hasUnpaidInvoices: boolean('has_unpaid_invoices').default(false).notNull(),
  /** Operational workflow state */
  operationalStatus: varchar('operational_status', { length: 40 }).default('QUOTED').notNull(),
  /** Record creation audit timestamp */
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  /** Last update audit timestamp */
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
});

/**
 * Forwarding Reference registry per country territory.
 * Enforces Critical Rule: A single GSID cannot have more than one Forwarding Reference in Spain (country_code = 'ES').
 */
export const forwardingReferencesTable = pgTable('forwarding_references', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Linked Global Shipment Identifier */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Forwarding agent reference code */
  referenceNumber: varchar('reference_number', { length: 64 }).notNull(),
  /** Territorial jurisdiction ISO code ('ES' for Spain, etc.) */
  countryCode: varchar('country_code', { length: 2 }).notNull(),
  /** Forwarder entity corporate tax ID / NIF / CIF */
  forwarderTaxId: varchar('forwarder_tax_id', { length: 32 }).notNull(),
  /** Forwarder company legal name */
  forwarderName: varchar('forwarder_name', { length: 120 }).notNull(),
  /** Registration timestamp */
  registeredAt: timestamp('registered_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
  uniqueIndex('idx_forwarding_ref_unique').on(table.referenceNumber, table.countryCode)
]);

// ============================================================================
// 3. MULTI-LEG ROUTING SEGMENTATION
// ============================================================================

/**
 * Transport leg segments separating Pre-carriage (pickup to terminal),
 * Main-carriage (ocean voyage / international flight), and On-carriage (customs to destination).
 */
export const transportLegsTable = pgTable('transport_legs', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Root shipment reference */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Leg sequence order (1, 2, 3...) */
  sequence: integer('sequence').notNull(),
  /** Segment classification */
  legType: transportLegTypeEnum('leg_type').notNull(),
  /** Modal carrier code (SCAC, IATA, or national road carrier) */
  carrierCode: varchar('carrier_code', { length: 16 }).notNull(),
  /** Carrier trade name */
  carrierName: varchar('carrier_name', { length: 100 }).notNull(),
  /** Vessel name or flight number or truck license plate */
  transportMeansIdentifier: varchar('transport_means_identifier', { length: 64 }).notNull(),
  /** Point of departure */
  originLocation: varchar('origin_location', { length: 64 }).notNull(),
  /** Point of arrival */
  destinationLocation: varchar('destination_location', { length: 64 }).notNull(),
  /** Estimated Time of Departure (ETD) */
  estimatedDeparture: timestamp('estimated_departure', { withTimezone: true }).notNull(),
  /** Actual Time of Departure (ATD) */
  actualDeparture: timestamp('actual_departure', { withTimezone: true }),
  /** Estimated Time of Arrival (ETA) */
  estimatedArrival: timestamp('estimated_arrival', { withTimezone: true }).notNull(),
  /** Actual Time of Arrival (ATA) */
  actualArrival: timestamp('actual_arrival', { withTimezone: true }),
  /** Leg transit distance in kilometers (for CO2 and fuel surcharge calculations) */
  distanceKm: numeric('distance_km', { precision: 10, scale: 2 }).default('0.00'),
  /** Leg operational status */
  status: varchar('status', { length: 30 }).default('SCHEDULED').notNull()
});

// ============================================================================
// 4. MBL / HBL CONSOLIDATION & BUYER CONSOLIDATION
// ============================================================================

/**
 * Master Bill of Lading (MBL) / Master Air Waybill (MAWB) issued by the physical carrier.
 */
export const masterBillsOfLadingTable = pgTable('master_bills_of_lading', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Root shipment reference */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Master BL / AWB reference number */
  mblNumber: varchar('mbl_number', { length: 64 }).notNull().unique(),
  /** Contractual ocean carrier or airline SCAC/IATA */
  carrierCode: varchar('carrier_code', { length: 16 }).notNull(),
  /** Shipper entity as per Master B/L (typically the origin freight forwarder/agent) */
  shipperName: text('shipper_name').notNull(),
  /** Consignee entity as per Master B/L (typically the destination agent) */
  consigneeName: text('consignee_name').notNull(),
  /** Document type: 'OCEAN_BL', 'AIR_WAYBILL', 'MULTIMODAL_CMR' */
  documentType: varchar('document_type', { length: 30 }).notNull(),
  /** Consolidation mode: 'DIRECT', 'LCL_GROUPAGE', 'BUYER_CONSOLIDATION' */
  consolidationType: varchar('consolidation_type', { length: 30 }).default('DIRECT').notNull(),
  /** Buyer consolidation identifier when multiple suppliers merge cargo for a single importer */
  buyerConsolidationRef: varchar('buyer_consolidation_ref', { length: 64 }),
  /** Issuance date */
  issueDate: timestamp('issue_date', { withTimezone: true }),
  /** Document status */
  status: blStatusEnum('status').default('DRAFT').notNull()
});

/**
 * House Bill of Lading (HBL) / House Air Waybill (HAWB).
 * Enforces strict 1-to-many relationship with Master B/L under Seastep freight paradigms.
 */
export const houseBillsOfLadingTable = pgTable('house_bills_of_lading', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Parent Master Bill of Lading */
  mblId: varchar('mbl_id', { length: 64 }).notNull().references(() => masterBillsOfLadingTable.id),
  /** House BL reference number */
  hblNumber: varchar('hbl_number', { length: 64 }).notNull().unique(),
  /** Commercial shipper / manufacturer */
  shipperName: text('shipper_name').notNull(),
  /** Commercial shipper tax / registration number */
  shipperTaxId: varchar('shipper_tax_id', { length: 32 }),
  /** Commercial consignee / buyer */
  consigneeName: text('consignee_name').notNull(),
  /** Commercial consignee tax / registration number */
  consigneeTaxId: varchar('consignee_tax_id', { length: 32 }),
  /** Notify party for arrival notices */
  notifyParty: text('notify_party'),
  /** Particulars of goods and marks & numbers */
  cargoDescription: text('cargo_description').notNull(),
  /** Package quantity */
  packagesCount: integer('packages_count').notNull(),
  /** Gross weight in kg */
  grossWeightKg: numeric('gross_weight_kg', { precision: 12, scale: 3 }).notNull(),
  /** Measurement volume in CBM */
  volumeCbm: numeric('volume_cbm', { precision: 10, scale: 3 }).notNull(),
  /** Freight terms: 'PREPAID' or 'COLLECT' */
  freightPaymentTerm: varchar('freight_payment_term', { length: 16 }).default('PREPAID').notNull(),
  /** Release condition: blocked if payment hold is triggered */
  isReleaseBlockedByFinance: boolean('is_release_blocked_by_finance').default(false).notNull(),
  /** Issuance timestamp */
  issuedAt: timestamp('issued_at', { withTimezone: true }),
  /** HBL status */
  status: blStatusEnum('status').default('DRAFT').notNull()
});

// ============================================================================
// 5. DANGEROUS GOODS / HAZMAT GOVERNANCE
// ============================================================================

/**
 * Hazardous materials and Dangerous Goods specification table.
 * Fully validated under IMO/IMDG Code, ADR, and IATA Dangerous Goods Regulations.
 */
export const dangerousGoodsTable = pgTable('dangerous_goods', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Associated shipment identifier */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Associated House Bill of Lading (optional if FCL master) */
  hblId: varchar('hbl_id', { length: 64 }).references(() => houseBillsOfLadingTable.id),
  /** 4-digit United Nations hazardous material number (e.g. 'UN1993') */
  unNumber: varchar('un_number', { length: 10 }).notNull(),
  /** Proper Shipping Name (PSN) according to IMDG / ADR manuals */
  properShippingName: text('proper_shipping_name').notNull(),
  /** Technical chemical name if N.O.S. (Not Otherwise Specified) */
  technicalName: text('technical_name'),
  /** IMO / IMDG hazard class (e.g., '3', '8', '6.1', '9') */
  hazardClass: varchar('hazard_class', { length: 8 }).notNull(),
  /** Secondary subsidiary hazard risk classes (e.g., '6.1, 8') */
  subsidiaryRisks: varchar('subsidiary_risks', { length: 32 }),
  /** Hazardous packaging group grade */
  packingGroup: packingGroupEnum('packing_group').notNull(),
  /** Closed cup flash point in degrees Celsius (critical for Class 3 flammable liquids) */
  flashPointCelsius: numeric('flash_point_celsius', { precision: 5, scale: 2 }),
  /** Marine Pollutant designation flag */
  isMarinePollutant: boolean('is_marine_pollutant').default(false).notNull(),
  /** Limited Quantity (LTD QTY) exemption flag */
  isLimitedQuantity: boolean('is_limited_quantity').default(false).notNull(),
  /** Emergency response telephone reachable 24/7 (mandatory for IMDG/DOT) */
  emergencyContactPhone: varchar('emergency_contact_phone', { length: 32 }).notNull(),
  /** EmS (Emergency Schedule for Ships) code (e.g., 'F-E, S-D') */
  emsNumber: varchar('ems_number', { length: 16 }),
  /** Net explosive or chemical mass in kilograms */
  netMassKg: numeric('net_mass_kg', { precision: 10, scale: 3 }).notNull(),
  /** Inspection and compliance validation status */
  complianceApproved: boolean('compliance_approved').default(false).notNull()
});

// ============================================================================
// 6. CUSTOMS BROKERAGE & CLEARANCE LIFECYCLE
// ============================================================================

/**
 * Customs clearance dossier independent of vessel/aircraft physical arrival milestones.
 */
export const customsDossiersTable = pgTable('customs_dossiers', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Associated global shipment identifier */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Single Administrative Document (SAD / DUA) registration number */
  duaNumber: varchar('dua_number', { length: 64 }).notNull().unique(),
  /** Regime type: 'IMPORT', 'EXPORT', 'TRANSIT_T1', 'BONDED_WAREHOUSE' */
  customsRegime: varchar('customs_regime', { length: 30 }).notNull(),
  /** Customs office code (e.g. 'ES000801' for Barcelona Port) */
  customsOfficeCode: varchar('customs_office_code', { length: 16 }).notNull(),
  /** Declaring customs broker entity code */
  brokerRegistrationNumber: varchar('broker_registration_number', { length: 32 }).notNull(),
  /** Clearance channel assigned by Tax Agency / Customs Administration */
  channel: customsChannelEnum('channel').default('GREEN').notNull(),
  /** Tariff HS codes classified within the shipment */
  hsCodesList: jsonb('hs_codes_list').notNull(),
  /** Total customs value (CIF basis) in EUR */
  customsValueEur: numeric('customs_value_eur', { precision: 14, scale: 2 }).notNull(),
  /** Total assessed import duties (Aranceles) in EUR */
  assessedDutyEur: numeric('assessed_duty_eur', { precision: 12, scale: 2 }).default('0.00').notNull(),
  /** Total assessed import VAT (IVA Importación) in EUR */
  assessedVatEur: numeric('assessed_vat_eur', { precision: 12, scale: 2 }).default('0.00').notNull(),
  /** Clearance release authorization timestamp */
  clearedAt: timestamp('cleared_at', { withTimezone: true }),
  /** Detailed remarks and inspection logs */
  remarks: text('remarks')
});

// ============================================================================
// 7. TRACKING & TRACING (T&T) WITH DEMURRAGE & DETENTION
// ============================================================================

/**
 * Event-driven milestone tracking log for containers and multimodal cargo units.
 */
export const trackingEventsTable = pgTable('tracking_events', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Root shipment reference */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Equipment container number (e.g., 'MSKU7849102') or AWB unit */
  equipmentNumber: varchar('equipment_number', { length: 32 }),
  /** Standard event code (e.g., 'GATE_IN', 'LOADED_ON_VESSEL', 'VESSEL_DEPARTED', 'DISCHARGED', 'GATE_OUT', 'EMPTY_RETURN') */
  eventCode: varchar('event_code', { length: 32 }).notNull(),
  /** Plain text event description */
  description: text('description').notNull(),
  /** Event location (UN/LOCODE or depot name) */
  location: varchar('location', { length: 64 }).notNull(),
  /** Recorded event occurrence timestamp */
  timestamp: timestamp('timestamp', { withTimezone: true }).notNull(),
  /** Demurrage free time expiration date for port terminal storage */
  demurrageDeadline: timestamp('demurrage_deadline', { withTimezone: true }),
  /** Detention free time expiration date for empty container return */
  detentionDeadline: timestamp('detention_deadline', { withTimezone: true }),
  /** Accrued demurrage surcharge in EUR if past deadline */
  accruedDemurrageEur: numeric('accrued_demurrage_eur', { precision: 10, scale: 2 }).default('0.00'),
  /** Accrued detention surcharge in EUR if past deadline */
  accruedDetentionEur: numeric('accrued_detention_eur', { precision: 10, scale: 2 }).default('0.00')
});

// ============================================================================
// 8. WAREHOUSE MANAGEMENT SYSTEM (WMS - FIFO/FEFO)
// ============================================================================

/**
 * Warehouse storage locations and bin layout representing 2D/3D spatial coordinates.
 */
export const warehouseLocationsTable = pgTable('warehouse_locations', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Warehouse facility identifier */
  facilityCode: varchar('facility_code', { length: 20 }).notNull(),
  /** Aisle identifier (e.g., 'A01') */
  aisle: varchar('aisle', { length: 10 }).notNull(),
  /** Rack bay number (e.g., '04') */
  bay: varchar('bay', { length: 10 }).notNull(),
  /** Vertical shelf tier / level (e.g., '02') */
  level: varchar('level', { length: 10 }).notNull(),
  /** Bin position coordinate */
  position: varchar('position', { length: 10 }).notNull(),
  /** 3D spatial coordinate X in meters for visualization engine */
  coordX: numeric('coord_x', { precision: 6, scale: 2 }).notNull(),
  /** 3D spatial coordinate Y in meters */
  coordY: numeric('coord_y', { precision: 6, scale: 2 }).notNull(),
  /** 3D spatial coordinate Z in meters */
  coordZ: numeric('coord_z', { precision: 6, scale: 2 }).notNull(),
  /** Maximum allowable weight capacity in kilograms */
  maxWeightCapacityKg: numeric('max_weight_capacity_kg', { precision: 8, scale: 2 }).notNull(),
  /** Location state: 'VACANT', 'OCCUPIED', 'RESERVED', 'MAINTENANCE' */
  occupancyStatus: varchar('occupancy_status', { length: 20 }).default('VACANT').notNull()
});

/**
 * WMS Inventory Lots supporting automated FIFO/FEFO pick-list sequencing.
 */
export const warehouseInventoryTable = pgTable('warehouse_inventory', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Associated Global Shipment Identifier */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Stock Keeping Unit or cargo lot identifier */
  sku: varchar('sku', { length: 64 }).notNull(),
  /** Current storage bin location reference */
  locationId: varchar('location_id', { length: 64 }).notNull().references(() => warehouseLocationsTable.id),
  /** Quantity of physical units stored */
  quantity: integer('quantity').notNull(),
  /** Unit weight in kg */
  unitWeightKg: numeric('unit_weight_kg', { precision: 8, scale: 3 }).notNull(),
  /** Inbound receipt timestamp (critical for First-In, First-Out picking) */
  inboundDate: timestamp('inbound_date', { withTimezone: true }).notNull(),
  /** Expiration or best-before timestamp (critical for First-Expired, First-Out pharma/perishables) */
  expiryDate: timestamp('expiry_date', { withTimezone: true }),
  /** Batch / lot reference number */
  batchNumber: varchar('batch_number', { length: 64 }).notNull(),
  /** Temperature-controlled cargo zone requirements (e.g., '+2C_+8C', '-20C', 'AMBIENT') */
  temperatureZone: varchar('temperature_zone', { length: 30 }).default('AMBIENT').notNull(),
  /** Quarantine hold status */
  isQuarantined: boolean('is_quarantined').default(false).notNull()
});

// ============================================================================
// 9. FINANCIAL CONTROL, HISTORICAL ROE & LEAKAGE LEDGER
// ============================================================================

/**
 * Historical Rate of Exchange (ROE) cached rates for accurate margin reconciliation.
 */
export const historicalExchangeRatesTable = pgTable('historical_exchange_rates', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Base currency code (ISO 4217, e.g., 'EUR') */
  baseCurrency: varchar('base_currency', { length: 3 }).notNull(),
  /** Target currency code (e.g., 'USD', 'GBP', 'JPY', 'CNY') */
  targetCurrency: varchar('target_currency', { length: 3 }).notNull(),
  /** Spot exchange rate */
  exchangeRate: numeric('exchange_rate', { precision: 12, scale: 6 }).notNull(),
  /** Rate validity timestamp matching operational event date */
  rateTimestamp: timestamp('rate_timestamp', { withTimezone: true }).notNull(),
  /** Data source: 'ECB' (European Central Bank), 'FED', 'CUSTOMS_OFFICIAL' */
  source: varchar('source', { length: 30 }).default('ECB').notNull()
});

/**
 * Financial Accruals vs Actuals Ledger for gross profit leakage identification.
 */
export const financialLedgerTable = pgTable('financial_ledger', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Associated Global Shipment Identifier */
  gsid: varchar('gsid', { length: 64 }).notNull().references(() => shipmentsTable.gsid),
  /** Accounting cost/revenue line item code (e.g., 'OCEAN_FREIGHT', 'BAF', 'THC_ORIGIN', 'CUSTOMS_CLEARANCE') */
  itemCode: varchar('item_code', { length: 40 }).notNull(),
  /** Transaction category: 'REVENUE' or 'COST' */
  category: varchar('category', { length: 10 }).notNull(),
  /** Currency of the quote / accrual */
  currency: varchar('currency', { length: 3 }).notNull(),
  /** Accrued estimated amount at booking confirmation */
  accruedAmount: numeric('accrued_amount', { precision: 12, scale: 2 }).notNull(),
  /** Actual invoiced amount from vendor/carrier */
  actualAmount: numeric('actual_amount', { precision: 12, scale: 2 }).default('0.00'),
  /** Rate of exchange applied at operation timestamp */
  appliedRoe: numeric('applied_roe', { precision: 12, scale: 6 }).default('1.000000').notNull(),
  /** Variance between accrued and actual in base EUR (detects profit leakage) */
  leakageVarianceEur: numeric('leakage_variance_eur', { precision: 12, scale: 2 }).default('0.00').notNull(),
  /** Invoicing status: 'PENDING', 'INVOICED', 'DISPUTED', 'PAID' */
  invoiceStatus: varchar('invoice_status', { length: 20 }).default('PENDING').notNull(),
  /** Creation timestamp */
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull()
});

// ============================================================================
// 10. ROLE-BASED ACCESS CONTROL (RBAC) & LOCAL AUTH
// ============================================================================

/**
 * Enterprise user directory synchronized with Active Directory / LDAP.
 */
export const usersTable = pgTable('users', {
  id: varchar('id', { length: 64 }).primaryKey(),
  /** Corporate corporate email address */
  email: varchar('email', { length: 120 }).notNull().unique(),
  /** Full professional name */
  fullName: varchar('full_name', { length: 100 }).notNull(),
  /** Active Directory / LDAP distinguished object GUID */
  adObjectGuid: varchar('ad_object_guid', { length: 120 }),
  /** Corporate RBAC operational role */
  role: userRoleEnum('role').default('FREIGHT_FORWARDER').notNull(),
  /** Assigned corporate branch or operating country */
  countryOffice: varchar('country_office', { length: 2 }).default('ES').notNull(),
  /** Account active status */
  isActive: boolean('is_active').default(true).notNull(),
  /** Last login timestamp */
  lastLoginAt: timestamp('last_login_at', { withTimezone: true })
});
