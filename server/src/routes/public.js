import { Router } from "express";
import Invoice from "../models/Invoice.js";
import Client from "../models/Client.js";
import Company from "../models/Company.js";
import User from "../models/User.js";
import { asyncHandler, HttpError } from "../utils/errors.js";
import { baseUrl, isValidLink, pdfLink } from "../utils/links.js";
import { buildEmail, mailtoUrl } from "../utils/invoiceEmail.js";
import { renderInvoicePdf } from "../utils/invoicePdf.js";

const r = Router();

async function loadInvoice(purpose, { id, sig }) {
  if (!/^[a-f\d]{24}$/.test(id) || !isValidLink(purpose, id, sig)) throw new HttpError(404, "Link not found");
  const invoice = await Invoice.findById(id).lean();
  if (!invoice) throw new HttpError(404, "This invoice no longer exists");
  const [client, company, user] = await Promise.all([
    Client.findById(invoice.clientId).lean(),
    Company.findById(invoice.companyId).lean(),
    User.findById(invoice.createdBy).select("firstName lastName phone address").lean(),
  ]);
  return { invoice, client: client || {}, company: company || {}, user };
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

r.use((_req, res, next) => {
  res.set({ "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
  next();
});

r.get("/pdf/:id/:sig", asyncHandler(async (req, res) => {
  const data = await loadInvoice("pdf", req.params);
  const name = `Invoice ${data.invoice.invoiceNumber}.pdf`.replace(/[^\w .-]/g, "_");
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"` });
  res.send(renderInvoicePdf(data));
}));

// A plain web page, because chat apps don't reliably open mailto: links themselves.
r.get("/email/:kind/:id/:sig", asyncHandler(async (req, res) => {
  const { kind } = req.params;
  if (kind !== "invoice" && kind !== "reminder") throw new HttpError(404, "Link not found");
  const data = await loadInvoice(kind, req.params);
  const base = baseUrl(req);
  const email = buildEmail({ kind, base, ...data });
  const row = (label, value) => `<p><b>${label}</b> ${escapeHtml(value)}</p>`;
  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(email.subject)}</title>
<style>
  body { font: 17px/1.5 system-ui, sans-serif; max-width: 640px; margin: 0 auto; padding: 24px 16px; color: #1c2430; background: #fff; }
  h1 { font-size: 22px; }
  p { margin: 6px 0; overflow-wrap: anywhere; }
  pre { font: inherit; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid #ccd5e0; border-radius: 8px; padding: 16px; }
  .actions { display: flex; flex-wrap: wrap; gap: 12px; margin: 20px 0; }
  .actions a { padding: 12px 20px; border-radius: 8px; border: 1px solid #1a58a8; color: #1a58a8; text-decoration: none; font-weight: 600; }
  .actions a.main { background: #1a58a8; color: #fff; }
  .warn { color: #9a3412; font-weight: 600; }
</style></head><body>
<h1>${kind === "reminder" ? "Payment reminder" : "Invoice"} ${escapeHtml(data.invoice.invoiceNumber)}</h1>
${data.invoice.status === "paid" ? '<p class="warn">This invoice is already marked as paid.</p>' : ""}
${email.to.length ? "" : '<p class="warn">No billing email is saved for this client. Add the address yourself before sending.</p>'}
<div class="actions"><a class="main" href="${escapeHtml(mailtoUrl(email))}">Open in email</a><a href="${escapeHtml(pdfLink(base, data.invoice._id))}">Open PDF</a></div>
${row("To:", email.to.join(", ") || "none")}
${email.cc.length ? row("Cc:", email.cc.join(", ")) : ""}
${row("Subject:", email.subject)}
<pre>${escapeHtml(email.body)}</pre>
</body></html>`);
}));

export default r;
