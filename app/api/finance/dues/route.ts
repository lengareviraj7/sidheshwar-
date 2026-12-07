import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import Customer from "@/models/Customer";
import { calculateLoanLedger, getTodayIST } from "@/lib/mortgage-engine";

export async function GET(req: NextRequest) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const todayIST = getTodayIST();

  try {
    const activeLoans = await FinanceLoan.find({
      status: { $in: ["active", "partially_paid", "overdue"] },
    })
      .populate("customerId", "fullName mobileNumber customerId address")
      .sort({ mortgageDate: 1 })
      .lean();

    const loanIds = activeLoans.map((l: any) => l._id);
    const allPayments = await FinancePayment.find({ loanId: { $in: loanIds } })
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();

    const paymentsByLoan = new Map<string, any[]>();
    for (const p of allPayments) {
      const k = (p as any).loanId.toString();
      if (!paymentsByLoan.has(k)) paymentsByLoan.set(k, []);
      paymentsByLoan.get(k)!.push(p);
    }

    let grandTotalPrincipalPaise = 0;
    let grandTotalInterestPaise = 0;
    let grandTotalDuePaise = 0;
    let grandTotalPaidPaise = 0;

    const dues = activeLoans.map((loan: any) => {
      const loanPayDocs = paymentsByLoan.get(loan._id.toString()) || [];
      const ledger = calculateLoanLedger({
        mortgageDate: loan.mortgageDate,
        originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
        asOfDate: todayIST,
        monthlyRate: loan.monthlyRate || 2,
        interestMode: loan.interestMode || "yearly_compound",
        payments: loanPayDocs,
      });

      grandTotalPrincipalPaise += ledger.outstandingPrincipalPaise;
      grandTotalInterestPaise += ledger.unpaidInterestPaise;
      grandTotalPaidPaise += ledger.totalPaidPaise;

      const isOverdue = Boolean(loan.dueDate && loan.dueDate < todayIST);

      return {
        id: loan._id.toString(),
        loanNumber: loan.loanNumber,
        customer: {
          id: loan.customerId?._id?.toString(),
          customerId: loan.customerId?.customerId,
          fullName: loan.customerId?.fullName || "Unknown",
          mobileNumber: loan.customerId?.mobileNumber,
          address: loan.customerId?.address,
        },
        mortgageDate: loan.mortgageDate,
        dueDate: loan.dueDate,
        isOverdue,
        monthlyRate: loan.monthlyRate,
        interestMode: loan.interestMode,
        originalPrincipalRupees: ledger.originalPrincipalRupees,
        outstandingPrincipalRupees: ledger.outstandingPrincipalRupees,
        totalAccruedInterestRupees: ledger.totalAccruedInterestRupees,
        totalBillRupees: ledger.totalBillRupees,
        accruedInterestRupees: ledger.unpaidInterestRupees,
        totalDueRupees: ledger.totalDueRupees,
        totalPaidRupees: ledger.totalPaidRupees,
        elapsedDescription: ledger.elapsedDescription,
        chargeableMonths: ledger.chargeableMonths,
        pledgedItemsCount: (loan.pledgedItems || []).length,
        totalPledgedNetWeight: loan.totalPledgedNetWeight || 0,
        status: isOverdue ? "overdue" : loan.status,
      };
    });

    grandTotalDuePaise = grandTotalPrincipalPaise + grandTotalInterestPaise;

    return NextResponse.json({
      success: true,
      asOfDate: todayIST,
      summary: {
        totalAccounts: dues.length,
        grandTotalOutstandingPrincipalRupees: grandTotalPrincipalPaise / 100,
        grandTotalAccruedInterestRupees: grandTotalInterestPaise / 100,
        grandTotalDueRupees: grandTotalDuePaise / 100,
        grandTotalPaidRupees: grandTotalPaidPaise / 100,
      },
      dues,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
