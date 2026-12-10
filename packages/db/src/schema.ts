/**
 * Drizzle schema — BUILD_SPEC §6. uuid PKs, created_at/updated_at everywhere, money in integer paise,
 * timestamps in UTC (timestamptz). Column names are snake_case via the `casing: 'snake_case'` option.
 * Enums are TS-level text enums (single source: @ht/shared/enums) so adding a value needs no DB migration.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import {
  AGE_GROUPS,
  BOOKING_STATUSES,
  BOOKING_TYPES,
  BUDGET_BANDS,
  DELIVERY_CHANNELS,
  DOCUMENT_KINDS,
  EDIT_KINDS,
  EDIT_MODES,
  EDIT_STATUSES,
  FEEDBACK_STAGES,
  FLIGHT_STATUSES,
  FOOD_PREFS,
  GUARDIAN_ACTION_STATUSES,
  GUARDIAN_KINDS,
  KB_SOURCES,
  KIT_SECTIONS,
  LANGUAGES,
  MEMBER_ROLES,
  MESSAGE_SENDERS,
  NUDGE_KINDS,
  OCCASIONS,
  PACES,
  PHASES,
  REFERRAL_STATUSES,
  ROLES,
  SENTIMENTS,
  SEVERITIES,
  SMS_DIRECTIONS,
  TICKET_CHANNELS,
  TICKET_STATUSES,
  TRIP_STATUSES,
  VISA_STATUSES,
} from '@ht/shared';

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v)),
});

const id = () => uuid().primaryKey().defaultRandom();
const ts = () => timestamp({ withTimezone: true, mode: 'date' });
const timestamps = {
  createdAt: ts().notNull().defaultNow(),
  updatedAt: ts()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};
const money = () => integer();

// ───────────────────────── people & auth ─────────────────────────
export const profiles = pgTable('profiles', {
  id: id(),
  fullName: text().notNull(),
  phone: text().unique(),
  email: text().unique(),
  passwordHash: text(),
  role: text({ enum: ROLES }).notNull().default('traveller'),
  preferredLanguage: text({ enum: LANGUAGES }).notNull().default('en'),
  foodPref: text({ enum: FOOD_PREFS }),
  pace: text({ enum: PACES }),
  emergencyContactName: text(),
  emergencyContactPhone: text(),
  expoPushToken: text(),
  referralCode: text().unique(),
  travelCreditPaise: money().notNull().default(0),
  lastSeenAt: ts(),
  lastLat: doublePrecision(),
  lastLng: doublePrecision(),
  locationConsent: boolean().notNull().default(false),
  onboardedAt: ts(),
  ...timestamps,
});

export const otpCodes = pgTable(
  'otp_codes',
  {
    id: id(),
    phone: text().notNull(),
    codeHash: text().notNull(),
    expiresAt: ts().notNull(),
    attempts: integer().notNull().default(0),
    consumedAt: ts(),
    ...timestamps,
  },
  (t) => [index().on(t.phone, t.createdAt)],
);

// ───────────────────────── trips ─────────────────────────
export const trips = pgTable('trips', {
  id: id(),
  code: text().notNull().unique(),
  title: text().notNull(),
  destinationCountry: text().notNull(),
  destinationCities: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  startDate: date({ mode: 'string' }).notNull(),
  endDate: date({ mode: 'string' }).notNull(),
  leadTravellerId: uuid().references(() => profiles.id),
  tripExpertName: text(),
  tripExpertPhone: text(),
  tripExpertPhotoUrl: text(),
  totalPricePaise: money().notNull().default(0),
  timezone: text().notNull(),
  status: text({ enum: TRIP_STATUSES }).notNull().default('booked'),
  visaStatus: text({ enum: VISA_STATUSES }).notNull().default('not_started'),
  visaType: text(),
  visaUpdatedAt: ts(),
  offlinePackVersion: integer().notNull().default(1),
  occasion: text({ enum: OCCASIONS }),
  hasKids: boolean().notNull().default(false),
  hasElders: boolean().notNull().default(false),
  budgetBand: text({ enum: BUDGET_BANDS }).notNull().default('mid'),
  ...timestamps,
});

export const tripMembers = pgTable(
  'trip_members',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    profileId: uuid().references(() => profiles.id),
    name: text().notNull(),
    phone: text(),
    relation: text(),
    ageGroup: text({ enum: AGE_GROUPS }).notNull().default('adult'),
    age: integer(),
    foodPref: text({ enum: FOOD_PREFS }),
    role: text({ enum: MEMBER_ROLES }).notNull().default('co_traveller'),
    joinedAt: ts(),
    ...timestamps,
  },
  (t) => [index().on(t.tripId), index().on(t.profileId)],
);

export const fileBlobs = pgTable('file_blobs', {
  id: id(),
  contentType: text().notNull(),
  filename: text(),
  bytes: bytea().notNull(),
  size: integer().notNull(),
  ...timestamps,
});

export const supplierItems = pgTable(
  'supplier_items',
  {
    id: id(),
    name: text().notNull(),
    type: text({ enum: BOOKING_TYPES }).notNull(),
    destinationCity: text().notNull(),
    priceBand: text({ enum: BUDGET_BANDS }).notNull().default('mid'),
    expertInspectionScore: doublePrecision(),
    expertNote: text(),
    reviewCount: integer().notNull().default(0),
    ratingSum: integer().notNull().default(0),
    /** Verified reviews imported from before the app (counted as recent; recompute adds app feedback). */
    importedReviewCount: integer().notNull().default(0),
    importedRatingSum: integer().notNull().default(0),
    importedTags: jsonb().$type<{ tag: string; count: number; positive: boolean }[]>().notNull().default([]),
    qualityFlag: text(),
    weightedN: doublePrecision().notNull().default(0),
    weightedSum: doublePrecision().notNull().default(0),
    bayesScore: doublePrecision(),
    topTags: jsonb().$type<{ tag: string; count: number; positive: boolean }[]>().notNull().default([]),
    isNew: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [index().on(t.type, t.destinationCity, t.priceBand)],
);

