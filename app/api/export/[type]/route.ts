import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import Customer from "@/models/Customer";
import AppSettings from "@/models/AppSettings";
import { calculateLoanLedger, getTodayIST } from "@/lib/mortgage-engine";
import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { type: string } }) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { type } = params;
  const { searchParams } = new URL(req.url);
  const format = searchParams.get("format") || "xlsx";

  const todayStr = getTodayIST();
  let sheetName = "Report";
  let filename = `sidheshwar_${type}_${todayStr}.xlsx`;
  let rows: any[] = [];

  try {
    if (type === "finance-loans") {
      sheetName = "Gold Finance Portfolio";
      filename = `sidheshwar_gold_finance_loans_${todayStr}.xlsx`;

      const loans = await FinanceLoan.find()
        .populate({ path: "customerId", model: Customer, select: "fullName mobileNumber customerId" })
        .sort({ createdAt: -1 })
        .lean();

      const loanIds = loans.map((l: any) => l._id);
      const loanPays = await FinancePayment.find({ loanId: { $in: loanIds } })
        .sort({ paymentDate: 1, createdAt: 1 })
        .lean();
      const payMap = new Map<string, any[]>();
      for (const p of loanPays) {
        const k = (p as any).loanId.toString();
        if (!payMap.has(k)) payMap.set(k, []);
        payMap.get(k)!.push(p);
      }

      rows = loans.map((l: any) => {
        const c = l.customerId as any;
        const ledger = calculateLoanLedger({
          mortgageDate: l.mortgageDate,
          originalPrincipalRupees: (l.originalPrincipalPaise || 0) / 100,
          asOfDate: todayStr,
          monthlyRate: l.monthlyRate || 2,
          interestMode: l.interestMode || "yearly_compound",
          payments: payMap.get(l._id.toString()) || [],
        });
        const isClosed = l.status === "closed";
        const unpaidInt = isClosed ? 0 : ledger.unpaidInterestRupees;
        const totalProfitEarned = Math.round((ledger.totalInterestPaidRupees + unpaidInt) * 100) / 100;

        return {
          "Loan No": l.loanNumber || "",
          "Customer ID": c?.customerId || "",
          "Customer Name": c?.fullName || "",
          "Mobile": c?.mobileNumber || "",
          "Mortgage Date": l.mortgageDate || "",
          "Due Date": l.dueDate || "",
          "Pledged Net Wt (g)": l.totalPledgedNetWeight || 0,
          "Monthly Rate (%)": l.monthlyRate || 0,
          "Interest Mode": (l.interestMode || "yearly_compound").toUpperCase(),
          "Elapsed Period": ledger.elapsedDescription,
          "Chargeable Months": ledger.chargeableMonths,
          "Original Principal (INR)": ledger.originalPrincipalRupees,
          "Interest Paid (INR)": ledger.totalInterestPaidRupees,
          "Unpaid Interest (INR)": unpaidInt,
          "Total Interest Profit (INR)": totalProfitEarned,
          "Total Bill (INR)": ledger.totalBillRupees,
          "Outstanding Principal (INR)": isClosed ? 0 : ledger.outstandingPrincipalRupees,
          "Total Due (INR)": isClosed ? 0 : ledger.totalDueRupees,
          "Total Repaid (INR)": ledger.totalPaidRupees,
          "Loan Status": (l.status || "active").toUpperCase(),
        };
      });

      if (rows.length > 0) {
        const sumCol = (k: string) =>
          Math.round(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0) * 100) / 100;
        rows.push({
          "Loan No": "TOTAL",
          "Customer ID": "",
          "Customer Name": `${rows.length} Loan(s)`,
          "Mobile": "",
          "Mortgage Date": "",
          "Due Date": "",
          "Pledged Net Wt (g)": sumCol("Pledged Net Wt (g)"),
          "Monthly Rate (%)": "",
          "Interest Mode": "",
          "Elapsed Period": "",
          "Chargeable Months": "",
          "Original Principal (INR)": sumCol("Original Principal (INR)"),
          "Interest Paid (INR)": sumCol("Interest Paid (INR)"),
          "Unpaid Interest (INR)": sumCol("Unpaid Interest (INR)"),
          "Total Interest Profit (INR)": sumCol("Total Interest Profit (INR)"),
          "Total Bill (INR)": sumCol("Total Bill (INR)"),
          "Outstanding Principal (INR)": sumCol("Outstanding Principal (INR)"),
          "Total Due (INR)": sumCol("Total Due (INR)"),
          "Total Repaid (INR)": sumCol("Total Repaid (INR)"),
          "Loan Status": "",
        });
      }
    } else if (type === "finance-payments") {
      sheetName = "Finance Receipts";
      filename = `sidheshwar_finance_payments_${todayStr}.xlsx`;

      const payments = await FinancePayment.find()
        .populate({ path: "customerId", model: Customer, select: "fullName mobileNumber customerId" })
        .populate({ path: "loanId", model: FinanceLoan, select: "loanNumber" })
        .sort({ paymentDate: -1, createdAt: -1 })
        .lean();

      rows = payments.map((p: any) => {
        const c = p.customerId as any;
        const l = p.loanId as any;
        return {
          "Receipt No": p.receiptNumber || "",
          "Loan No": l?.loanNumber || "",
          "Customer Name": c?.fullName || "",
          "Mobile": c?.mobileNumber || "",
          "Payment Date": p.paymentDate || "",
          "Total Amount Paid (INR)": (p.totalAmountPaise || 0) / 100,
          "Applied to Principal (INR)": (p.principalAppliedPaise || 0) / 100,
          "Applied to Interest (INR)": (p.interestAppliedPaise || 0) / 100,
          "Remaining Principal (INR)": (p.newOutstandingPrincipalPaise || 0) / 100,
          "Payment Method": (p.paymentMethod || "Cash").toUpperCase(),
          "Reference ID": p.referenceTransactionId || "-",
          "Notes": p.notes || "-",
        };
      });
    } else if (type === "finance-stock") {
      sheetName = "Collateral Stock";
      filename = `sidheshwar_collateral_stock_${todayStr}.xlsx`;

      const loans = await FinanceLoan.find()
        .populate({ path: "customerId", model: Customer, select: "fullName mobileNumber customerId" })
        .sort({ createdAt: -1 })
        .lean();

      for (const l of loans as any[]) {
        const c = l.customerId as any;
        const isClosed = l.status === "closed";
        const isOverdue = !isClosed && (l.status === "overdue" || Boolean(l.dueDate && l.dueDate <= todayStr));
        const items =
          Array.isArray(l.pledgedItems) && l.pledgedItems.length > 0
            ? l.pledgedItems
            : [
                {
                  description: "Collateral Ornament",
                  metalType: "gold",
                  purity: "22K",
                  quantity: 1,
                  grossWeight: l.totalPledgedGrossWeight || 0,
                  netWeight: l.totalPledgedNetWeight || l.totalPledgedGrossWeight || 0,
                },
              ];

        for (const item of items) {
          rows.push({
            "Stock Status": isClosed ? "RETURNED" : isOverdue ? "OVERDUE" : "IN LOCKER",
            "Loan No": l.loanNumber || "",
            "Mortgage Date": l.mortgageDate || "",
            "Customer Name": c?.fullName || "",
            "Mobile": c?.mobileNumber || "",
            "Ornament": item.description || "",
            "Metal": (item.metalType || "gold").toUpperCase(),
            "Purity": item.purity || "",
            "Qty (pcs)": item.quantity || 1,
            "Gross Wt (g)": item.grossWeight || 0,
            "Net Wt (g)": item.netWeight || item.grossWeight || 0,
            "Packet / Tag": item.identificationMark || "-",
            "Original Principal (INR)": (l.originalPrincipalPaise || 0) / 100,
            "Loan Status": (l.status || "active").toUpperCase(),
          });
        }
      }
    } else {
      return NextResponse.json({ success: false, error: "Invalid export type" }, { status: 400 });
    }

    // Mask numeric/amount/weight columns if Privacy Hide Numbers Mode is active
    const appSettings = await AppSettings.findOne().lean();
    if (appSettings?.hideNumbersMode && rows.length > 0) {
      rows = rows.map((row) => {
        const masked: Record<string, any> = {};
        for (const [key, val] of Object.entries(row)) {
          if (
            typeof val === "number" ||
            key.includes("%") ||
            key.includes("(INR)") ||
            key.includes("(g)") ||
            key.includes("(pcs)")
          ) {
            masked[key] = "****";
          } else {
            masked[key] = val;
          }
        }
        return masked;
      });
    }

    // Build Excel Workbook using SheetJS
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Status: "No records found" }]);

    // Auto-fit column widths
    if (rows.length > 0) {
      const keys = Object.keys(rows[0]);
      ws["!cols"] = keys.map((key) => {
        let maxLen = key.length;
        for (const row of rows) {
          const val = row[key];
          if (val !== null && val !== undefined) {
            maxLen = Math.max(maxLen, String(val).length);
          }
        }
        return { wch: Math.min(Math.max(maxLen + 3, 14), 45) };
      });
    }

    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));

    if (format === "csv") {
      const csvData = "\uFEFF" + XLSX.utils.sheet_to_csv(ws);
      return new NextResponse(csvData, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename.replace(".xlsx", ".csv")}"`,
        },
      });
    }

    // Default: Native .xlsx Binary Excel
    const excelBuffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

    return new NextResponse(excelBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error: any) {
    console.error("Export error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
