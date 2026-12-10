import { beforeAll, describe, expect, it } from 'vitest';
import { TRIP_IDS } from '@ht/db/seed';
import { POST as createTicket } from '@/app/api/tickets/route';
import { GET as getTicket } from '@/app/api/tickets/[id]/route';
import { POST as addMessage } from '@/app/api/tickets/[id]/messages/route';
import { GET as listTickets } from '@/app/api/trips/[id]/tickets/route';
import { getDbHandle } from '@/lib/db';
import { ctx, loginAs, req } from './helpers';

let priya: string, arjun: string;
beforeAll(async () => {
  await getDbHandle();
  [priya, arjun] = await Promise.all([loginAs('priya'), loginAs('arjun')]);
});

const post = (body: unknown, token = priya) => createTicket(req('/api/tickets', { token, body }), undefined);

describe('tickets', () => {
  it('SOS creates a SEV1 ticket with location, a 60 s SLA and a fixed safety reply', async () => {
    const res = await post({
      tripId: TRIP_IDS.bali,
      issue: 'sos',
      lat: -8.5,
      lng: 115.26,
      clientMessageId: 'sos-test-0001',
    });
    expect(res.status).toBe(201);
    const { ticket } = await res.json();
    expect(ticket).toMatchObject({
      severity: 'SEV1',
      channel: 'sos',
      status: 'waiting_human',
      lastKnownLat: -8.5,
    });
    expect(new Date(ticket.slaDueAt).getTime() - Date.now()).toBeLessThanOrEqual(60_000);
    const full = await (
      await getTicket(req(`/api/tickets/${ticket.id}`, { token: priya }), ctx({ id: ticket.id }))
    ).json();
    expect(full.messages.map((m: { sender: string }) => m.sender)).toEqual(['traveller', 'system']);
    expect(full.messages[1].body).toMatch(/within 5 minutes/);
    expect(full.messages[1].body).toMatch(/112/);
  });

  it('is idempotent on clientMessageId (outbox retries)', async () => {
    const body = {
      tripId: TRIP_IDS.bali,
      issue: 'hotel',
      text: 'AC not working',
      clientMessageId: 'dedupe-test-0001',
    };
    const a = await (await post(body)).json();
    const res = await post(body);
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.duplicate).toBe(true);
    expect(b.ticket.id).toBe(a.ticket.id);
  });

  it('help issue severity is raised by the text', async () => {
    const { ticket } = await (
      await post({ tripId: TRIP_IDS.bali, issue: 'change', text: 'my son is injured, need hospital' })
    ).json();
    expect(ticket.severity).toBe('SEV1');
    const { ticket: t2 } = await (
      await post({ tripId: TRIP_IDS.bali, issue: 'change', text: 'can we move dinner' })
    ).json();
    expect(t2.severity).toBe('SEV3');
    expect(t2.status).toBe('waiting_human'); // Help sheet = "send to our team"
  });

  it('non-members cannot open or read tickets', async () => {
    expect((await post({ tripId: TRIP_IDS.bali, issue: 'other' }, arjun)).status).toBe(403);
    const { ticket } = await (await post({ tripId: TRIP_IDS.bali, issue: 'other', text: 'question' })).json();
    expect(
      (await getTicket(req(`/api/tickets/${ticket.id}`, { token: arjun }), ctx({ id: ticket.id }))).status,
    ).toBe(403);
  });

  it('follow-up messages de-dupe and can raise severity', async () => {
    const { ticket } = await (
      await post({ tripId: TRIP_IDS.bali, issue: 'other', text: 'question about towels' })
    ).json();
    expect(ticket.severity).toBe('SEV3');
    const m = { body: 'actually someone stole our bag', clientMessageId: 'followup-0001' };
    const r1 = await addMessage(
      req(`/api/tickets/${ticket.id}/messages`, { token: priya, body: m }),
      ctx({ id: ticket.id }),
    );
    expect(r1.status).toBe(201);
    expect((await r1.json()).ticket.severity).toBe('SEV1');
    const r2 = await addMessage(
      req(`/api/tickets/${ticket.id}/messages`, { token: priya, body: m }),
      ctx({ id: ticket.id }),
    );
    expect((await r2.json()).duplicate).toBe(true);
  });

  it('lists the trip tickets', async () => {
    const r = await listTickets(
      req(`/api/trips/${TRIP_IDS.bali}/tickets`, { token: priya }),
      ctx({ id: TRIP_IDS.bali }),
    );
    expect((await r.json()).tickets.length).toBeGreaterThan(3);
  });
});
