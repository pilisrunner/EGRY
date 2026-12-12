"use client";

import React from "react";
import { ViewerPermissions } from "../types/project";

export interface ViewerUserRow {
  userId: string;
  fullName: string;
  email: string;
  label: string;
  permissions: ViewerPermissions;
}

interface ViewerPermissionsPanelProps {
  viewers: ViewerUserRow[];
  onToggle: (userId: string, key: keyof ViewerPermissions, value: boolean) => void;
}

const MODULE_LABELS: { key: keyof ViewerPermissions; label: string }[] = [
  { key: "canViewWorkflows", label: "Munkafolyamatok & Ütemterv" },
  { key: "canViewPhotos", label: "Fotódokumentáció" },
  { key: "canViewBlueprints", label: "Tervtár & Anyaglista" },
  { key: "canViewBudget", label: "Költségvetés & Ft/m²" },
];

export const ViewerPermissionsPanel: React.FC<ViewerPermissionsPanelProps> = ({
  viewers,
  onToggle,
}) => {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          Nézegetői Jogosultságkapcsolók (Tulajdonosi vezérlés)
        </h2>
        <p className="text-xs text-slate-500">
          Felhasználónként külön kapcsolható, hogy a tervezők vagy családtagok mely modulokat láthatják.
        </p>
      </div>

      <div className="space-y-3">
        {viewers.map((viewer) => (
          <div
            key={viewer.userId}
            className="flex flex-col justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3.5 lg:flex-row lg:items-center"
          >
            <div>
              <div className="font-medium text-slate-900">
                {viewer.fullName}{" "}
                <span className="text-xs font-normal text-slate-500">({viewer.label})</span>
              </div>
              <div className="text-xs text-slate-500">{viewer.email}</div>
            </div>

            <div className="flex flex-wrap gap-2">
              {MODULE_LABELS.map(({ key, label }) => {
                const enabled = viewer.permissions[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onToggle(viewer.userId, key, !enabled)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                      enabled
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-slate-300 bg-white text-slate-500"
                    }`}
                  >
                    {label}: {enabled ? "BE" : "KI"}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
