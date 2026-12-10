import { GoogleGenAI, HarmBlockThreshold, HarmCategory, type Content, type Part } from '@google/genai';
import { z, type ZodType } from 'zod';
import type { ChatChunk, ChatMessage, ChatRequest, LLMAdapter } from './types';

export interface GeminiConfig {
  apiKey: string;
  smartModel: string;
  fastModel: string;
  embedModel: string;
  embedDims?: number;
}

/**
 * Gemini via @google/genai: function calling (smart model), JSON mode (fast model), embeddings (768 dims).
 * Safety: medical/emergency words must not get a traveller's message blocked, so thresholds are relaxed to
 * BLOCK_ONLY_HIGH; a blocked response surfaces as a `blocked` chunk and the agent falls back to escalation.
 */
export function geminiLLM(cfg: GeminiConfig): LLMAdapter {
  const ai = new GoogleGenAI({ apiKey: cfg.apiKey });
  const safetySettings = [
    HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    HarmCategory.HARM_CATEGORY_HARASSMENT,
    HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  ].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH }));

  function toContents(messages: ChatMessage[]): Content[] {
    const out: Content[] = [];
    for (const m of messages) {
      if (m.role === 'user') out.push({ role: 'user', parts: [{ text: m.text ?? '' }] });
      else if (m.role === 'model') {
        if (m.raw) out.push({ role: 'model', parts: m.raw as Part[] });
        else if (m.text) out.push({ role: 'model', parts: [{ text: m.text }] });
      } else if (m.role === 'tool') {
        const part: Part = {
          functionResponse: { id: m.toolCallId, name: m.toolName, response: { result: m.toolResult } },
        };
        const last = out[out.length - 1];
        // Consecutive function responses belong in one user turn.
        if (last?.role === 'user' && last.parts?.every((p) => p.functionResponse)) last.parts.push(part);
        else out.push({ role: 'user', parts: [part] });
      }
    }
    return out;
  }

  return {
    name: 'gemini',
    async *chatStream(req: ChatRequest): AsyncIterable<ChatChunk> {
      const stream = await ai.models.generateContentStream({
        model: cfg.smartModel,
        contents: toContents(req.messages),
        config: {
          systemInstruction: req.system,
          tools: [
            {
              functionDeclarations: req.tools.map((t) => ({
                name: t.name,
                description: t.description,
                parametersJsonSchema: t.parameters,
              })),
            },
          ],
          maxOutputTokens: req.maxOutputTokens ?? 1024,
          safetySettings,
        },
      });
      const parts: Part[] = [];
      let usage: { in: number; out: number } | null = null;
      for await (const chunk of stream) {
        const cand = chunk.candidates?.[0];
        if (
          cand?.finishReason &&
          ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(String(cand.finishReason))
        ) {
          yield { type: 'blocked', reason: String(cand.finishReason) };
          return;
        }
        for (const p of cand?.content?.parts ?? []) {
          parts.push(p);
          if (p.thought) continue;
          if (p.text) yield { type: 'text', delta: p.text };
          if (p.functionCall?.name)
            yield {
              type: 'function_call',
              id: p.functionCall.id ?? `${p.functionCall.name}-${parts.length}`,
              name: p.functionCall.name,
              args: (p.functionCall.args ?? {}) as Record<string, unknown>,
            };
        }
        if (chunk.usageMetadata)
          usage = {
            in: chunk.usageMetadata.promptTokenCount ?? 0,
            out:
              (chunk.usageMetadata.candidatesTokenCount ?? 0) + (chunk.usageMetadata.thoughtsTokenCount ?? 0),
          };
        if (chunk.promptFeedback?.blockReason) {
          yield { type: 'blocked', reason: String(chunk.promptFeedback.blockReason) };
          return;
        }
      }
      yield { type: 'model_turn', raw: parts };
      if (usage)
        yield { type: 'usage', model: cfg.smartModel, inputTokens: usage.in, outputTokens: usage.out };
    },

    async classify<T>(prompt: string, schema: ZodType<T>): Promise<T> {
      const res = await ai.models.generateContent({
        model: cfg.fastModel,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: z.toJSONSchema(schema),
          safetySettings,
          maxOutputTokens: 256,
        },
      });
      return schema.parse(JSON.parse(res.text ?? '{}'));
    },

    async embed(texts) {
      if (!texts.length) return [];
      const res = await ai.models.embedContent({
        model: cfg.embedModel,
        contents: texts,
        config: { outputDimensionality: cfg.embedDims ?? 768 },
      });
      // Truncated (MRL) embeddings must be re-normalised for cosine search.
      return (res.embeddings ?? []).map((e) => {
        const v = e.values ?? [];
        const n = Math.hypot(...v) || 1;
        return v.map((x) => x / n);
      });
    },
  };
}
