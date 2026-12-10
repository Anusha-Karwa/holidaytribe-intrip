import { describe, expect, it } from 'vitest';
import {
  adjustForFlightStatus,
  fallbackSeverity,
  formatSupportSms,
  helpSeverity,
  isHumanRequest,
  maxSeverity,
  parseSupportSms,
  raiseSeverity,
  triage,
} from '../src/triage';

const night = { inTrip: true, localHour: 2 };
const day = { inTrip: true, localHour: 14 };
const sev = (t: string, ctx = {}) => triage(t, ctx).severity;

describe('spec test cases (§10.2)', () => {
  it('"bhai driver nahi aaya airport pe, 2 baje hain" is SEV1 at night', () => {
    const r = triage('bhai driver nahi aaya airport pe, 2 baje hain', night);
    expect(r.severity).toBe('SEV1');
    expect(r.needsHuman).toBe(true);
    expect(r.topic).toBe('transfer');
    expect(r.language).toBe('hinglish');
  });
  it('"मेरा पासपोर्ट खो गया" is SEV1', () => {
    const r = triage('मेरा पासपोर्ट खो गया');
    expect(r.severity).toBe('SEV1');
    expect(r.language).toBe('hi');
  });
  it('"kal ka mausam kaisa hai?" is SEV4 (no rule; info topic)', () => {
    const r = triage('kal ka mausam kaisa hai?', day);
    expect(r.severity).toBeNull();
    expect(r.askModel).toBe(true);
    expect(r.topic).toBe('weather');
    expect(fallbackSeverity(r)).toBe('SEV4');
  });
  it('"the Kecak fire dance was amazing" is NOT SEV1', () => {
    const r = triage('the Kecak fire dance was amazing', {
      ...day,
      bookedNames: ['Kecak Fire Dance at Uluwatu'],
    });
    expect(r.severity).not.toBe('SEV1');
    expect(r.askModel).toBe(true);
  });
  it('"flight late hai kya?" is SEV2, or SEV4 when the flight is on time', () => {
    const r = triage('flight late hai kya?', day);
    expect(r.severity).toBe('SEV2');
    expect(r.topic).toBe('flight');
    expect(adjustForFlightStatus(r, { delayMinutes: 0, status: 'on_time' }).severity).toBe('SEV4');
    expect(adjustForFlightStatus(r, { delayMinutes: 130, status: 'delayed' }).severity).toBe('SEV2');
  });
});

describe('SEV1 keywords', () => {
  it.each([
    'My son is injured, we need an ambulance',
    'EMERGENCY please',
    'emergancy',
    'Need a hospital now',
    'my wallet was stolen',
    'someone stole our bag',
    'we were robbed near the beach',
    'I lost my passport',
    'passport kho gaya',
    'paise chori ho gaye',
    'madad karo',
    'bachao',
    'hum phas gaye hain',
    'stuck at the airport since an hour',
    "driver didn't come",
    'koi nahi aaya lene',
    'hotel denied our booking',
    'there is no room for us',
    'chest pain, can’t breathe',
    'someone is harassing us, feel unsafe',
    'मदद चाहिए',
    'एम्बुलेंस बुलाओ',
    'SOS',
  ])('%s → SEV1', (t) => expect(sev(t, day)).toBe('SEV1'));
});

describe('SEV2 keywords', () => {
  it.each([
    'Our flight is delayed',
    'the activity got cancelled',
    'waiting for driver for 25 min',
    'they gave us the wrong room',
    'gate change?',
    'cancel ho gaya tour',
    'der ho gayi',
  ])('%s → SEV2', (t) => expect(sev(t, day)).toBe('SEV2'));
});

describe('false positives avoided', () => {
  it.each([
    'can we get a late check-out?',
    'is there room service?',
    'any fire show tonight?',
    'help me find veg food in Ubud',
    'I love chocolate',
    'what is the police museum timing', // still SEV1 by keyword: police is a rule word
  ])('%s', (t) => {
    const s = sev(t, day);
    if (t.includes('police')) expect(s).toBe('SEV1');
    else expect(s === 'SEV1' || s === 'SEV2').toBe(false);
  });
  it('word boundaries: "firefly" and "sosaku" do not match', () => {
    expect(sev('we saw fireflies and a firefly', day)).toBeNull();
    expect(sev('sosaku ramen', day)).toBeNull();
  });
});