export const bookings = pgTable(
  'bookings',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    type: text({ enum: BOOKING_TYPES }).notNull(),
    title: text().notNull(),
    supplierName: text(),
    supplierPhone: text(),
    status: text({ enum: BOOKING_STATUSES }).notNull().default('confirmed'),
    startAt: ts().notNull(),
    endAt: ts(),
    dayIndex: integer().notNull(),
    locationName: text(),
    addressEn: text(),
    addressLocal: text(),
    lat: doublePrecision(),
    lng: doublePrecision(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    voucherFileId: uuid().references(() => fileBlobs.id),
    pricePaise: money().notNull().default(0),
    inclusions: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    cancellationTerms: text(),
    freeCancelUntil: ts(),
    supplierItemId: uuid().references(() => supplierItems.id),
    mockFail: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [index().on(t.tripId, t.startAt)],
);

export const documents = pgTable(
  'documents',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    memberId: uuid().references(() => tripMembers.id, { onDelete: 'cascade' }),
    kind: text({ enum: DOCUMENT_KINDS }).notNull(),
    title: text().notNull(),
    fileId: uuid().references(() => fileBlobs.id),
    expiresOn: date({ mode: 'string' }),
    ...timestamps,
  },
  (t) => [index().on(t.tripId)],
);

// ───────────────────────── support ─────────────────────────
export const tickets = pgTable(
  'tickets',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    openedBy: uuid().references(() => profiles.id),
    severity: text({ enum: SEVERITIES }).notNull(),
    topic: text().notNull(),
    status: text({ enum: TICKET_STATUSES }).notNull().default('open'),
    channel: text({ enum: TICKET_CHANNELS }).notNull().default('app'),
    bookingId: uuid().references(() => bookings.id),
    aiSummary: text(),
    assignedTo: uuid().references(() => profiles.id),
    firstHumanReplyAt: ts(),
    resolvedAt: ts(),
    slaDueAt: ts(),
    slaBreached: boolean().notNull().default(false),
    lastKnownLat: doublePrecision(),
    lastKnownLng: doublePrecision(),
    sourceFeedbackId: uuid(),
    ...timestamps,
  },
  (t) => [index().on(t.status, t.severity), index().on(t.tripId)],
);

