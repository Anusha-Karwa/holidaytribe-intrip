/** Adapter interfaces (BUILD_SPEC §4.4). Every outside service has a real and a mock implementation. */
import type { ZodType } from 'zod';
import type { EditKind, FlightStatusValue } from '@ht/shared';

// ── LLM
export interface ChatMessage {
  role: 'user' | 'model' | 'tool';
  text?: string;
  toolName?: string;
  toolCallId?: string;
  toolArgs?: Record<string, unknown>;
  toolResult?: unknown;
  /** Provider-native model turn (e.g. Gemini parts with thought signatures), replayed verbatim. */
  raw?: unknown;
}
export interface ToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON schema
}
export interface ChatRequest {
  system: string;
  messages: ChatMessage[];
  tools: ToolDeclaration[];
  maxOutputTokens?: number;
}
export type ChatChunk =
  | { type: 'text'; delta: string }
  | { type: 'function_call'; id: string; name: string; args: Record<string, unknown> }
  | { type: 'usage'; model: string; inputTokens: number; outputTokens: number }
  /** The full model turn in the provider's format, to replay on the next round. */
  | { type: 'model_turn'; raw: unknown }
  /** The provider blocked the response (safety). */
  | { type: 'blocked'; reason: string };

export interface LLMAdapter {
  readonly name: string;
  chatStream(req: ChatRequest): AsyncIterable<ChatChunk>;
  classify<T>(prompt: string, schema: ZodType<T>): Promise<T>;
  embed(texts: string[]): Promise<number[][]>;
}

// ── Flights
export interface FlightStatus {
  flightNo: string;
  date: string;
  status: FlightStatusValue;
  delayMinutes: number;
  gate: string | null;
  terminal: string | null;
  source: 'mock' | 'aviationstack';
}
export interface FlightAdapter {
  getStatus(flightNo: string, date: string): Promise<FlightStatus>;
}

// ── Weather
export interface DailyWeather {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  rainProbabilityMax: number; // %
  weatherCode: number;
  summary: string;
  source: 'open-meteo' | 'mock';
}
export interface WeatherAdapter {
  getDaily(lat: number, lng: number, date: string): Promise<DailyWeather>;
}

// ── SMS
export interface InboundSms {
  from: string;
  body: string;
  providerId?: string;
}
export interface SmsAdapter {
  send(to: string, body: string, opts?: { ticketId?: string }): Promise<{ id: string }>;
  parseInbound(req: Request): Promise<InboundSms>;
}

// ── Payments
export interface Order {
  id: string;
  amountPaise: number;
  ref: string;
  provider: 'mock' | 'razorpay';
  keyId?: string;
}
export interface Refund {
  id: string;
  paymentId: string;
  amountPaise: number;
  status: 'processed' | 'pending';
}
export interface PaymentAdapter {
  createOrder(amountPaise: number, ref: string): Promise<Order>;
  verify(p: unknown): Promise<boolean>;
  refund(paymentId: string, amountPaise: number): Promise<Refund>;
}

// ── Suppliers
export interface EditRequest {
  bookingId: string;
  kind: EditKind;
  payload: Record<string, unknown>;
  people?: number;
}
export interface Quote {
  available: boolean;
  pricePaise: number; // price of the change (positive = charge, negative = refund)
  label?: string;
  terms?: string;
}
export interface SupplierResult {
  ok: boolean;
  supplierRef?: string;
  error?: string;
}
export interface DriverStatus {
  bookingId: string;
  driverName: string | null;
  vehicle: string | null;
  plate: string | null;
  phone: string | null;
  checkedIn: boolean;
  etaMinutes: number | null;
}
export interface SupplierAdapter {
  quote(c: EditRequest): Promise<Quote>;
  apply(c: EditRequest): Promise<SupplierResult>;
  notify(bookingId: string, msg: string): Promise<void>;
  driverStatus(bookingId: string): Promise<DriverStatus>;
}

// ── Storage
export interface StorageAdapter {
  put(path: string, data: Blob | Buffer, contentType: string): Promise<string>; // returns file id
  signedUrl(fileId: string, ttlSec: number): Promise<string>;
}

// ── Push
export interface PushAdapter {
  send(profileId: string, title: string, body: string, data?: Record<string, unknown>): Promise<void>;
}
