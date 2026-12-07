export interface MortgageInput {
  mortgageDate: string; // YYYY-MM-DD
  principalRupees: number;
  asOfDate: string; // YYYY-MM-DD
  monthlyRate?: number; // e.g. 2, 2.5, 3
  interestMode?: 'yearly_compound' | 'simple';
}

export interface YearlyBreakdownItem {
  year: number;
  months: number;
  startingPrincipalPaise: number;
  startingPrincipalRupees: number;
  interestPaise: number;
  interestRupees: number;
  endingAmountPaise: number;
  endingAmountRupees: number;
}

export interface MortgageResult {
  mortgageDate: string;
  asOfDate: string;
  principalPaise: number;
  principalRupees: number;
  monthlyRate: number;
  interestMode: 'yearly_compound' | 'simple';
  completedMonths: number;
  remainderDays: number;
  chargeableMonths: number;
  interestPaise: number;
  interestRupees: number;
  totalDuePaise: number;
  totalDueRupees: number;
  elapsedDescription: string;
  yearlyBreakdown: YearlyBreakdownItem[];
  ruleVersion: string;
}

export interface ParsedDate {
  year: number;
  month: number;
  day: number;
}

export function parseDate(dateStr: string): ParsedDate {
  if (!dateStr || typeof dateStr !== "string") {
    throw new Error("Date string is required");
  }
  const parts = dateStr.trim().split("-");
  if (parts.length !== 3) {
    throw new Error(`Invalid date format "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);

  if (isNaN(year) || isNaN(month) || isNaN(day) || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Invalid date values in "${dateStr}". Expected valid YYYY-MM-DD.`);
  }

  const maxDays = getDaysInMonth(year, month);
  if (day > maxDays) {
    throw new Error(`Invalid date "${dateStr}". Month ${month} only has ${maxDays} days in ${year}.`);
  }

  return { year, month, day };
}