export const messages = pgTable(
  'messages',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    ticketId: uuid().references(() => tickets.id, { onDelete: 'set null' }),
    sender: text({ enum: MESSAGE_SENDERS }).notNull(),
    senderProfileId: uuid().references(() => profiles.id),
    body: text().notNull().default(''),
    uiCards: jsonb().$type<unknown[]>(),
    toolCalls: jsonb().$type<unknown[]>(),
    deliveredVia: text({ enum: DELIVERY_CHANNELS }).notNull().default('app'),
    clientMessageId: text().unique(),
    ...timestamps,
  },
  (t) => [index().on(t.tripId, t.createdAt), index().on(t.ticketId)],
);

export const edits = pgTable(
  'edits',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    bookingId: uuid().references(() => bookings.id),
    requestedBy: uuid().references(() => profiles.id),
    kind: text({ enum: EDIT_KINDS }).notNull(),
    mode: text({ enum: EDIT_MODES }).notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    oldPricePaise: money(),
    newPricePaise: money(),
    diffPaise: money(),
    status: text({ enum: EDIT_STATUSES }).notNull().default('draft'),
    quoteExpiresAt: ts(),
    paymentRef: text(),
    reason: text(),
    ticketId: uuid().references(() => tickets.id),
    ...timestamps,
  },
  (t) => [index().on(t.tripId), index().on(t.status)],
);

export const guardianEvents = pgTable(
  'guardian_events',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    bookingId: uuid().references(() => bookings.id),
    kind: text({ enum: GUARDIAN_KINDS }).notNull(),
    detectedAt: ts().notNull().defaultNow(),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    actionTaken: text(),
    actionStatus: text({ enum: GUARDIAN_ACTION_STATUSES }).notNull().default('none'),
    travellerMessage: text(),
    ticketId: uuid().references(() => tickets.id),
    seenAt: ts(),
    ...timestamps,
  },
  (t) => [index().on(t.tripId, t.detectedAt)],
);

export const feedback = pgTable(
  'feedback',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    bookingId: uuid().references(() => bookings.id),
    supplierItemId: uuid().references(() => supplierItems.id),
    memberId: uuid().references(() => tripMembers.id),
    profileId: uuid().references(() => profiles.id),
    stage: text({ enum: FEEDBACK_STAGES }).notNull(),
    rating: integer().notNull(),
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    comment: text(),
    sentiment: text({ enum: SENTIMENTS }),
    aiTags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    aiSummary: text(),
    /** SEV3 ticket opened when the traveller asked us to fix something (rating ≤ 2 / "Not really"). */
    ticketId: uuid().references(() => tickets.id),
    clientMessageId: text().unique(),
    ...timestamps,
  },
  (t) => [index().on(t.tripId), index().on(t.supplierItemId)],
);

// ───────────────────────── growth ─────────────────────────
export const referrals = pgTable(
  'referrals',
  {
    id: id(),
    referrerId: uuid()
      .notNull()
      .references(() => profiles.id),
    code: text().notNull(),
    inviteePhone: text(),
    status: text({ enum: REFERRAL_STATUSES }).notNull().default('shared'),
    triggerMoment: text(),
    rewardPaise: money().notNull().default(0),
    ...timestamps,
  },
  (t) => [index().on(t.referrerId), index().on(t.code)],
);

export const nudges = pgTable(
  'nudges',
  {
    id: id(),
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    profileId: uuid().references(() => profiles.id),
    kind: text({ enum: NUDGE_KINDS }).notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    phase: text({ enum: PHASES }),
    shownAt: ts(),
    dismissedAt: ts(),
    actedAt: ts(),
    ...timestamps,
  },
  (t) => [index().on(t.tripId, t.profileId)],
);

