import Route from "../models/Route.js";
import Client from "../models/Client.js";
import { asyncHandler, HttpError } from "../utils/errors.js";

export const listByClient = asyncHandler(async (req, res) => {
  const { companyId } = req.user;
  const { clientId } = req.params;
  const rows = await Route.find({ companyId, clientId, active: true }).sort({ name: 1 }).lean();
  res.json(rows);
});

// Used by the website and by the Claude connector.
export async function createRoute({ companyId }, input) {
  const { clientId, name, descriptionTemplate, pickupCity, deliveryCity, baseAmountCents, effectiveFrom } = input;
  if (!(await Client.exists({ _id: clientId, companyId }))) throw new HttpError(400, "Invalid client");
  const fields = { descriptionTemplate, pickupCity, deliveryCity };
  const price = { amountCents: baseAmountCents, effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date() };

  // A removed route keeps its name reserved, so adding it again brings the old one back.
  const revived = await Route.findOneAndUpdate(
    { companyId, clientId, name, active: false },
    { ...fields, active: true, $push: { prices: price } },
    { new: true }
  );
  if (revived) return revived;

  try {
    return await Route.create({ companyId, clientId, name, ...fields, prices: [price] });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, `A route named "${name}" already exists for this client`);
    throw err;
  }
}

export const createPreset = asyncHandler(async (req, res) => {
  res.json(await createRoute(req.user, req.body));
});

export const updatePrice = asyncHandler(async (req, res) => {
  const { companyId } = req.user;
  const { routeId } = req.params;
  const { newAmountCents, effectiveFrom } = req.body;
  const route = await Route.findOne({ _id: routeId, companyId });
  if (!route) return res.status(404).json({ error: "Not found" });
  route.prices.push({
    amountCents: newAmountCents,
    effectiveFrom: new Date(effectiveFrom || Date.now()),
  });
  await route.save();
  res.json(route);
});

export const updateRoute = asyncHandler(async (req, res) => {
  const { companyId } = req.user;
  const { routeId } = req.params;
  const route = await Route.findOne({ _id: routeId, companyId });
  if (!route) return res.status(404).json({ error: "Not found" });
  const { name, descriptionTemplate, pickupCity, deliveryCity, active } = req.body;
  if (name !== undefined) route.name = name;
  if (descriptionTemplate !== undefined) route.descriptionTemplate = descriptionTemplate;
  if (pickupCity !== undefined) route.pickupCity = pickupCity;
  if (deliveryCity !== undefined) route.deliveryCity = deliveryCity;
  if (active !== undefined) route.active = active;
  try {
    await route.save();
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: `A route named "${route.name}" already exists for this client` });
    }
    throw err;
  }
  res.json(route);
});

// DELETE /api/routes/:routeId — soft delete (matches client "remove")
export const archiveRoute = asyncHandler(async (req, res) => {
  const { companyId } = req.user;
  const { routeId } = req.params;
  const route = await Route.findOne({ _id: routeId, companyId });
  if (!route) return res.status(404).json({ error: "Not found" });
  route.active = false;
  await route.save();
  res.json({ ok: true });
});
