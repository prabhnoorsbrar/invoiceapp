import { pdfLink } from "./links.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const money = (cents) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

export const isoDay = (date) => new Date(date).toISOString().slice(0, 10);

// Today where the company is, as YYYY-MM-DD.
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

export function daysOverdue(invoice) {
  return Math.max(0, Math.round((Date.parse(today()) - Date.parse(isoDay(invoice.dueDate))) / DAY_MS));
}

const usDate = (date) => {
  const [y, m, d] = isoDay(date).split("-");
  return `${m}/${d}/${y}`;
};

// kind: "invoice" for a new invoice, "reminder" for one that hasn't been paid.
export function buildEmail({ kind, invoice, client, company, base }) {
  const load = invoice.loadRef ? `, load ${invoice.loadRef}` : "";
  const late = daysOverdue(invoice);
  const showDue = client.showDueDate !== false;
  const reminder = kind === "reminder";

  const opening = reminder
    ? `This is a friendly reminder that invoice ${invoice.invoiceNumber}${load} is still unpaid${
        showDue && late ? ` and is ${late} day${late === 1 ? "" : "s"} past due` : ""
      }.`
    : `Please find invoice ${invoice.invoiceNumber}${load} below.`;

  const body = [
    "Hello,",
    "",
    opening,
    "",
    `Description: ${invoice.description}`,
    `Amount due: ${money(invoice.amountCents)}`,
    ...(showDue ? [`Due date: ${usDate(invoice.dueDate)}`] : []),
    "",
    "View or download the invoice (PDF):",
    pdfLink(base, invoice._id),
    "",
    reminder ? "If payment is already on its way, please disregard this message." : "Thank you for your business.",
    "",
    company.name,
    ...(company.phone ? [company.phone] : []),
  ].join("\n");

  return {
    to: client.emailTo || [],
    cc: client.cc || [],
    subject: `${reminder ? "Payment reminder: invoice" : "Invoice"} ${invoice.invoiceNumber}${load} - ${company.name}`,
    body,
  };
}

export function mailtoUrl({ to, cc, subject, body }) {
  const list = (emails) => emails.map(encodeURIComponent).join(",");
  const params = [
    ...(cc.length ? [`cc=${list(cc)}`] : []),
    `subject=${encodeURIComponent(subject)}`,
    `body=${encodeURIComponent(body.replaceAll("\n", "\r\n"))}`,
  ];
  return `mailto:${list(to)}?${params.join("&")}`;
}
