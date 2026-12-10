import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';
import type { ChatEvent, ChatRequest } from '@ht/shared';
import { OfflineError } from '../lib/api';
import { API_URL } from '../lib/config';
import { useApp } from '../stores/app';
import { useAuth } from '../stores/auth';

/** Split a stream of text chunks into NDJSON events. Exported for tests. */
export function ndjsonParser(onEvent: (e: ChatEvent) => void) {
  let buf = '';
  return {
    push(chunk: string) {
      buf += chunk;
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) {
          try {
            onEvent(JSON.parse(line) as ChatEvent);
          } catch {
            /* ignore a malformed line */
          }
        }
      }
    },
    end() {
      if (buf.trim()) this.push('\n');
    },
  };
}

/** POST /api/avni/chat and stream events (expo/fetch streams on native; global fetch on web). */
export async function streamAvni(
  req: ChatRequest,
  onEvent: (e: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (useApp.getState().forceOffline) throw new OfflineError();
  const token = useAuth.getState().accessToken;
  const f = (Platform.OS === 'web' ? globalThis.fetch : expoFetch) as typeof globalThis.fetch;
  let res: Response;
  try {
    res = await f(`${API_URL}/api/avni/chat`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/x-ndjson',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(req),
      signal,
    });
  } catch {
    throw new OfflineError();
  }
  if (!res.ok || !res.body) throw new Error(`chat_failed_${res.status}`);
  const parser = ndjsonParser(onEvent);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parser.push(dec.decode(value, { stream: true }));
  }
  parser.end();
}
