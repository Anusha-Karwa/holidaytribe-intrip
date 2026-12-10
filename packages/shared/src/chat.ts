import { z } from 'zod';

/** UI cards Avni can attach to a message (BUILD_SPEC §8.2). */
export type UiCard =
  | {
      type: 'booking_card';
      bookingId: string;
      title: string;
      subtitle?: string;
      startAt?: string;
      status?: string;
    }
  | {
      type: 'price_card';
      editId: string;
      item: string;
      oldPricePaise: number;
      newPricePaise: number;
      diffPaise: number;
      expiresAt?: string | null;
      inclusions?: string[];
      terms?: string | null;
    }
  | {
      type: 'escalation_card';
      ticketId: string;
      severity: string;
      agentName?: string | null;
      slaMinutes?: number | null;
    }
  | {
      type: 'list_card';
      title: string;
      items: { title: string; subtitle?: string; url?: string; addonId?: string; pricePaise?: number }[];
    }
  | { type: 'checklist_card'; title: string; items: { label: string; done: boolean }[] }
  | {
      type: 'confirm_card';
      title: string;
      body: string;
      action: {
        label: string;
        kind: 'request_edit' | 'open_url' | 'share_referral';
        payload?: Record<string, unknown>;
      };
    };

/** NDJSON events streamed by POST /api/avni/chat. */
export type ChatEvent =
  | { type: 'start'; messageId: string }
  | { type: 'tool'; name: string }
  | { type: 'text'; delta: string }
  | { type: 'card'; card: UiCard }
  | {
      type: 'done';
      messageId: string;
      ticketId?: string | null;
      severity?: string | null;
      usage?: { input: number; output: number };
    }
  | { type: 'error'; message: string };

export const chatRequestSchema = z.object({
  tripId: z.guid(),
  message: z.string().trim().min(1).max(2000),
  clientMessageId: z.string().min(8).max(64),
  /** A Help-sheet chip or quick action, e.g. "talk_to_person". */
  intent: z.string().max(40).optional(),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;
