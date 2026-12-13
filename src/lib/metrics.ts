import { BudgetItem } from "@/types/project";

export interface CockpitSummary {
  areaSqm: number;
  plannedTotal: number;
  acceptedTotal: number;
  paidTotal: number;
  remainingTotal: number;
  plannedPerSqm: number;
  acceptedPerSqm: number;
  paidPerSqm: number;
  remainingPerSqm: number;
  runningItems: BudgetItem[];
  pendingItems: BudgetItem[];
}

export function calculateCockpitSummary(
  items: BudgetItem[],
  areaSqm: number
): CockpitSummary {
  const safeArea = areaSqm > 0 ? areaSqm : 73;

  const plannedTotal = items.reduce((sum, item) => sum + item.plannedGross, 0);
  const acceptedTotal = items.reduce((sum, item) => sum + item.acceptedGross, 0);
  const paidTotal = items.reduce((sum, item) => sum + item.paidGross, 0);
  const remainingTotal = Math.max(0, acceptedTotal - paidTotal);

  const runningItems = items.filter((item) =>
    ["in_progress", "completed_reported", "qc_accepted_payment_ready"].includes(
      item.workflowStage
    )
  );

  const pendingItems = items.filter((item) =>
    ["planned", "quote_submitted", "pm_reviewed", "owner_approved"].includes(
      item.workflowStage
    )
  );

  return {
    areaSqm: safeArea,
    plannedTotal,
    acceptedTotal,
    paidTotal,
    remainingTotal,
    plannedPerSqm: Math.round(plannedTotal / safeArea),
    acceptedPerSqm: Math.round(acceptedTotal / safeArea),
    paidPerSqm: Math.round(paidTotal / safeArea),
    remainingPerSqm: Math.round(remainingTotal / safeArea),
    runningItems,
    pendingItems,
  };
}

export function formatHuf(amount: number): string {
  return `${Math.round(amount).toLocaleString("hu-HU")} Ft`;
}

/**
 * Eredeti Gmail levél/szál közvetlen URL generálása (messageId/threadId alapján,
 * hiányzó ID esetén pontos Gmail keresési fallbackkel).
 */
export function buildGmailUrl(params: {
  messageId?: string | null;
  threadId?: string | null;
  subject?: string | null;
  senderEmail?: string | null;
  fallbackQuery?: string | null;
}): string {
  const cleanId = (params.threadId || params.messageId || "").trim();
  if (cleanId) {
    return `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(cleanId)}`;
  }
  const parts: string[] = [];
  if (params.senderEmail) parts.push(`from:${params.senderEmail}`);
  if (params.subject) parts.push(`"${params.subject}"`);
  if (parts.length === 0 && params.fallbackQuery) {
    parts.push(params.fallbackQuery);
  }
  const query = parts.length > 0 ? parts.join(" ") : "Egry 36";
  return `https://mail.google.com/mail/u/0/#search/${encodeURIComponent(query)}`;
}

/**
 * Eldönti, hogy egy tétel új vagy frissen módosult-e a legutóbbi megtekintés óta.
 */
export function isItemFresh(
  timestamp: string | null | undefined,
  lastSeenIso: string | null
): boolean {
  if (!timestamp) return false;
  const itemTime = new Date(timestamp).getTime();
  if (Number.isNaN(itemTime)) return false;

  if (!lastSeenIso) {
    // Ha még nincs mentett last_seen_at, az elmúlt 72 óra tételeit tekinti frissnek
    return Date.now() - itemTime <= 72 * 60 * 60 * 1000;
  }
  const seenTime = new Date(lastSeenIso).getTime();
  return itemTime > seenTime;
}
