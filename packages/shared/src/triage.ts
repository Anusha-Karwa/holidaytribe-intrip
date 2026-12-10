import type { Severity } from './enums';

/**
 * Rules-first triage (BUILD_SPEC §10.2). Runs on the server AND on the device (offline SEV1).
 * Pure and synchronous: the model is only consulted by the server when `askModel` is true.
 */

export const SEV_ORDER: Severity[] = ['SEV1', 'SEV2', 'SEV3', 'SEV4'];
const rank = (s: Severity) => SEV_ORDER.indexOf(s);
/** The more urgent of two severities. */
export const maxSeverity = (a: Severity, b: Severity): Severity => (rank(a) <= rank(b) ? a : b);
/** Raise one level (SEV3 → SEV2); SEV1 stays SEV1. */
export const raiseSeverity = (s: Severity): Severity => SEV_ORDER[Math.max(0, rank(s) - 1)]!;

// English + Hinglish + Devanagari + common misspellings. Latin terms match on word boundaries.
export const SEV1_TERMS = [
  'emergency',
  'emergancy',
  'emergeny',
  'hospital',
  'hospitl',
  'ambulance',
  'ambulence',
  'accident',
  'injured',
  'injury',
  'bleeding',
  'unconscious',
  'heart attack',
  'chest pain',
  "can't breathe",
  'cant breathe',
  'cannot breathe',
  'police',
  'robbed',
  'stolen',
  'stollen',
  'stole',
  'snatched',
  'pickpocketed',
  'chura liya',
  'theft',
  'lost passport',
  'lost my passport',
  'passport lost',
  'passport is lost',
  'lost pasport',
  'kidnap',
  'kidnapped',
  'harass',
  'harassed',
  'harassment',
  'unsafe',
  'danger',
  'stranded',
  'stuck at airport',
  'stuck at the airport',
  'no driver',
  'driver not here',
  "driver didn't come",
  'driver didnt come',
  'driver did not come',
  'driver never came',
  'hotel denied',
  'no room',
  'fire',
  'flood',
  'earthquake',
  'help me',
  'sos',
  'madad',
  'bachao',
  'bachaao',
  'khatra',
  'chot lagi',
  'hospital le jao',
  'passport kho gaya',
  'passport kho gya',
  'passport chori',
  'paise chori',
  'phas gaye',
  'fas gaye',
  'phas gaya',
  'fas gaya',
  'driver nahi aaya',
  'driver nahi aya',
  'driver nhi aaya',
  'driver nhi aya',
  'koi nahi aaya',
  'koi nahi aya',
  'koi nhi aaya',
  'मदद',
  'बचाओ',
  'एम्बुलेंस',
  'पासपोर्ट खो गया',
  'चोरी',
  'अस्पताल',
  'पुलिस',
] as const;

export const SEV2_TERMS = [
  'delayed',
  'delay',
  'cancelled',
  'canceled',
  'late',
  'missed',
  'waiting for driver',
  'waiting for the driver',
  'gate change',
  'gate changed',
  'closed',
  'wrong room',
  'overbooked',
  'der ho gayi',
  'der ho gai',
  'cancel ho gaya',
  'cancel ho gya',
  'late hai',
  'देर',
  'रद्द',
] as const;

/** Phrases that contain an alarming word but are harmless (allowlist, §10.2 rule 3). */
const SAFE_PHRASES = [
  'fire dance',
  'fire show',
  'fire-dance',
  'firefly',
  'fire pit',
  'kecak fire',
  'campfire',
  'no room service',
  'late check-out',
  'late checkout',
  'late check out',
  'late check-in',
  'late checkin',
  'help me find',
  'help me choose',
  'help me plan',
  'help me pick',
  'help me book',
  'help me understand',
  'help me with the',
  'help me decide',
  'help me know',
];

const HUMAN_PHRASES = [
  'talk to a person',
  'talk to person',
  'talk to a human',
  'real person',
  'human',
  'agent',
  'call me',
  'someone from holiday tribe',
  'customer care',
  'insaan',
  'kisi se baat',
  'baat karni',
  'baat karao',
  'इंसान',
  'किसी से बात',
];

