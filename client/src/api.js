// client/src/api.js
const base = (import.meta.env?.VITE_API_BASE || (import.meta.env?.DEV ? "http://localhost:4000" : "")).replace(/\/+$/, "");

let currentUser = null;
let currentCompany = null;

try {
  const storedUser = localStorage.getItem("currentUser");
  currentUser = storedUser ? JSON.parse(storedUser) : null;
} catch {
  currentUser = null;
}

try {
  const storedCompany = localStorage.getItem("currentCompany");
  currentCompany = storedCompany ? JSON.parse(storedCompany) : null;
} catch {
  currentCompany = null;
}

export function setCurrentUser(user) {
  currentUser = user || null;
  if (user) localStorage.setItem("currentUser", JSON.stringify(user));
  else localStorage.removeItem("currentUser");
}

export function getCurrentUser() {
  return currentUser;
}

export function setCurrentCompany(company) {
  currentCompany = company || null;
  if (company) localStorage.setItem("currentCompany", JSON.stringify(company));
  else localStorage.removeItem("currentCompany");
}

export function getCurrentCompany() {
  return currentCompany;
}

export function getSessionProfile() {
  return { user: currentUser, company: currentCompany };
}

export function applyAuthResult(result = {}) {
  const { user, company } = result;
  if (user !== undefined) setCurrentUser(user);
  if (company !== undefined) setCurrentCompany(company);
  return getSessionProfile();
}

export async function logout() {
  try {
    await fetch(`${base}/api/auth/logout`, { method: "POST", credentials: "include" });
  } catch {
    // best-effort
  }
  setCurrentUser(null);
  setCurrentCompany(null);
}

async function request(path, { method = "GET", body, ...opts } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...opts.headers },
    body: body ? JSON.stringify(body) : undefined,
    ...opts,
  });

  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }

  if (!res.ok) {
    if (res.status === 401 && currentUser) {
      setCurrentUser(null);
      setCurrentCompany(null);
      window.dispatchEvent(new CustomEvent("auth:expired"));
    }
    const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

export const api = {
  // Auth
  async register(email, password, companyName) {
    return request(`/api/auth/register`, {
      method: "POST",
      body: { email, password, companyName },
    });
  },
  async login(email, password) {
    return request(`/api/auth/login`, { method: "POST", body: { email, password } });
  },

  // KPIs
  kpis() {
    return request(`/api/invoices/kpis`);
  },

  // Clients
  listClients() {
    return request(`/api/clients`);
  },
  createClient(payload) {
    return request(`/api/clients`, { method: "POST", body: payload });
  },
  updateClient(id, payload) {
    return request(`/api/clients/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
  },
  deleteClient(id) {
    return request(`/api/clients/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  clientStats() {
    return request(`/api/clients/stats`);
  },
  updateMe(payload) {
    return request(`/api/auth/me`, { method: "PUT", body: payload });
  },
  updateCompany(payload) {
    return request(`/api/auth/company`, { method: "PUT", body: payload });
  },

  // Routes
  listRoutesByClient(clientId) {
    return request(`/api/routes/${encodeURIComponent(clientId)}`);
  },
  connector() {
    return request(`/api/connector`);
  },
  createConnectorKey(label) {
    return request(`/api/connector/keys`, { method: "POST", body: { label } });
  },
  deleteConnectorKey(id) {
    return request(`/api/connector/keys/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  createRoutePreset(payload) {
    return request(`/api/routes`, { method: "POST", body: payload });
  },
  updateRoutePreset(routeId, payload) {
    return request(`/api/routes/${encodeURIComponent(routeId)}`, { method: "PATCH", body: payload });
  },
  updateRoutePrice(routeId, payload) {
    return request(`/api/routes/${encodeURIComponent(routeId)}/price`, { method: "POST", body: payload });
  },
  archiveRoute(routeId) {
    return request(`/api/routes/${encodeURIComponent(routeId)}`, { method: "DELETE" });
  },

  // Invoices
  lastInvoiceNumber() {
    return request(`/api/invoices/last-number`);
  },
  listOutstanding() {
    return request(`/api/invoices/outstanding`);
  },
  createInvoice(payload) {
    return request(`/api/invoices`, { method: "POST", body: payload });
  },
  markPaid(id, body) {
    return request(`/api/invoices/${encodeURIComponent(id)}/mark-paid`, {
      method: "POST",
      body,
    });
  },
  reopen(id) {
    return request(`/api/invoices/${encodeURIComponent(id)}/reopen`, { method: "POST" });
  },
  search(q) {
    return request(`/api/invoices/search?q=${encodeURIComponent(q)}`);
  },
  ytdPaid() {
    return request(`/api/invoices/ytd-paid`);
  },
  invoiceReport({ from, to, basis }) {
    return request(`/api/invoices/report?${new URLSearchParams({ from, to, basis })}`);
  },
  updateInvoice(id, payload) {
    return request(`/api/invoices/${encodeURIComponent(id)}`, { method: "PATCH", body: payload });
  },
  deleteInvoice(id) {
    return request(`/api/invoices/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
};
