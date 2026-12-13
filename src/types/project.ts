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

export type NavTab =
  | "overview"
  | "budget"
  | "execution"
  | "market"
  | "settings";

export interface BudgetItem {
  id: string;
  sheetRowId?: number | null;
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
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
  emailSubject?: string | null;
  senderEmail?: string | null;
  notes?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ApprovalQueueItem {
  id: string;
  queueType: "gmail_quote" | "gmail_completion" | "bank_sms_payment" | "sheets_edit_diff";
  title: string;
  contractorName: string | null;
  senderEmail: string | null;
  emailSubject: string | null;
  gmailMessageId: string | null;
  gmailThreadId: string | null;
  amountGross: number | null;
  summary: string;
  discrepancyNote: string | null;
  matchedBudgetItemId: string | null;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface ViewerPermissions {
  canViewWorkflows: boolean;
  canViewPhotos: boolean;
  canViewBlueprints: boolean;
  canViewBudget: boolean;
}
