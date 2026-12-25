import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import Customer from "@/models/Customer";
import CashTransaction from "@/models/CashTransaction";
import AuditLog from "@/models/AuditLog";
import { getTodayIST, calculateLoanLedger } from "@/lib/mortgage-engine";

export async function POST(req: NextRequest) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  try {
    const body = await req.json();
    const {
      loanId,
      paymentDate = getTodayIST(),
      totalAmountRupees,
      principalAppliedRupees,
      interestAppliedRupees,
      paymentMethod = "cash",
      referenceTransactionId,
      notes,
    } = body;

    if (!loanId) {
      return NextResponse.json({ success: false, error: "Loan ID is required" }, { status: 400 });
    }

    const loan = await FinanceLoan.findById(loanId).populate({ path: "customerId", model: Customer });
    if (!loan) {
      return NextResponse.json({ success: false, error: "Loan account not found" }, { status: 404 });
    }

    if (loan.status === "closed") {
      return NextResponse.json(
        { success: false, error: "This loan is already closed and fully settled." },
        { status: 400 }
      );
    }

    const numTotal = Number(totalAmountRupees);
    if (isNaN(numTotal) || numTotal <= 0) {
      return NextResponse.json({ success: false, error: "Total payment amount must be greater than ₹0" }, { status: 400 });
    }

    const cleanPayDate = (paymentDate || getTodayIST()).trim().slice(0, 10);
    const existingPayments = await FinancePayment.find({ loanId: loan._id })
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();

    const ledgerBefore = calculateLoanLedger({
      mortgageDate: loan.mortgageDate,
      originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
      asOfDate: cleanPayDate,
      monthlyRate: loan.monthlyRate || 2,
      interestMode: loan.interestMode || "yearly_compound",
      payments: existingPayments as any[],
    });

    const totalPaise = Math.round(numTotal * 100);
    const unpaidInterestPaise = ledgerBefore.unpaidInterestPaise;
    const currentPrincipalPaise = ledgerBefore.outstandingPrincipalPaise;
    const maxPayablePaise = ledgerBefore.totalDuePaise;

    if (totalPaise > maxPayablePaise + 1) {
      return NextResponse.json(
        {
          success: false,
          error: `Total payment (₹${numTotal.toLocaleString("en-IN")}) cannot exceed current total due of ₹${(maxPayablePaise / 100).toLocaleString("en-IN")} as of ${cleanPayDate}.`,
        },
        { status: 400 }
      );
    }

    // STRICT RULE: Recover EVERY PENNY of unpaid interest FIRST, then recover initial principal (मुद्दल)
    const interestPaise = Math.min(totalPaise, unpaidInterestPaise);
    const principalPaise = Math.min(totalPaise - interestPaise, currentPrincipalPaise);

    // If caller sent explicit split, validate it obeys Interest-First waterfall and matches total
    const hasExplicitSplit =
      principalAppliedRupees !== undefined &&
      interestAppliedRupees !== undefined &&
      (Number(principalAppliedRupees) > 0 || Number(interestAppliedRupees) > 0);

    if (hasExplicitSplit) {
      const clientIntPaise = Math.round((Number(interestAppliedRupees) || 0) * 100);
      const clientPrinPaise = Math.round((Number(principalAppliedRupees) || 0) * 100);

      if (isNaN(clientIntPaise) || clientIntPaise < 0 || isNaN(clientPrinPaise) || clientPrinPaise < 0) {
        return NextResponse.json({ success: false, error: "Interest and principal amounts cannot be negative" }, { status: 400 });
      }
      if (Math.abs(clientIntPaise + clientPrinPaise - totalPaise) > 1) {
        return NextResponse.json(
          {
            success: false,
            error: `Interest applied (₹${Number(interestAppliedRupees)}) + Principal applied (₹${Number(principalAppliedRupees)}) must equal total received (₹${numTotal}).`,
          },
          { status: 400 }
        );
      }
      if (clientPrinPaise > 0 && clientIntPaise < unpaidInterestPaise - 1) {
        return NextResponse.json(
          {
            success: false,
            error: `Every penny of unpaid interest (₹${(unpaidInterestPaise / 100).toLocaleString("en-IN")}) must be recovered first before deducting from initial principal.`,
          },
          { status: 400 }
        );
      }
    }

    const newOutstandingPrincipalPaise = Math.max(0, currentPrincipalPaise - principalPaise);
    const numPrincipal = principalPaise / 100;
    const numInterest = interestPaise / 100;

    // Generate unique receipt number
    const currentYear = new Date().getFullYear();
    const countAll = await FinancePayment.countDocuments();
    let seq = countAll + 1;
    let receiptNumber = `SJ-RCP-${currentYear}-${seq.toString().padStart(4, "0")}`;
    while (await FinancePayment.exists({ receiptNumber })) {
      seq++;
      receiptNumber = `SJ-RCP-${currentYear}-${seq.toString().padStart(4, "0")}`;
    }

    const payment = await FinancePayment.create({
      receiptNumber,
      loanId: loan._id,
      customerId: (loan.customerId as any)._id || loan.customerId,
      paymentDate: cleanPayDate,
      totalAmountPaise: totalPaise,
      principalAppliedPaise: principalPaise,
      interestAppliedPaise: interestPaise,
      paymentMethod,
      referenceTransactionId: referenceTransactionId?.trim(),
      previousOutstandingPrincipalPaise: currentPrincipalPaise,
      newOutstandingPrincipalPaise,
      notes: notes?.trim(),
    });

    // Recompute updated loan ledger as of today (or paymentDate if future)
    const todayIST = getTodayIST();
    const evalDate = cleanPayDate > todayIST ? cleanPayDate : todayIST;
    const ledgerAfter = calculateLoanLedger({
      mortgageDate: loan.mortgageDate,
      originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
      asOfDate: evalDate,
      monthlyRate: loan.monthlyRate || 2,
      interestMode: loan.interestMode || "yearly_compound",
      payments: [...(existingPayments as any[]), payment.toObject()],
    });

    // Update loan record
    loan.currentOutstandingPrincipalPaise = ledgerAfter.outstandingPrincipalPaise;
    loan.totalInterestPaidPaise = ledgerAfter.totalInterestPaidPaise;
    loan.totalPrincipalPaidPaise = ledgerAfter.totalPrincipalPaidPaise;
    loan.accruedInterestPaise = ledgerAfter.unpaidInterestPaise;
    loan.totalOutstandingDuePaise = ledgerAfter.totalDuePaise;
    loan.asOfDateLastCalculated = evalDate;

    if (ledgerAfter.outstandingPrincipalPaise === 0 && ledgerAfter.unpaidInterestPaise === 0) {
      loan.status = "closed";
      loan.closedDate = new Date();
      loan.closureNotes = `Settled fully via receipt ${receiptNumber} on ${cleanPayDate}`;
    } else {
      loan.status = "partially_paid";
    }

    await loan.save();

    const customerDoc: any = loan.customerId;
    const customerName = customerDoc?.fullName || "Client";

    // Sync to Cash Counter Book (Rojmel) when Cash is received, itemized into Interest & Principal
    if (paymentMethod === "cash") {
      const cashDate = cleanPayDate === todayIST ? new Date() : new Date(`${cleanPayDate}T12:00:00.000+05:30`);
      if (interestPaise > 0) {
        await CashTransaction.create({
          transactionType: "credit",
          category: "loan_interest",
          amountPaise: interestPaise,
          purpose: `Gold Loan Interest: ${customerName} [${loan.loanNumber} • ${receiptNumber}]`,
          referenceId: receiptNumber,
          performedBy: (sessionUser as any).userId || (sessionUser as any).id,
          date: cashDate,
          notes: notes?.trim() || `Interest recovered for ${loan.loanNumber}`,
        });
      }
      if (principalPaise > 0) {
        await CashTransaction.create({
          transactionType: "credit",
          category: "loan_principal",
          amountPaise: principalPaise,
          purpose: `Gold Loan Principal Recovery: ${customerName} [${loan.loanNumber} • ${receiptNumber}]`,
          referenceId: receiptNumber,
          performedBy: (sessionUser as any).userId || (sessionUser as any).id,
          date: cashDate,
          notes: notes?.trim() || `Principal recovered for ${loan.loanNumber}`,
        });
      }
    }

    await AuditLog.create({
      action: "PAYMENT_RECORDED",
      module: "finance",
      description: `Payment ${receiptNumber} of ₹${numTotal.toLocaleString("en-IN")} received for loan ${loan.loanNumber} (${customerName}). Interest applied: ₹${numInterest}, Principal applied: ₹${numPrincipal}. Remaining Principal: ₹${ledgerAfter.outstandingPrincipalRupees}`,
      performedBy: (sessionUser as any).userId || (sessionUser as any).id,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: "Payment recorded successfully",
      payment: {
        ...payment.toObject(),
        id: payment._id.toString(),
        totalAmountRupees: totalPaise / 100,
        principalAppliedRupees: principalPaise / 100,
        interestAppliedRupees: interestPaise / 100,
        previousOutstandingPrincipalRupees: currentPrincipalPaise / 100,
        newOutstandingPrincipalRupees: newOutstandingPrincipalPaise / 100,
      },
      loan: {
        id: loan._id.toString(),
        loanNumber: loan.loanNumber,
        status: loan.status,
        newOutstandingPrincipalRupees: ledgerAfter.outstandingPrincipalRupees,
        unpaidInterestRupees: ledgerAfter.unpaidInterestRupees,
        totalDueRupees: ledgerAfter.totalDueRupees,
      },
      customer: {
        id: customerDoc?._id?.toString(),
        fullName: customerName,
        mobileNumber: customerDoc?.mobileNumber,
        address: customerDoc?.address,
      },
    });
  } catch (error: any) {
    console.error("Payment error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
