"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, Session } from "@supabase/supabase-js";
import {
  ApprovalQueueItem,
  BudgetItem,
  NavTab,
  UserRole,
  ViewerPermissions,
  WorkflowStage,
} from "../types/project";
import {
  buildGmailUrl,
  calculateCockpitSummary,
  formatHuf,
  isItemFresh,
} from "../lib/metrics";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

const SHEETS_BUDGET_URL =
  "https://docs.google.com/spreadsheets/d/1GEUDuNLeli9vuyrwn3INyTD6N33l3XSY6cPdHnd16Ic/edit";
const SHEETS_INTERIOR_URL =
  "https://drive.google.com/drive/search?q=EGRY%20J%C3%93ZSEF%2036";

const STAGE_META: Record<
  WorkflowStage,
  { label: string; badgeClass: string }
> = {
  planned: {
    label: "Tervezett",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  quote_submitted: {
    label: "Ajánlat beküldve",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  pm_reviewed: {
    label: "Misi OK – Megrendelésre vár",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  owner_approved: {
    label: "Megrendelve",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  in_progress: {
    label: "Folyamatban",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  completed_reported: {
    label: "Készre jelentve – Átvételre vár",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
  },
  qc_accepted_payment_ready: {
    label: "Misi átvette – Kifizetésre kész",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
  },
  paid: {
    label: "Kifizetve",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
};

const LAST_SEEN_KEY = "egry36_last_seen_iso";
const VALID_ROLES: UserRole[] = ["co_owner", "pm", "contractor", "viewer"];

function parseContractorFromNotes(notes: string | null): string | null {
  if (!notes) return null;
  const firstSegment = notes.split("|")[0]?.trim();
  return firstSegment || null;
}

export default function EgryCockpitPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [role, setRole] = useState<UserRole>("co_owner");
  const [areaSqm, setAreaSqm] = useState<number>(73);
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [queueItems, setQueueItems] = useState<ApprovalQueueItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>("Betöltés...");
  const [onlyFresh, setOnlyFresh] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [lastSeenIso, setLastSeenIso] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [viewerPerms, setViewerPerms] = useState<ViewerPermissions>({
    canViewWorkflows: true,
    canViewPhotos: true,
    canViewBlueprints: true,
    canViewBudget: false,
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  useEffect(() => {
    const saved =
      typeof window !== "undefined"
        ? window.localStorage.getItem(LAST_SEEN_KEY)
        : null;
    setLastSeenIso(saved);
  }, []);

  const markAllAsSeen = () => {
    const nowIso = new Date().toISOString();
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LAST_SEEN_KEY, nowIso);
    }
    setLastSeenIso(nowIso);
    showToast("Minden jelenlegi tétel olvasottnak jelölve.");
  };

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!supabase || !session) return;
    setLoading(true);

    // Felhasználói profil szerepkörének betöltése
    const { data: profileData } = await supabase
      .from("profiles")
      .select("role, can_view_workflows, can_view_photos, can_view_blueprints, can_view_budget")
      .eq("id", session.user.id)
      .maybeSingle();

    if (profileData) {
      if (VALID_ROLES.includes(profileData.role as UserRole)) {
        setRole(profileData.role as UserRole);
      }
      setViewerPerms({
        canViewWorkflows: Boolean(profileData.can_view_workflows ?? true),
        canViewPhotos: Boolean(profileData.can_view_photos ?? true),
        canViewBlueprints: Boolean(profileData.can_view_blueprints ?? true),
        canViewBudget: Boolean(profileData.can_view_budget ?? false),
      });
    }

    const [budgetRes, paymentsRes, queueRes] = await Promise.all([
      supabase
        .from("budget_items")
        .select("*, rooms(name), trade_layers(name)")
        .order("sheet_row_number", { ascending: true, nullsFirst: false }),
      supabase.from("payments").select("budget_item_id, amount_gross"),
      supabase
        .from("approval_queue")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);

    const paidByItem = new Map<string, number>();
    if (paymentsRes.data) {
      for (const p of paymentsRes.data as Record<string, unknown>[]) {
        const bId = String(p.budget_item_id || "");
        if (!bId) continue;
        paidByItem.set(bId, (paidByItem.get(bId) || 0) + Number(p.amount_gross || 0));
      }
    }

    if (budgetRes.data) {
      const mapped: BudgetItem[] = (budgetRes.data as Record<string, unknown>[]).map(
        (row, idx) => {
          const id = String(row.id ?? idx);
          const roomObj = row.rooms as { name?: string } | null;
          const layerObj = row.trade_layers as { name?: string } | null;

          const planned = Number(row.planned_gross ?? row.total_gross ?? 0);
          const accepted = Number(
            row.accepted_gross ?? row.total_gross ?? planned
          );
          const rawStage = String(
            row.workflow_stage || "planned"
          ) as WorkflowStage;

          const dbPaid = Number(row.paid_gross ?? paidByItem.get(id) ?? 0);
          const paid =
            rawStage === "paid" && dbPaid === 0 ? accepted : dbPaid;

          const notesStr = (row.notes as string | null) ?? null;
          const contractor =
            (row.contractor_name as string | null) ??
            parseContractorFromNotes(notesStr);

          return {
            id,
            sheetRowId:
              (row.sheet_row_number as number | null) ??
              (row.sheet_row_id as number | null) ??
              idx + 1,
            title: String(row.title || "Névtelen tétel"),
            roomName: String(
              roomObj?.name || row.room_name || "Általános / Közös"
            ),
            tradeLayerName: String(
              layerObj?.name || row.trade_layer_name || "Általános"
            ),
            contractorName: contractor,
            plannedGross: Number.isNaN(planned) ? 0 : planned,
            acceptedGross: Number.isNaN(accepted) ? 0 : accepted,
            paidGross: Number.isNaN(paid) ? 0 : paid,
            paymentMethod:
              (row.payment_method as "transfer" | "cash" | null) ?? null,
            startDate: (row.start_date as string | null) ?? null,
            endDate: (row.completion_date as string | null) ?? null,
            workflowStage: rawStage,
            pmReviewed: Boolean(row.pm_qc_approved_at || row.pm_reviewed),
            qcApproved: Boolean(row.pm_qc_approved_at || row.qc_approved),
            gmailMessageId: (row.gmail_message_id as string | null) ?? null,
            gmailThreadId: (row.gmail_thread_id as string | null) ?? null,
            emailSubject: (row.email_subject as string | null) ?? null,
            senderEmail: (row.sender_email as string | null) ?? null,
            notes: notesStr,
            createdAt: (row.created_at as string | null) ?? null,
            updatedAt: (row.updated_at as string | null) ?? null,
          };
        }
      );
      setItems(mapped);
      setDataSourceLabel(`Supabase (${mapped.length} tétel)`);
    } else if (budgetRes.error) {
      setDataSourceLabel(`Hiba: ${budgetRes.error.message}`);
    }

    if (queueRes.data) {
      const mappedQ: ApprovalQueueItem[] = (
        queueRes.data as Record<string, unknown>[]
      ).map((row) => {
        const payload =
          (row.payload as Record<string, unknown>) ||
          (row.extracted_payload as Record<string, unknown>) ||
          {};
        return {
          id: String(row.id),
          queueType:
            (row.queue_type as ApprovalQueueItem["queueType"]) || "gmail_quote",
          title: String(
            payload.title ||
              payload.subject ||
              row.summary ||
              "Beérkezett várólistás elem"
          ),
          contractorName:
            (payload.contractor_name as string | null) ??
            (payload.contractor as string | null) ??
            null,
          senderEmail:
            (payload.sender_email as string | null) ??
            (payload.from as string | null) ??
            null,
          emailSubject:
            (payload.email_subject as string | null) ??
            (payload.subject as string | null) ??
            null,
          gmailMessageId:
            (payload.gmail_message_id as string | null) ??
            (payload.message_id as string | null) ??
            null,
          gmailThreadId:
            (payload.gmail_thread_id as string | null) ??
            (payload.thread_id as string | null) ??
            null,
          amountGross:
            payload.amount_gross !== undefined && payload.amount_gross !== null
              ? Number(payload.amount_gross)
              : null,
          summary: String(
            payload.summary || row.discrepancy
