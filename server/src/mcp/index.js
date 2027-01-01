import { Router } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { asyncHandler } from "../utils/errors.js";
import { baseUrl } from "../utils/links.js";
import { requireKey } from "./auth.js";
import { buildServer } from "./tools.js";

const r = Router();

// Stateless: each call gets its own server, so restarts and redeploys never drop a session.
r.post("/", requireKey, asyncHandler(async (req, res) => {
  const server = buildServer({ user: req.user, base: baseUrl(req) });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}));

r.all("/", (_req, res) => res.set("Allow", "POST").status(405).json({ error: "Method not allowed" }));

export default r;
