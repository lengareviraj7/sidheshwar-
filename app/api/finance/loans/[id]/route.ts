import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import CashTransaction from "@/models/CashTransaction";
import AuditLog from "@/models/AuditLog";
import { calculateLoanLedger, getTodayIST } from "@/lib/mortgage-engine";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { id } = params;

  try {
    const loan = await FinanceLoan.findById(id)
      .populate("customerId", "fullName mobileNumber customerId address secondaryPhone")
      .lean();

    if (!loan) {
      return NextResponse.json({ success: false, error: "Loan not found" }, { status: 404 });
    }

    const todayIST = getTodayIST();
    const payments = await FinancePayment.find({ loanId: id })
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();

    const ledger = calculateLoanLedger({
      mortgageDate: loan.mortgageDate,
      originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
      asOfDate: todayIST,
      monthlyRate: loan.monthlyRate || 2,
      interestMode: loan.interestMode || "yearly_compound",
      payments: payments as any[],
    });

    const isClosed = loan.status === "closed";
    const accruedInterestRupees = isClosed ? 0 : ledger.unpaidInterestRupees;
    const outstandingPrincipalRupees = isClosed ? 0 : ledger.outstandingPrincipalRupees;
    const totalDueRupees = isClosed ? 0 : ledger.totalDueRupees;

    const formattedPayments = [...payments]
      .reverse()
      .map((p: any) => ({
        ...p,
        id: p._id.toString(),
        totalAmountRupees: p.totalAmountPaise / 100,
        principalAppliedRupees: p.principalAppliedPaise / 100,
        interestAppliedRupees: p.interestAppliedPaise / 100,
        previousOutstandingPrincipalRupees: p.previousOutstandingPrincipalPaise / 100,
        newOutstandingPrincipalRupees: p.newOutstandingPrincipalPaise / 100,
      }));

    return NextResponse.json({
      success: true,
      loan: {
        ...loan,
        id: loan._id.toString(),
        originalPrincipalRupees: ledger.originalPrincipalRupees,
        currentOutstandingPrincipalRupees: outstandingPrincipalRupees,
        totalAccruedInterestRupees: ledger.totalAccruedInterestRupees,
        totalBillRupees: ledger.totalBillRupees,
        accruedInterestRupees,
        totalDueRupees,
        totalInterestPaidRupees: ledger.totalInterestPaidRupees,
        totalPrincipalPaidRupees: ledger.totalPrincipalPaidRupees,
        totalPaidRupees: ledger.totalPaidRupees,
        elapsedDescription: ledger.elapsedDescription,
      },
      calcResult: ledger,
      payments: formattedPayments,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { id } = params;

  try {
    const loan = await FinanceLoan.findById(id);
    if (!loan) {
      return NextResponse.json({ success: false, error: "Loan not found" }, { status: 404 });
    }

    const payments = await FinancePayment.find({ loanId: id }).lean();
    const refs = [
      loan.loanNumber,
      ...payments.map((p: any) => p.receiptNumber).filter(Boolean),
    ];

    await FinancePayment.deleteMany({ loanId: id });
    if (refs.length > 0) {
      await CashTransaction.deleteMany({ referenceId: { $in: refs } });
    }
    await FinanceLoan.findByIdAndDelete(id);

    await AuditLog.create({
      action: "LOAN_DELETED",
      module: "finance",
      description: `Deleted Girvi Loan ${loan.loanNumber} (₹${((loan.originalPrincipalPaise || 0) / 100).toLocaleString("en-IN")}) and ${payments.length} receipt(s).`,
      performedBy: (sessionUser as any).userId || (sessionUser as any).id,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: `Loan ${loan.loanNumber} and its ${payments.length} receipt(s) deleted cleanly.`,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
