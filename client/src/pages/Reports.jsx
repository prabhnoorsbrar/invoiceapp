import React, { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { downloadCsv } from "../utils/downloadCsv";

function currency(cents) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}
function formatDate(value, fallback = "-") {
  if (!value) return fallback;
  const [y, m, d] = value.slice(0, 10).split("-");
  return `${m}/${d}/${y}`;
}
function formatMonth(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

const BASES = {
  collected: {
    label: "Collected",
    dateField: "paidDate",
    verb: "paid",
    card: "bg-emerald-500/[0.07] border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.07)]",
    eyebrow: "text-emerald-400/60",
    value: "text-emerald-300",
  },
  billed: {
    label: "Billed",
    dateField: "invoiceDate",
    verb: "issued",
    card: "bg-blue-500/[0.07] border-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.07)]",
    eyebrow: "text-blue-400/60",
    value: "text-blue-300",
  },
};

// First to last day of a run of whole months, as date-input strings. `month` is 0-based
// and can fall outside the year: Date rolls -12 back to January of the year before.
function monthSpan(year, month, length) {
  const toInput = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    from: toInput(new Date(year, month, 1)),
    to: toInput(new Date(year, month + length, 0)),
  };
}

function buildPeriods(today) {
  const year = today.getFullYear();
  const month = today.getMonth();
  const quarter = month - (month % 3);
  const monthName = (m) => new Date(year, m, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
  const quarterName = (m) => {
    const d = new Date(year, m, 1);
    return `Q${d.getMonth() / 3 + 1} ${d.getFullYear()}`;
  };
  return [
    { id: "last_year", label: `Last year (${year - 1})`, range: monthSpan(year, -12, 12) },
    { id: "this_year", label: `This year (${year})`, range: monthSpan(year, 0, 12) },
    { id: "last_quarter", label: `Last quarter (${quarterName(quarter - 3)})`, range: monthSpan(year, quarter - 3, 3) },
    { id: "this_quarter", label: `This quarter (${quarterName(quarter)})`, range: monthSpan(year, quarter, 3) },
    { id: "last_month", label: `Last month (${monthName(month - 1)})`, range: monthSpan(year, month - 1, 1) },
    { id: "this_month", label: `This month (${monthName(month)})`, range: monthSpan(year, month, 1) },
  ];
}

function totalsBy(rows, keyOf) {
  const groups = new Map();
  for (const r of rows) {
    const key = keyOf(r);
    const group = groups.get(key) || { key, count: 0, cents: 0 };
    group.count += 1;
    group.cents += r.amountCents;
    groups.set(key, group);
  }
  return [...groups.values()];
}

const clientName = (r) => r.client?.name || "Unknown client";
const plural = (n) => `${n} invoice${n !== 1 ? "s" : ""}`;

function Breakdown({ title, column, groups, format = (key) => key }) {
  return (
    <section className="bg-white/[0.04] border border-white/[0.08] rounded-2xl overflow-x-auto">
      <h2 className="px-4 sm:px-5 py-4 text-xs font-bold uppercase tracking-widest text-base-content/40">{title}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-t border-white/[0.08] text-[10px] uppercase tracking-wider text-base-content/40">
            <th scope="col" className="px-4 sm:px-5 py-2 font-semibold text-left">{column}</th>
            <th scope="col" className="px-2 py-2 font-semibold text-right">Invoices</th>
            <th scope="col" className="px-4 sm:px-5 py-2 font-semibold text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr key={g.key} className="border-t border-white/[0.06]">
              <td className="px-4 sm:px-5 py-2.5">{format(g.key)}</td>
              <td className="px-2 py-2.5 text-right tabular-nums text-base-content/50">{g.count}</td>
              <td className="px-4 sm:px-5 py-2.5 text-right tabular-nums font-semibold">{currency(g.cents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// Mounted with a key per from/to/basis, so a slow response for an earlier selection can
// never show up under the current one.
function Results({ from, to, basis }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => { load(); }, []);

  async function load() {
    setError("");
    try {
      setRows(await api.invoiceReport({ from, to, basis }));
    } catch (err) {
      console.error(err);
      setError(err.message || "Failed to load the report.");
    }
  }

  if (error) {
    return (
      <div role="alert" className="bg-error/10 border border-error/30 rounded-2xl p-10 text-center space-y-4">
        <p className="text-error text-sm font-medium">Couldn&rsquo;t load the report: {error}</p>
        <button onClick={load} className="px-4 py-2 rounded-lg border border-white/10 text-sm font-semibold hover:bg-white/[0.06] transition-colors">
          Try again
        </button>
      </div>
    );
  }
  if (!rows) {
    return (
      <div className="flex justify-center py-20">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    );
  }

  const { label, dateField, verb, card, eyebrow, value } = BASES[basis];
  const sum = (list) => list.reduce((s, r) => s + r.amountCents, 0);
  const total = sum(rows);
  const unpaid = rows.filter((r) => r.status !== "paid");
  const byMonth = totalsBy(rows, (r) => r[dateField].slice(0, 7)).sort((a, b) => (a.key < b.key ? -1 : 1));
  const byClient = totalsBy(rows, clientName).sort((a, b) => b.cents - a.cents);

  function exportCsv() {
    downloadCsv(`${basis}-${from}-to-${to}.csv`,
      ["Invoice #", "Client", "Load Ref", "Description", "Invoice Date", "Status", "Paid Date", "Payment Method", "Amount"],
      [
        ...rows.map((r) => [
          r.invoiceNumber,
          clientName(r),
          r.loadRef,
          r.description,
          formatDate(r.invoiceDate),
          r.status === "paid" ? "Paid" : "Outstanding",
          formatDate(r.paidDate, ""),
          r.paymentMethod,
          currency(r.amountCents),
        ]),
        ["TOTAL", "", "", "", "", "", "", "", currency(total)],
      ]
    );
  }

  return (
    <>
      <div className={`backdrop-blur-sm rounded-2xl p-6 border flex flex-wrap items-center justify-between gap-4 ${card}`}>
        <div className="flex flex-col gap-2">
          <p className={`text-xs font-bold uppercase tracking-widest ${eyebrow}`}>{label}</p>
          <p className={`text-3xl font-extrabold ${value}`}>{currency(total)}</p>
          <p className="text-xs text-base-content/50">
            {plural(rows.length)} {verb} {formatDate(from)} – {formatDate(to)}
            {unpaid.length > 0 && ` · ${currency(sum(unpaid))} still unpaid`}
          </p>
        </div>
        <button
          onClick={exportCsv}
          disabled={rows.length === 0}
          className="px-4 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-sm font-semibold text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/40 transition-all disabled:opacity-40 disabled:pointer-events-none"
        >
          Export CSV
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="bg-white/[0.04] border border-white/[0.08] rounded-2xl p-16 text-center">
          <p className="text-base-content/40 text-sm">No invoices were {verb} in this period.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 items-start">
          <Breakdown title="By month" column="Month" groups={byMonth} format={formatMonth} />
          <Breakdown title="By client" column="Client" groups={byClient} />
        </div>
      )}
    </>
  );
}

// A cleared date is "" and a year being typed passes through 0002, 0020, 0202; both sort
// before this, so neither triggers a request.
const MIN_DATE = "2000-01-01";

export default function Reports() {
  const periods = useMemo(() => buildPeriods(new Date()), []);
  const [period, setPeriod] = useState("last_year");
  const [range, setRange] = useState(periods[0].range);
  const [basis, setBasis] = useState("collected");

  const rangeError =
    range.from < MIN_DATE || range.to < MIN_DATE ? "Enter both dates, with a four-digit year."
    : range.from > range.to ? "The start date is after the end date."
    : "";

  function selectPeriod(id) {
    setPeriod(id);
    const preset = periods.find((p) => p.id === id);
    if (preset) setRange(preset.range);
  }

  function editRange(patch) {
    setPeriod("custom");
    setRange((prev) => ({ ...prev, ...patch }));
  }

  const fieldLabel = "text-xs font-semibold text-base-content/50";
  const dateInput = "input w-full px-3 bg-white/[0.05] border border-white/10 focus:border-primary/50 focus:outline-none text-sm transition-all";

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold">Reports</h1>

      <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-4 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5 basis-56 grow sm:grow-0">
          <span className={fieldLabel}>Period</span>
          <select
            className="select w-full pl-3 pr-8 bg-[#0f1117] border border-white/10 focus:border-primary/50 focus:outline-none text-sm text-base-content/70 transition-all"
            value={period}
            onChange={(e) => selectPeriod(e.target.value)}
          >
            {periods.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            <option value="custom">Custom range</option>
          </select>
        </label>

        <div className="flex gap-3 basis-72 grow sm:grow-0">
          <label className="flex flex-col gap-1.5 flex-1 min-w-0">
            <span className={fieldLabel}>From</span>
            <input type="date" min={MIN_DATE} max="9999-12-31" className={dateInput} value={range.from} onChange={(e) => editRange({ from: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1.5 flex-1 min-w-0">
            <span className={fieldLabel}>To</span>
            <input type="date" min={MIN_DATE} max="9999-12-31" className={dateInput} value={range.to} onChange={(e) => editRange({ to: e.target.value })} />
          </label>
        </div>

        <div role="group" aria-label="Report on" className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-1 flex gap-1 w-fit sm:ml-auto">
          {Object.entries(BASES).map(([id, { label }]) => (
            <button
              key={id}
              type="button"
              aria-pressed={basis === id}
              onClick={() => setBasis(id)}
              className={`px-5 py-1.5 rounded-lg text-sm font-semibold transition-all duration-150 ${basis === id ? "bg-primary text-primary-content shadow-sm" : "text-base-content/50 hover:text-base-content"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {rangeError ? (
        <div className="bg-white/[0.04] border border-white/[0.08] rounded-2xl p-16 text-center">
          <p className="text-base-content/40 text-sm">{rangeError}</p>
        </div>
      ) : (
        <Results key={`${range.from}:${range.to}:${basis}`} from={range.from} to={range.to} basis={basis} />
      )}
    </div>
  );
}
