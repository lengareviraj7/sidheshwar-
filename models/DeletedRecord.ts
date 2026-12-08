import mongoose, { Schema, Document, Model } from "mongoose";

export type DeletedEntityType = "customer" | "loan" | "payment";

export const DELETED_RETENTION_DAYS = 90; // 3 months
export const DELETED_RETENTION_SECONDS = DELETED_RETENTION_DAYS * 24 * 60 * 60;

export interface IDeletedRecord extends Document {
  entityType: DeletedEntityType;
  entityId: string;
  title: string;
  subtitle?: string;
  amountPaise: number;
  customerName?: string;
  customerPhone?: string;
  loanNumber?: string;
  receiptNumber?: string;
  snapshot: Record<string, any>;
  status: "deleted" | "restored";
  deletedBy?: string;
  deletedByName?: string;
  deletedAt: Date;
  restoredAt?: Date;
  restoredByName?: string;
}

const DeletedRecordSchema = new Schema<IDeletedRecord>(
  {
    entityType: {
      type: String,
      enum: ["customer", "loan", "payment"],
      required: true,
    },
    entityId: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, trim: true },
    amountPaise: { type: Number, default: 0 },
    customerName: { type: String, trim: true },
    customerPhone: { type: String, trim: true },
    loanNumber: { type: String, trim: true },
    receiptNumber: { type: String, trim: true },
    snapshot: { type: Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ["deleted", "restored"],
      default: "deleted",
    },
    deletedBy: { type: String, trim: true },
    deletedByName: { type: String, trim: true },
    deletedAt: { type: Date, default: Date.now },
    restoredAt: { type: Date },
    restoredByName: { type: String, trim: true },
  },
  {
    timestamps: true,
  }
);

DeletedRecordSchema.index({ status: 1, deletedAt: -1 });
DeletedRecordSchema.index({ entityType: 1, deletedAt: -1 });
DeletedRecordSchema.index({ deletedAt: 1 }, { expireAfterSeconds: DELETED_RETENTION_SECONDS });

export const DeletedRecord: Model<IDeletedRecord> =
  mongoose.models.DeletedRecord ||
  mongoose.model<IDeletedRecord>("DeletedRecord", DeletedRecordSchema);
export default DeletedRecord;
