import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import CashTransaction from "@/models/CashTransaction";
import AuditLog from "@/models/AuditLog";
import { calculateLoanLedger, getTodayIST } from "@/lib/mortgage-engine";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { id } = params;

  try {
    const payment = await FinancePayment.findById(id);
    if (!payment) {
      return NextResponse.json({ success: false, error: "Payment receipt not found" }, { status: 404 });
    }

    const loan = await FinanceLoan.findById(payment.loanId);
    const receiptNum = payment.receiptNumber;
    const deletedAmtRupees = (payment.totalAmountPaise || 0) / 100;

    await FinancePayment.findByIdAndDelete(id);

    if (receiptNum) {
      await CashTransaction.deleteMany({ referenceId: receiptNum });
    }

    if (loan) {
      const remainingPayments = await FinancePayment.find({ loanId: loan._id })
        .sort({ paymentDate: 1, createdAt: 1 })
        .lean();

      const todayIST = getTodayIST();
      const ledger = calculateLoanLedger({
        mortgageDate: loan.mortgageDate,
        originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
        asOfDate: todayIST,
        monthlyRate: loan.monthlyRate || 2,
        interestMode: loan.interestMode || "yearly_compound",
        payments: remainingPayments as any[],
      });

      loan.currentOutstandingPrincipalPaise = ledger.outstandingPrincipalPaise;
      loan.totalInterestPaidPaise = ledger.totalInterestPaidPaise;
      loan.totalPrincipalPaidPaise = ledger.totalPrincipalPaidPaise;
      loan.accruedInterestPaise = ledger.unpaidInterestPaise;
      loan.totalOutstandingDuePaise = ledger.totalDuePaise;
      loan.asOfDateLastCalculated = todayIST;
      if (ledger.outstandingPrincipalPaise === 0 && ledger.unpaidInterestPaise === 0) {
        loan.status = "closed";
      } else if (remainingPayments.length > 0) {
        loan.status = "partially_paid";
        loan.closedDate = undefined;
      } else {
        loan.status = "active";
        loan.closedDate = undefined;
      }
      await loan.save();
    }

    await AuditLog.create({
      action: "FINANCE_PAYMENT_DELETED",
      module: "finance",
      description: `Deleted Girvi payment receipt ${receiptNum} (₹${deletedAmtRupees.toLocaleString("en-IN")}) and recalculated loan balance.`,
      performedBy: (sessionUser as any).userId || (sessionUser as any).id,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: `Receipt ${receiptNum} deleted and loan balances recalculated.`,
    });
  } catch (error: any) {
    console.error("DELETE /api/finance/payments/[id] error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
