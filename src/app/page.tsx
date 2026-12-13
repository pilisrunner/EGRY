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

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg(null);
    }, 3500);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(LAST_SEEN_KEY);
    setLastSeenIso(saved);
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

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!supabase || !session?.user) return;
    setLoading(true);

    const { data: profileData } = await supabase
      .from("profiles")
      .select(
        "role, can_view_workflows, can_view_photos, can_view_blueprints, can_view_budget"
      )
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
        paidByItem.set(
          bId,
          (paidByItem.get(bId) || 0) + Number(p.amount_gross || 0)
        );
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
      });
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
    if (error) {
      setAuthError(error.message);
    }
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
        const hay = `${item.title} ${item.contractorName || ""} ${item.roomName} ${item.tradeLayerName}`.toLowerCase();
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

      if (markPaidFull && newPaid > target.paidGross) {
        await supabase.from("payments").insert({
          budget_item_id: itemId,
          amount_gross: newPaid - target.paidGross,
          payment_date: new Date().toISOString().slice(0, 10),
          method: "cash",
          payment_type: "final",
          source: "manual_cash",
          verified_by_owner: true,
        });
      }
    }
    showToast(`Státusz frissítve: ${STAGE_META[nextStage].label}`);
  };

  const handleQueueDecision = async (
    queueId: string,
    decision: "approved" | "rejected"
  ) => {
    setQueueItems((prev) => prev.filter((q) => q.id !== queueId));
    if (supabase) {
      await supabase
        .from("approval_queue")
        .update({ status: decision })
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
      "Státusz",
    ];
    const rows = filteredItems.map((i) => [
      i.sheetRowId ?? "",
      `"${i.title.replace(/"/g, '""')}"`,
      `"${i.roomName}"`,
      `"${i.tradeLayerName}"`,
      `"${i.contractorName || ""}"`,
      i.plannedGross,
      i.acceptedGross,
      i.paidGross,
      STAGE_META[i.workflowStage].label,
    ]);
    const csv = [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const today = new Date().toISOString().slice(0, 10);
    link.download = `egry36_koltsegvetes_${today}.csv`;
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

  const canSeeBudget =
    role === "co_owner" ||
    role === "pm" ||
    (role === "viewer" && viewerPerms.canViewBudget);

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-slate-900 pb-24 md:pb-12">
      {toastMsg && (
        <div className="fixed bottom-20 md:bottom-6 right-6 z-50 rounded-xl bg-slate-900 text-white px-4 py-3 text-sm font-medium shadow-lg border border-slate-700">
          {toastMsg}
        </div>
      )}

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-amber-50 flex items-center justify-center font-semibold tracking-tight text-sm">
              E36
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-semibold text-slate-900 tracking-tight text-base sm:text-lg">
                  EGRY 36 • Projekt Cockpit
                </h1>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {dataSourceLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden sm:block">
                1111 Budapest, Egry József u. 36. 7/3 • {areaSqm} m²
                {session.user.email ? ` • ${session.user.email}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {(freshBudgetCount > 0 || freshQueueCount > 0) && (
              <button
                onClick={markAllAsSeen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition"
                title="Minden új tétel megtekintettnek jelölése"
              >
                <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
                <span>{freshBudgetCount + freshQueueCount} új</span>
              </button>
            )}

            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm font-medium text-slate-800 shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="co_owner">Tulajdonos (Péter / Rita)</option>
              <option value="pm">Projektvezető (Misi)</option>
              <option value="contractor">Mester Portál (Seres Csaba)</option>
              <option value="viewer">Nézegető (Tervező / Család)</option>
            </select>

            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Kilépés
            </button>
          </div>
        </div>

        <nav className="hidden md:block border-t border-slate-100 bg-white">
          <div className="max-w-7xl mx-auto px-6 flex items-center gap-1">
            {[
              {
                id: "overview" as NavTab,
                label: "1. Áttekintés",
                badge: queueItems.length,
              },
              {
                id: "budget" as NavTab,
                label: "2. Költségvetés & Táblák",
                badge: freshBudgetCount,
              },
              {
                id: "execution" as NavTab,
                label: "3. Kivitelezés & Hibalista",
                badge: 0,
              },
              {
                id: "market" as NavTab,
                label: "4. Piaci Benchmark & Szemle",
                badge: 0,
              },
              {
                id: "settings" as NavTab,
                label: "5. Beállítások & Jogosultságok",
                badge: 0,
              },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative px-4 py-3 text-sm font-medium transition flex items-center gap-2 border-b-2 ${
                    active
                      ? "border-slate-900 text-slate-900"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-full ${
                        active
                          ? "bg-slate-900 text-white"
                          : "bg-sky-100 text-sky-800"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {activeTab === "overview" && (
          <div className="space-y-6">
            {canSeeBudget ? (
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    title: "Tervezett keret",
                    amount: summary.plannedTotal,
                    perSqm: summary.plannedPerSqm,
                    accent: "text-slate-900",
                  },
                  {
                    title: "Elfogadott ajánlatok",
                    amount: summary.acceptedTotal,
                    perSqm: summary.acceptedPerSqm,
                    accent: "text-indigo-700",
                  },
                  {
                    title: "Ténylegesen kifizetve",
                    amount: summary.paidTotal,
                    perSqm: summary.paidPerSqm,
                    accent: "text-emerald-700",
                  },
                  {
                    title: "Fennmaradó hátralék",
                    amount: summary.remainingTotal,
                    perSqm: summary.remainingPerSqm,
                    accent: "text-amber-700",
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.title}
                    className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs"
                  >
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                      {kpi.title}
                    </p>
                    <p
                      className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight ${kpi.accent}`}
                    >
                      {formatHuf(kpi.amount)}
                    </p>
                    <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                      <span>Egységár ({areaSqm} m²):</span>
                      <span className="font-semibold tabular-nums">
                        {formatHuf(kpi.perSqm)}/m²
                      </span>
                    </div>
                  </div>
                ))}
              </section>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900">
                A pénzügyi mutatók ebben a szerepkörben el vannak rejtve.
              </div>
            )}

            {(role === "co_owner" || role === "pm") && (
              <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Jóváhagyási várólista ({queueItems.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Gmailből és szinkronból érkező jelölt tételek – egy kattintással megnyitható az eredeti e-mail
                  </p>
                </div>

                {queueItems.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">
                    Nincs függőben lévő jóváhagyási elem.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {queueItems.slice(0, 8).map((q) => {
                      const fresh = isItemFresh(q.createdAt, lastSeenIso);
                      const gmailHref = buildGmailUrl({
                        messageId: q.gmailMessageId,
                        threadId: q.gmailThreadId,
                        subject: q.emailSubject || q.title,
                        senderEmail: q.senderEmail,
                        fallbackQuery: q.contractorName || q.title,
                      });
                      return (
                        <div
                          key={q.id}
                          className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition ${
                            fresh
                              ? "border-sky-300 bg-sky-50/40"
                              : "border-slate-200 bg-slate-50/50"
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {fresh && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-sky-600 text-white">
                                    ÚJ
                                  </span>
                                )}
                                <span className="text-xs font-medium text-slate-600">
                                  {q.contractorName || q.senderEmail || "Gmail"}
                                </span>
                              </div>
                              {q.amountGross !== null && (
                                <span className="text-sm font-semibold tabular-nums text-slate-900">
                                  {formatHuf(q.amountGross)}
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-semibold text-slate-900">
                              {q.title}
                            </h3>
                            <p className="text-xs text-slate-600 line-clamp-2">
                              {q.summary}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                            <a
                              href={gmailHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 underline underline-offset-2"
                            >
                              <span>Eredeti e-mail ↗</span>
                            </a>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() =>
                                  handleQueueDecision(q.id, "rejected")
                                }
                                className="px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/70"
                              >
                                Elvetés
                              </button>
                              <button
                                onClick={() =>
                                  handleQueueDecision(q.id, "approved")
                                }
                                className="px-3 py-1 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800"
                              >
                                Jóváhagyás
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Épp futó munkafázisok ({summary.runningItems.length})
                </h2>
                <div className="divide-y divide-slate-100">
                  {summary.runningItems.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      Nincs aktív futó tétel.
                    </p>
                  ) : (
                    summary.runningItems.map((item) => (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {item.contractorName || "Nincs mester"} •{" "}
                            {STAGE_META[item.workflowStage].label}
                          </p>
                        </div>
                        {canSeeBudget && (
                          <span className="text-sm font-semibold tabular-nums text-slate-800">
                            {formatHuf(item.acceptedGross || item.plannedGross)}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Várakozó / Előkészítés alatt ({summary.pendingItems.length})
                </h2>
                <div className="divide-y divide-slate-100">
                  {summary.pendingItems.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      Nincs várakozó tétel.
                    </p>
                  ) : (
                    summary.pendingItems.slice(0, 8).map((item) => (
                      <div
                        key={item.id}
                        className="py-2.5 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-medium text-slate-900">
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {item.contractorName || "Tervezés / Beszerzés"} •{" "}
                            {STAGE_META[item.workflowStage].label}
                          </p>
                        </div>
                        {canSeeBudget && (
                          <span className="text-sm font-semibold tabular-nums text-slate-800">
                            {formatHuf(item.acceptedGross || item.plannedGross)}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {activeTab === "budget" && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Teljes Költségvetés & Élő Adattáblák
                </h2>
                <p className="text-xs text-slate-500">
                  Kétirányú szinkronban a Google Sheets munkafüzetekkel
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={SHEETS_BUDGET_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition"
                >
                  Google Sheets: Egry 36 felújítás ↗
                </a>
                <a
                  href={SHEETS_INTERIOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100 transition"
                >
                  Google Sheets: Anyaglista ↗
                </a>
                <button
                  onClick={exportCsv}
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition"
                >
                  Élő tábla export (CSV)
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-4 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Keresés tételre, mesterre, helyiségre..."
                className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring
