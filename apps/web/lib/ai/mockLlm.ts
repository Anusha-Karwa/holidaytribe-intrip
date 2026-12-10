import type { ZodType } from 'zod';
import { detectTopic, fallbackSeverity, hashEmbed, isHumanRequest, triage } from '@ht/shared';
import type { ChatChunk, ChatMessage, ChatRequest, LLMAdapter } from '../adapters/types';

/**
 * Mock LLM (BUILD_SPEC §4.4): keyword intents in English / Hinglish / Hindi, the SAME tools as the real
 * agent, warm templated replies filled only from tool results, streamed word by word.
 */

type Call = { name: string; args: Record<string, unknown> };
type Results = { name: string; result: Record<string, unknown> }[];
interface Plan {
  intent: string;
  /** Next call given the results so far, or null when done. */
  next(results: Results): Call | null;
  reply(results: Results, lang: Lang): string;
}
type Lang = 'en' | 'hi' | 'hinglish';

const CITY_WORDS = ['ubud', 'seminyak', 'kuta', 'nusa', 'bangkok', 'phuket', 'krabi', 'dubai'];
const cityIn = (t: string) => CITY_WORDS.find((c) => t.includes(c));

function parseTime(t: string): string | null {
  const m = t.match(/\b(\d{1,2})[:.](\d{2})\b/);
  if (m) return `${m[1]!.padStart(2, '0')}:${m[2]}`;
  const m2 = t.match(/\b(\d{1,2})\s*(am|pm|baje)\b/);
  if (!m2) return null;
  let h = Number(m2[1]);
  if (m2[2] === 'pm' && h < 12) h += 12;
  if (m2[2] === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:00`;
}

const one = (call: Call) => (r: Results) => (r.length ? null : call);
const res = (r: Results, name: string) => r.find((x) => x.name === name)?.result ?? {};
const say = (lang: Lang, en: string, hinglish?: string, hi?: string) =>
  lang === 'hi' && hi ? hi : lang === 'hinglish' && hinglish ? hinglish : en;

function editPlan(
  intent: string,
  kind: string,
  bookingRef: string | undefined,
  payload: Record<string, unknown>,
): Plan {
  return {
    intent,
    next(r) {
      if (!r.length) return { name: 'check_edit_rules', args: { kind, booking_id: bookingRef, payload } };
      if (r.length === 1 && res(r, 'check_edit_rules').mode !== 'blocked')
        return { name: 'quote_change', args: { kind, booking_id: bookingRef, payload } };
      return null;
    },
    reply(r, lang) {
      const check = res(r, 'check_edit_rules');
      const q = res(r, 'quote_change');
      if (check.mode === 'blocked') return String(check.reasonText ?? 'I can’t change this one.');
      if (q.mode === 'agent_led')
        return say(
          lang,
          `${q.reason} I've sent the request to your trip expert. You'll get a quote here, usually within 2 hours. Nothing is charged until you confirm.`,
          `${q.reason} Maine request aapke trip expert ko bhej di hai. Quote yahin aayega, aam taur par 2 ghante mein. Confirm karne tak kuch charge nahi hoga.`,
        );
      if (q.mode === 'self_serve') {
        const diff = Number(q.diff_paise ?? 0);
        const price =
          diff > 0
            ? `It's ${q.difference} extra, taxes included.`
            : diff < 0
              ? `You'll get ${String(q.difference).replace('−', '')} back.`
              : 'No extra cost.';
        return say(
          lang,
          `Here's the price for ${q.item}. ${price} Tap confirm when you're ready — nothing changes until you do.`,
          `${q.item} ka price yeh raha. ${price} Ready ho to confirm tap karein — tab tak kuch nahi badlega.`,
        );
      }
      return 'Let me check that with our team.';
    },
  };
}

