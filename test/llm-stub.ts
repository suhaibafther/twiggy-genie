import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A tiny local stand-in for an OpenAI-compatible LLM endpoint
 * (NVIDIA by default in production; Gemini by env config).
 *
 * It speaks just enough of the chat-completions streaming format to
 * test Genie's LLM agent without a real API key: scripted tool calls
 * and text, streamed as SSE chunks, with every request captured so
 * tests can assert exactly what was sent back to the "model"
 * (thought signatures included). This is a test double, never a
 * source of real-model numbers.
 */

export interface StubToolCall {
  name: string;
  args?: Record<string, unknown>;
  /** Sent as tool_calls[].extra_content, where Gemini puts thought signatures. */
  extraContent?: unknown;
}

export interface StubResponse {
  /** Non-200 simulates provider errors such as 429 quota. */
  status?: number;
  text?: string;
  toolCalls?: StubToolCall[];
  delayMs?: number;
  /** Extra fields merged into the first streamed delta, as Gemini may send. */
  extraDeltaFields?: Record<string, unknown>;
  usage?: { prompt_tokens: number; completion_tokens: number };
}

export interface CapturedRequest {
  authorization: string | undefined;
  body: Record<string, unknown>;
}

export interface LlmStub {
  /** Base URL shaped like the real one: .../v1/ */
  baseUrl: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
}

type StubHandler = (
  body: Record<string, unknown>,
  requestIndex: number,
) => StubResponse | Promise<StubResponse>;

function sseChunk(payload: Record<string, unknown>): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export async function startLlmStub(handler: StubHandler): Promise<LlmStub> {
  const requests: CapturedRequest[] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString();
    });
    req.on("end", () => {
      void (async () => {
        const body = JSON.parse(raw) as Record<string, unknown>;
        const index = requests.length;
        requests.push({ authorization: req.headers.authorization, body });
        const spec = await handler(body, index);
        if (spec.delayMs) await new Promise((r) => setTimeout(r, spec.delayMs));
        if (spec.status && spec.status !== 200) {
          res.writeHead(spec.status, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "stubbed provider error" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        // First delta: role, plus any extra fields a provider might add.
        res.write(
          sseChunk({
            choices: [
              {
                index: 0,
                delta: { role: "assistant", content: "", ...(spec.extraDeltaFields ?? {}) },
                finish_reason: null,
              },
            ],
          }),
        );
        // Tool calls stream in fragments, like the real API: the
        // arguments JSON arrives in pieces and must be reassembled,
        // while extra_content (thought signature) rides along whole.
        (spec.toolCalls ?? []).forEach((call, i) => {
          const argsJson = JSON.stringify(call.args ?? {});
          const half = Math.ceil(argsJson.length / 2);
          const base = {
            index: i,
            id: `call_${index}_${i}`,
            type: "function",
            ...(call.extraContent !== undefined ? { extra_content: call.extraContent } : {}),
          };
          res.write(
            sseChunk({
              choices: [
                {
                  index: 0,
                  delta: {
                    tool_calls: [
                      { ...base, function: { name: call.name, arguments: argsJson.slice(0, half) } },
                    ],
                  },
                  finish_reason: null,
                },
              ],
            }),
          );
          res.write(
            sseChunk({
              choices: [
                {
                  index: 0,
                  delta: { tool_calls: [{ index: i, function: { arguments: argsJson.slice(half) } }] },
                  finish_reason: null,
                },
              ],
            }),
          );
        });
        if (spec.text) {
          const half = Math.ceil(spec.text.length / 2);
          for (const piece of [spec.text.slice(0, half), spec.text.slice(half)]) {
            if (piece) {
              res.write(
                sseChunk({ choices: [{ index: 0, delta: { content: piece }, finish_reason: null }] }),
              );
            }
          }
        }
        res.write(
          sseChunk({
            choices: [
              {
                index: 0,
                delta: {},
                finish_reason: spec.toolCalls?.length ? "tool_calls" : "stop",
              },
            ],
          }),
        );
        if (spec.usage) {
          res.write(
            sseChunk({
              choices: [],
              usage: {
                ...spec.usage,
                total_tokens: spec.usage.prompt_tokens + spec.usage.completion_tokens,
              },
            }),
          );
        }
        res.write("data: [DONE]\n\n");
        res.end();
      })().catch(() => {
        res.writeHead(500);
        res.end();
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    baseUrl: `http://127.0.0.1:${port}/v1/`,
    requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** Messages array from a captured request body, for assertions. */
export function requestMessages(req: CapturedRequest | undefined): Record<string, unknown>[] {
  if (!req) throw new Error("expected a captured request");
  return req.body.messages as Record<string, unknown>[];
}

/** The tool-result messages in a captured request, parsed back to objects. */
export function toolResults(req: CapturedRequest | undefined): Record<string, unknown>[] {
  return requestMessages(req)
    .filter((m) => m.role === "tool")
    .map((m) => JSON.parse(m.content as string) as Record<string, unknown>);
}
