import mongoose from "mongoose";

// A personal key that lets one person's Claude use the connector at /mcp.
// Only a hash is stored, so the key itself can be shown once and never again.
const ApiKeySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Types.ObjectId, ref: "Company", required: true },
    userId: { type: mongoose.Types.ObjectId, ref: "User", required: true },
    label: { type: String, required: true },
    keyHash: { type: String, required: true, unique: true },
    lastUsedAt: { type: Date },
  },
  { timestamps: true }
);
export default mongoose.model("ApiKey", ApiKeySchema);