const NIGHT_PLACE_TERMS = [
  'driver',
  'transfer',
  'airport',
  'pickup',
  'pick up',
  'pick-up',
  'cab',
  'taxi',
  'gaadi',
  'ड्राइवर',
  'एयरपोर्ट',
];

const TOPICS: [string, string[]][] = [
  [
    'medical',
    [
      'hospital',
      'ambulance',
      'injured',
      'injury',
      'bleeding',
      'unconscious',
      'heart',
      'chest pain',
      'breathe',
      'doctor',
      'fever',
      'chot',
      'अस्पताल',
      'एम्बुलेंस',
    ],
  ],
  [
    'lost_or_stolen',
    ['passport', 'stolen', 'robbed', 'theft', 'chori', 'wallet', 'money', 'paise', 'पासपोर्ट', 'चोरी'],
  ],
  [
    'safety',
    ['police', 'kidnap', 'harass', 'unsafe', 'danger', 'fire', 'flood', 'earthquake', 'khatra', 'पुलिस'],
  ],
  ['transfer', ['driver', 'transfer', 'pickup', 'pick up', 'cab', 'taxi', 'gaadi', 'ड्राइवर']],
  ['flight', ['flight', 'gate', 'airline', 'boarding', 'baggage', 'luggage', 'indigo', 'उड़ान']],
  ['hotel', ['hotel', 'room', 'villa', 'check-in', 'checkin', 'check in', 'check-out', 'checkout']],
  ['change', ['change', 'upgrade', 'extra night', 'cancel', 'reschedule', 'add activity', 'badal']],
  ['weather', ['weather', 'rain', 'mausam', 'barish', 'temperature', 'मौसम']],
  ['food', ['food', 'restaurant', 'veg', 'jain', 'khana', 'eat', 'dinner', 'lunch', 'breakfast', 'खाना']],
  ['money', ['forex', 'currency', 'rupiah', 'baht', 'tip', 'atm', 'refund', 'payment']],
];

export interface TriageContext {
  /** Trip phase at the time of the message. */
  inTrip?: boolean;
  /** Trip-local hour (0–23). */
  localHour?: number;
  /** An open Guardian event exists on the booking the message is about. */
  openGuardianEvent?: boolean;
  /** Titles of booked activities/places, used for the allowlist ("Kecak Fire Dance"). */
  bookedNames?: string[];
  /** How many times the traveller already asked for a human in this conversation. */
  priorHumanRequests?: number;
  /** Consecutive unhelpful Avni turns so far. */
  unhelpfulTurns?: number;
  /** Negative-sentiment turns so far. */
  negativeTurns?: number;
}

export interface TriageResult {
  /** Null when no rule matched: the server asks the model (device falls back to SEV3). */
  severity: Severity | null;
  topic: string;
  needsHuman: boolean;
  /** True when rules could not decide (no match, or an allowlisted SEV1 word). */
  askModel: boolean;
  matched: string[];
  reasons: string[];
  language: 'en' | 'hi' | 'hinglish';
}

export function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isLatin = (s: string) => /^[\x20-\x7e]+$/.test(s);

function matchTerms(text: string, terms: readonly string[]): string[] {
  return terms.filter((t) =>
    isLatin(t) ? new RegExp(`(?<![a-z0-9])${escape(t)}(?![a-z0-9])`).test(text) : text.includes(t),
  );
}

function detectLanguage(raw: string, text: string): TriageResult['language'] {
  if (/[ऀ-ॿ]/.test(raw)) return 'hi';
  const hinglish = [
    'hai',
    'nahi',
    'nhi',
    'kya',
    'kaisa',
    'kal',
    'bhai',
    'gaya',
    'gayi',
    'aaya',
    'ho',
    'mera',
    'meri',
    'karo',
    'pe',
    'baje',
    'kahan',
    'kab',
  ];
  const words = text.split(/[^a-z]+/);
  return words.filter((w) => hinglish.includes(w)).length >= 2 ? 'hinglish' : 'en';
}

export function detectTopic(text: string): string {
  const t = normalize(text);
  for (const [topic, words] of TOPICS) if (matchTerms(t, words).length) return topic;
  return 'general';
}

