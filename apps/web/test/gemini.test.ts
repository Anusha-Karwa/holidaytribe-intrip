import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { geminiLLM } from '@/lib/adapters/gemini';
import type { ChatChunk } from '@/lib/adapters/types';
import { TOOL_DECLARATIONS } from '@/lib/ai/tools';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Fake Gemini REST: records requests, answers with SSE or JSON. */
function fakeGemini(responses: unknown[][]) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  let i = 0;
  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url instanceof Request ? url.url : url);
    calls.push({ url: u, body: JSON.parse(String(init?.body ?? '{}')) });
    const chunks = responses[i++] ?? [];
    if (u.includes('streamGenerateContent')) {
      const sse = chunks.map((c) => `data: ${JSON.stringify(c)}\r\n\r\n`).join('');
      return new Response(sse, { headers: { 'content-type': 'text/event-stream' } });
    }
    return new Response(JSON.stringify(chunks[0]), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

const cfg = {
  apiKey: 'test-key',
  smartModel: 'gemini-smart',
  fastModel: 'gemini-fast',
  embedModel: 'gemini-embedding-001',
};
const collect = async (it: AsyncIterable<ChatChunk>) => {
  const out: ChatChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
};

describe('Gemini adapter (faked HTTP)', () => {
  it('sends tools + system prompt, yields function calls, replays thought signatures', async () => {
    const calls = fakeGemini([
      [
        {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    functionCall: { name: 'get_driver_status', args: {}, id: 'fc1' },
                    thoughtSignature: 'sig-abc',
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 5 },
        },
      ],
      [
        { candidates: [{ content: { role: 'model', parts: [{ text: 'Your driver Made ' }] } }] },
        {
          candidates: [
            { content: { role: 'model', parts: [{ text: 'is waiting.' }] }, finishReason: 'STOP' },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 8 },
        },
      ],
    ]);
    const llm = geminiLLM(cfg);
    const r1 = await collect(
      llm.chatStream({
        system: 'You are Avni',
        messages: [{ role: 'user', text: 'where is my driver' }],
        tools: TOOL_DECLARATIONS,
      }),
    );
    expect(r1).toContainEqual({ type: 'function_call', id: 'fc1', name: 'get_driver_status', args: {} });
    expect(r1).toContainEqual({ type: 'usage', model: 'gemini-smart', inputTokens: 100, outputTokens: 5 });
    const raw = (r1.find((c) => c.type === 'model_turn') as { raw: unknown }).raw;

    const body1 = calls[0]!.body as {
      systemInstruction: { parts: { text: string }[] };
      tools: { functionDeclarations: { name: string }[] }[];
      safetySettings: { threshold: string }[];
    };
    expect(calls[0]!.url).toContain('gemini-smart:streamGenerateContent');
    expect(body1.systemInstruction.parts[0]!.text).toBe('You are Avni');
    expect(body1.tools[0]!.functionDeclarations.map((f) => f.name)).toHaveLength(13);
    expect(body1.safetySettings.every((s) => s.threshold === 'BLOCK_ONLY_HIGH')).toBe(true);

    const r2 = await collect(
      llm.chatStream({
        system: 'You are Avni',
        tools: TOOL_DECLARATIONS,
        messages: [
          { role: 'user', text: 'where is my driver' },
          { role: 'model', raw },
          {
            role: 'tool',
            toolName: 'get_driver_status',
            toolCallId: 'fc1',
            toolResult: { driverName: 'Made Wirawan' },
          },
        ],
      }),
    );
    expect(
      r2
        .filter((c) => c.type === 'text')
        .map((c) => (c as { delta: string }).delta)
        .join(''),
    ).toBe('Your driver Made is waiting.');
    const contents = (calls[1]!.body as { contents: { role: string; parts: Record<string, unknown>[] }[] })
      .contents;
    expect(contents[1]!.parts[0]).toMatchObject({
      thoughtSignature: 'sig-abc',
      functionCall: { name: 'get_driver_status' },
    });
    expect(contents[2]).toMatchObject({
      role: 'user',
      parts: [
        {
          functionResponse: {
            name: 'get_driver_status',
            id: 'fc1',
            response: { result: { driverName: 'Made Wirawan' } },
          },
        },
      ],
    });
  });

  it('reports a safety block', async () => {
    fakeGemini([[{ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }]]);
    const r = await collect(
      geminiLLM(cfg).chatStream({ system: 's', messages: [{ role: 'user', text: 'x' }], tools: [] }),
    );
    expect(r).toContainEqual({ type: 'blocked', reason: 'SAFETY' });
  });

  it('classify uses JSON mode on the fast model', async () => {
    const calls = fakeGemini([
      [{ candidates: [{ content: { parts: [{ text: '{"severity":"SEV3","topic":"hotel"}' }] } }] }],
    ]);
    const r = await geminiLLM(cfg).classify(
      'AC broken',
      z.object({ severity: z.string(), topic: z.string() }),
    );
    expect(r).toEqual({ severity: 'SEV3', topic: 'hotel' });
    expect(calls[0]!.url).toContain('gemini-fast:generateContent');
    expect(
      (calls[0]!.body as { generationConfig: { responseMimeType: string } }).generationConfig
        .responseMimeType,
    ).toBe('application/json');
  });

  it('embeddings are 768-d request and re-normalised', async () => {
    const calls = fakeGemini([[{ embeddings: [{ values: [3, 4] }] }]]);
    const [v] = await geminiLLM(cfg).embed(['hello']);
    expect(v).toEqual([0.6, 0.8]);
    expect(JSON.stringify(calls[0]!.body)).toContain('768');
  });
});
