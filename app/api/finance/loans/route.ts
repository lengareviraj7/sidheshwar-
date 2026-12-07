import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, unauthorizedResponse } from "@/lib/api-auth";
import connectToDatabase from "@/lib/mongodb";
import FinanceLoan from "@/models/FinanceLoan";
import FinancePayment from "@/models/FinancePayment";
import Customer from "@/models/Customer";
import AuditLog from "@/models/AuditLog";
import CashTransaction from "@/models/CashTransaction";
import { calculateLoanLedger, getTodayIST } from "@/lib/mortgage-engine";

export async function GET(req: NextRequest) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const customerId = searchParams.get("customerId");
  const search = searchParams.get("search");

  const filter: any = {};
  if (status && status !== "all") filter.status = status;
  if (customerId) filter.customerId = customerId;

  try {
    const query = FinanceLoan.find(filter).populate("customerId", "fullName mobileNumber customerId address");
    const rawLoans = await query.sort({ createdAt: -1 }).lean();

    const loanIds = rawLoans.map((l: any) => l._id);
    const rawPayments = await FinancePayment.find({ loanId: { $in: loanIds } })
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();

    const paymentsByLoan = new Map<string, any[]>();
    for (const p of rawPayments) {
      const k = (p as any).loanId.toString();
      if (!paymentsByLoan.has(k)) paymentsByLoan.set(k, []);
      paymentsByLoan.get(k)!.push(p);
    }

    const todayIST = getTodayIST();

    const enriched = rawLoans.map((loan: any) => {
      const loanPayDocs = paymentsByLoan.get(loan._id.toString()) || [];
      const ledger = calculateLoanLedger({
        mortgageDate: loan.mortgageDate,
        originalPrincipalRupees: (loan.originalPrincipalPaise || 0) / 100,
        asOfDate: todayIST,
        monthlyRate: loan.monthlyRate || 2,
        interestMode: loan.interestMode || "yearly_compound",
        payments: loanPayDocs,
      });

      const isClosed = loan.status === "closed";
      const accruedInterestRupees = isClosed ? 0 : ledger.unpaidInterestRupees;
      const outstandingPrincipalRupees = isClosed ? 0 : ledger.outstandingPrincipalRupees;
      const totalDueRupees = isClosed ? 0 : ledger.totalDueRupees;

      const loanPayments = [...loanPayDocs]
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
        chargeableMonths: ledger.chargeableMonths,
        calcEngineDetails: ledger,
        paymentHistory: loanPayments,
      };
    });

    // If search is provided, filter by loanNumber, customerName or mobile
    let results = enriched;
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      results = results.filter((l: any) =>
        l.loanNumber?.toLowerCase().includes(q) ||
        l.customerId?.fullName?.toLowerCase().includes(q) ||
        l.customerId?.mobileNumber?.includes(q)
      );
    }

    return NextResponse.json({ success: true, loans: results });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const sessionUser = await authenticateRequest(req);
  if (!sessionUser) return unauthorizedResponse();

  await connectToDatabase();
  try {
    const body = await req.json();
    const {
      customerId,
      customerName,
      customerPhone,
      customerAddress,
      mortgageDate,
      principalRupees,
      monthlyRate = 2.0,
      interestMode = "yearly_compound",
      dueDate,
      pledgedItems = [],
      notes,
      disburseCash = true,
    } = body;

    let customer: any = null;
    if (customerId) {
      customer = await Customer.findById(customerId);
    } else if (customerPhone) {
      const cleanDigits = customerPhone.replace(/\D/g, "");
      const last10 = cleanDigits.slice(-10);
      customer = await Customer.findOne({
        $or: [
          { mobileNumber: { $regex: last10 + "$" } },
          { mobileNumber: cleanDigits },
          { mobileNumber: customerPhone.trim() },
        ],
        isActive: true,
      });
      if (!customer) {
        const custCount = await Customer.countDocuments();
        customer = await Customer.create({
          customerId: `SJ-CUST-${String(custCount + 1).padStart(4, "0")}`,
          fullName: (customerName || "").trim() || "Customer",
          mobileNumber: last10 || customerPhone.trim(),
          address: (customerAddress || "").trim() || "Visapur",
          modules: ["finance"],
          isActive: true,
        });
      } else {
        let dirty = false;
        if (customerName?.trim() && customer.fullName === "Customer") {
          customer.fullName = customerName.trim();
          dirty = true;
        }
        const curMods: ("finance" | "udhari")[] = Array.isArray(customer.modules) ? customer.modules : [];
        if (!curMods.includes("finance")) {
          customer.modules = [...curMods, "finance"];
          dirty = true;
        }
        if (dirty) await customer.save();
      }
    }

    if (!customer) {
      return NextResponse.json({ success: false, error: "Customer selection or phone number is required" }, { status: 400 });
    }

    const curMods: ("finance" | "udhari")[] = Array.isArray(customer.modules) ? customer.modules : [];
    if (!curMods.includes("finance")) {
      customer.modules = [...curMods, "finance"];
      await customer.save();
    }

    const numPrincipal = Number(principalRupees);
    if (isNaN(numPrincipal) || numPrincipal <= 0) {
      return NextResponse.json({ success: false, error: "Principal amount must be greater than ₹0" }, { status: 400 });
    }

    const numRate = Number(monthlyRate);
    if (isNaN(numRate) || numRate <= 0) {
      return NextResponse.json({ success: false, error: "Monthly interest rate must be greater than 0" }, { status: 400 });
    }

    if (!["yearly_compound", "simple"].includes(interestMode)) {
      return NextResponse.json({ success: false, error: "Interest method must be 'yearly_compound' or 'simple'" }, { status: 400 });
    }

    const mDate = (mortgageDate || getTodayIST()).trim();

    // Auto-generate unique loan number
    const currentYear = new Date().getFullYear();
    let seq = (await FinanceLoan.countDocuments({
      createdAt: {
        $gte: new Date(`${currentYear}-01-01`),
        $lte: new Date(`${currentYear}-12-31T23:59:59.999Z`),
      },
    })) + 1;
    let loanNumber = `SJ-LN-${currentYear}-${seq.toString().padStart(4, "0")}`;
    while (await FinanceLoan.exists({ loanNumber })) {
      seq++;
      loanNumber = `SJ-LN-${currentYear}-${seq.toString().padStart(4, "0")}`;
    }

    // Process pledged items (strictly stored in this loan record)
    let totalGross = 0;
    let totalNet = 0;
    const cleanPledgedItems = (pledgedItems || []).map((item: any) => {
      const g = Number(item.grossWeight) || 0;
      const n = Number(item.netWeight) || g;
      totalGross += g;
      totalNet += n;
      return {
        description: (item.description || "Gold Ornaments").trim(),
        metalType: item.metalType || "gold",
        purity: (item.purity || "22K").trim(),
        quantity: Math.max(1, Number(item.quantity) || 1),
        grossWeight: Number(g.toFixed(3)),
        netWeight: Number(n.toFixed(3)),
        identificationMark: item.identificationMark?.trim(),
      };
    });

    const principalPaise = Math.round(numPrincipal * 100);
    const todayIST = getTodayIST();
    const initialLedger = calculateLoanLedger({
      mortgageDate: mDate,
      originalPrincipalRupees: numPrincipal,
      asOfDate: mDate > todayIST ? mDate : todayIST,
      monthlyRate: numRate,
      interestMode,
      payments: [],
    });

    const loan = await FinanceLoan.create({
      loanNumber,
      customerId: customer._id,
      mortgageDate: mDate,
      asOfDateLastCalculated: mDate > todayIST ? mDate : todayIST,
      originalPrincipalPaise: principalPaise,
      currentOutstandingPrincipalPaise: initialLedger.outstandingPrincipalPaise,
      monthlyRate: numRate,
      interestMode,
      dueDate: dueDate?.trim() || undefined,
      pledgedItems: cleanPledgedItems,
      totalPledgedGrossWeight: Number(totalGross.toFixed(3)),
      totalPledgedNetWeight: Number(totalNet.toFixed(3)),
      totalInterestPaidPaise: 0,
      totalPrincipalPaidPaise: 0,
      accruedInterestPaise: initialLedger.unpaidInterestPaise,
      totalOutstandingDuePaise: initialLedger.totalDuePaise,
      status: "active",
      notes: notes?.trim(),
    });

    // Auto-record in Cash Counter Book (Rojmel Kharch - Loan Disbursement)
    if (disburseCash) {
      try {
        const cashDate = mDate === todayIST ? new Date() : new Date(`${mDate}T12:00:00.000+05:30`);
        await CashTransaction.create({
          transactionType: "debit",
          category: "loan_disbursement",
          amountPaise: principalPaise,
          purpose: `Gold Loan Cash Disbursed: ${customer.fullName} [${loan.loanNumber}]`,
          referenceId: loan.loanNumber,
          date: cashDate,
          notes: notes?.trim() || `Disbursed for loan ${loan.loanNumber} (${numRate}%/mo)`,
        });
      } catch (cashErr) {
        console.warn("Could not log loan disbursement to CashTransaction:", cashErr);
      }
    }

    await AuditLog.create({
      action: "LOAN_CREATED",
      module: "finance",
      description: `Created gold loan ${loan.loanNumber} for ${customer.fullName} - Principal: ₹${numPrincipal.toLocaleString("en-IN")}, Rate: ${numRate}%/mo (${interestMode})`,
      performedBy: sessionUser.userId,
      performedByName: sessionUser.name,
      timestamp: new Date(),
    });

    return NextResponse.json({ success: true, loan });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