export function getDaysInMonth(year: number, month: number): number {
  if (month === 2) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

function daysSinceEpoch(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

export function daysBetween(dateA: ParsedDate, dateB: ParsedDate): number {
  return daysSinceEpoch(dateA.year, dateA.month, dateA.day) - daysSinceEpoch(dateB.year, dateB.month, dateB.day);
}

export function addMonthsClamped(date: ParsedDate, monthsToAdd: number): ParsedDate {
  if (monthsToAdd === 0) return { ...date };
  const totalMonths = 12 * date.year + (date.month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDays = getDaysInMonth(targetYear, targetMonth);
  return {
    year: targetYear,
    month: targetMonth,
    day: Math.min(date.day, maxDays),
  };
}

export function formatDate(date: ParsedDate): string {
  const y = date.year.toString().padStart(4, "0");
  const m = date.month.toString().padStart(2, "0");
  const d = date.day.toString().padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function formatINR(rupees: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function calculateMortgageInterest(input: MortgageInput): MortgageResult {
  const { mortgageDate, principalRupees, asOfDate } = input;
  const monthlyRate = input.monthlyRate ?? 2;
  const interestMode = input.interestMode ?? "yearly_compound";

  if (typeof principalRupees !== "number" || isNaN(principalRupees) || principalRupees <= 0) {
    throw new Error("Principal amount must be a valid number strictly greater than ₹0.");
  }
  if (typeof monthlyRate !== "number" || isNaN(monthlyRate) || monthlyRate < 0) {
    throw new Error("Monthly interest rate must be a non-negative number.");
  }
  if (interestMode !== "yearly_compound" && interestMode !== "simple") {
    throw new Error("Interest mode must be 'yearly_compound' or 'simple'.");
  }

  const mStart = parseDate(mortgageDate);
  const mEnd = parseDate(asOfDate);
  const diffDays = daysBetween(mEnd, mStart);

  if (diffDays < 0) {
    throw new Error("Mortgage date cannot be in the future relative to today's date.");
  }

  const principalPaise = Math.round(100 * principalRupees);
  const ruleVersion = interestMode === "yearly_compound" ? "v2-siddheshwar-yearly-compound" : "v2-siddheshwar-simple";

  if (diffDays === 0) {
    return {
      mortgageDate,
      asOfDate,
      principalPaise,
      principalRupees: principalPaise / 100,
      monthlyRate,
      interestMode,
      completedMonths: 0,
      remainderDays: 0,
      chargeableMonths: 0,
      interestPaise: 0,
      interestRupees: 0,
      totalDuePaise: principalPaise,
      totalDueRupees: principalPaise / 100,
      elapsedDescription: "0 days (same day)",
      yearlyBreakdown: [],
      ruleVersion,
    };
  }

  // Count completed calendar months
  let u = 0;
  while (daysBetween(mEnd, addMonthsClamped(mStart, u + 1)) >= 0) {
    u++;
  }

  // Remainder days after completed months
  const h = daysBetween(mEnd, addMonthsClamped(mStart, u));

  // Chargeable months tier logic
  let chargeableMonths: number;
  if (u === 0) {
    chargeableMonths = 1; // Minimum 1 full month rule for any positive duration < 1 month
  } else if (h <= 5) {
    chargeableMonths = u + 0;
  } else if (h <= 15) {
    chargeableMonths = u + 0.5;
  } else {
    chargeableMonths = u + 1;
  }

  const yearlyBreakdown: YearlyBreakdownItem[] = [];
  let totalInterestPaise = 0;
  let totalDuePaise = principalPaise;

  if (interestMode === "simple") {
    totalInterestPaise = Math.round((principalPaise * monthlyRate * chargeableMonths) / 100);
    totalDuePaise = principalPaise + totalInterestPaise;
    yearlyBreakdown.push({
      year: 1,
      months: chargeableMonths,
      startingPrincipalPaise: principalPaise,
      startingPrincipalRupees: principalPaise / 100,
      interestPaise: totalInterestPaise,
      interestRupees: totalInterestPaise / 100,
      endingAmountPaise: totalDuePaise,
      endingAmountRupees: totalDuePaise / 100,
    });
  } else {
    // yearly_compound
    let remainingMonths = chargeableMonths;
    let currentPrincipalPaise = principalPaise;
    let yearNum = 1;

    while (remainingMonths > 0) {
      const blockMonths = Math.min(remainingMonths, 12);
      const interestPaise = Math.round((currentPrincipalPaise * monthlyRate * blockMonths) / 100);
      const endingPaise = currentPrincipalPaise + interestPaise;

      yearlyBreakdown.push({
        year: yearNum,
        months: blockMonths,
        startingPrincipalPaise: currentPrincipalPaise,
        startingPrincipalRupees: currentPrincipalPaise / 100,
        interestPaise,
        interestRupees: interestPaise / 100,
        endingAmountPaise: endingPaise,
        endingAmountRupees: endingPaise / 100,
      });

      totalInterestPaise += interestPaise;
      currentPrincipalPaise = endingPaise;
      remainingMonths = Math.round((remainingMonths - blockMonths) * 100) / 100;
      yearNum++;
    }
    totalDuePaise = currentPrincipalPaise;
  }

  let elapsedDescription: string;
  if (u === 0) {
    elapsedDescription = `${h} ${h === 1 ? "day" : "days"}`;
  } else if (h === 0) {
    elapsedDescription = `${u} ${u === 1 ? "month" : "months"}`;
  } else {
    elapsedDescription = `${u} ${u === 1 ? "month" : "months"}, ${h} ${h === 1 ? "day" : "days"}`;
  }

  return {
    mortgageDate,
    asOfDate,
    principalPaise,
    principalRupees: principalPaise / 100,
    monthlyRate,
    interestMode,
    completedMonths: u,
    remainderDays: h,
    chargeableMonths,
    interestPaise: totalInterestPaise,
    interestRupees: totalInterestPaise / 100,
    totalDuePaise,
    totalDueRupees: totalDuePaise / 100,
    elapsedDescription,
    yearlyBreakdown,
    ruleVersion,
  };
}

export interface LoanPaymentEvent {
  paymentDate: string; // YYYY-MM-DD
  totalAmountPaise: number;
  principalAppliedPaise?: number;
  interestAppliedPaise?: number;
  receiptNumber?: string;
  createdAt?: string | Date;
}

export interface LoanLedgerInput {
  mortgageDate: string;
  originalPrincipalRupees: number;
  asOfDate?: string;
  monthlyRate?: number;
  interestMode?: "yearly_compound" | "simple";
  payments?: LoanPaymentEvent[];
}

export interface ReplayedPaymentAllocation {
  receiptNumber?: string;
  paymentDate: string;
  totalAmountPaise: number;
  interestAppliedPaise: number;
  principalAppliedPaise: number;
  previousOutstandingPrincipalPaise: number;
  newOutstandingPrincipalPaise: number;
  unpaidInterestBeforePaise: number;
  unpaidInterestAfterPaise: number;
}

export interface LoanLedgerResult {
  mortgageDate: string;
  asOfDate: string;
  monthlyRate: number;
  interestMode: "yearly_compound" | "simple";
  completedMonths: number;
  remainderDays: number;
  chargeableMonths: number;
  elapsedDescription: string;

  originalPrincipalPaise: number;
  originalPrincipalRupees: number;

  /** Total cumulative interest accrued from mortgageDate up to asOfDate */
  totalAccruedInterestPaise: number;
  totalAccruedInterestRupees: number;

  /** originalPrincipal + totalAccruedInterest (Full Bill / TOTAL column) */
  totalBillPaise: number;
  totalBillRupees: number;

  /** Total collected so far up to asOfDate */
  totalInterestPaidPaise: number;
  totalInterestPaidRupees: number;
  totalPrincipalPaidPaise: number;
  totalPrincipalPaidRupees: number;
  totalPaidPaise: number;
  totalPaidRupees: number;

  /** Remaining unpaid interest & remaining initial principal (मुद्दल) */
  unpaidInterestPaise: number;
  unpaidInterestRupees: number;
  outstandingPrincipalPaise: number;
  outstandingPrincipalRupees: number;

  /** Remaining Net Balance Due = outstandingPrincipal + unpaidInterest (= totalBill - totalPaid) */
  totalDuePaise: number;
  totalDueRupees: number;

  yearlyBreakdown: YearlyBreakdownItem[];
  replayedPayments: ReplayedPaymentAllocation[];
}

function getElapsedFromDates(mStart: ParsedDate, mEnd: ParsedDate) {
  const diffDays = daysBetween(mEnd, mStart);
  if (diffDays <= 0) {
    return {
      diffDays,
      completedMonths: 0,
      remainderDays: 0,
      chargeableMonths: 0,
      elapsedDescription: diffDays === 0 ? "0 days (same day)" : "0 days",
    };
  }

  let u = 0;
  while (daysBetween(mEnd, addMonthsClamped(mStart, u + 1)) >= 0) {
    u++;
  }
  const h = daysBetween(mEnd, addMonthsClamped(mStart, u));

  let chargeableMonths: number;
  if (u === 0) {
    chargeableMonths = 1; // Minimum 1 month rule for any positive duration < 1 month
  } else if (h <= 5) {
    chargeableMonths = u;
  } else if (h <= 15) {
    chargeableMonths = u + 0.5;
  } else {
    chargeableMonths = u + 1;
  }

  let elapsedDescription: string;
  if (u === 0) {
    elapsedDescription = `${h} ${h === 1 ? "day" : "days"}`;
  } else if (h === 0) {
    elapsedDescription = `${u} ${u === 1 ? "month" : "months"}`;
  } else {
    elapsedDescription = `${u} ${u === 1 ? "month" : "months"}, ${h} ${h === 1 ? "day" : "days"}`;
  }

  return {
    diffDays,
    completedMonths: u,
    remainderDays: h,
    chargeableMonths,
    elapsedDescription,
  };
}

/**
 * Chronological Gold Finance Ledger & Strict Interest-First Waterfall Engine.
 *
 * Rules guaranteed identically everywhere (Khata table, Payment modal, APIs, Cash Book, Dashboard):
 * 1. Accrues interest per Siddheshwar Mortgage Calculator month tiers (<1mo = 1mo, 0-5d = +0, 6-15d = +0.5, 16+d = +1)
 *    from mortgageDate, starting on originalPrincipal (initial मुद्दल).
 * 2. In `yearly_compound` mode, every 12 months capitalizes any remaining unpaid interest onto the active base
 *    (matching siddheshwar-jewelers-mortgage.vercel.app identically when unpaid).
 * 3. Every payment ALWAYS recovers 100% of unpaid interest FIRST (oldest capitalized year interest -> current year interest)
 *    before a single paisa is deducted from initial principal (मुद्दल).
 * 4. Historical interest already earned prior to a partial principal payment is NEVER erased or reduced retroactively.
 */
export function calculateLoanLedger(input: LoanLedgerInput): LoanLedgerResult {
  const mortgageDate = input.mortgageDate;
  const asOfDate = input.asOfDate || getTodayIST();
  const monthlyRate = input.monthlyRate ?? 2;
  const interestMode = input.interestMode ?? "yearly_compound";
  const originalPrincipalPaise = Math.max(0, Math.round((input.originalPrincipalRupees || 0) * 100));

  const mStart = parseDate(mortgageDate);
  const mEnd = parseDate(asOfDate);
  const totalElapsed = getElapsedFromDates(mStart, mEnd);
  const targetTotalMonths = Math.max(0, totalElapsed.chargeableMonths);

  // Filter & sort chronological payments up to asOfDate
  const normalizedPayments = (input.payments || [])
    .filter((p) => {
      if (!p || !p.paymentDate || (p.totalAmountPaise || 0) <= 0) return false;
      try {
        const pParsed = parseDate(p.paymentDate.slice(0, 10));
        return daysBetween(mEnd, pParsed) >= 0;
      } catch {
        return false;
      }
    })
    .map((p, idx) => ({
      ...p,
      cleanDate: p.paymentDate.slice(0, 10),
      sortTime: p.createdAt ? new Date(p.createdAt).getTime() : idx,
      origIdx: idx,
    }))
    .sort((a, b) => {
      if (a.cleanDate !== b.cleanDate) return a.cleanDate.localeCompare(b.cleanDate);
      if (a.sortTime !== b.sortTime) return a.sortTime - b.sortTime;
      return a.origIdx - b.origIdx;
    });

  let currentPrincipalPaise = originalPrincipalPaise;
  let capitalizedInterestPaise = 0; // Unpaid interest from completed prior 12-mo years
  let currentYearInterestPaise = 0; // Unpaid interest in current 12-mo cycle

  let totalAccruedInterestPaise = 0;
  let totalInterestPaidPaise = 0;
  let totalPrincipalPaidPaise = 0;

  let currentMonthMark = 0;
  let currentYearIndex = 1; // 1-based year block (Year 1 covers 0..12, Year 2 covers 12..24, ...)
  let runStartM = 0;
  let runAccruedPaise = 0;

  const yearInterestMap = new Map<number, { year: number; startPrincipalPaise: number; months: number; interestPaise: number }>();
  const ensureYearEntry = (yr: number, basePaise: number) => {
    if (!yearInterestMap.has(yr)) {
      yearInterestMap.set(yr, {
        year: yr,
        startPrincipalPaise: basePaise,
        months: 0,
        interestPaise: 0,
      });
    }
    return yearInterestMap.get(yr)!;
  };

  const activeBasePaise = () =>
    interestMode === "yearly_compound"
      ? currentPrincipalPaise + capitalizedInterestPaise
      : currentPrincipalPaise;

  const accrueUpToMonth = (destMonth: number) => {
    const dest = Math.round(destMonth * 2) / 2;
    while (dest > currentMonthMark) {
      if (interestMode === "yearly_compound") {
        const nextBoundary = currentYearIndex * 12;
        const stepDest = Math.min(dest, nextBoundary);
        const stepDelta = Math.round((stepDest - currentMonthMark) * 2) / 2;

        if (stepDelta > 0) {
          const base = activeBasePaise();
          const yrEntry = ensureYearEntry(currentYearIndex, base);
          let newInt = 0;
          if (base > 0 && monthlyRate > 0) {
            const elapsedRun = Math.round((stepDest - runStartM) * 2) / 2;
            const cumForRun = Math.round((base * monthlyRate * elapsedRun) / 100);
            newInt = Math.max(0, cumForRun - runAccruedPaise);
            runAccruedPaise = cumForRun;
          }
          currentYearInterestPaise += newInt;
          totalAccruedInterestPaise += newInt;
          yrEntry.months = Math.round((yrEntry.months + stepDelta) * 2) / 2;
          yrEntry.interestPaise += newInt;
          currentMonthMark = stepDest;
        }

        // If we hit a 12-month boundary and still have further to go (or exactly hit it when advancing past Year block),
        // capitalize unpaid interest from this year only when stepping INTO the next year block (dest > nextBoundary).
        if (currentMonthMark === nextBoundary && dest > nextBoundary) {
          capitalizedInterestPaise += currentYearInterestPaise;
          currentYearInterestPaise = 0;
          currentYearIndex++;
          runStartM = currentMonthMark;
          runAccruedPaise = 0;
        }
      } else {
        // simple mode: never compounds at 12-month boundaries
        const stepDelta = Math.round((dest - currentMonthMark) * 2) / 2;
        if (stepDelta > 0) {
          const base = currentPrincipalPaise;
          const yrEntry = ensureYearEntry(1, originalPrincipalPaise);
          let newInt = 0;
          if (base > 0 && monthlyRate > 0) {
            const elapsedRun = Math.round((dest - runStartM) * 2) / 2;
            const cumForRun = Math.round((base * monthlyRate * elapsedRun) / 100);
            newInt = Math.max(0, cumForRun - runAccruedPaise);
            runAccruedPaise = cumForRun;
          }
          currentYearInterestPaise += newInt;
          totalAccruedInterestPaise += newInt;
          yrEntry.months = Math.round((yrEntry.months + stepDelta) * 2) / 2;
          yrEntry.interestPaise += newInt;
          currentMonthMark = dest;
        }
      }
    }
  };

  const replayedPayments: ReplayedPaymentAllocation[] = [];

  for (const pay of normalizedPayments) {
    const payParsed = parseDate(pay.cleanDate);
    const elapsedAtPay = getElapsedFromDates(mStart, payParsed);
    const payMonthMark = Math.min(targetTotalMonths, Math.max(currentMonthMark, elapsedAtPay.chargeableMonths));

    accrueUpToMonth(payMonthMark);

    const prevPrincipal = currentPrincipalPaise;
    const unpaidBefore = capitalizedInterestPaise + currentYearInterestPaise;

    // STRICT INTEREST-FIRST WATERFALL:
    // Every penny of unpaid interest (prior capitalized interest first, then current year interest)
    // is recovered BEFORE deducting from initial principal.
    let remainingPay = Math.max(0, Math.round(pay.totalAmountPaise));

    const capPaid = Math.min(remainingPay, capitalizedInterestPaise);
    capitalizedInterestPaise -= capPaid;
    remainingPay -= capPaid;

    const curIntPaid = Math.min(remainingPay, currentYearInterestPaise);
    currentYearInterestPaise -= curIntPaid;
    remainingPay -= curIntPaid;

    const interestApplied = capPaid + curIntPaid;
    const principalApplied = Math.min(remainingPay, currentPrincipalPaise);
    currentPrincipalPaise -= principalApplied;

    totalInterestPaidPaise += interestApplied;
    totalPrincipalPaidPaise += principalApplied;

    // Whenever active interest-bearing base changes (capitalized interest or principal dropped),
    // start a fresh rounding segment at currentMonthMark so past interest stays locked in.
    if (capPaid > 0 || principalApplied > 0) {
      runStartM = currentMonthMark;
      runAccruedPaise = 0;
    }

    replayedPayments.push({
      receiptNumber: pay.receiptNumber,
      paymentDate: pay.cleanDate,
      totalAmountPaise: pay.totalAmountPaise,
      interestAppliedPaise: interestApplied,
      principalAppliedPaise: principalApplied,
      previousOutstandingPrincipalPaise: prevPrincipal,
      newOutstandingPrincipalPaise: currentPrincipalPaise,
      unpaidInterestBeforePaise: unpaidBefore,
      unpaidInterestAfterPaise: capitalizedInterestPaise + currentYearInterestPaise,
    });
  }

  // Finally accrue from last payment event up to asOfDate
  accrueUpToMonth(targetTotalMonths);

  const unpaidInterestPaise = capitalizedInterestPaise + currentYearInterestPaise;
  const totalPaidPaise = totalInterestPaidPaise + totalPrincipalPaidPaise;
  const totalBillPaise = originalPrincipalPaise + totalAccruedInterestPaise;
  const totalDuePaise = currentPrincipalPaise + unpaidInterestPaise;

  const yearlyBreakdown: YearlyBreakdownItem[] = Array.from(yearInterestMap.values())
    .sort((a, b) => a.year - b.year)
    .map((y) => {
      const ending = y.startPrincipalPaise + y.interestPaise;
      return {
        year: y.year,
        months: y.months,
        startingPrincipalPaise: y.startPrincipalPaise,
        startingPrincipalRupees: y.startPrincipalPaise / 100,
        interestPaise: y.interestPaise,
        interestRupees: y.interestPaise / 100,
        endingAmountPaise: ending,
        endingAmountRupees: ending / 100,
      };
    });

  return {
    mortgageDate,
    asOfDate,
    monthlyRate,
    interestMode,
    completedMonths: totalElapsed.completedMonths,
    remainderDays: totalElapsed.remainderDays,
    chargeableMonths: totalElapsed.chargeableMonths,
    elapsedDescription: totalElapsed.elapsedDescription,

    originalPrincipalPaise,
    originalPrincipalRupees: originalPrincipalPaise / 100,

    totalAccruedInterestPaise,
    totalAccruedInterestRupees: totalAccruedInterestPaise / 100,

    totalBillPaise,
    totalBillRupees: totalBillPaise / 100,

    totalInterestPaidPaise,
    totalInterestPaidRupees: totalInterestPaidPaise / 100,
    totalPrincipalPaidPaise,
    totalPrincipalPaidRupees: totalPrincipalPaidPaise / 100,
    totalPaidPaise,
    totalPaidRupees: totalPaidPaise / 100,

    unpaidInterestPaise,
    unpaidInterestRupees: unpaidInterestPaise / 100,
    outstandingPrincipalPaise: currentPrincipalPaise,
    outstandingPrincipalRupees: currentPrincipalPaise / 100,

    totalDuePaise,
    totalDueRupees: totalDuePaise / 100,

    yearlyBreakdown,
    replayedPayments,
  };
}
