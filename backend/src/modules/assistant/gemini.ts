import { ApiError, GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';

/**
 * Step 11: ALL the Gemini code lives in this one file (a rule from the roadmap).
 * The rest of the app only knows the small `ChatModel` interface below, so:
 *   - tests can use a pretend model (no internet, no quota used), and
 *   - switching to another AI provider later means changing only this file.
 */

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface ChatModel {
  /** Yields the answer piece by piece ("streaming"), so the visitor sees words appear at once. */
  stream(args: { system: string; history: ChatTurn[]; question: string; signal: AbortSignal }): AsyncIterable<string>;
}

/** Errors the visitor can understand. Everything else becomes "something went wrong". */
export class AssistantError extends Error {
  constructor(public readonly kind: 'busy' | 'failed') {
    super(kind);
  }
}

function geminiModel(apiKey: string, model: string): ChatModel {
  const ai = new GoogleGenAI({ apiKey });
  return {
    async *stream({ system, history, question, signal }) {
      try {
        const response = await ai.models.generateContentStream({
          model,
          // The conversation so far, then the new question. Gemini calls the assistant "model".
          contents: [
            ...history.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
            { role: 'user', parts: [{ text: question }] },
          ],
          config: {
            systemInstruction: system, // our rules + the knowledge sheet
            temperature: 0.3, // low = sticks to the facts, less "creative"
            maxOutputTokens: 600, // short answers, and a limit on cost
            abortSignal: signal, // stop if the visitor closes the chat
          },
        });
        for await (const chunk of response) {
          if (chunk.text) yield chunk.text;
        }
      } catch (err) {
        if (signal.aborted) return;
        // 429 = too many requests (the free quota is used up for now).
        if (err instanceof ApiError && (err.status === 429 || err.status === 503)) throw new AssistantError('busy');
        throw err;
      }
    },
  };
}

let override: ChatModel | null = null;

/** Tests call this to plug in a pretend model. Pass null to go back to the real one. */
export function setChatModel(model: ChatModel | null) {
  override = model;
}

/** The model to use, or null when no API key is set (then the assistant is hidden). */
export function getChatModel(): ChatModel | null {
  if (override) return override;
  if (!env.GEMINI_API_KEY) return null;
  return geminiModel(env.GEMINI_API_KEY, env.GEMINI_MODEL);
}
