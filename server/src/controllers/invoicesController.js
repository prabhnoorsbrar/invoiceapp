// server/src/controllers/invoicesController.js
import mongoose from 'mongoose'
import Client from '../models/Client.js'
import Route from '../models/Route.js'
import Invoice from '../models/Invoice.js'
import { asyncHandler, HttpError } from '../utils/errors.js'

// --- helpers ---
async function nextInvoiceNumber(companyId) {
  const latest = await Invoice.findOne({ companyId })
    .sort({ createdAt: -1 })
    .select('invoiceNumber')
    .lean()
  const last = latest?.invoiceNumber
  const n = last ? parseInt(last, 10) : null
  return Number.isFinite(n) ? String(n + 1) : last ? last : '1001'
}

function computeDueDate(invoiceDate, terms) {
  const d = new Date(invoiceDate)
  d.setUTCDate(d.getUTCDate() + (terms || 30))
  return d
}

function latestPrice(prices = [], at = new Date()) {
  const ts = prices
    .filter(
      (p) =>
        new Date(p.effectiveFrom) <= at &&
        (!p.effectiveTo || new Date(p.effectiveTo) >= at)
    )
    .sort((a, b) => new Date(b.effectiveFrom) - new Date(a.effectiveFrom))
  return ts[0]?.amountCents
}

// The current year in Pacific time, where the company is, so "YTD" rolls over at midnight
// there rather than at 4pm on December 31, when the server's clock (UTC) reaches midnight.
// The edges are UTC because dates are stored as UTC midnight of the day the user picked.
function thisYear() {
  const year = Number(new Date().toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric' }))
  return { $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) }
}

// --- controllers ---

// Used by the website and by the Claude connector.
export async function createInvoice({ companyId, uid }, input) {
  const {
    clientId,
    routeId,
    description,
    amountCents,
    invoiceDate,
    loadRef,
    status = 'outstanding',
    invoiceNumber,
    lineItems,
  } = input

  const client = await Client.findOne({ _id: clientId, companyId })
  if (!client) throw new HttpError(400, 'Invalid client')

  const invDate = new Date(invoiceDate)
  let amt = amountCents
  let desc = description

  if (routeId) {
    const route = await Route.findOne({ _id: routeId, companyId })
    if (!route) throw new HttpError(400, 'Invalid route')
    const presetAmt = latestPrice(route.prices, invDate)
    if (!amt) amt = presetAmt
    if (!desc) desc = route.descriptionTemplate || route.name
  }

  if (!amt || !desc) throw new HttpError(400, 'description and amountCents required')

  const invNum = invoiceNumber?.trim() || (await nextInvoiceNumber(companyId))
  const dueDate = computeDueDate(invDate, client.paymentTermsDays)

  try {
    return await Invoice.create({
      companyId,
      clientId,
      routeId: routeId || undefined,
      invoiceNumber: invNum,
      loadRef,
      description: desc,
      amountCents: amt,
      lineItems: Array.isArray(lineItems) && lineItems.length ? lineItems : undefined,
      invoiceDate: invDate,
      dueDate,
      status,
      createdBy: uid,
    })
  } catch (err) {
    if (err.code === 11000) {
      throw new HttpError(409, `Invoice number "${invNum}" already exists`)
    }
    throw err
  }
}

// POST /api/invoices
export const create = asyncHandler(async (req, res) => {
  res.json(await createInvoice(req.user, req.body))
})

// GET /api/invoices/outstanding
export const listOutstanding = asyncHandler(async (req, res) => {
  const { companyId } = req.user
  const rows = await Invoice.find({
    companyId,
    status: 'outstanding',
  })
    .sort({ invoiceDate: 1 })
    .populate({ path: 'clientId', select: 'name address paymentTermsDays showDueDate emailTo cc' })
    .lean()

  res.json(
    rows.map(({ clientId, ...rest }) => ({
      ...rest,
      client: clientId,
    }))
  )
})

// GET /api/invoices/search?q=...
export const search = asyncHandler(async (req, res) => {
  const { companyId } = req.user
  const { q = '' } = req.query
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')

  // Find clients whose name matches so we can include them in the invoice query
  const matchingClients = await Client.find({ companyId, name: re }).select('_id').lean()
  const clientIds = matchingClients.map((c) => c._id)

  const rows = await Invoice.find({
    companyId,
    $or: [
      { invoiceNumber: re },
      { loadRef: re },
      { description: re },
      ...(clientIds.length ? [{ clientId: { $in: clientIds } }] : []),
    ],
  })
    .sort({ invoiceDate: -1 })
    .limit(200)
    .populate({ path: 'clientId', select: 'name address paymentTermsDays showDueDate emailTo cc' })
    .lean()

  res.json(
    rows.map(({ clientId, ...rest }) => ({
      ...rest,
      client: clientId,
    }))
  )
})

// POST /api/invoices/:id/mark-paid
export const markPaid = asyncHandler(async (req, res) => {
  const { companyId } = req.user
  const { id } = req.params
  const { paidDate, paymentMethod, paymentRef } = req.body

  const row = await Invoice.findOneAndUpdate(
    { _id: id, companyId },
    {
      status: 'paid',
      paidDate: new Date(paidDate),
      paymentMethod,
      paymentRef,
    },
    { new: true }
  )
  if (!row) return res.status(404).json({ error: 'Not found' })
  res.json(row)
})

