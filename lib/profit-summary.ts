import { calculateLoanLedger, getTodayIST } from "./mortgage-engine";

export interface CustomerProfitRow {
  customerId: string;
  customerName: string;
  mobileNumber: string;
  address: string;
  totalLoansCount: number;
  activeLoansCount: number;
  closedLoansCount: number;
  originalPrincipalRupees: number;
  remainingPrincipalRupees: number;
  realizedInterestRupees: number;
  pendingInterestRupees: number;
  totalInterestProfitRupees: number;
  monthlyRunRateRupees: number;
}

export interface PortfolioProfitSummary {
  realizedInterestRupees: number;
  pendingInterestRupees: number;
  totalInterestProfitRupees: number;
  monthlyRunRateRupees: number;
  totalPrincipalLentRupees: number;
  activeRemainingPrincipalRupees: number;
  earningLoansCount: number;
  profitByRate: Record<string, number>;
  customerRows: CustomerProfitRow[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Aggregates realized interest (already collected), pending accrued interest,
 * total interest profit, and monthly run-rate across ALL loans & customers.
 */
export function computePortfolioProfitSummary(
  loans: any[],
  customers: any[] = [],
  asOfDate: string = getTodayIST()
): PortfolioProfitSummary {
  const customerLookup = new Map<string, any>();
  for (const c of customers) {
    const cid = (c.id || c._id || "").toString();
    if (cid) customerLookup.set(cid, c);
  }

  let realizedPaise = 0;
  let pendingPaise = 0;
  let monthlyRunRatePaise = 0;
  let totalPrincipalLentPaise = 0;
  let activeRemainingPrincipalPaise = 0;
  let earningLoansCount = 0;

  const profitByRatePaise = new Map<string, number>();
  const customerMap = new Map<string, {
    customerId: string;
    customerName: string;
    mobileNumber: string;
    address: string;
    totalLoansCount: number;
    activeLoansCount: number;
    closedLoansCount: number;
    originalPrincipalPaise: number;
    remainingPrincipalPaise: number;
    realizedInterestPaise: number;
    pendingInterestPaise: number;
    monthlyRunRatePaise: number;
  }>();

  for (const loan of loans) {
    const isClosed = loan.status === "closed";
    const payEvents = (loan.paymentHistory || []).map((p: any) => ({
      paymentDate: p.paymentDate,
      totalAmountPaise: p.totalAmountPaise ?? Math.round((p.totalAmountRupees || 0) * 100),
      principalAppliedPaise: p.principalAppliedPaise,
      interestAppliedPaise: p.interestAppliedPaise,
      receiptNumber: p.receiptNumber,
      createdAt: p.createdAt,
    }));

    let origPrinPaise = loan.originalPrincipalPaise ?? Math.round((loan.originalPrincipalRupees || 0) * 100);
    let loanRealizedPaise = loan.totalInterestPaidPaise ?? Math.round((loan.totalInterestPaidRupees || 0) * 100);
    let loanPendingPaise = isClosed
      ? 0
      : loan.accruedInterestPaise ?? Math.round((loan.accruedInterestRupees || 0) * 100);
    let loanRemPrinPaise = isClosed
      ? 0
      : loan.currentOutstandingPrincipalPaise ?? Math.round((loan.currentOutstandingPrincipalRupees ?? loan.originalPrincipalRupees ?? 0) * 100);

    try {
      const ledger = calculateLoanLedger({
        mortgageDate: loan.mortgageDate,
        originalPrincipalRupees: origPrinPaise / 100,
        asOfDate,
        monthlyRate: loan.monthlyRate || 2,
        interestMode: loan.interestMode || "yearly_compound",
        payments: payEvents,
      });
      origPrinPaise = ledger.originalPrincipalPaise;
      loanRealizedPaise = ledger.totalInterestPaidPaise;
      loanPendingPaise = isClosed ? 0 : ledger.unpaidInterestPaise;
      loanRemPrinPaise = isClosed ? 0 : ledger.outstandingPrincipalPaise;
    } catch {
      // Fallback to stored/pre-enriched loan values
    }

    const loanProfitPaise = loanRealizedPaise + loanPendingPaise;
    const rate = Number(loan.monthlyRate || 2);
    const loanMonthlyPaise = isClosed ? 0 : Math.round((loanRemPrinPaise * rate) / 100);

    realizedPaise += loanRealizedPaise;
    pendingPaise += loanPendingPaise;
    monthlyRunRatePaise += loanMonthlyPaise;
    totalPrincipalLentPaise += origPrinPaise;
    activeRemainingPrincipalPaise += loanRemPrinPaise;
    if (loanProfitPaise > 0) earningLoansCount++;

    const rateKey = rate.toFixed(2);
    profitByRatePaise.set(rateKey, (profitByRatePaise.get(rateKey) || 0) + loanProfitPaise);

    const rawCust = loan.customerId;
    const cId = (rawCust?._id || rawCust?.id || rawCust || "unknown").toString();
    const fallbackCust = customerLookup.get(cId);
    const custName = rawCust?.fullName || fallbackCust?.fullName || "Customer";
    const custPhone = rawCust?.mobileNumber || fallbackCust?.mobileNumber || "";
    const custAddr = rawCust?.address || fallbackCust?.address || "Visapur";

    const existing = customerMap.get(cId) || {
      customerId: cId,
      customerName: custName,
      mobileNumber: custPhone,
      address: custAddr,
      totalLoansCount: 0,
      activeLoansCount: 0,
      closedLoansCount: 0,
      originalPrincipalPaise: 0,
      remainingPrincipalPaise: 0,
      realizedInterestPaise: 0,
      pendingInterestPaise: 0,
      monthlyRunRatePaise: 0,
    };

    existing.totalLoansCount++;
    if (isClosed) existing.closedLoansCount++;
    else existing.activeLoansCount++;
    existing.originalPrincipalPaise += origPrinPaise;
    existing.remainingPrincipalPaise += loanRemPrinPaise;
    existing.realizedInterestPaise += loanRealizedPaise;
    existing.pendingInterestPaise += loanPendingPaise;
    existing.monthlyRunRatePaise += loanMonthlyPaise;

    customerMap.set(cId, existing);
  }

  const profitByRate: Record<string, number> = {};
  for (const [k, v] of Array.from(profitByRatePaise.entries())) {
    profitByRate[k] = round2(v / 100);
  }

  const customerRows: CustomerProfitRow[] = Array.from(customerMap.values())
    .map((c) => ({
      customerId: c.customerId,
      customerName: c.customerName,
      mobileNumber: c.mobileNumber,
      address: c.address,
      totalLoansCount: c.totalLoansCount,
      activeLoansCount: c.activeLoansCount,
      closedLoansCount: c.closedLoansCount,
      originalPrincipalRupees: round2(c.originalPrincipalPaise / 100),
      remainingPrincipalRupees: round2(c.remainingPrincipalPaise / 100),
      realizedInterestRupees: round2(c.realizedInterestPaise / 100),
      pendingInterestRupees: round2(c.pendingInterestPaise / 100),
      totalInterestProfitRupees: round2((c.realizedInterestPaise + c.pendingInterestPaise) / 100),
      monthlyRunRateRupees: round2(c.monthlyRunRatePaise / 100),
    }))
    .sort((a, b) => b.totalInterestProfitRupees - a.totalInterestProfitRupees);

  return {
    realizedInterestRupees: round2(realizedPaise / 100),
    pendingInterestRupees: round2(pendingPaise / 100),
    totalInterestProfitRupees: round2((realizedPaise + pendingPaise) / 100),
    monthlyRunRateRupees: round2(monthlyRunRatePaise / 100),
    totalPrincipalLentRupees: round2(totalPrincipalLentPaise / 100),
    activeRemainingPrincipalRupees: round2(activeRemainingPrincipalPaise / 100),
    earningLoansCount,
    profitByRate,
    customerRows,
  };
}
