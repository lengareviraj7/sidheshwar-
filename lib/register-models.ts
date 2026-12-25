import AppSettings, { MetalRate } from "@/models/AppSettings";
import AuditLog from "@/models/AuditLog";
import CashTransaction from "@/models/CashTransaction";
import Customer from "@/models/Customer";
import DeletedRecord from "@/models/DeletedRecord";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import User from "@/models/User";

const REGISTERED_MODELS = [
  AppSettings,
  MetalRate,
  AuditLog,
  CashTransaction,
  Customer,
  DeletedRecord,
  FinanceLoan,
  FinancePayment,
  User,
];

/**
 * Ensures every Mongoose schema is registered in mongoose.models inside
 * isolated Next.js / Vercel serverless function cold starts before any
 * .populate() call executes. Does not modify or query the database.
 */
export function registerModels(): void {
  void REGISTERED_MODELS.length;
}
