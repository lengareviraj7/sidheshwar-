import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import Customer from "@/models/Customer";
import CashTransaction from "@/models/CashTransaction";
import AuditLog from "@/models/AuditLog";
import DeletedRecord from "@/models/DeletedRecord";
import { syncLoanFromPayments } from "@/lib/deleted-records";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { id } = params;

  try {
    const payment = await FinancePayment.findById(id)
      .populate({ path: "customerId", model: Customer, select: "fullName mobileNumber customerId address" })
      .populate({ path: "loanId", model: FinanceLoan, select: "loanNumber mortgageDate monthlyRate interestMode" })
      .lean();
    if (!payment) {
      return NextResponse.json({ success: false, error: "Payment receipt not found" }, { status: 404 });
    }

    const receiptNum = payment.receiptNumber;
    const deletedAmtRupees = (payment.totalAmountPaise || 0) / 100;
    const loanDoc: any = payment.loanId && typeof payment.loanId === "object" ? payment.loanId : null;
    const custDoc: any = payment.customerId && typeof payment.customerId === "object" ? payment.customerId : null;
    const loanObjId = loanDoc?._id || payment.loanId;
    const custObjId = custDoc?._id || payment.customerId;

    const cashTransactions = receiptNum
      ? await CashTransaction.find({ referenceId: receiptNum }).lean()
      : [];

    const rawPayment = {
      ...payment,
      loanId: loanObjId,
      customerId: custObjId,
    };

    const userId = (sessionUser as any).userId || (sessionUser as any).id;
    await DeletedRecord.create({
      entityType: "payment",
      entityId: payment._id.toString(),
      title: `Receipt ${receiptNum || "Payment"} (${loanDoc?.loanNumber || "Loan"})`,
      subtitle: `${custDoc?.fullName || "Customer"} • Paid on ${payment.paymentDate} • Interest ₹${(
        (payment.interestAppliedPaise || 0) / 100
      ).toLocaleString("en-IN")} + Principal ₹${((payment.principalAppliedPaise || 0) / 100).toLocaleString("en-IN")}`,
      amountPaise: payment.totalAmountPaise || 0,
      customerName: custDoc?.fullName,
      customerPhone: custDoc?.mobileNumber,
      loanNumber: loanDoc?.loanNumber,
      receiptNumber: receiptNum,
      snapshot: {
        payment: rawPayment,
        loanSummary: loanDoc,
        customerSummary: custDoc,
        cashTransactions,
      },
      status: "deleted",
      deletedBy: userId?.toString(),
      deletedByName: sessionUser.name,
      deletedAt: new Date(),
    });

    await FinancePayment.findByIdAndDelete(id);

    if (receiptNum) {
      await CashTransaction.deleteMany({ referenceId: receiptNum });
    }

    if (loanObjId) {
      await syncLoanFromPayments(loanObjId);
    }

    await AuditLog.create({
      action: "FINANCE_PAYMENT_DELETED",
      module: "finance",
      description: `Deleted Girvi payment receipt ${receiptNum} (₹${deletedAmtRupees.toLocaleString("en-IN")}) and recalculated loan balance — backed up to Deleted History.`,
      performedBy: userId,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: `Receipt ${receiptNum} moved to Deleted History and loan balances recalculated.`,
    });
  } catch (error: any) {
    console.error("DELETE /api/finance/payments/[id] error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
