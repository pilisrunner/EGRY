"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { BudgetItem, UserRole, ViewerPermissions, WorkflowStage } from "../types/project";
import { ExecutiveCockpit } from "../components/ExecutiveCockpit";
import { ApprovalQueuePanel, QueueItem } from "../components/ApprovalQueuePanel";
import { ContractorPortal } from "../components/ContractorPortal";
import { ViewerPermissionsPanel, ViewerUserRow } from "../components/ViewerPermissionsPanel";
import { supabase } from "../lib/supabaseClient";

const INITIAL_ITEMS: BudgetItem[] = [
  {
    id: "item-gipszkarton",
    title: "Gipszkartonozás & hanggátló aknafal",
    roomName: "Általános / Közös",
    tradeLayerName: "Falazás / Szárazépítészet",
    contractorName: "Seres Csaba",
    plannedGross: 4190505,
    acceptedGross: 4190505,
    paidGross: 4190505,
    paymentMethod: "cash",
    startDate: "2026-11-02",
    endDate: "2026-12-06",
    workflowStage: "paid",
    pmReviewed: true,
    qcApproved: true,
  },
  {
    id: "item-nyilaszaro-beepit",
    title: "Külső nyílászárók szállítása és beépítése",
    roomName: "Nappali–Konyha",
    tradeLayerName: "Nyílászárók",
    contractorName: "Magyar Szilveszter (Innova 22)",
    plannedGross: 952500,
    acceptedGross: 952500,
    paidGross: 0,
    paymentMethod: null,
    startDate: "2027-01-12",
    endDate: "2027-01-18",
    workflowStage: "owner_approved",
    pmReviewed: true,
    qcApproved: false,
  },
  {
    id: "item-aljzatkiegyenlites",
    title: "Aljzatkiegyenlítés",
    roomName: "Általános / Közös",
    tradeLayerName: "Aljzat",
    contractorName: "Szabó Áron",
    plannedGross: 1319530,
    acceptedGross: 1319530,
    paidGross: 0,
    paymentMethod: null,
    startDate: "2027-01-20",
    endDate: "2027-01-25",
    workflowStage: "owner_approved",
    pmReviewed: true,
    qcApproved: false,
  },
  {
    id: "item-gepeszet-szerelveny",
    title: "Gépészet (szerelvényezés és végszámla)",
    roomName: "Fürdőszoba",
    tradeLayerName: "Gépészet",
    contractorName: "Nagy Gábor (Wema Épgép)",
    plannedGross: 2232000,
    acceptedGross: 2232000,
    paidGross: 1300000,
    paymentMethod: "transfer",
    startDate: "2026-10-01",
    endDate: "2027-02-05",
    workflowStage: "in_progress",
    pmReviewed: true,
    qcApproved: false,
  },
];

const INITIAL_QUEUE: QueueItem[] = [];

const INITIAL_VIEWERS: ViewerUserRow[] = [
  {
    userId: "v-designers",
    fullName: "Debreczeni András & Oláh Ildikó",
    email: "debrandr@gmail.com",
    label: "Tervezők",
    permissions: {
      canViewWorkflows: true,
      canViewPhotos: true,
      canViewBlueprints: true,
      canViewBudget: true,
    },
  },
  {
    userId: "v-family",
    fullName: "Lányok (Családtagok)",
    email: "family@example.com",
    label: "Család",
    permissions: {
      canViewWorkflows: true,
      canViewPhotos: true,
      canViewBlueprints: true,
      canViewBudget: false,
    },
  },
];

function parseContractorFromNotes(notes: string | null): string | null {
  if (!notes) return null;
  const firstSegment = notes.split("|")[0]?.trim();
  return firstSegment || null;
}

const VALID_ROLES: UserRole[] = ["co_owner", "pm", "contractor", "viewer"];

