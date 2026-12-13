import { BudgetItem, WorkflowStage } from "../types/project";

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

export function getWorkflowStageLabel(stage: WorkflowStage): string {
  switch (stage) {
    case "planned":
      return "Tervezett";
    case "quote_submitted":
      return "Ajánlat – Misi ellenőrzésére vár";
    case "pm_reviewed":
      return "Misi okézta – Megrendelésre vár";
    case "owner_approved":
      return "Megrendelve";
    case "in_progress":
      return "Folyamatban";
    case "completed_reported":
      return "Készre jelentve – Átvételre vár";
    case "qc_accepted_payment_ready":
      return "Átvéve – Számla / fizetés egyeztetés";
    case "paid":
      return "Kifizetve";
    default:
      return stage;
  }
}

export function formatHuf(amount: number): string {
  return `${amount.toLocaleString("hu-HU")} Ft`;
}