// POST /api/invoices/:id/reopen
export const reopen = asyncHandler(async (req, res) => {
  const { companyId } = req.user
  const { id } = req.params

  const row = await Invoice.findOneAndUpdate(
    { _id: id, companyId },
    {
      status: 'outstanding',
      paidDate: null,
      paymentMethod: null,
      paymentRef: null,
    },
    { new: true }
  )
  if (!row) return res.status(404).json({ error: 'Not found' })
  res.json(row)
})
// PATCH /api/invoices/:id
export const update = asyncHandler(async (req, res) => {
  const { companyId } = req.user
  const { id } = req.params
  const { invoiceNumber, invoiceDate, description, amountCents, loadRef, lineItems } = req.body

  const existing = await Invoice.findOne({ _id: id, companyId })
  if (!existing) return res.status(404).json({ error: 'Not found' })

  if (invoiceNumber !== undefined) existing.invoiceNumber = invoiceNumber.trim()
  if (invoiceDate !== undefined) {
    existing.invoiceDate = new Date(invoiceDate)
    const client = await Client.findById(existing.clientId)
    existing.dueDate = computeDueDate(existing.invoiceDate, client?.paymentTermsDays)
  }
  if (description !== undefined) existing.description = description
  if (amountCents !== undefined) existing.amountCents = amountCents
  if (loadRef !== undefined) existing.loadRef = loadRef
  if (lineItems !== undefined) existing.lineItems = lineItems

  try {
    await existing.save()
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: `Invoice number "${existing.invoiceNumber}" already exists` })
    throw err
  }

  const populated = await Invoice.findById(existing._id)
    .populate({ path: 'clientId', select: 'name address paymentTermsDays showDueDate emailTo cc' })
    .lean()
  const { clientId, ...rest } = populated
  res.json({ ...rest, client: clientId })
})

export const remove = asyncHandler(async (req, res) => {
  const { companyId } = req.user;
  const { id } = req.params;

  const deleted = await Invoice.findOneAndDelete({ _id: id, companyId });
  if (!deleted) return res.status(404).json({ error: "Invoice not found or unauthorized" });

  res.json({ success: true });
});

// GET /api/invoices/last-number
export const lastNumber = asyncHandler(async (req, res) => {
  const { companyId } = req.user
  const latest = await Invoice.findOne({ companyId })
    .sort({ createdAt: -1 })
    .select('invoiceNumber')
    .lean()
  res.json({ invoiceNumber: latest?.invoiceNumber || null })
})

// GET /api/invoices/ytd-paid
// Every invoice paid in the current calendar year, no row cap.
// Uses the same year window as /kpis so the CSV total always equals "YTD Collected".
export const listYtdPaid = asyncHandler(async (req, res) => {
  const { companyId } = req.user

  const rows = await Invoice.find({
    companyId,
    status: 'paid',
    paidDate: thisYear(),
  })
    .sort({ invoiceDate: -1 })
    .populate({ path: 'clientId', select: 'name address paymentTermsDays showDueDate emailTo cc' })
    .lean()

  res.json(
    rows.map(({ clientId, ...rest }) => ({
      ...rest,
      client: clientId,
    }))
  )
})

// GET /api/invoices/report?from=YYYY-MM-DD&to=YYYY-MM-DD&basis=collected|billed
// Every matching invoice between two days (both inclusive), no row cap.
//   collected: paid invoices by paid date, the same definition as "YTD Collected"
//   billed:    issued invoices by invoice date, whether or not they've been paid
export function findForReport(companyId, { from, to, basis }) {
  // Dates are stored as UTC midnight of the day the user picked, so the window has to be
  // UTC as well. Local-time boundaries would put Jan 1 invoices in the wrong year whenever
  // the server isn't running in UTC.
  const start = new Date(`${from}T00:00:00Z`)
  const end = new Date(`${to}T00:00:00Z`)
  end.setUTCDate(end.getUTCDate() + 1)

  const dateField = basis === 'billed' ? 'invoiceDate' : 'paidDate'
  return Invoice.find({
    companyId,
    status: basis === 'billed' ? { $in: ['outstanding', 'paid'] } : 'paid',
    [dateField]: { $gte: start, $lt: end },
  })
    .sort({ [dateField]: 1, invoiceNumber: 1 })
    .select('clientId invoiceNumber loadRef description amountCents invoiceDate status paidDate paymentMethod')
    .populate({ path: 'clientId', select: 'name' })
    .lean()
}

export const report = asyncHandler(async (req, res) => {
  const rows = await findForReport(req.user.companyId, req.query)
  res.json(
    rows.map(({ clientId, ...rest }) => ({
      ...rest,
      client: clientId,
    }))
  )
})

// GET /api/invoices/kpis
export const kpis = asyncHandler(async (req, res) => {
  const { companyId } = req.user

  const [outstandingAgg] = await Invoice.aggregate([
    {
      $match: {
        companyId: new mongoose.Types.ObjectId(companyId),
        status: 'outstanding',
      },
    },
    {
      $group: {
        _id: null,
        total: { $sum: '$amountCents' },
        count: { $sum: 1 },
      },
    },
  ])

  const [ytdAgg] = await Invoice.aggregate([
    {
      $match: {
        companyId: new mongoose.Types.ObjectId(companyId),
        status: 'paid',
        paidDate: thisYear(),
      },
    },
    { $group: { _id: null, total: { $sum: '$amountCents' } } },
  ])

  res.json({
    outstandingTotalCents: outstandingAgg?.total || 0,
    outstandingCount: outstandingAgg?.count || 0,
    ytdIncomeCents: ytdAgg?.total || 0,
  })
})
