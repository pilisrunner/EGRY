"use client";

import React, { useMemo, useState } from "react";
import { BudgetItem, UserRole, WorkflowStage } from "../types/project";
import {
  calculateCockpitSummary,
  formatHuf,
  getWorkflowStageLabel,
} from "../lib/metrics";

interface ExecutiveCockpitProps {
  items: BudgetItem[];
  role: UserRole;
  defaultAreaSqm?: number;
  onTransitionStage?: (itemId: string, nextStage: WorkflowStage) => void;
  onMarkCashPaid?: (itemId: string) => void;
}

export const ExecutiveCockpit: React.FC<ExecutiveCockpitProps> = ({
  items,
  role,
  defaultAreaSqm = 73,
  onTransitionStage,
  onMarkCashPaid,
}) => {
  const [areaSqm, setAreaSqm] = useState<number>(defaultAreaSqm);
  const [taskFilter, setTaskFilter] = useState<"all" | "running" | "pending">("all");

  const summary = useMemo(
    () => calculateCockpitSummary(items, areaSqm),
    [items, areaSqm]
  );

  const visibleTasks = useMemo(() => {
    if (taskFilter === "running") return summary.runningItems;
    if (taskFilter === "pending") return summary.pendingItems;
    return [...summary.runningItems, ...summary.pendingItems];
  }, [summary, taskFilter]);

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            EGRY 36 • Helikopter-nézet (Executive Cockpit)
          </h1>
          <p className="text-sm text-slate-500">
            Budapest XI., Egry József u. 36. 7/3 • Hasznos alapterület: {summary.areaSqm} m²
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <span>Alapterület (m²):</span>
          <input
            type="number"
            min={10}
            max={300}
            step={0.5}
            value={areaSqm}
            onChange={(e) => setAreaSqm(Number(e.target.value) || 73)}
            className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-right font-medium text-slate-900"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Tervezett keret"
          total={formatHuf(summary.plannedTotal)}
          perSqm={`${formatHuf(summary.plannedPerSqm)} / m²`}
        />
        <KpiCard
          title="Elfogadott ajánlatok"
          total={formatHuf(summary.acceptedTotal)}
          perSqm={`${formatHuf(summary.acceptedPerSqm)} / m²`}
        />
        <KpiCard
          title="Tényleges kifizetések"
          total={formatHuf(summary.paidTotal)}
          perSqm={`${formatHuf(summary.paidPerSqm)} / m²`}
          accent="emerald"
        />
        <KpiCard
          title="Fennmaradó hátralék"
          total={formatHuf(summary.remainingTotal)}
          perSqm={`${formatHuf(summary.remainingPerSqm)} / m²`}
          accent="amber"
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Épp futó és várakozó feladatok
            </h2>
            <p className="text-xs text-slate-500">
              Futó: {summary.runningItems.length} tétel • Várakozó: {summary.pendingItems.length} tétel
            </p>
          </div>

          <div className="flex gap-1.5 rounded-lg bg-slate-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTaskFilter("all")}
              className={`rounded-md px-3 py-1.5 ${
                taskFilter === "all" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              Mind ({summary.runningItems.length + summary.pendingItems.length})
            </button>
            <button
              type="button"
              onClick={() => setTaskFilter("running")}
              className={`rounded-md px-3 py-1.5 ${
                taskFilter === "running" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              Futó ({summary.runningItems.length})
            </button>
            <button
              type="button"
              onClick={() => setTaskFilter("pending")}
              className={`rounded-md px-3 py-1.5 ${
                taskFilter === "pending" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              Várakozó ({summary.pendingItems.length})
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {visibleTasks.map((task) => {
            const targetAmount = task.acceptedGross || task.plannedGross;
            const remaining = Math.max(0, targetAmount - task.paidGross);
            const isPaymentReady = task.workflowStage === "qc_accepted_payment_ready";
            const canMarkPaid = task.workflowStage !== "paid" && remaining > 0;

            return (
              <div
                key={task.id}
                className="flex flex-col justify-between gap-3 py-3.5 md:flex-row md:items-center"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">{task.title}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                      {task.roomName} • {task.tradeLayerName}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        isPaymentReady
                          ? "bg-emerald-100 text-emerald-800"
                          : task.workflowStage === "completed_reported"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {getWorkflowStageLabel(task.workflowStage)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Mester: {task.contractorName ?? "Nincs kijelölve"} • Időzítés:{" "}
                    {task.startDate ?? "—"} → {task.endDate ?? "—"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 md:justify-end">
                  <div className="mr-2 text-right">
                    <div className="text-sm font-semibold text-slate-900">
                      {formatHuf(targetAmount)}
                    </div>
                    <div className="text-xs text-slate-500">
                      Hátralék: {formatHuf(remaining)}
                    </div>
                  </div>

                  {/* Misi (pm) szakmai és műszaki átvételi lépései */}
                  {role === "pm" && onTransitionStage && (
                    <>
                      {(task.workflowStage === "planned" ||
                        task.workflowStage === "quote_submitted") && (
                        <button
                          type="button"
                          onClick={() => onTransitionStage(task.id, "pm_reviewed")}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-700"
                        >
                          Szakmailag oké
                        </button>
                      )}
                      {task.workflowStage === "completed_reported" && (
                        <button
                          type="button"
                          onClick={() =>
                            onTransitionStage(task.id, "qc_accepted_payment_ready")
                          }
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-700"
                        >
                          Műszakilag átvéve
                        </button>
                      )}
                    </>
                  )}

                  {/* Tulajdonos (co_owner) megrendelési, indítási és kifizetési lépései */}
                  {role === "co_owner" && (
                    <>
                      {onTransitionStage &&
                        ["planned", "quote_submitted", "pm_reviewed"].includes(
                          task.workflowStage
                        ) && (
                          <button
                            type="button"
                            onClick={() => onTransitionStage(task.id, "owner_approved")}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
                          >
                            Megrendelés
                          </button>
                        )}

                      {onTransitionStage && task.workflowStage === "owner_approved" && (
                        <button
                          type="button"
                          onClick={() => onTransitionStage(task.id, "in_progress")}
                          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-700"
                        >
                          Munka indítása
                        </button>
                      )}

                      {onTransitionStage && task.workflowStage === "completed_reported" && (
                        <button
                          type="button"
                          onClick={() =>
                            onTransitionStage(task.id, "qc_accepted_payment_ready")
                          }
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
                        >
                          Átvétel jóváhagyása
                        </button>
                      )}

                      {canMarkPaid && onMarkCashPaid && (
                        <button
                          type="button"
                          onClick={() => onMarkCashPaid(task.id)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                            isPaymentReady
                              ? "bg-emerald-600 text-white hover:bg-emerald-700"
                              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          Fizetettre állítás
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

interface KpiCardProps {
  title: string;
  total: string;
  perSqm: string;
  accent?: "default" | "emerald" | "amber";
}

const KpiCard: React.FC<KpiCardProps> = ({
  title,
  total,
  perSqm,
  accent = "default",
}) => {
  const perSqmColor =
    accent === "emerald"
      ? "text-emerald-700 bg-emerald-50"
      : accent === "amber"
      ? "text-amber-800 bg-amber-50"
      : "text-slate-700 bg-slate-100";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium text-slate-500">{title}</div>
      <div className="mt-1.5 text-xl font-bold text-slate-900">{total}</div>
      <div className={`mt-2 inline-block rounded-md px-2 py-0.5 text-xs font-semibold ${perSqmColor}`}>
        {perSqm}
      </div>
    </div>
  );
};
