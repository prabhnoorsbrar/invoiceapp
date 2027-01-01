import crypto from "node:crypto";
import ApiKey from "../models/ApiKey.js";
import User from "../models/User.js";
import { asyncHandler } from "../utils/errors.js";

export const hashKey = (key) => crypto.createHash("sha256").update(key).digest("hex");

// The role is read from the account on every call, so removing someone takes effect at once.
export const requireKey = asyncHandler(async (req, res, next) => {
  const key = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const row = key && (await ApiKey.findOne({ keyHash: hashKey(key) }).lean());
  const user = row && (await User.findOne({ _id: row.userId, companyId: row.companyId }).lean());
  if (!user) {
    res.set("WWW-Authenticate", "Bearer");
    return res.status(401).json({ error: "Missing or invalid connector key" });
  }
  if (!["admin", "finance"].includes(user.role)) return res.status(403).json({ error: "Forbidden" });
  await ApiKey.updateOne({ _id: row._id }, { lastUsedAt: new Date() });
  req.user = { uid: String(user._id), companyId: String(user.companyId), role: user.role };
  next();
});
