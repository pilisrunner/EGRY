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
import { calculateCockpitSummary, isItemFresh } from "../lib/metrics";
import { CockpitView } from "../components/CockpitView";
import MarketBenchmarkPanel from "../components/MarketBenchmarkPanel";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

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

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setLastSeenIso(window.localStorage.getItem(LAST_SEEN_KEY));
    }
  }, []);

  const markAllAsSeen = useCallback(() => {
    const nowIso = new Date().toISOString();
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LAST_SEEN_KEY, nowIso);
    }
    setLastSeenIso(nowIso);
    showToast("Minden jelenlegi tétel olvasottnak jelölve.");
  }, [showToast]);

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
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const loadData = useCallback(async () => {
    if (!supabase || !session?.user) return;
    setLoading(true);

    const { data: profileData } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", session.user.id)
      .maybeSingle();

    if (profileData && VALID_ROLES.includes(profileData.role as UserRole)) {
      setRole(profileData.role as UserRole);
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
        if (bId) {
          paidByItem.set(
            bId,
            (paidByItem.get(bId) || 0) + Number(p.amount_gross || 0)
          );
        }
      }
    }

    if (budgetRes.data) {
      const mapped: BudgetItem[] = (
        budgetRes.data as Record<string, unknown>[]
      ).map((row, idx) => {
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
        const paid = rawStage === "paid" && dbPaid === 0 ? accepted : dbPaid;
        const notesStr = (row.notes as string | null) ?? null;

        return {
          id,
          sheetRowId: (row.sheet_row_number as number | null) ?? idx + 1,
          title: String(row.title || "Névtelen tétel"),
          roomName: String(roomObj?.name || "Általános / Közös"),
          tradeLayerName: String(layerObj?.name || "Általános"),
          contractorName:
            (row.contractor_name as string | null) ??
            parseContractorFromNotes(notesStr),
          plannedGross: Number.isNaN(planned) ? 0 : planned,
          acceptedGross: Number.isNaN(accepted) ? 0 : accepted,
          paidGross: Number.isNaN(paid) ? 0 : paid,
          paymentMethod: null,
          startDate: (row.start_date as string | null) ?? null,
          endDate: (row.completion_date as string | null) ?? null,
          workflowStage: rawStage,
          pmReviewed: Boolean(row.pm_qc_approved_at),
          qcApproved: Boolean(row.pm_qc_approved_at),
          gmailMessageId: (row.gmail_message_id as string | null) ?? null,
          gmailThreadId: (row.gmail_thread_id as string | null) ?? null,
          emailSubject: (row.email_subject as string | null) ?? null,
          senderEmail: (row.sender_email as string | null) ?? null,
          notes: notesStr,
          createdAt: (row.created_at as string | null) ?? null,
          updatedAt: (row.updated_at as string | null) ?? null,
        };
      });
      setItems(mapped);
      setDataSourceLabel("Supabase (" + mapped.length + " tétel)");
    } else if (budgetRes.error) {
      setDataSourceLabel("Hiba: " + budgetRes.error.message);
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
            payload.title || payload.subject || "Beérkezett várólistás elem"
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
            payload.summary || row.discrepancy_note || "Ellenőrzésre vár"
          ),
          discrepancyNote: (row.discrepancy_note as string | null) ?? null,
          matchedBudgetItemId:
            (row.matched_budget_item_id as string | null) ?? null,
          status: "pending",
          createdAt: String(row.created_at || new Date().toISOString()),
        };
      });
      setQueueItems(mappedQ);
    }

    setLoading(false);
  }, [session]);

  useEffect(() => {
    if (session?.user) {
      loadData();
    }
  }, [session, loadData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSubmittingAuth(true);
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) setAuthError(error.message);
    setSubmittingAuth(false);
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setItems([]);
    setQueueItems([]);
  };

  const summary = useMemo(
    () => calculateCockpitSummary(items, areaSqm),
    [items, areaSqm]
  );

  const freshBudgetCount = useMemo(
    () =>
      items.filter((i) =>
        isItemFresh(i.updatedAt || i.createdAt, lastSeenIso)
      ).length,
    [items, lastSeenIso]
  );

  const freshQueueCount = useMemo(
    () =>
      queueItems.filter((q) => isItemFresh(q.createdAt, lastSeenIso)).length,
    [queueItems, lastSeenIso]
  );

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (role === "contractor" && item.contractorName !== "Seres Csaba") {
        return false;
      }
      if (
        onlyFresh &&
        !isItemFresh(item.updatedAt || item.createdAt, lastSeenIso)
      ) {
        return false;
      }
      if (stageFilter !== "all" && item.workflowStage !== stageFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = [
          item.title,
          item.contractorName || "",
          item.roomName,
          item.tradeLayerName,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, role, onlyFresh, lastSeenIso, stageFilter, searchQuery]);

  const handleStageChange = async (
    itemId: string,
    nextStage: WorkflowStage,
    markPaidFull = false
  ) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const newPaid = markPaidFull
      ? Math.max(target.acceptedGross, target.plannedGross)
      : target.paidGross;

    setItems((prev) =>
      prev.map((i) =>
        i.id === itemId
          ? {
              ...i,
              workflowStage: nextStage,
              paidGross: newPaid,
              updatedAt: new Date().toISOString(),
            }
          : i
      )
    );

    if (supabase) {
      await supabase
        .from("budget_items")
        .update({
          workflow_stage: nextStage,
          updated_at: new Date().toISOString(),
        })
        .eq("id", itemId);
    }
    showToast("Státusz frissítve.");
  };

  const handleQueueDecision = async (
    queueId: string,
    decision: "approved" | "rejected"
  ) => {
    setQueueItems((prev) => prev.filter((q) => q.id !== queueId));
    if (supabase) {
      await supabase
        .from("approval_queue")
        .update({ status: decision, resolved_at: new Date().toISOString() })
        .eq("id", queueId);
    }
    showToast(
      decision === "approved"
        ? "Várólistás elem jóváhagyva."
        : "Várólistás elem elvetve."
    );
  };

  const exportCsv = () => {
    const headers = [
      "Sor",
      "Tétel",
      "Helyiség",
      "Szakág",
      "Vállalkozó",
      "Tervezett (Ft)",
      "Elfogadott (Ft)",
      "Kifizetett (Ft)",
    ];
    const rows = filteredItems.map((i) => [
      i.sheetRowId ?? "",
      '"' + i.title.replace(/"/g, '""') + '"',
      '"' + i.roomName + '"',
      '"' + i.tradeLayerName + '"',
      '"' + (i.contractorName || "") + '"',
      i.plannedGross,
      i.acceptedGross,
      i.paidGross,
    ]);
    const csv = [
      "\uFEFF" + headers.join(";"),
      ...rows.map((r) => r.join(";")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      "egry36_koltsegvetes_" + new Date().toISOString().slice(0, 10) + ".csv";
    link.click();
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center text-sm text-slate-600">
        Munkamenet ellenőrzése...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-amber-50 flex items-center justify-center font-semibold">
              E36
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                EGRY 36 • Projekt Cockpit
              </h1>
              <p className="text-xs text-slate-500">
                Bejelentkezés a felújítási projektbe
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                E-mail cím
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="peter.todor@gmail.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jelszó
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {authError && (
              <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={submittingAuth}
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
            >
              {submittingAuth ? "Belépés..." : "Belépés"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <CockpitView
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      role={role}
      setRole={setRole}
      areaSqm={areaSqm}
      setAreaSqm={setAreaSqm}
      userEmail={session.user.email || ""}
      dataSourceLabel={dataSourceLabel}
      loading={loading}
      summary={summary}
      filteredItems={filteredItems}
      queueItems={queueItems}
      freshBudgetCount={freshBudgetCount}
      freshQueueCount={freshQueueCount}
      onlyFresh={onlyFresh}
      setOnlyFresh={setOnlyFresh}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      stageFilter={stageFilter}
      setStageFilter={setStageFilter}
      lastSeenIso={lastSeenIso}
      toastMsg={toastMsg}
      viewerPerms={viewerPerms}
      setViewerPerms={setViewerPerms}
      onMarkAllSeen={markAllAsSeen}
      onLogout={handleLogout}
      onStageChange={handleStageChange}
      onQueueDecision={handleQueueDecision}
      onExportCsv={exportCsv}
      marketBenchmarkSlot={
        <MarketBenchmarkPanel
          areaSqm={areaSqm}
          acceptedPerSqm={summary.acceptedPerSqm}
          paidPerSqm={summary.paidPerSqm}
        />
      }
    />
  );
}
