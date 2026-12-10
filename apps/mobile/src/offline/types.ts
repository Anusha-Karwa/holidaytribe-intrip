/** Shape of GET /api/trips/:id/pack (see apps/web/lib/services/pack.ts). */
export interface Booking {
  id: string;
  tripId: string;
  type: 'flight' | 'hotel' | 'transfer' | 'activity' | 'insurance' | 'visa';
  title: string;
  supplierName: string | null;
  supplierPhone: string | null;
  status: 'confirmed' | 'pending' | 'changed' | 'cancelled';
  startAt: string;
  endAt: string | null;
  dayIndex: number;
  locationName: string | null;
  addressEn: string | null;
  addressLocal: string | null;
  lat: number | null;
  lng: number | null;
  details: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  voucherFileId: string | null;
  voucherUrl: string | null;
  pricePaise: number;
  inclusions: string[];
  cancellationTerms: string | null;
  freeCancelUntil: string | null;
  supplierItemId: string | null;
}
export interface Member {
  id: string;
  profileId: string | null;
  name: string;
  relation: string | null;
  ageGroup: 'adult' | 'child' | 'senior';
  age: number | null;
  foodPref: string | null;
  role: 'lead' | 'co_traveller';
}
export interface Trip {
  id: string;
  code: string;
  title: string;
  destinationCountry: string;
  destinationCities: string[];
  startDate: string;
  endDate: string;
  timezone: string;
  status: string;
  visaStatus: 'not_started' | 'documents_pending' | 'submitted' | 'approved' | 'rejected' | 'not_required';
  visaType: string | null;
  visaUpdatedAt: string | null;
  tripExpertName: string | null;
  tripExpertPhone: string | null;
  tripExpertPhotoUrl: string | null;
  totalPricePaise: number;
  occasion: string | null;
  hasKids: boolean;
  hasElders: boolean;
  offlinePackVersion: number;
  now: string;
  phase: 'pre_trip' | 'in_trip' | 'post_trip';
  daysUntilStart: number;
  dayIndex: number;
}
export interface KitItem {
  id: string;
  section: string;
  city: string | null;
  content: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  isSample: boolean;
}
export interface DocumentMeta {
  id: string;
  memberId: string | null;
  kind: string;
  title: string;
  expiresOn: string | null;
  fileId: string | null;
  url: string | null;
}
export interface FaqEntry {
  id: string;
  q: string;
  a: string;
  keywords: string[];
  bookingId?: string;
  isSample?: boolean;
}
export interface TripPack {
  version: number;
  generatedAt: string;
  trip: Trip;
  members: Member[];
  bookings: Booking[];
  documents: DocumentMeta[];
  kit: KitItem[];
  addons: {
    id: string;
    city: string;
    title: string;
    description: string;
    pricePaisePerPerson: number;
    durationMinutes: number;
    tags: string[];
  }[];
  faq: FaqEntry[];
  emergency: {
    tripCode: string;
    tripExpertName: string | null;
    tripExpertPhone: string | null;
    hotels: {
      id: string;
      title: string;
      phone: string | null;
      addressEn: string | null;
      addressLocal: string | null;
      startAt: string;
      endAt: string | null;
      lat: number | null;
      lng: number | null;
    }[];
  };
}
export interface PackMeta {
  tripId: string;
  version: number;
  downloadedAt: string;
}
export interface OutboxItem {
  clientId: string;
  path: string;
  body: unknown;
  createdAt: string;
  attempts: number;
}