/** Bigrams of booked names that contain an alarming word ("kecak fire", "fire dance"). */
function bookedPhrases(names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const words = normalize(n)
      .split(/[\s,.;:!?()"/]+/)
      .filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      if (matchTerms(words[i]!, SEV1_TERMS).length) {
        if (i > 0) out.push(`${words[i - 1]} ${words[i]}`);
        if (i < words.length - 1) out.push(`${words[i]} ${words[i + 1]}`);
      }
    }
  }
  return out;
}

export function isHumanRequest(text: string): boolean {
  return matchTerms(normalize(text), HUMAN_PHRASES).length > 0;
}

export function triage(raw: string, ctx: TriageContext = {}): TriageResult {
  const text = normalize(raw);
  const reasons: string[] = [];
  const result: TriageResult = {
    severity: null,
    topic: detectTopic(text),
    needsHuman: false,
    askModel: false,
    matched: [],
    reasons,
    language: detectLanguage(raw, text),
  };

  // 1. Keyword rules, with the allowlist applied before SEV1 matching.
  const allPhrases = [...SAFE_PHRASES, ...bookedPhrases(ctx.bookedNames ?? [])];
  let scrubbed = text;
  for (const p of allPhrases) scrubbed = scrubbed.split(p).join(' ');
  const sev1Raw = matchTerms(text, SEV1_TERMS);
  const sev1 = matchTerms(scrubbed, SEV1_TERMS);
  const sev2 = matchTerms(scrubbed, SEV2_TERMS);
  if (sev1.length) {
    result.severity = 'SEV1';
    result.matched = sev1;
    reasons.push(`SEV1 keyword: ${sev1.join(', ')}`);
  } else if (sev2.length) {
    result.severity = 'SEV2';
    result.matched = sev2;
    reasons.push(`SEV2 keyword: ${sev2.join(', ')}`);
  }
  if (sev1Raw.length && !sev1.length) {
    // 3. Allowlist: the alarming word is inside a booked/known name → don't auto-SEV1, ask the model.
    result.askModel = true;
    reasons.push(`allowlisted: ${sev1Raw.join(', ')}`);
  }

  // 2. Context boosts.
  const night = ctx.localHour !== undefined && (ctx.localHour >= 22 || ctx.localHour < 6);
  if (result.severity && ctx.inTrip && night && matchTerms(text, NIGHT_PLACE_TERMS).length) {
    const before = result.severity;
    result.severity = raiseSeverity(result.severity);
    if (before !== result.severity) reasons.push('night + driver/airport in-trip: raised one level');
  }
  if (ctx.openGuardianEvent) {
    result.severity = maxSeverity(result.severity ?? 'SEV4', 'SEV2');
    reasons.push('open Guardian event: at least SEV2');
  }

  // 5. Overrides.
  if (isHumanRequest(text)) {
    const asks = (ctx.priorHumanRequests ?? 0) + 1;
    const explicit = /talk to a (person|human)|real person|insaan|इंसान/.test(text);
    if (explicit || asks >= 2) {
      result.severity = maxSeverity(result.severity ?? 'SEV4', 'SEV2');
      result.needsHuman = true;
      reasons.push(explicit ? 'asked for a person' : 'asked for a human twice');
    }
  }
  if ((ctx.unhelpfulTurns ?? 0) >= 2 || (ctx.negativeTurns ?? 0) >= 2) {
    result.severity = raiseSeverity(result.severity ?? 'SEV3');
    result.needsHuman = true;
    reasons.push('repeated unhelpful/negative turns: escalated one level');
  }

  if (result.severity === 'SEV1') result.needsHuman = true;
  if (!result.severity) result.askModel = true;
  return result;
}

/**
 * "flight late hai kya?" is SEV2 by keyword, but if the flight is actually on time it is just
 * information (SEV4). Used after `get_flight_status` (§10.2 test case).
 */
export function adjustForFlightStatus(
  r: TriageResult,
  flight: { delayMinutes: number; status: string } | null,
): TriageResult {
  if (r.topic !== 'flight' || r.severity !== 'SEV2' || !flight) return r;
  if (flight.status === 'cancelled' || flight.delayMinutes >= 30) return r;
  return { ...r, severity: 'SEV4', reasons: [...r.reasons, 'flight on time: information only'] };
}

// ───────────────────────── Help sheet issues + SMS fallback ─────────────────────────

