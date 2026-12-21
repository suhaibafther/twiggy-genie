import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import type { Commerce } from "./commerce.js";
import { runTool, TOOLS } from "./tools.js";
import { CommerceError, type User } from "./types.js";

/**
 * MCP server over Streamable HTTP at /mcp.
 *
 * Stateless mode with JSON responses: a fresh server + transport per
 * request, user resolved from the Authorization: Bearer token minted
 * by POST /api/eval/token. Stateless keeps free-tier deployment simple
 * (no session affinity) and JSON responses survive proxies that mishandle
 * SSE. Per-user state lives in the commerce core, not the MCP session.
 *
 * Honest limit: this server cannot see whether a human said yes to an
 * outside assistant. Tool descriptions require user approval, and the
 * confirmation-id rules (bound to user + exact cart, expiring,
 * single-use, second confirmation above limits) are enforced in code.
 */
export function createMcpHandler(commerce: Commerce) {
  return async (req: Request, res: Response): Promise<void> => {
    let user: User;
    try {
      const header = req.headers.authorization ?? "";
      const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
      user = await commerce.userForToken(token);
    } catch (err) {
      const message = err instanceof CommerceError ? err.message : "Unauthorized";
      res.status(401).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: `${message} Get a token from POST /api/eval/token.` },
        id: null,
      });
      return;
    }

    const server = new McpServer({ name: "twiggy-genie", version: "0.1.0" });
    for (const tool of TOOLS) {
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: tool.inputSchema },
        async (args: Record<string, unknown>) => {
          const out = await runTool(commerce, user, tool.name, args ?? {});
          if (!out.ok) {
            return {
              isError: true,
              content: [
                { type: "text" as const, text: JSON.stringify({ error: out.error, code: out.code }) },
              ],
            };
          }
          return { content: [{ type: "text" as const, text: JSON.stringify(out.result) }] };
        },
      );
    }

    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  };
}
