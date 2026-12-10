/** Single source for every enum used by the DB schema, zod schemas, API and apps. */
export const ROLES = ['traveller', 'ops', 'admin'] as const;
export const LANGUAGES = ['en', 'hi'] as const;
export const FOOD_PREFS = ['veg', 'jain', 'non_veg', 'eggetarian', 'halal'] as const;
export const PACES = ['relaxed', 'balanced', 'packed'] as const;
export const TRIP_STATUSES = ['booked', 'in_progress', 'completed', 'cancelled'] as const;
export const VISA_STATUSES = [
  'not_started',
  'documents_pending',
  'submitted',
  'approved',
  'rejected',
  'not_required',
] as const;
export const OCCASIONS = ['anniversary', 'birthday', 'honeymoon'] as const;
export const BUDGET_BANDS = ['value', 'mid', 'premium'] as const;
export const AGE_GROUPS = ['adult', 'child', 'senior'] as const;
export const MEMBER_ROLES = ['lead', 'co_traveller'] as const;
export const BOOKING_TYPES = ['flight', 'hotel', 'transfer', 'activity', 'insurance', 'visa'] as const;
export const BOOKING_STATUSES = ['confirmed', 'pending', 'changed', 'cancelled'] as const;
export const DOCUMENT_KINDS = ['passport', 'visa', 'ticket', 'insurance', 'voucher', 'other'] as const;
export const SEVERITIES = ['SEV1', 'SEV2', 'SEV3', 'SEV4'] as const;
export const TICKET_STATUSES = ['open', 'ai_handling', 'waiting_human', 'human_active', 'resolved'] as const;
export const TICKET_CHANNELS = ['app', 'sms', 'sos', 'guardian', 'feedback'] as const;
export const MESSAGE_SENDERS = ['traveller', 'avni', 'ops', 'system'] as const;
export const DELIVERY_CHANNELS = ['app', 'sms'] as const;
export const EDIT_KINDS = [
  'traveller_details',
  'meal_preference',
  'pickup_time',
  'add_activity',
  'room_upgrade',
  'extra_night',
  'cancel_activity',
  'change_hotel',
  'change_city_order',
  'change_flight',
  'add_traveller',
  'remove_traveller',
  'cancel_trip',
] as const;
export const EDIT_MODES = ['self_serve', 'agent_led'] as const;
export const EDIT_STATUSES = [
  'draft',
  'quoted',
  'awaiting_payment',
  'paid',
  'pending_supplier',
  'confirmed',
  'rejected',
  'expired',
  'failed',
  'refunded',
] as const;
export const GUARDIAN_KINDS = [
  'flight_delayed',
  'flight_cancelled',
  'driver_late',
  'rain_forecast',
  'checkin_unconfirmed',
] as const;
export const GUARDIAN_ACTION_STATUSES = ['auto_done', 'needs_traveller', 'escalated', 'none'] as const;
export const FEEDBACK_STAGES = ['quick', 'full', 'trip'] as const;
export const SENTIMENTS = ['pos', 'neu', 'neg'] as const;
export const REFERRAL_STATUSES = ['shared', 'signed_up', 'booked', 'rewarded'] as const;
export const NUDGE_KINDS = ['referral', 'addon', 'feedback', 'next_trip'] as const;
export const PHASES = ['pre_trip', 'in_trip', 'post_trip'] as const;
export const KIT_SECTIONS = [
  'forex',
  'tipping',
  'plugs',
  'emergency',
  'embassy',
  'phrases',
  'food',
  'etiquette',
  'connectivity',
] as const;
export const KB_SOURCES = ['policy', 'destination', 'trip', 'faq'] as const;
export const SMS_DIRECTIONS = ['in', 'out'] as const;
export const FLIGHT_STATUSES = ['scheduled', 'delayed', 'cancelled', 'landed'] as const;

export type Role = (typeof ROLES)[number];
export type Language = (typeof LANGUAGES)[number];
export type FoodPref = (typeof FOOD_PREFS)[number];
export type Pace = (typeof PACES)[number];
export type TripStatus = (typeof TRIP_STATUSES)[number];
export type VisaStatus = (typeof VISA_STATUSES)[number];
export type Occasion = (typeof OCCASIONS)[number];
export type BudgetBand = (typeof BUDGET_BANDS)[number];
export type AgeGroup = (typeof AGE_GROUPS)[number];
export type MemberRole = (typeof MEMBER_ROLES)[number];
export type BookingType = (typeof BOOKING_TYPES)[number];
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export type Severity = (typeof SEVERITIES)[number];
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketChannel = (typeof TICKET_CHANNELS)[number];
export type MessageSender = (typeof MESSAGE_SENDERS)[number];
export type EditKind = (typeof EDIT_KINDS)[number];
export type EditMode = (typeof EDIT_MODES)[number];
export type EditStatus = (typeof EDIT_STATUSES)[number];
export type GuardianKind = (typeof GUARDIAN_KINDS)[number];
export type GuardianActionStatus = (typeof GUARDIAN_ACTION_STATUSES)[number];
export type FeedbackStage = (typeof FEEDBACK_STAGES)[number];
export type Sentiment = (typeof SENTIMENTS)[number];
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];
export type NudgeKind = (typeof NUDGE_KINDS)[number];
export type Phase = (typeof PHASES)[number];
export type KitSection = (typeof KIT_SECTIONS)[number];
export type KbSource = (typeof KB_SOURCES)[number];
export type FlightStatusValue = (typeof FLIGHT_STATUSES)[number];
