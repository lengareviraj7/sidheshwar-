import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import DeletedRecord from "@/models/DeletedRecord";
import Customer from "@/models/Customer";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import AuditLog from "@/models/AuditLog";
import {
  restoreCashTransactions,
  restorePaymentDocs,
  syncLoanFromPayments,
} from "@/lib/deleted-records";

export const dynamic = "force-dynamic";

async function restoreCustomerDoc(custRaw: any) {
  if (!custRaw) throw new Error("Missing customer data in backup snapshot");
  const { _id, __v, ...rest } = custRaw;

  if (_id) {
    const byId = await Customer.findById(_id);
    if (byId) {
      byId.isActive = true;
      const curMods: ("finance" | "udhari")[] = Array.isArray(byId.modules) ? byId.modules : [];
      if (!curMods.includes("finance")) {
        byId.modules = [...curMods, "finance"];
        await byId.save();
      } else {
        await byId.save();
      }
      return byId;
    }
  }

  let customerId = rest.customerId;
  if (customerId && (await Customer.exists({ customerId }))) {
    let suffix = 1;
    while (await Customer.exists({ customerId: `${customerId}-R${suffix}` })) {
      suffix++;
    }
    customerId = `${customerId}-R${suffix}`;
  }

  return Customer.create({
    ...(_id ? { _id } : {}),
    ...rest,
    customerId,
    isActive: true,
  });
}

async function restoreLoanDoc(loanRaw: any, targetCustomerId?: any) {
  if (!loanRaw) throw new Error("Missing loan data in backup snapshot");
  const { _id, __v, ...rest } = loanRaw;

  if (_id) {
    const existing = await FinanceLoan.findById(_id);
    if (existing) return existing;
  }

  let loanNumber = rest.loanNumber;
  if (loanNumber && (await FinanceLoan.exists({ loanNumber }))) {
    let suffix = 1;
    while (await FinanceLoan.exists({ loanNumber: `${loanNumber}-R${suffix}` })) {
      suffix++;
    }
    loanNumber = `${loanNumber}-R${suffix}`;
  }

  return FinanceLoan.create({
    ...(_id ? { _id } : {}),
    ...rest,
    loanNumber,
    customerId: targetCustomerId || rest.customerId?._id || rest.customerId,
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { id } = params;

  try {
    const record = await DeletedRecord.findById(id);
    if (!record) {
      return NextResponse.json({ success: false, error: "Deleted record not found" }, { status: 404 });
    }
    if (record.status === "restored") {
      return NextResponse.json(
        { success: false, error: `"${record.title}" was already restored.` },
        { status: 400 }
      );
    }

    const snap = record.snapshot || {};
    const userId = (sessionUser as any).userId || (sessionUser as any).id;

    if (record.entityType === "customer") {
      const restoredCust = await restoreCustomerDoc(snap.customer);
      const loans = Array.isArray(snap.loans) ? snap.loans : [];
      const payments = Array.isArray(snap.payments) ? snap.payments : [];
      const cashTxs = Array.isArray(snap.cashTransactions) ? snap.cashTransactions : [];

      for (const l of loans) {
        await restoreLoanDoc(l, restoredCust._id);
      }
      await restorePaymentDocs(payments, undefined, restoredCust._id);
      await restoreCashTransactions(cashTxs);

      for (const l of loans) {
        if (l?._id) await syncLoanFromPayments(l._id);
      }
    } else if (record.entityType === "loan") {
      const loanRaw = snap.loan;
      if (!loanRaw) {
        return NextResponse.json({ success: false, error: "Corrupted loan backup snapshot" }, { status: 400 });
      }
      const origCustId = loanRaw.customerId?._id || loanRaw.customerId;
      let customer = origCustId ? await Customer.findById(origCustId) : null;

      if (!customer) {
        // Check if there is a deleted customer snapshot for this customer
        const delCustRec = origCustId
          ? await DeletedRecord.findOne({
              entityType: "customer",
              entityId: origCustId.toString(),
              status: "deleted",
            })
          : null;

        if (delCustRec?.snapshot?.customer) {
          customer = await restoreCustomerDoc(delCustRec.snapshot.customer);
        } else if (snap.customerSummary) {
          customer = await restoreCustomerDoc({
            _id: origCustId,
            customerId: snap.customerSummary.customerId || `SJ-CUST-R-${Date.now().toString().slice(-4)}`,
            fullName: snap.customerSummary.fullName || record.customerName || "Restored Customer",
            mobileNumber: snap.customerSummary.mobileNumber || record.customerPhone || "0000000000",
            address: snap.customerSummary.address || "Visapur",
            modules: ["finance"],
            isActive: true,
          });
        } else {
          return NextResponse.json(
            { success: false, error: "Parent customer no longer exists. Restore the customer first." },
            { status: 400 }
          );
        }
      }

      const restoredLoan = await restoreLoanDoc(loanRaw, customer._id);
      const payments = Array.isArray(snap.payments) ? snap.payments : [];
      const cashTxs = Array.isArray(snap.cashTransactions) ? snap.cashTransactions : [];

      await restorePaymentDocs(payments, restoredLoan._id, customer._id);
      await restoreCashTransactions(cashTxs);
      await syncLoanFromPayments(restoredLoan._id);
    } else if (record.entityType === "payment") {
      const payRaw = snap.payment;
      if (!payRaw) {
        return NextResponse.json({ success: false, error: "Corrupted payment backup snapshot" }, { status: 400 });
      }
      const origLoanId = payRaw.loanId?._id || payRaw.loanId;
      const parentLoan = origLoanId ? await FinanceLoan.findById(origLoanId) : null;
      if (!parentLoan) {
        return NextResponse.json(
          {
            success: false,
            error: `Parent loan ${record.loanNumber || ""} is currently deleted. Restore the loan first before restoring this receipt.`,
          },
          { status: 400 }
        );
      }

      const cashTxs = Array.isArray(snap.cashTransactions) ? snap.cashTransactions : [];
      await restorePaymentDocs([payRaw], parentLoan._id, parentLoan.customerId);
      await restoreCashTransactions(cashTxs);
      await syncLoanFromPayments(parentLoan._id);
    }

    record.status = "restored";
    record.restoredAt = new Date();
    record.restoredByName = sessionUser.name;
    await record.save();

    await AuditLog.create({
      action: "ENTRY_RESTORED",
      module: "finance",
      description: `Restored deleted ${record.entityType}: "${record.title}" from Deleted History.`,
      performedBy: userId,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({
      success: true,
      message: `Restored "${record.title}" cleanly and updated balances.`,
      record: {
        ...record.toObject(),
        id: record._id.toString(),
      },
    });
  } catch (error: any) {
    console.error("Restore error:", error);
    return NextResponse.json({ success: false, error: error.message || "Restore failed" }, { status: 500 });
  }
}
