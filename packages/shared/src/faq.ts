import { formatInTimeZone } from 'date-fns-tz';

/** Minimal structural view of the trip pack needed to build offline answers. */
export interface FaqPackInput {
  trip: {
    code: string;
    title: string;
    timezone: string;
    tripExpertName: string | null;
    tripExpertPhone: string | null;
  };
  bookings: {
    id: string;
    type: string;
    title: string;
    startAt: string | Date;
    endAt: string | Date | null;
    dayIndex: number;
    locationName: string | null;
    addressEn: string | null;
    addressLocal: string | null;
    supplierName: string | null;
    supplierPhone: string | null;
    details: Record<string, unknown>;
    inclusions: string[];
    cancellationTerms: string | null;
  }[];
  kit: { section: string; city: string | null; content: Record<string, unknown>; isSample: boolean }[];
}

export interface FaqEntry {
  id: string;
  q: string;
  a: string;
  keywords: string[];
  bookingId?: string;
  isSample?: boolean;
}

const t = (d: string | Date, tz: string) => formatInTimeZone(new Date(d), tz, 'HH:mm');
const day = (d: string | Date, tz: string) => formatInTimeZone(new Date(d), tz, 'EEE d MMM');

/**
 * ~50 offline Q&A pairs generated from bookings + destination kit (BUILD_SPEC §10.6).
 * Every answer is built only from pack data, so offline answers never invent facts.
 */