describe('context boosts', () => {
  it('night + driver raises SEV2 to SEV1 in-trip', () => {
    expect(sev('driver is late', night)).toBe('SEV1');
    expect(sev('driver is late', day)).toBe('SEV2');
  });
  it('no boost before the trip', () => {
    expect(sev('driver is late', { inTrip: false, localHour: 2 })).toBe('SEV2');
  });
  it('no boost at night without driver/airport words', () => {
    expect(sev('dinner is late', night)).toBe('SEV2');
  });
  it('open Guardian event → at least SEV2', () => {
    expect(sev('what time now?', { ...day, openGuardianEvent: true })).toBe('SEV2');
    expect(sev('hospital', { ...day, openGuardianEvent: true })).toBe('SEV1');
  });
});

describe('overrides', () => {
  it('"Talk to a person" → SEV2 with a human', () => {
    const r = triage('Talk to a person');
    expect(r.severity).toBe('SEV2');
    expect(r.needsHuman).toBe(true);
  });
  it('asking for an agent once is not enough; twice is', () => {
    expect(triage('can an agent call me?').needsHuman).toBe(false);
    expect(triage('can an agent call me?', { priorHumanRequests: 1 }).severity).toBe('SEV2');
  });
  it('two unhelpful turns escalate one level', () => {
    expect(triage('where is the pool', { unhelpfulTurns: 2 }).severity).toBe('SEV2');
    expect(triage('flight delayed', { negativeTurns: 2 }).severity).toBe('SEV1');
  });
  it('isHumanRequest understands Hindi/Hinglish', () => {
    expect(isHumanRequest('kisi insaan se baat karao')).toBe(true);
    expect(isHumanRequest('किसी से बात करनी है')).toBe(true);
  });
});

describe('helpers', () => {
  it('max/raise severity', () => {
    expect(maxSeverity('SEV3', 'SEV2')).toBe('SEV2');
    expect(raiseSeverity('SEV1')).toBe('SEV1');
    expect(raiseSeverity('SEV4')).toBe('SEV3');
  });
  it('help sheet severity combines issue and text', () => {
    expect(helpSeverity('change', '')).toBe('SEV3');
    expect(helpSeverity('change', 'my son is injured')).toBe('SEV1');
    expect(helpSeverity('stuck', 'nothing')).toBe('SEV1');
  });
});

describe('support SMS', () => {
  it('formats exactly as the spec', () => {
    expect(
      formatSupportSms({
        tripCode: 'HT-BALI-2412',
        issueType: 'stuck',
        severity: 'SEV1',
        lat: -8.74817,
        lng: 115.16717,
        text: 'Driver | not here',
        phone: '+919810000001',
      }),
    ).toBe('HT HT-BALI-2412 | stuck | SEV1 | Loc -8.74817,115.16717 | Driver / not here | Ph +919810000001');
  });
  it('round-trips through the parser', () => {
    const body = formatSupportSms({
      tripCode: 'HT-BALI-2412',
      issueType: 'medical',
      severity: 'SEV1',
      lat: -8.5,
      lng: 115.26,
      text: 'son has fever',
      phone: '+919810000001',
    });
    const p = parseSupportSms(body);
    expect(p).toMatchObject({
      tripCode: 'HT-BALI-2412',
      issueType: 'medical',
      severity: 'SEV1',
      lat: -8.5,
      lng: 115.26,
      text: 'son has fever',
      phone: '+919810000001',
      structured: true,
    });
  });
  it('tolerates free text', () => {
    const p = parseSupportSms('help driver not here ht-bali-2412');
    expect(p.structured).toBe(false);
    expect(p.tripCode).toBe('HT-BALI-2412');
    expect(p.text).toContain('driver');
  });
  it('unknown location', () => {
    expect(formatSupportSms({ tripCode: 'HT-X-1', issueType: 'other', severity: 'SEV3' })).toBe(
      'HT HT-X-1 | other | SEV3 | Loc unknown | - | Ph -',
    );
  });
});
