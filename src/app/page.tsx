"use client";

import React, { useState } from "react";
import { BudgetItem, UserRole, ViewerPermissions } from "../types/project";
import { ExecutiveCockpit } from "../components/ExecutiveCockpit";
import { ApprovalQueuePanel, QueueItem } from "../components/ApprovalQueuePanel";
import { ContractorPortal } from "../components/ContractorPortal";
import { ViewerPermissionsPanel, ViewerUserRow } from "../components/ViewerPermissionsPanel";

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

const INITIAL_QUEUE: QueueItem[] = [
  {
    id: "q-1",
    queueType: "gmail_quote",
    title: "Egyedi bútorasztalos ajánlat (konyha, előszoba, nappali)",
    contractorName: "Asztalos partner",
    amountGross: null,
    discrepancyNote: "Misi előzetes műszaki és ár-ellenőrzésére vár.",
    createdAt: "2026-12-12",
  },
];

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

export default function Egry36ProjectApp() {
  const [role, setRole] = useState<UserRole>("co_owner");
  const [items, setItems] = useState<BudgetItem[]>(INITIAL_ITEMS);
  const [queue, setQueue] = useState<QueueItem[]>(INITIAL_QUEUE);
  const [viewers, setViewers] = useState<ViewerUserRow[]>(INITIAL_VIEWERS);

  const handleMarkCashPaid = (itemId: string) => {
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
  };

  const handleApproveQueue = (queueId: string) => {
    setQueue((prev) => prev.filter((q) => q.id !== queueId));
  };

  const handleRejectQueue = (queueId: string) => {
    setQueue((prev) => prev.filter((q) => q.id !== queueId));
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

  const activeViewer = viewers[1];

  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-white">
        <div className="text-sm font-semibold">
          EGRY 36 • Felújítás Menedzsment (MVP)
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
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
        </div>
      </header>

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
