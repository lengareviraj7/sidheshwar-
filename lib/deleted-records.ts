import mongoose from "mongoose";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import CashTransaction from "@/models/CashTransaction";
import { calculateLoanLedger, getTodayIST } from "@/lib/mortgage-engine";

/**
 * Recompute and persist a FinanceLoan's derived balances and status from its
 * current active FinancePayment rows in MongoDB.
 */
export async function syncLoanFromPayments(loanId: string | mongoose.Types.ObjectId) {
  const loan = await FinanceLoan.findById(loanId);
  if (!loan) return null;

  const payments = await FinancePayment.find({ loanId: loan._id })
    .sort({ paymentDate: 1, createdAt: 1 })
    .lean();

  const todayIST = getTodayIST();
  const evalDate = loan.mortgageDate > todayIST ? loan.mortgageDate : todayIST;
  const ledger = calculateLoanLedger({
    mortgageDate: loan.mortgageDate,
    originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
    asOfDate: evalDate,
    monthlyRate: loan.monthlyRate || 2,
    interestMode: loan.interestMode || "yearly_compound",
    payments: payments as any[],
  });

  loan.currentOutstandingPrincipalPaise = ledger.outstandingPrincipalPaise;
  loan.totalInterestPaidPaise = ledger.totalInterestPaidPaise;
  loan.totalPrincipalPaidPaise = ledger.totalPrincipalPaidPaise;
  loan.accruedInterestPaise = ledger.unpaidInterestPaise;
  loan.totalOutstandingDuePaise = ledger.totalDuePaise;
  loan.asOfDateLastCalculated = evalDate;

  if (ledger.outstandingPrincipalPaise === 0 && ledger.unpaidInterestPaise === 0) {
    loan.status = "closed";
    if (!loan.closedDate) loan.closedDate = new Date();
  } else if (payments.length > 0) {
    loan.status = "partially_paid";
    loan.closedDate = undefined;
  } else {
    loan.status = "active";
    loan.closedDate = undefined;
  }

  await loan.save();
  return loan;
}

/**
 * Restore an array of backed-up CashTransaction documents if not already present.
 */
export async function restoreCashTransactions(cashDocs: any[]) {
  if (!Array.isArray(cashDocs) || cashDocs.length === 0) return 0;
  let restoredCount = 0;

  for (const raw of cashDocs) {
    if (!raw) continue;
    const { _id, __v, ...rest } = raw;
    if (_id) {
      const existing = await CashTransaction.findById(_id).lean();
      if (existing) continue;
    }
    await CashTransaction.create({
      ...(_id ? { _id } : {}),
      ...rest,
      date: rest.date ? new Date(rest.date) : new Date(),
    });
    restoredCount++;
  }

  return restoredCount;
}

/**
 * Restore an array of backed-up FinancePayment documents (skipping duplicates).
 */
export async function restorePaymentDocs(
  paymentDocs: any[],
  targetLoanId?: any,
  targetCustomerId?: any
) {
  if (!Array.isArray(paymentDocs) || paymentDocs.length === 0) return 0;
  let restoredCount = 0;

  for (const raw of paymentDocs) {
    if (!raw) continue;
    const { _id, __v, ...rest } = raw;
    if (_id) {
      const existing = await FinancePayment.findById(_id).lean();
      if (existing) continue;
    }

    let receiptNumber = rest.receiptNumber;
    if (receiptNumber && (await FinancePayment.exists({ receiptNumber }))) {
      let suffix = 1;
      while (await FinancePayment.exists({ receiptNumber: `${receiptNumber}-R${suffix}` })) {
        suffix++;
      }
      receiptNumber = `${receiptNumber}-R${suffix}`;
    }

    await FinancePayment.create({
      ...(_id ? { _id } : {}),
      ...rest,
      receiptNumber,
      loanId: targetLoanId || rest.loanId?._id || rest.loanId,
      customerId: targetCustomerId || rest.customerId?._id || rest.customerId,
    });
    restoredCount++;
  }

  return restoredCount;
}