export const HELP_ISSUES = {
  stuck: { severity: 'SEV1', topic: 'transfer', text: "I'm stuck / driver didn't come" },
  flight: { severity: 'SEV2', topic: 'flight', text: 'Flight problem' },
  hotel: { severity: 'SEV2', topic: 'hotel', text: 'Hotel problem' },
  medical: { severity: 'SEV1', topic: 'medical', text: 'Medical or safety emergency' },
  lost: { severity: 'SEV1', topic: 'lost_or_stolen', text: 'Lost passport or money' },
  change: { severity: 'SEV3', topic: 'change', text: 'Change my plan' },
  other: { severity: 'SEV3', topic: 'general', text: 'Something else' },
  sos: { severity: 'SEV1', topic: 'safety', text: 'SOS' },
} as const satisfies Record<string, { severity: Severity; topic: string; text: string }>;
export type HelpIssue = keyof typeof HELP_ISSUES;

/** Severity for a Help-sheet request: the issue's base level, raised by whatever the traveller typed. */
export function helpSeverity(issue: HelpIssue, text: string, ctx: TriageContext = {}): Severity {
  const base = HELP_ISSUES[issue].severity;
  const t = text.trim() ? triage(text, ctx).severity : null;
  return t ? maxSeverity(base, t) : base;
}

export interface SupportSms {
  tripCode: string;
  issueType: string;
  severity: Severity;
  lat?: number | null;
  lng?: number | null;
  text?: string;
  phone?: string | null;
}

/** `HT {trip_code} | {issue_type} | {severity} | Loc {lat},{lng} | {short text} | Ph {phone}` (§10.6). */
export function formatSupportSms(s: SupportSms): string {
  const clean = (v: string) => v.replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
  const loc = s.lat != null && s.lng != null ? `${s.lat.toFixed(5)},${s.lng.toFixed(5)}` : 'unknown';
  const short = clean(s.text ?? '').slice(0, 80) || '-';
  return `HT ${clean(s.tripCode)} | ${clean(s.issueType)} | ${s.severity} | Loc ${loc} | ${short} | Ph ${clean(s.phone ?? '-')}`;
}

export interface ParsedSupportSms {
  tripCode: string | null;
  issueType: string | null;
  severity: Severity | null;
  lat: number | null;
  lng: number | null;
  text: string;
  phone: string | null;
  structured: boolean;
}

/** Parse the SMS format; tolerates free text ("help driver not here HT-BALI-2412"). */
export function parseSupportSms(body: string): ParsedSupportSms {
  const raw = body.trim();
  const parts = raw.split('|').map((p) => p.trim());
  const code = raw.match(/\bHT[- ]?([A-Z]{2,6}-\d{3,6})\b/i);
  const tripCode = code ? `HT-${code[1]!.toUpperCase()}` : null;
  if (parts.length >= 4 && /^HT\b/i.test(parts[0]!)) {
    const sev = parts.find((p) => /^SEV[1-4]$/i.test(p))?.toUpperCase() as Severity | undefined;
    const locPart = parts.find((p) => /^loc\b/i.test(p));
    const m = locPart?.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    const phonePart = parts.find((p) => /^ph\b/i.test(p));
    const phone = phonePart?.replace(/^ph\s*/i, '').trim();
    const known = new Set([
      parts[0],
      parts[1],
      sev ? parts.find((p) => p.toUpperCase() === sev) : undefined,
      locPart,
      phonePart,
    ]);
    const text = parts
      .slice(2)
      .filter((p) => !known.has(p))
      .join(' ')
      .trim();
    return {
      tripCode,
      issueType: parts[1] ?? null,
      severity: sev ?? null,
      lat: m ? Number(m[1]) : null,
      lng: m ? Number(m[2]) : null,
      text: text === '-' ? '' : text,
      phone: phone && phone !== '-' ? phone : null,
      structured: true,
    };
  }
  return {
    tripCode,
    issueType: null,
    severity: null,
    lat: null,
    lng: null,
    text: raw,
    phone: null,
    structured: false,
  };
}

const INFO_TOPICS = new Set(['weather', 'food', 'money', 'general']);
/** Severity when the model is unavailable (device offline, or mock): information topics are SEV4. */
export function fallbackSeverity(r: TriageResult): Severity {
  return r.severity ?? (INFO_TOPICS.has(r.topic) ? 'SEV4' : 'SEV3');
}
