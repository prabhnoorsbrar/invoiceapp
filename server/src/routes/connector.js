import { Router } from "express";
import crypto from "node:crypto";
import ApiKey from "../models/ApiKey.js";
import { asyncHandler } from "../utils/errors.js";
import { requireAuth, requireRole } from "../utils/auth.js";
import { validate, schemas } from "../utils/validate.js";
import { baseUrl } from "../utils/links.js";
import { hashKey } from "../mcp/auth.js";

const r = Router();
r.use(requireAuth, requireRole("admin"));

r.get("/", asyncHandler(async (req, res) => {
  const keys = await ApiKey.find({ companyId: req.user.companyId })
    .select("label createdAt lastUsedAt")
    .sort({ createdAt: -1 })
    .lean();
  res.json({ url: `${baseUrl(req)}/mcp`, keys });
}));

r.post("/keys", validate(schemas.createKey), asyncHandler(async (req, res) => {
  const key = `inv_${crypto.randomBytes(32).toString("base64url")}`;
  const row = await ApiKey.create({
    companyId: req.user.companyId,
    userId: req.user.uid,
    label: req.body.label,
    keyHash: hashKey(key),
  });
  res.json({ key, row: { _id: row._id, label: row.label, createdAt: row.createdAt } });
}));

r.delete("/keys/:id", validate(schemas.idParam, "params"), asyncHandler(async (req, res) => {
  await ApiKey.deleteOne({ _id: req.params.id, companyId: req.user.companyId });
  res.json({ ok: true });
}));

export default r;
