export type UserRole = "co_owner" | "pm" | "contractor" | "viewer";

export type WorkflowStage =
  | "planned"
  | "quote_submitted"
  | "pm_reviewed"
  | "owner_approved"
  | "in_progress"
  | "completed_reported"
  | "qc_accepted_payment_ready"
  | "paid";

export interface BudgetItem {
  id: string;
  title: string;
  roomName: string;
  tradeLayerName: string;
  contractorName: string | null;
  plannedGross: number;
  acceptedGross: number;
  paidGross: number;
  paymentMethod: "transfer" | "cash" | null;
  startDate: string | null;
  endDate: string | null;
  workflowStage: WorkflowStage;
  pmReviewed: boolean;
  qcApproved: boolean;
}

export interface ViewerPermissions {
  canViewWorkflows: boolean;
  canViewPhotos: boolean;
  canViewBlueprints: boolean;
  canViewBudget: boolean;
}
