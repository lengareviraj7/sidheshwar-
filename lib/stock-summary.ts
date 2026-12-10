import { getTodayIST } from "./mortgage-engine";

export interface CollateralStockRow {
  rowKey: string;
  loanId: string;
  loanNumber: string;
  mortgageDate: string;
  dueDate?: string;
  loanStatus: "active" | "partially_paid" | "overdue" | "closed";
  isClosed: boolean;
  isOverdue: boolean;
  customerId: string;
  customerName: string;
  customerPhone: string;
  description: string;
  metalType: "gold" | "silver";
  purity: string;
  quantity: number;
  grossWeight: number;
  netWeight: number;
  identificationMark?: string;
  originalPrincipalRupees: number;
  remainingPrincipalRupees: number;
  totalDueRupees: number;
}

export interface MetalStockTotals {
  grossWeight: number;
  netWeight: number;
  itemCount: number;
  loanCount: number;
  remainingPrincipalRupees: number;
  totalDueRupees: number;
}

export interface CollateralStockSummary {
  goldActive: MetalStockTotals;
  silverActive: MetalStockTotals;
  overdueActive: MetalStockTotals;
  releasedClosed: MetalStockTotals;
  rows: CollateralStockRow[];
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round2 = (n: number) => Math.round(n * 100) / 100;

function emptyMetalTotals(): MetalStockTotals {
  return {
    grossWeight: 0,
    netWeight: 0,
    itemCount: 0,
    loanCount: 0,
    remainingPrincipalRupees: 0,
    totalDueRupees: 0,
  };
}

/**
 * Builds the item-by-item Gold & Silver Collateral Stock Register from all
 * FinanceLoan records, separating active locker holdings from closed/returned items.
 */
export function computeCollateralStock(
  loans: any[],
  todayIST: string = getTodayIST()
): CollateralStockSummary {
  const goldActive = emptyMetalTotals();
  const silverActive = emptyMetalTotals();
  const overdueActive = emptyMetalTotals();
  const releasedClosed = emptyMetalTotals();

  const goldLoans = new Set<string>();
  const silverLoans = new Set<string>();
  const overdueLoans = new Set<string>();
  const closedLoans = new Set<string>();

  const rows: CollateralStockRow[] = [];

  for (const loan of loans) {
    const loanId = (loan.id || loan._id || "").toString();
    const isClosed = loan.status === "closed";
    const isOverdue = !isClosed && (loan.status === "overdue" || Boolean(loan.dueDate && loan.dueDate <= todayIST));

    const cust = loan.customerId && typeof loan.customerId === "object" ? loan.customerId : null;
    const customerId = (cust?._id || cust?.id || loan.customerId || "").toString();
    const customerName = cust?.fullName || "Customer";
    const customerPhone = cust?.mobileNumber || "";

    const origPrin = round2(loan.originalPrincipalRupees ?? (loan.originalPrincipalPaise || 0) / 100);
    const remPrin = isClosed
      ? 0
      : round2(loan.currentOutstandingPrincipalRupees ?? (loan.currentOutstandingPrincipalPaise || 0) / 100);
    const totalDue = isClosed
      ? 0
      : round2(loan.totalDueRupees ?? (loan.totalOutstandingDuePaise || 0) / 100);

    const items =
      Array.isArray(loan.pledgedItems) && loan.pledgedItems.length > 0
        ? loan.pledgedItems
        : [
            {
              description: "Collateral Ornament",
              metalType: "gold",
              purity: "22K",
              quantity: 1,
              grossWeight: loan.totalPledgedGrossWeight || 0,
              netWeight: loan.totalPledgedNetWeight || loan.totalPledgedGrossWeight || 0,
            },
          ];

    items.forEach((item: any, idx: number) => {
      const metalType: "gold" | "silver" = item.metalType === "silver" ? "silver" : "gold";
      const quantity = Math.max(1, Number(item.quantity) || 1);
      const grossWeight = round3(Number(item.grossWeight) || 0);
      const netWeight = round3(Number(item.netWeight) || grossWeight);

      rows.push({
        rowKey: `${loanId}_${idx}`,
        loanId,
        loanNumber: loan.loanNumber || "",
        mortgageDate: loan.mortgageDate || "",
        dueDate: loan.dueDate,
        loanStatus: loan.status || "active",
        isClosed,
        isOverdue,
        customerId,
        customerName,
        customerPhone,
        description: item.description || (metalType === "gold" ? "Gold Ornament" : "Silver Ornament"),
        metalType,
        purity: item.purity || (metalType === "gold" ? "22K" : "925"),
        quantity,
        grossWeight,
        netWeight,
        identificationMark: item.identificationMark,
        originalPrincipalRupees: origPrin,
        remainingPrincipalRupees: remPrin,
        totalDueRupees: totalDue,
      });

      if (isClosed) {
        releasedClosed.grossWeight = round3(releasedClosed.grossWeight + grossWeight);
        releasedClosed.netWeight = round3(releasedClosed.netWeight + netWeight);
        releasedClosed.itemCount += quantity;
        if (!closedLoans.has(loanId)) {
          closedLoans.add(loanId);
          releasedClosed.loanCount++;
        }
      } else {
        const target = metalType === "gold" ? goldActive : silverActive;
        const seenSet = metalType === "gold" ? goldLoans : silverLoans;
        target.grossWeight = round3(target.grossWeight + grossWeight);
        target.netWeight = round3(target.netWeight + netWeight);
        target.itemCount += quantity;
        if (!seenSet.has(loanId)) {
          seenSet.add(loanId);
          target.loanCount++;
          target.remainingPrincipalRupees = round2(target.remainingPrincipalRupees + remPrin);
          target.totalDueRupees = round2(target.totalDueRupees + totalDue);
        }

        if (isOverdue) {
          overdueActive.grossWeight = round3(overdueActive.grossWeight + grossWeight);
          overdueActive.netWeight = round3(overdueActive.netWeight + netWeight);
          overdueActive.itemCount += quantity;
          if (!overdueLoans.has(loanId)) {
            overdueLoans.add(loanId);
            overdueActive.loanCount++;
            overdueActive.remainingPrincipalRupees = round2(overdueActive.remainingPrincipalRupees + remPrin);
            overdueActive.totalDueRupees = round2(overdueActive.totalDueRupees + totalDue);
          }
        }
      }
    });
  }

  return {
    goldActive,
    silverActive,
    overdueActive,
    releasedClosed,
    rows,
  };
}
