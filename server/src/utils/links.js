import crypto from "node:crypto";

// Links that work without logging in, for putting in emails. Each is signed for one invoice
// and one purpose, so a client holding a PDF link can't reach anything else.
function signature(purpose, id) {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update(`invoice-link:${purpose}:${id}`)
    .digest("base64url");
}

export function isValidLink(purpose, id, sig) {
  const expected = Buffer.from(signature(purpose, id));
  const given = Buffer.from(String(sig));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

// PUBLIC_URL is optional; Render sets RENDER_EXTERNAL_URL itself.
export function baseUrl(req) {
  const url = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get("host")}`;
  return url.replace(/\/+$/, "");
}

export const pdfLink = (base, id) => `${base}/api/public/pdf/${id}/${signature("pdf", id)}`;
export const emailLink = (base, id, kind) => `${base}/api/public/email/${kind}/${id}/${signature(kind, id)}`;