export const addonCatalog = pgTable(
  'addon_catalog',
  {
    id: id(),
    destinationCity: text().notNull(),
    title: text().notNull(),
    description: text().notNull(),
    pricePaisePerPerson: money().notNull(),
    durationMinutes: integer().notNull(),
    /** "Not for me" hides this category for the rest of the trip. */
    category: text().notNull().default('activity'),
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    pickupIncluded: boolean().notNull().default(false),
    imageUrl: text(),
    availableSlots: jsonb().$type<{ times: string[]; remainingPerSlot: number }>().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.destinationCity)],
);

export const destinationKit = pgTable(
  'destination_kit',
  {
    id: id(),
    country: text().notNull(),
    city: text(),
    section: text({ enum: KIT_SECTIONS }).notNull(),
    content: jsonb().$type<Record<string, unknown>>().notNull(),
    isSample: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [index().on(t.country, t.section)],
);

export const kbChunks = pgTable(
  'kb_chunks',
  {
    id: id(),
    source: text({ enum: KB_SOURCES }).notNull(),
    tripId: uuid().references(() => trips.id, { onDelete: 'cascade' }),
    title: text(),
    content: text().notNull(),
    isSample: boolean().notNull().default(false),
    embedding: vector({ dimensions: 768 }),
    embeddingModel: text(),
    ...timestamps,
  },
  (t) => [
    index('kb_chunks_embedding_hnsw').using('hnsw', t.embedding.op('vector_cosine_ops')),
    index().on(t.tripId),
  ],
);

// ───────────────────────── logs & mocks ─────────────────────────
export const smsLog = pgTable(
  'sms_log',
  {
    id: id(),
    direction: text({ enum: SMS_DIRECTIONS }).notNull(),
    phone: text().notNull(),
    body: text().notNull(),
    ticketId: uuid().references(() => tickets.id),
    ...timestamps,
  },
  (t) => [index().on(t.createdAt)],
);

export const notificationsLog = pgTable(
  'notifications_log',
  {
    id: id(),
    profileId: uuid()
      .notNull()
      .references(() => profiles.id),
    title: text().notNull(),
    body: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>(),
    readAt: ts(),
    ...timestamps,
  },
  (t) => [index().on(t.profileId, t.createdAt)],
);

export const mockFlightStatus = pgTable(
  'mock_flight_status',
  {
    id: id(),
    flightNo: text().notNull(),
    date: date({ mode: 'string' }).notNull(),
    status: text({ enum: FLIGHT_STATUSES }).notNull().default('scheduled'),
    delayMinutes: integer().notNull().default(0),
    gate: text(),
    terminal: text(),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.flightNo, t.date)],
);

export const supplierPriceRules = pgTable(
  'supplier_price_rules',
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    kind: text({ enum: EDIT_KINDS }).notNull(),
    label: text(),
    pricePaise: money().notNull(),
    available: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [index().on(t.bookingId, t.kind)],
);

export const demoClock = pgTable(
  'demo_clock',
  {
    tripId: uuid()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    simulatedNow: ts().notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.tripId] })],
);

export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: id(),
    profileId: uuid(),
    tripId: uuid(),
    name: text().notNull(),
    props: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [index().on(t.name, t.createdAt)],
);

/** Tables in FK-safe delete order (children first). Used by seed reset and tests. */
export const ALL_TABLE_NAMES = [
  'analytics_events',
  'demo_clock',
  'supplier_price_rules',
  'mock_flight_status',
  'notifications_log',
  'sms_log',
  'kb_chunks',
  'destination_kit',
  'addon_catalog',
  'nudges',
  'referrals',
  'feedback',
  'guardian_events',
  'edits',
  'messages',
  'tickets',
  'documents',
  'bookings',
  'supplier_items',
  'file_blobs',
  'trip_members',
  'trips',
  'otp_codes',
  'profiles',
] as const;
