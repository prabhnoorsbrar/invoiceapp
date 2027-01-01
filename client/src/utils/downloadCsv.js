export function downloadCsv(filename, headers, records) {
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const csv = [headers, ...records].map((r) => r.map(esc).join(",")).join("\n");
  // The BOM tells Excel the file is UTF-8; without it, accents and dashes come out garbled.
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  // Not immediately: iOS Safari asks before downloading and only then reads the blob.
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