export function planFor(text: string): Plan {
  const t = text.toLowerCase();
  const city = cityIn(t);

  if (isHumanRequest(text))
    return {
      intent: 'human',
      next: one({
        name: 'escalate_to_human',
        args: {
          severity: 'SEV2',
          topic: 'human_request',
          summary: `Traveller asked for a person: "${text.slice(0, 140)}"`,
        },
      }),
      reply(r, lang) {
        const e = res(r, 'escalate_to_human');
        const who = e.agent_first_name ? String(e.agent_first_name) : 'someone';
        const wait = e.expected_wait_minutes ? `${e.expected_wait_minutes} min` : 'a few minutes';
        return say(
          lang,
          `I'm connecting you to ${who} from our team now. They'll reply in under ${wait}. You don't need to repeat anything.`,
          `Main abhi aapko hamari team ke ${who} se connect kar rahi hoon. ${wait} mein reply aayega. Kuch dobara batane ki zaroorat nahi.`,
          `मैं आपको अभी हमारी टीम के ${who} से जोड़ रही हूँ। ${wait} में जवाब आएगा। आपको कुछ दोबारा बताने की ज़रूरत नहीं।`,
        );
      },
    };

  if (/(change|move|shift|badal|reschedule|earlier|later|pehle|baad)/.test(t) && /(pick ?-?up)/.test(t)) {
    const time = parseTime(t);
    if (time) return editPlan('pickup_change', 'pickup_time', undefined, { new_time: time });
    return {
      intent: 'pickup_change_ask',
      next: one({ name: 'get_driver_status', args: {} }),
      reply(r) {
        const d = res(r, 'get_driver_status');
        return d.found
          ? `Your pickup is at ${d.pickup_local} on ${d.day}. What time would you like instead? I can move it up to 3 hours either way.`
          : "I couldn't find a pickup on your plan. Want me to ask our team?";
      },
    };
  }
  if (
    /(extra|one more|another|ek aur|1 more) (night|raat)|stay (one|a|1) (more|extra) night|extend (our|my) stay/.test(
      t,
    )
  )
    return editPlan('extra_night', 'extra_night', city, { nights: 1 });
  if (/upgrade/.test(t)) return editPlan('room_upgrade', 'room_upgrade', city, {});
  if (/\bcancel\b/.test(t) && !/policy|refund/.test(t))
    return editPlan(
      'cancel_activity',
      'cancel_activity',
      text.replace(/cancel|please|the|my/gi, '').trim(),
      {},
    );

  if (/driver|gaadi|cab\b|ड्राइवर|where.*(pick ?up|car)|pick ?up kab|kab aayega/.test(t))
    return {
      intent: 'driver',
      next: one({ name: 'get_driver_status', args: {} }),
      reply(r, lang) {
        const d = res(r, 'get_driver_status');
        if (!d.found || !d.driverName)
          return say(
            lang,
            "I can't see a driver for your next transfer yet. Let me get our team to check.",
            'Agle transfer ke liye abhi driver ki details nahi dikh rahi. Main team se check karwati hoon.',
          );
        const first = String(d.driverName).split(' ')[0];
        const status = d.checkedIn
          ? say(
              lang,
              `${first} has checked in and is waiting.`,
              `${first} pahunch gaye hain aur wait kar rahe hain.`,
            )
          : d.etaMinutes != null
            ? say(
                lang,
                `${first} is about ${d.etaMinutes} min away.`,
                `${first} lagbhag ${d.etaMinutes} min door hain.`,
              )
            : '';
        return say(
          lang,
          `Your driver ${d.driverName} will meet you at ${d.meeting_point} at ${d.pickup_local}. ${d.vehicle ?? ''}, ${d.plate ?? ''}. ${status}`,
          `Aapke driver ${d.driverName} ${d.pickup_local} baje ${d.meeting_point} par milenge. ${d.vehicle ?? ''}, ${d.plate ?? ''}. ${status}`,
        )
          .replace(/\s+/g, ' ')
          .trim();
      },
    };

  if (/flight|udaan|उड़ान|\bgate\b|boarding/.test(t))
    return {
      intent: 'flight',
      next: one({ name: 'get_flight_status', args: {} }),
      reply(r, lang) {
        const f = res(r, 'get_flight_status');
        if (!f.found) return "I can't find a flight on your plan.";
        if (f.status === 'cancelled')
          return `${f.title} is cancelled. Our team is already on it — I'm bringing in a person now.`;
        if (Number(f.delayMinutes) > 0)
          return say(
            lang,
            `${f.title} is running ${f.delayMinutes} min late. I'll keep your pickup in step with it.`,
            `${f.title} ${f.delayMinutes} min late hai. Main aapka pickup bhi uske hisaab se rakhungi.`,
          );
        return say(
          lang,
          `${f.title} is on time — ${f.day}, ${f.scheduled_local}.${f.gate ? ` Gate ${f.gate}.` : ''}`,
          `${f.title} time par hai — ${f.day}, ${f.scheduled_local}.${f.gate ? ` Gate ${f.gate}.` : ''}`,
        );
      },
    };

  if (/weather|rain|mausam|barish|baarish|मौसम|forecast|temperature|garmi|thand/.test(t)) {
    const tomorrow = /tomorrow|\bkal\b|कल/.test(t);
    return {
      intent: 'weather',
      next: one({ name: 'get_weather', args: { date: tomorrow ? 'tomorrow' : 'today', city } }),
      reply(r, lang) {
        const w = res(r, 'get_weather');
        if (w.available === false) return "I couldn't get the forecast just now.";
        const rain = Number(w.rainProbabilityMax);
        const tip =
          rain >= 60
            ? say(
                lang,
                ' Carry an umbrella; plan indoor time in the afternoon.',
                ' Chhata saath rakhein; dopahar mein indoor plan behtar rahega.',
              )
            : '';
        return say(
          lang,
          `${tomorrow ? 'Tomorrow' : 'Today'} in ${w.city}: ${String(w.summary).toLowerCase()}, ${w.tempMaxC}°/${w.tempMinC}°, ${rain}% chance of rain.${tip}`,
          `${tomorrow ? 'Kal' : 'Aaj'} ${w.city} mein: ${String(w.summary).toLowerCase()}, ${w.tempMaxC}°/${w.tempMinC}°, baarish ka ${rain}% chance.${tip}`,
          `${tomorrow ? 'कल' : 'आज'} ${w.city} में: ${w.tempMaxC}°/${w.tempMinC}°, बारिश की ${rain}% संभावना।${tip}`,
        );
      },
    };
  }

  if (/\bveg|jain|food|restaurant|\beat\b|khana|khaana|dinner|lunch|breakfast|खाना/.test(t))
    return {
      intent: 'food',
      next: one({
        name: 'search_destination_info',
        args: { query: text, section: 'food', near_booking_id: city },
      }),
      reply(r) {
        const s = res(r, 'search_destination_info');
        const list = (
          (s.kit as { content: { restaurants?: { name: string; note: string }[] } }[] | undefined) ?? []
        ).flatMap((k) => k.content.restaurants ?? []);
        if (!list.length)
          return `I don't have food picks for ${s.city ?? 'this area'} yet. Want me to ask our team?`;
        const pref = s.food_pref === 'jain' ? 'Jain' : s.food_pref === 'veg' ? 'vegetarian' : '';
        return `Here are ${pref ? `${pref} ` : ''}places near ${s.city} (sample listings): ${list
          .slice(0, 3)
          .map((x) => x.name)
          .join(', ')}. Tap one to open it in Maps.`;
      },
    };

  const section = /forex|currency|rupiah|\bbaht\b|dirham|\batm\b|\bcash\b|exchange rate/.test(t)
    ? 'forex'
    : /\bplugs?\b|socket|charger|adapter/.test(t)
      ? 'plugs'
      : /\btips?\b|tipping/.test(t)
        ? 'tipping'
        : /phrase|how do i say|\blanguage\b|bahasa/.test(t)
          ? 'phrases'
          : /etiquette|temple|\bdress\b|\bwear\b/.test(t)
            ? 'etiquette'
            : /\b(e?sim|wifi|internet)\b/.test(t)
              ? 'connectivity'
              : null;
  if (section)
    return {
      intent: section,
      next: one({ name: 'search_destination_info', args: { query: text, section } }),
      reply(r) {
        const s = res(r, 'search_destination_info');
        const k = (s.kit as { content: Record<string, unknown> }[] | undefined)?.[0]?.content;
        if (!k) return answerFromKnowledge(s);
        const tips = (k.tips as string[] | undefined) ?? [];
        const head = [k.currency, k.rateHint, k.type, k.voltage].filter(Boolean).join(' · ');
        return [head, ...tips.slice(0, 3)].filter(Boolean).join('\n• ').trim() || answerFromKnowledge(s);
      },
    };

  if (/today|\baaj\b|आज|plan for|schedule|itinerary|what.*(next|now)/.test(t))
    return {
      intent: 'today',
      next: one({ name: 'get_trip_context', args: {} }),
      reply(r) {
        const c = res(r, 'get_trip_context') as {
          phase?: string;
          today?: { time: string; title: string }[];
          tomorrow?: { time: string; title: string }[];
          trip?: { startDate: string };
        };
        if (c.phase === 'pre_trip')
          return `Your trip starts on ${c.trip?.startDate}. Nothing is booked for today — a good day to finish your checklist.`;
        if (!c.today?.length)
          return c.tomorrow?.length
            ? `Nothing booked today — a free day. Tomorrow: ${c.tomorrow.map((b) => `${b.time} ${b.title}`).join('; ')}.`
            : 'Nothing booked today — a free day to relax.';
        return `Today: ${c.today.map((b) => `${b.time} ${b.title}`).join('; ')}.`;
      },
    };

  if (/voucher|address|hotel|check.?in|check.?out|confirmation|booking|villa|resort|kahan ruk/.test(t))
    return {
      intent: 'booking',
      next: one({
        name: 'get_booking_details',
        args: {
          booking_id: city ?? text,
          type: /hotel|check|villa|resort|ruk/.test(t) ? 'hotel' : undefined,
        },
      }),
      reply(r) {
        const b = (res(r, 'get_booking_details').booking ?? null) as Record<string, string> | null;
        if (!b) return "I couldn't find that booking. Want me to ask our team?";
        if (b.type === 'hotel')
          return `${b.title}: ${b.address_en}. Check-in ${b.day}, ${b.start_local}. Your voucher is saved in the app — tap the card.`;
        return `${b.title} — ${b.day}, ${b.start_local}${b.location ? ` at ${b.location}` : ''}. Tap the card for the voucher.`;
      },
    };

  if (/things to do|suggest|ideas|activit|kya karein|kya kare|what can we do/.test(t))
    return {
      intent: 'addons',
      next: one({ name: 'list_addons', args: { city } }),
      reply(r) {
        const a = res(r, 'list_addons');
        if (!a.allowed) return "Let's sort out the open issue first — I'll share ideas after.";
        const items = (a.items as { title: string; price_per_person: string }[]) ?? [];
        return items.length
          ? `A few ideas in ${a.city}: ${items.map((i) => `${i.title} (${i.price_per_person} pp)`).join('; ')}.`
          : `I don't have extra activities for ${a.city} right now.`;
      },
    };

  if (/refer|friend|invite|circle|code/.test(t))
    return {
      intent: 'referral',
      next: one({ name: 'get_referral_link', args: {} }),
      reply(r) {
        const x = res(r, 'get_referral_link');
        return x.allowed
          ? `Your Travel Circle code is ${x.code}. ${x.reward}`
          : 'Your Travel Circle link opens up after your trip — I’ll remind you.';
      },
    };

  if (/\brate\b|review|feedback/.test(t))
    return {
      intent: 'feedback',
      next: one({ name: 'create_feedback_prompt', args: { booking_id: text } }),
      reply(r) {
        const x = res(r, 'create_feedback_prompt');
        return x.ended
          ? 'Thank you! It takes three taps.'
          : 'You can rate it once it’s done — I’ll remind you.';
      },
    };

  return {
    intent: 'fallback',
    next: one({ name: 'search_destination_info', args: { query: text } }),
    reply: (r) => answerFromKnowledge(res(r, 'search_destination_info')),
  };
}

