import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import Customer from "@/models/Customer";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import CashTransaction from "@/models/CashTransaction";
import AuditLog from "@/models/AuditLog";
import DeletedRecord from "@/models/DeletedRecord";
import { calculateLoanLedger, getTodayIST } from "@/lib/mortgage-engine";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { id } = params;

  try {
    const customer = await Customer.findById(id).lean();
    if (!customer) {
      return NextResponse.json({ success: false, error: "Customer not found" }, { status: 404 });
    }

    const todayIST = getTodayIST();
    const rawLoans = await FinanceLoan.find({ customerId: id }).sort({ createdAt: -1 }).lean();
    const loanIds = rawLoans.map((l: any) => l._id);

    const payments = await FinancePayment.find({
      $or: [{ customerId: id }, { loanId: { $in: loanIds } }],
    })
      .populate("loanId", "loanNumber")
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();

    const paymentsByLoan = new Map<string, any[]>();
    for (const p of payments) {
      const lId = ((p as any).loanId?._id || (p as any).loanId)?.toString();
      if (!lId) continue;
      if (!paymentsByLoan.has(lId)) paymentsByLoan.set(lId, []);
      paymentsByLoan.get(lId)!.push(p);
    }

    let totalOriginalPrincipalPaise = 0;
    let totalOutstandingPrincipalPaise = 0;
    let totalAccruedInterestPaise = 0;
    let totalInterestPaidPaise = 0;
    let totalPrincipalPaidPaise = 0;

    const enrichedLoans = rawLoans.map((loan: any) => {
      const loanPayDocs = paymentsByLoan.get(loan._id.toString()) || [];
      const ledger = calculateLoanLedger({
        mortgageDate: loan.mortgageDate,
        originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
        asOfDate: todayIST,
        monthlyRate: loan.monthlyRate || 2,
        interestMode: loan.interestMode || "yearly_compound",
        payments: loanPayDocs,
      });

      totalOriginalPrincipalPaise += ledger.originalPrincipalPaise;
      totalInterestPaidPaise += ledger.totalInterestPaidPaise;
      totalPrincipalPaidPaise += ledger.totalPrincipalPaidPaise;

      const isClosed = loan.status === "closed";
      const accruedInterestRupees = isClosed ? 0 : ledger.unpaidInterestRupees;
      const outstandingPrincipalRupees = isClosed ? 0 : ledger.outstandingPrincipalRupees;
      const totalDueRupees = isClosed ? 0 : ledger.totalDueRupees;

      if (!isClosed) {
        totalOutstandingPrincipalPaise += ledger.outstandingPrincipalPaise;
        totalAccruedInterestPaise += ledger.unpaidInterestPaise;
      }

      return {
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
        calcEngineDetails: ledger,
      };
    });

    const activeLoans = enrichedLoans.filter((l) => l.status !== "closed");
    const closedLoans = enrichedLoans.filter((l) => l.status === "closed");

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

    const totalPaidRupees = (totalInterestPaidPaise + totalPrincipalPaidPaise) / 100;
    const totalOutstandingDueRupees = (totalOutstandingPrincipalPaise + totalAccruedInterestPaise) / 100;

    return NextResponse.json({
      success: true,
      customer: {
        ...customer,
        id: customer._id.toString(),
      },
      summary: {
        activeLoansCount: activeLoans.length,
        closedLoansCount: closedLoans.length,
        totalOriginalPrincipalRupees: totalOriginalPrincipalPaise / 100,
        totalOutstandingPrincipalRupees: totalOutstandingPrincipalPaise / 100,
        totalAccruedInterestRupees: totalAccruedInterestPaise / 100,
        totalOutstandingDueRupees,
        totalPaidRupees,
      },
      activeLoans,
      closedLoans,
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
    const customer = await Customer.findById(id).lean();
    if (!customer) {
      return NextResponse.json({ success: false, error: "Customer not found" }, { status: 404 });
    }

    const loans = await FinanceLoan.find({ customerId: id }).lean();
    const loanIds = loans.map((l: any) => l._id);
    const payments = await FinancePayment.find({
      $or: [{ customerId: id }, { loanId: { $in: loanIds } }],
    }).lean();

    const refs = [
      ...loans.map((l: any) => l.loanNumber),
      ...payments.map((p: any) => p.receiptNumber),
    ].filter(Boolean);

    const cashTransactions =
      refs.length > 0 ? await CashTransaction.find({ referenceId: { $in: refs } }).lean() : [];

    const totalPrincipalPaise = loans.reduce(
      (sum: number, l: any) => sum + (l.originalPrincipalPaise || 0),
      0
    );

    const userId = (sessionUser as any).userId || (sessionUser as any).id;
    await DeletedRecord.create({
      entityType: "customer",
      entityId: customer._id.toString(),
      title: `${customer.fullName} (${customer.customerId})`,
      subtitle: `📞 ${customer.mobileNumber} • ${loans.length} loan(s), ${payments.length} receipt(s)`,
      amountPaise: totalPrincipalPaise,
      customerName: customer.fullName,
      customerPhone: customer.mobileNumber,
      snapshot: {
        customer,
        loans,
        payments,
        cashTransactions,
      },
      status: "deleted",
      deletedBy: userId?.toString(),
      deletedByName: sessionUser.name,
      deletedAt: new Date(),
    });

    if (loanIds.length > 0 || payments.length > 0) {
      await FinancePayment.deleteMany({ $or: [{ customerId: id }, { loanId: { $in: loanIds } }] });
      await FinanceLoan.deleteMany({ customerId: id });
      if (refs.length > 0) {
        await CashTransaction.deleteMany({ referenceId: { $in: refs } });
      }
    }

    await Customer.findByIdAndDelete(id);

    await AuditLog.create({
      action: "FINANCE_CUSTOMER_DELETED",
      module: "finance",
      description: `Deleted Gold Finance profile for ${customer.fullName} (${loans.length} loan(s), ${payments.length} receipt(s)) — backed up to Deleted History.`,
      performedBy: userId,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: `Gold Finance profile and ${loans.length} loan(s) moved to Deleted History for ${customer.fullName}.`,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