export default function Egry36ProjectApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState<boolean>(false);

  const [role, setRole] = useState<UserRole>("co_owner");
  const [items, setItems] = useState<BudgetItem[]>(INITIAL_ITEMS);
  const [queue, setQueue] = useState<QueueItem[]>(INITIAL_QUEUE);
  const [viewers, setViewers] = useState<ViewerUserRow[]>(INITIAL_VIEWERS);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>("Alap mintaadatok");
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const fetchProjectData = useCallback(async (userId: string) => {
    if (!supabase) return;

    const { data: profileData } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (profileData?.role && VALID_ROLES.includes(profileData.role as UserRole)) {
      setRole(profileData.role as UserRole);
    }

    const { data: dbItems, error: itemsError } = await supabase
      .from("budget_items")
      .select(
        "id, title, total_gross, planned_gross, workflow_stage, pm_qc_approved_at, owner_approved_at, completion_date, notes, rooms(name), trade_layers(name)"
      )
      .order("sheet_row_number", { ascending: true });

    if (!itemsError && dbItems && dbItems.length > 0) {
      const mappedItems: BudgetItem[] = dbItems.map((row) => {
        const roomObj = Array.isArray(row.rooms) ? row.rooms[0] : row.rooms;
        const tradeObj = Array.isArray(row.trade_layers)
          ? row.trade_layers[0]
          : row.trade_layers;
        const totalGross = Number(row.total_gross) || 0;
        const plannedGross = Number(row.planned_gross) || totalGross;
        const stage = (row.workflow_stage || "planned") as WorkflowStage;

        return {
          id: String(row.id),
          title: String(row.title),
          roomName: roomObj?.name ? String(roomObj.name) : "Általános / Közös",
          tradeLayerName: tradeObj?.name ? String(tradeObj.name) : "Általános",
          contractorName: parseContractorFromNotes(row.notes),
          plannedGross,
          acceptedGross: totalGross,
          paidGross: stage === "paid" ? totalGross : 0,
          paymentMethod: stage === "paid" ? "cash" : null,
          startDate: null,
          endDate: row.completion_date ? String(row.completion_date) : null,
          workflowStage: stage,
          pmReviewed: Boolean(row.pm_qc_approved_at || row.owner_approved_at),
          qcApproved: Boolean(row.pm_qc_approved_at),
        };
      });

      setItems(mappedItems);
      setDataSourceLabel("Supabase (budget_items)");
    }

    const { data: dbQueue, error: queueError } = await supabase
      .from("approval_queue")
      .select("id, queue_type, payload, discrepancy_note, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (!queueError && dbQueue) {
      const mappedQueue: QueueItem[] = dbQueue.map((q) => {
        const payloadObj =
          q.payload && typeof q.payload === "object"
            ? (q.payload as Record<string, unknown>)
            : {};
        const parsedObj =
          payloadObj.parsed && typeof payloadObj.parsed === "object"
            ? (payloadObj.parsed as Record<string, unknown>)
            : null;
        const mappedObj =
          payloadObj.mapped && typeof payloadObj.mapped === "object"
            ? (payloadObj.mapped as Record<string, unknown>)
            : null;

        const title =
          (typeof mappedObj?.title === "string" && mappedObj.title) ||
          (typeof payloadObj.title === "string" && payloadObj.title) ||
          `Várólistás tétel (${String(q.queue_type)})`;

        const rawAmount =
          parsedObj?.amount_gross ?? mappedObj?.total_gross ?? payloadObj.amount_gross;
        const amountGross =
          typeof rawAmount === "number" && !Number.isNaN(rawAmount) ? rawAmount : null;

        return {
          id: String(q.id),
          queueType: (q.queue_type as QueueItem["queueType"]) || "gmail_quote",
          title,
          contractorName:
            typeof parsedObj?.beneficiary_name === "string"
              ? parsedObj.beneficiary_name
              : null,
          amountGross,
          discrepancyNote: q.discrepancy_note ? String(q.discrepancy_note) : null,
          createdAt: q.created_at
            ? String(q.created_at).slice(0, 10)
            : new Date().toISOString().slice(0, 10),
        };
      });

      setQueue(mappedQueue);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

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

  useEffect(() => {
    if (!supabase || !session?.user) {
      setItems(INITIAL_ITEMS);
      setQueue(INITIAL_QUEUE);
      setDataSourceLabel("Alap mintaadatok");
      return;
    }

    fetchProjectData(session.user.id);
  }, [session, fetchProjectData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setAuthError("Hiányzik a Supabase kliens konfigurációja.");
      return;
    }
    setSubmittingAuth(true);
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setSubmittingAuth(false);
    if (error) {
      setAuthError("Hibás e-mail-cím vagy jelszó.");
    }
  };

  const handleLogout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  const handleMarkCashPaid = async (itemId: string) => {
    const target = items.find((i) => i.id === itemId);
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              paidGross: item.acceptedGross,
              paymentMethod: "cash",
              workflowStage: "paid",
            }
          : item
      )
    );

    if (!supabase || !session?.user || !target) return;

    await supabase
      .from("budget_items")
      .update({
        workflow_stage: "paid",
        updated_at: new Date().toISOString(),
      })
      .eq("id", itemId);
  };

  const handleApproveQueue = async (queueId: string) => {
    const target = queue.find((q) => q.id === queueId);
    setQueue((prev) => prev.filter((q) => q.id !== queueId));
    setActionBanner(null);

    if (!supabase || !session?.user) return;

    const { data: queueRow } = await supabase
      .from("approval_queue")
      .select("id, queue_type, matched_budget_item_id, payload")
      .eq("id", queueId)
      .maybeSingle();

    const { error: updateQueueError } = await supabase
      .from("approval_queue")
      .update({
        status: "approved",
        resolved_at: new Date().toISOString(),
        resolved_by: session.user.id,
      })
      .eq("id", queueId);

    if (updateQueueError) {
      setActionBanner(`Hiba a jóváhagyás mentésekor: ${updateQueueError.message}`);
      await fetchProjectData(session.user.id);
      return;
    }

    const payloadObj =
      queueRow?.payload && typeof queueRow.payload === "object"
        ? (queueRow.payload as Record<string, unknown>)
        : {};
    const mappedObj =
      payloadObj.mapped && typeof payloadObj.mapped === "object"
        ? (payloadObj.mapped as Record<string, unknown>)
        : {};

    const grossAmount =
      typeof mappedObj.total_gross === "number"
        ? mappedObj.total_gross
        : target?.amountGross ?? null;

    if (queueRow?.matched_budget_item_id) {
      const updates: Record<string, unknown> = {
        owner_approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      if (typeof grossAmount === "number" && grossAmount > 0) {
        updates.total_gross = grossAmount;
      }
      if (queueRow.queue_type === "gmail_completion") {
        updates.workflow_stage = "completed_reported";
      }

      await supabase
        .from("budget_items")
        .update(updates)
        .eq("id", queueRow.matched_budget_item_id);

      setActionBanner("Jóváhagyva és frissítve a meglévő tételen.");
    } else if (
      queueRow &&
      (queueRow.queue_type === "gmail_quote" || queueRow.queue_type === "gmail_completion")
    ) {
      const itemTitle =
        (typeof mappedObj.title === "string" && mappedObj.title) ||
        target?.title ||
        "Jóváhagyott Gmail tétel";

      await supabase.from("budget_items").insert({
        title: itemTitle,
        total_gross: typeof grossAmount === "number" && grossAmount > 0 ? grossAmount : 0,
        planned_gross: typeof grossAmount === "number" && grossAmount > 0 ? grossAmount : 0,
        workflow_stage: "owner_approved",
        owner_approved_at: new Date().toISOString(),
        notes: target?.contractorName
          ? `${target.contractorName} | Gmail várólistából`
          : "Gmail várólistából",
      });

      setActionBanner("Jóváhagyva és új tételként felvéve a költségvetésbe.");
    }

    await fetchProjectData(session.user.id);
  };

  const handleRejectQueue = async (queueId: string) => {
    setQueue((prev) => prev.filter((q) => q.id !== queueId));
    setActionBanner(null);

    if (!supabase || !session?.user) return;

    const { error } = await supabase
      .from("approval_queue")
      .update({
        status: "rejected",
        resolved_at: new Date().toISOString(),
        resolved_by: session.user.id,
      })
      .eq("id", queueId);

    if (error) {
      setActionBanner(`Hiba az elutasítás mentésekor: ${error.message}`);
    } else {
      setActionBanner("Várólistás elem elutasítva / félretéve.");
    }

    await fetchProjectData(session.user.id);
  };

  const handleReportCompletion = (itemId: string, note: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, workflowStage: "completed_reported" }
          : item
      )
    );
    setQueue((prev) => [
      {
        id: `q-${Date.now()}`,
        queueType: "gmail_completion",
        title: `Készre jelentés: ${items.find((i) => i.id === itemId)?.title ?? itemId}`,
        contractorName: "Nagy Gábor",
        amountGross: 932000,
        discrepancyNote: note || "Mester készre jelentette – Misi műszaki átvételére vár.",
        createdAt: new Date().toISOString().slice(0, 10),
      },
      ...prev,
    ]);
  };

  const handleToggleViewerPerm = (
    userId: string,
    key: keyof ViewerPermissions,
    value: boolean
  ) => {
    setViewers((prev) =>
      prev.map((v) =>
        v.userId === userId
          ? { ...v, permissions: { ...v.permissions, [key]: value } }
          : v
      )
    );
  };

  if (authLoading) {
    return (
      <main className="mx-auto max-w-md p-8 text-center text-sm text-slate-500">
        Bejelentkezési állapot ellenőrzése...
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-md items-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div>
            <h1 className="text-lg font-semibold text-slate-900">EGRY 36 • Bejelentkezés</h1>
            <p className="text-xs text-slate-500">
              Lépj be a Supabase fiókoddal az élő projektadatok eléréséhez.
            </p>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">E-mail-cím</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              placeholder="nev@pelda.hu"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Jelszó</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              placeholder="••••••••"
            />
          </div>

          {authError && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{authError}</p>
          )}

          <button
            type="submit"
            disabled={submittingAuth}
            className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {submittingAuth ? "Belépés..." : "Bejelentkezés"}
          </button>
        </form>
      </main>
    );
  }

  const activeViewer = viewers[1];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-white">
        <div className="text-sm font-semibold">
          EGRY 36 • Felújítás Menedzsment (MVP) •{" "}
          <span className="font-normal text-emerald-300">{dataSourceLabel}</span>
          {session.user.email && (
            <span className="ml-2 font-normal text-slate-400">({session.user.email})</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ["co_owner", "Tulajdonos (Péter / Rita)"],
              ["pm", "Projektvezető (Misi)"],
              ["contractor", "Mester Portál"],
              ["viewer", "Nézegető (Család)"],
            ] as [UserRole, string][]
          ).map(([r, label]) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              className={`rounded-lg px-3 py-1.5 font-medium transition ${
                role === r ? "bg-white text-slate-900" : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleLogout}
            className="ml-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-rose-300 transition hover:bg-slate-700"
          >
            Kijelentkezés
          </button>
        </div>
      </header>

      {actionBanner && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <span>{actionBanner}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-emerald-700 underline"
          >
            Bezárás
          </button>
        </div>
      )}

      {role === "contractor" ? (
        <ContractorPortal
          contractorName="Nagy Gábor (Wema Épgép)"
          tradeLayerName="Gépészet"
          assignedItems={items.filter((i) => i.contractorName?.includes("Nagy Gábor"))}
          onReportCompletion={handleReportCompletion}
        />
      ) : (
        <>
          {(role !== "viewer" || activeViewer.permissions.canViewBudget) && (
            <ExecutiveCockpit
              items={items}
              defaultAreaSqm={73}
              onMarkCashPaid={role === "co_owner" ? handleMarkCashPaid : undefined}
            />
          )}

          {role === "viewer" && !activeViewer.permissions.canViewBudget && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              Nézegetői mód: A pénzügyi és költségvetési adatok rejtve vannak. A munkafolyamatok és fotók elérhetők.
            </div>
          )}

          <ApprovalQueuePanel
            role={role}
            items={queue}
            onApprove={handleApproveQueue}
            onReject={handleRejectQueue}
          />

          {role === "co_owner" && (
            <ViewerPermissionsPanel
              viewers={viewers}
              onToggle={handleToggleViewerPerm}
            />
          )}
        </>
      )}
    </main>
  );
}
