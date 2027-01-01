import React, { useEffect, useState } from "react";
import { api } from "../api";

const panel = "bg-white/[0.04] border border-white/[0.08] rounded-2xl";

function CopyField({ label, value }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: the text is selectable, so it can still be copied by hand.
    }
  }

  return (
    <div>
      <p className="label-text font-semibold pb-1">{label}</p>
      <div className="flex gap-2 items-center">
        <code className="flex-1 min-w-0 break-all select-all text-sm bg-white/[0.06] border border-white/10 rounded-lg px-3 py-2">{value}</code>
        <button type="button" onClick={copy} className="shrink-0 px-3 py-2 rounded-lg text-xs font-bold bg-white/[0.06] border border-white/10 hover:bg-white/[0.12] transition-colors">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

const day = (iso) => new Date(iso).toLocaleDateString("en-US");

export default function ClaudeConnector() {
  const [data, setData] = useState(null);
  const [label, setLabel] = useState("");
  const [newKey, setNewKey] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.connector().then(setData).catch((err) => setError(err.message || "Couldn't load connections"));
  }, []);

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function handleCreate(e) {
    e.preventDefault();
    run(async () => {
      const { key, row } = await api.createConnectorKey(label.trim());
      setNewKey({ key, label: row.label });
      setData((d) => ({ ...d, keys: [row, ...d.keys] }));
      setLabel("");
    });
  }

  function handleRemove(id) {
    run(async () => {
      await api.deleteConnectorKey(id);
      setData((d) => ({ ...d, keys: d.keys.filter((k) => k._id !== id) }));
      setConfirmId(null);
      setNewKey(null);
    });
  }

  if (!data) {
    return error
      ? <p className="text-error text-sm">{error}</p>
      : <div className="flex justify-center py-12"><span className="loading loading-spinner loading-lg text-primary" /></div>;
  }

  return (
    <div className="space-y-4">
      <div className={`${panel} p-6 space-y-4`}>
        <div>
          <h2 className="font-bold">Connect Claude</h2>
          <p className="text-sm mt-1">Claude can create invoices, save routes and write the emails. Make one key per person.</p>
        </div>
        <form onSubmit={handleCreate} className="flex gap-2">
          <input
            aria-label="Who is this key for?"
            className="input flex-1 min-w-0 bg-white/[0.06] border border-white/10 focus:border-primary/60 focus:outline-none px-4"
            placeholder="Who is it for?"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={100}
            required
          />
          <button type="submit" disabled={busy} className="shrink-0 px-4 py-2 rounded-lg bg-primary text-primary-content text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity">
            Create key
          </button>
        </form>
        {error && <p className="text-error text-sm">{error}</p>}
      </div>

      {newKey && (
        <div className={`${panel} p-6 space-y-4`}>
          <div>
            <h2 className="font-bold">Set up {newKey.label}</h2>
            <p className="text-sm text-warning mt-1">Copy the key now. It won&apos;t be shown again.</p>
          </div>
          <CopyField label="Connector URL" value={data.url} />
          <CopyField label="Key" value={newKey.key} />
          <ol className="list-decimal pl-5 text-sm space-y-1">
            <li>In Claude, open <a className="text-primary underline" href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">Connectors</a> and choose Add, then Add custom connector.</li>
            <li>Paste the connector URL and continue.</li>
            <li>Under Sign-in method pick API key, paste the key, and send it as a Bearer token.</li>
            <li>In a new chat, try &ldquo;Invoice Acme for load 4821, Fresno to Salinas&rdquo;.</li>
          </ol>
        </div>
      )}

      {data.keys.map((k) => (
        <div key={k._id} className={`${panel} px-5 py-4 flex items-center justify-between gap-4`}>
          <div className="min-w-0">
            <p className="font-bold break-words">{k.label}</p>
            <p className="text-xs mt-1">Created {day(k.createdAt)} · {k.lastUsedAt ? `last used ${day(k.lastUsedAt)}` : "not used yet"}</p>
          </div>
          {confirmId === k._id ? (
            <div className="flex gap-2 shrink-0">
              <button type="button" disabled={busy} onClick={() => setConfirmId(null)} className="px-3 py-1.5 rounded-lg text-xs font-bold border border-white/10">Cancel</button>
              <button type="button" disabled={busy} onClick={() => handleRemove(k._id)} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-error text-error-content disabled:opacity-50">Turn off</button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmId(k._id)} className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold bg-white/[0.06] border border-white/10 hover:bg-white/[0.12] transition-colors">Turn off</button>
          )}
        </div>
      ))}
    </div>
  );
}
