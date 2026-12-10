import type { BookingStatus, BookingType } from '@ht/shared';

export interface BookingSeed {
  key: string;
  type: BookingType;
  title: string;
  supplierName?: string;
  supplierPhone?: string;
  status?: BookingStatus;
  startAt: Date;
  endAt?: Date;
  dayIndex: number;
  locationName?: string;
  addressEn?: string;
  addressLocal?: string;
  lat?: number;
  lng?: number;
  details: Record<string, unknown>;
  pricePaise: number;
  inclusions?: string[];
  cancellationTerms?: string;
  freeCancelUntil?: Date;
  supplierItemKey?: string;
  /** Lines printed on the generated voucher PDF. Omit for no voucher. */
  voucherLines?: string[];
}

export interface SupplierItemSeed {
  key: string;
  name: string;
  type: BookingType;
  destinationCity: string;
  priceBand: 'value' | 'mid' | 'premium';
  expertInspectionScore?: number;
  expertNote?: string;
  /** Aggregates seeded directly (Phase 8 analytics seed adds per-review rows). */
  reviewCount: number;
  ratingSum: number;
  topTags: { tag: string; count: number; positive: boolean }[];
}

export interface AddonSeed {
  key: string;
  destinationCity: string;
  title: string;
  description: string;
  pricePaisePerPerson: number;
  durationMinutes: number;
  category: string;
  tags: string[];
  pickupIncluded: boolean;
  availableSlots: { times: string[]; remainingPerSlot: number };
}

export interface KitSeed {
  country: string;
  city?: string;
  section:
    | 'forex'
    | 'tipping'
    | 'plugs'
    | 'emergency'
    | 'embassy'
    | 'phrases'
    | 'food'
    | 'etiquette'
    | 'connectivity';
  content: Record<string, unknown>;
  isSample: boolean;
}
