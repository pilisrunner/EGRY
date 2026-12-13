"use client";

import React, { useState } from "react";
import { BudgetItem } from "../types/project";
import { formatHuf, getWorkflowStageLabel } from "../lib/metrics";

interface ContractorPortalProps {
  contractorName: string;
  tradeLayerName: string;
  assignedItems: BudgetItem[];
  onStartWork?: (itemId: string) => Promise<void> | void;
  onReportCompletion: (itemId: string, note: string) => Promise<void> | void;
}

export const ContractorPortal: React.FC<ContractorPortalProps> = ({
  contractorName,
  tradeLayerName,
  assignedItems,
  onStartWork,
  onReportCompletion,
}) => {
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="text-xs font-semibold uppercase tracking-wide text-blue-700">
          Mester Portál • Izolált szakági nézet
        </div>
        <h2 className="mt-1 text-lg font-semibold text-slate-900">
          {contractorName} ({tradeLayerName})
        </h2>
        <p className="text-xs text-slate-500">
          Csak a saját feladataid, a saját tervlapjaid és a saját kifizetési státuszod látható.
        </p>
      </div>

      <div className="space-y-3">
        {assignedItems.map((item) => {
          const remaining = Math.max(0, item.acceptedGross - item.paidGross);
          const canStartWork = item.workflowStage === "owner_approved";
          const canReportDone = item.workflowStage === "in_progress";

          return (
            <div
              key={item.id}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-medium text-slate-900">{item.title}</h3>
                  <p className="text-xs text-slate-500">
                    {item.roomName} • Állapot: {getWorkflowStageLabel(item.workflowStage)}
                  </p>
                </div>
                <div className="text-right text-sm">
                  <div className="font-semibold text-slate-900">
                    Szerződött: {formatHuf(item.acceptedGross)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Kifizetve: {formatHuf(item.paidGross)} • Hátralék: {formatHuf(remaining)}
                  </div>
                </div>
              </div>

              {canStartWork && onStartWork && (
                <div>
                  <button
                    type="button"
                    onClick={() => onStartWork(item.id)}
                    className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-emerald-700"
                  >
                    Munka indítása
                  </button>
                </div>
              )}

              {canReportDone && (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    placeholder="Készre jelentés megjegyzése (pl. fotók feltöltve, sitt elszállítva)..."
                    value={notesById[item.id] ?? ""}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => onReportCompletion(item.id, notesById[item.id] ?? "")}
                    className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-blue-700"
                  >
                    Készre jelentés Misinek
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