function answerFromKnowledge(s: Record<string, unknown>): string {
  const kb = (s.knowledge as { content: string; similarity: number; is_sample: boolean }[] | undefined) ?? [];
  const best = kb[0];
  if (best && best.similarity >= 0.25) {
    const first = best.content
      .split(/(?<=[.!?])\s/)
      .slice(0, 2)
      .join(' ');
    return `${first}${best.is_sample ? ' (sample listing)' : ''}`;
  }
  return "I'm not sure about that one, and I'd rather not guess. Want me to bring in a person from our team?";
}

/** Rounds since the last user message. */
function turnState(messages: ChatMessage[]) {
  let i = messages.length - 1;
  while (i >= 0 && messages[i]!.role !== 'user') i--;
  const user = messages[i]?.text ?? '';
  const after = messages.slice(i + 1);
  const results: Results = after
    .filter((m) => m.role === 'tool')
    .map((m) => ({ name: m.toolName!, result: (m.toolResult ?? {}) as Record<string, unknown> }));
  return { user, results };
}

export function mockLLM(): LLMAdapter {
  return {
    name: 'mock',
    async *chatStream(req: ChatRequest): AsyncIterable<ChatChunk> {
      const { user, results } = turnState(req.messages);
      const plan = planFor(user);
      const call = plan.next(results);
      if (call) {
        yield { type: 'function_call', id: `mock-${results.length}`, name: call.name, args: call.args };
      } else {
        const lang = triage(user).language;
        const text = plan.reply(results, lang);
        for (const w of text.split(/(?<= )/)) yield { type: 'text', delta: w };
      }
      yield {
        type: 'usage',
        model: 'mock',
        inputTokens: Math.ceil((req.system.length + user.length) / 4),
        outputTokens: 20,
      };
    },
    async classify<T>(prompt: string, schema: ZodType<T>): Promise<T> {
      const r = triage(prompt);
      return schema.parse({
        severity: fallbackSeverity(r),
        topic: detectTopic(prompt),
        sentiment: 'neutral',
        language: r.language,
        needs_human: r.needsHuman,
      });
    },
    async embed(texts) {
      return texts.map((t) => hashEmbed(t));
    },
  };
}