export function buildOfflineFaq(p: FaqPackInput): FaqEntry[] {
  const tz = p.trip.timezone;
  const out: FaqEntry[] = [];
  const add = (e: FaqEntry) => out.push(e);

  for (const b of p.bookings) {
    const d = b.details as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const when = `${day(b.startAt, tz)} at ${t(b.startAt, tz)}`;
    if (b.type === 'hotel') {
      add({
        id: `${b.id}:addr`,
        bookingId: b.id,
        q: `What is the address of ${b.title}?`,
        a: `${b.title}: ${b.addressEn ?? ''}${b.addressLocal ? `\nFor the driver: ${b.addressLocal}` : ''}`,
        keywords: ['hotel', 'address', 'villa', 'resort', 'where', 'stay', b.locationName ?? ''],
      });
      if (b.supplierPhone)
        add({
          id: `${b.id}:phone`,
          bookingId: b.id,
          q: `Hotel phone number for ${b.title}`,
          a: `${b.title}: ${b.supplierPhone}`,
          keywords: ['hotel', 'phone', 'number', 'call', 'contact', b.locationName ?? ''],
        });
      add({
        id: `${b.id}:checkin`,
        bookingId: b.id,
        q: `Check-in and check-out at ${b.title}`,
        a: `Check-in ${d.checkIn ?? t(b.startAt, tz)} on ${day(b.startAt, tz)}. Check-out ${d.checkOut ?? (b.endAt ? t(b.endAt, tz) : '')}${b.endAt ? ` on ${day(b.endAt, tz)}` : ''}. Confirmation ${d.confirmationNo ?? '—'}.`,
        keywords: ['check in', 'check out', 'checkin', 'checkout', 'time', 'hotel'],
      });
      if (d.mealPlan)
        add({
          id: `${b.id}:meal`,
          bookingId: b.id,
          q: `Is breakfast included at ${b.title}?`,
          a: `${d.mealPlan}.`,
          keywords: ['breakfast', 'meal', 'food', 'hotel'],
        });
    }
    if (b.type === 'transfer') {
      const drv = d.driver ?? {};
      add({
        id: `${b.id}:pickup`,
        bookingId: b.id,
        q: `What time is my pickup for ${b.title}?`,
        a: `Pickup ${when}${d.meetingPoint ? ` at ${d.meetingPoint}` : b.locationName ? ` at ${b.locationName}` : ''}.`,
        keywords: ['pickup', 'pick up', 'transfer', 'car', 'time', 'driver', 'airport'],
      });
      if (drv.name)
        add({
          id: `${b.id}:driver`,
          bookingId: b.id,
          q: `Who is my driver for ${b.title}?`,
          a: `${drv.name}${drv.vehicle ? `, ${drv.vehicle}` : ''}${drv.plate ? `, ${drv.plate}` : ''}.${drv.phone ? ` Phone: ${drv.phone}` : ''}`,
          keywords: ['driver', 'car', 'plate', 'vehicle', 'phone', 'where is my driver'],
        });
    }
    if (b.type === 'flight') {
      add({
        id: `${b.id}:time`,
        bookingId: b.id,
        q: `When is flight ${d.flightNo ?? b.title}?`,
        a: `${b.title}: departs ${when}${b.endAt ? `, arrives ${day(b.endAt, tz)} ${t(b.endAt, tz)}` : ''} (trip time). PNR ${d.pnr ?? '—'}.`,
        keywords: ['flight', 'depart', 'arrive', 'time', 'pnr', String(d.flightNo ?? '')],
      });
      if (d.baggage)
        add({
          id: `${b.id}:bag`,
          bookingId: b.id,
          q: `Baggage allowance for ${d.flightNo ?? b.title}`,
          a: String(d.baggage),
          keywords: ['baggage', 'luggage', 'bag', 'kg'],
        });
    }
    if (b.type === 'activity') {
      add({
        id: `${b.id}:when`,
        bookingId: b.id,
        q: `What time is ${b.title}?`,
        a: `${b.title}: ${when}${b.locationName ? ` at ${b.locationName}` : ''}.${d.pickupFromHotel ? ' Pickup from your hotel.' : ''}${d.note ? ` ${d.note}` : ''}`,
        keywords: ['activity', 'tour', 'time', 'when', ...b.title.toLowerCase().split(/\W+/)],
      });
      if (b.cancellationTerms)
        add({
          id: `${b.id}:cancel`,
          bookingId: b.id,
          q: `Can I cancel ${b.title}?`,
          a: b.cancellationTerms,
          keywords: ['cancel', 'refund', ...b.title.toLowerCase().split(/\W+/)],
        });
    }
    if (b.type === 'insurance') {
      add({
        id: `${b.id}:ins`,
        bookingId: b.id,
        q: 'Travel insurance policy and claims number',
        a: `${b.title}. Policy ${d.policyNo ?? '—'}. Claims 24x7: ${d.claimsPhone ?? b.supplierPhone ?? '—'}. Cover: ${d.cover ?? b.inclusions.join(', ')}.`,
        keywords: ['insurance', 'policy', 'claim', 'medical', 'cover'],
      });
    }
  }

  for (const k of p.kit) {
    const c = k.content as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const sample = k.isSample ? ' (sample listing)' : '';
    if (k.section === 'emergency') {
      const nums = (c.numbers ?? []) as { label: string; number: string }[];
      add({
        id: `kit:emergency`,
        q: 'Emergency numbers',
        a: nums.map((n) => `${n.label}: ${n.number}`).join('\n'),
        keywords: ['emergency', 'police', 'ambulance', 'fire', 'help', 'number', '112'],
      });
      for (const n of nums)
        add({
          id: `kit:emergency:${n.label}`,
          q: `${n.label} number`,
          a: `${n.label}: ${n.number}`,
          keywords: [n.label.toLowerCase(), 'number', 'call'],
        });
      for (const h of (c.hospitals ?? []) as { name: string; area: string; phone: string }[])
        add({
          id: `kit:hospital:${h.name}`,
          q: `Hospital near ${h.area}`,
          a: `${h.name} — ${h.phone}${h.name.includes('sample') ? '' : sample}`,
          keywords: ['hospital', 'doctor', 'medical', h.area.toLowerCase()],
          isSample: true,
        });
    }
    if (k.section === 'embassy')
      add({
        id: 'kit:embassy',
        q: 'Indian embassy or consulate contact',
        a: `${c.name}. ${c.address ?? ''} Phone: ${c.phone ?? '—'}.${c.verifyBeforeLaunch ? ' (Please verify before relying on it.)' : ''}`,
        keywords: ['embassy', 'consulate', 'india', 'passport', 'lost passport'],
        isSample: k.isSample,
      });
    if (k.section === 'plugs')
      add({
        id: 'kit:plugs',
        q: 'What plug type and voltage?',
        a: `${c.type}, ${c.voltage}. ${(c.tips ?? []).join(' ')}`,
        keywords: ['plug', 'socket', 'charger', 'adapter', 'voltage'],
      });
    if (k.section === 'forex')
      add({
        id: 'kit:forex',
        q: 'Currency, cash and cards',
        a: `${c.currency}. ${c.rateHint ?? ''}\n${(c.tips ?? []).join('\n')}`,
        keywords: ['money', 'cash', 'currency', 'forex', 'atm', 'card', 'rupiah', 'baht'],
      });
    if (k.section === 'tipping')
      add({
        id: 'kit:tipping',
        q: 'How much should I tip?',
        a: (c.tips ?? []).join('\n'),
        keywords: ['tip', 'tipping', 'service'],
      });
    if (k.section === 'etiquette')
      add({
        id: 'kit:etiquette',
        q: 'Temple etiquette and local customs',
        a: (c.tips ?? []).join('\n'),
        keywords: ['temple', 'dress', 'etiquette', 'custom', 'wear'],
      });
    if (k.section === 'connectivity')
      add({
        id: 'kit:connectivity',
        q: 'SIM, eSIM and Wi-Fi',
        a: (c.tips ?? []).join('\n'),
        keywords: ['sim', 'esim', 'wifi', 'internet', 'data'],
      });
    if (k.section === 'phrases') {
      const ph = (c.phrases ?? []) as { en: string; local: string; say: string }[];
      add({
        id: 'kit:phrases',
        q: 'Useful local phrases',
        a: ph.map((x) => `${x.en}: ${x.local} (${x.say})`).join('\n'),
        keywords: ['phrase', 'say', 'language', 'speak', 'translate'],
      });
      for (const x of ph.slice(0, 6))
        add({
          id: `kit:phrase:${x.en}`,
          q: `How do I say "${x.en}"?`,
          a: `${x.local} — say "${x.say}"`,
          keywords: ['say', 'how', ...x.en.toLowerCase().split(/\W+/)],
        });
    }
    if (k.section === 'food') {
      const rs = (c.restaurants ?? []) as { name: string; tags: string[]; note: string }[];
      const city = k.city ?? '';
      const veg = rs.filter((r) => r.tags.includes('veg'));
      const jain = rs.filter((r) => r.tags.includes('jain'));
      const indian = rs.filter((r) => r.tags.includes('indian'));
      add({
        id: `kit:food:veg:${city}`,
        q: `Veg food in ${city}?`,
        a: `Vegetarian places in ${city}${sample}:\n${veg.map((r) => `• ${r.name} — ${r.note}`).join('\n')}`,
        keywords: ['veg', 'vegetarian', 'food', 'restaurant', 'eat', 'khana', city.toLowerCase()],
        isSample: k.isSample,
      });
      if (jain.length)
        add({
          id: `kit:food:jain:${city}`,
          q: `Jain food in ${city}?`,
          a: `Jain options in ${city}${sample}:\n${jain.map((r) => `• ${r.name} — ${r.note}`).join('\n')}`,
          keywords: ['jain', 'no onion', 'garlic', 'food', city.toLowerCase()],
          isSample: k.isSample,
        });
      if (indian.length)
        add({
          id: `kit:food:indian:${city}`,
          q: `Indian food in ${city}?`,
          a: `Indian restaurants in ${city}${sample}:\n${indian.map((r) => `• ${r.name} — ${r.note}`).join('\n')}`,
          keywords: ['indian', 'dal', 'roti', 'thali', 'food', city.toLowerCase()],
          isSample: k.isSample,
        });
    }
  }

  if (p.trip.tripExpertName)
    add({
      id: 'trip:expert',
      q: 'How do I contact my trip expert?',
      a: `${p.trip.tripExpertName}${p.trip.tripExpertPhone ? `: ${p.trip.tripExpertPhone}` : ''}. For anything urgent use Help → Talk to a person.`,
      keywords: ['expert', 'agent', 'contact', 'call', 'human', 'person'],
    });
  add({
    id: 'trip:code',
    q: 'What is my booking reference?',
    a: `${p.trip.title}: ${p.trip.code}`,
    keywords: ['booking', 'reference', 'code', 'trip id'],
  });
  return out;
}
