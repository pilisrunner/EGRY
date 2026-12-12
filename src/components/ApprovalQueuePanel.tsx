"use client";

import React from "react";
import { UserRole } from "../types/project";
import { formatHuf } from "../lib/metrics";

export interface QueueItem {
  id: string;
  queueType: "gmail_quote" | "gmail_completion" | "bank_sms_payment" | "sheets_edit_diff";
  title: string;
  contractorName: string | null;
  amountGross: number | null;
  discrepancyNote: string | null;
  createdAt: string;
}

interface ApprovalQueuePanelProps {
  role: UserRole;
  items: QueueItem[];
  onApprove: (id: string) => Promise<void> | void;
  onReject: (id: string) => Promise<void> | void;
}

const TYPE_BADGES: Record<QueueItem["queueType"], string> = {
  gmail_quote: "Gmail Ajánlat / Számla",
  gmail_completion: "Gmail Készre jelentés",
  bank_sms_payment: "Banki SMS Terhelés",
  sheets_edit_diff: "Sheets Kézi Eltérés",
};

export const ApprovalQueuePanel: React.FC<ApprovalQueuePanelProps> = ({
  role,
  items,
  onApprove,
  onReject,
}) => {
  if (role !== "co_owner" && role !== "pm") {
    return null;
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Jóváhagyási Várólista (Human-in-the-Loop)
          </h2>
          <p className="text-xs text-slate-500">
            Egyetlen AI-kinyert levél, banki SMS vagy táblázatos módosítás sem írja felül az adatokat jóváhagyás nélkül.
          </p>
        </div>
        <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
          {items.length} függőben
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
          Nincs jóváhagyásra váró tétel.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-3 py-3.5 md:flex-row md:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {TYPE_BADGES[item.queueType]}
                  </span>
                  <span className="font-medium text-slate-900">{item.title}</span>
                  {item.contractorName && (
                    <span className="text-xs text-slate-500">• {item.contractorName}</span>
                  )}
                </div>
                {item.discrepancyNote && (
                  <p className="text-xs text-amber-800">{item.discrepancyNote}</p>
                )}
              </div>

              <div className="flex items-center gap-3">
                {item.amountGross !== null && (
                  <span className="text-sm font-semibold text-slate-900">
                    {formatHuf(item.amountGross)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onApprove(item.id)}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  {role === "pm" ? "Misi OK (Felterjesztés)" : "Jóváhagyás"}
                </button>
                <button
                  type="button"
                  onClick={() => onReject(item.id)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Elvetés
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
