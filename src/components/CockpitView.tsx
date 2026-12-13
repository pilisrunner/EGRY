"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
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
  CockpitSummary,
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

const ROOM_OPTIONS = [
  "Előszoba",
  "Nappali–Konyha",
  "Hálószoba",
  "Gyerekszoba",
  "Fürdőszoba",
  "WC",
  "Kamra",
  "Általános / Közös",
];

const TRADE_OPTIONS = [
  "Bontás",
  "Falazás / Szárazépítészet",
  "Gépészet",
  "Villanyszerelés & Klíma",
  "Aljzat",
  "Nyílászárók",
  "Burkolás & Festés",
  "Szaniterek",
  "Beépített bútorok",
];

interface SitePhotoRecord {
  id: string;
  photoUrl: string;
  roomName: string;
  tradeLayerName: string;
  isConcealedWork: boolean;
  caption: string | null;
  takenAt: string;
}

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

interface CockpitViewProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  role: UserRole;
  setRole: (role: UserRole) => void;
  areaSqm: number;
  setAreaSqm: (val: number) => void;
  userEmail: string;
  dataSourceLabel: string;
  loading: boolean;
  summary: CockpitSummary;
  filteredItems: BudgetItem[];
  queueItems: ApprovalQueueItem[];
  freshBudgetCount: number;
  freshQueueCount: number;
  onlyFresh: boolean;
  setOnlyFresh: (val: boolean) => void;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  stageFilter: string;
  setStageFilter: (val: string) => void;
  lastSeenIso: string | null;
  toastMsg: string | null;
  viewerPerms: ViewerPermissions;
  setViewerPerms: React.Dispatch<React.SetStateAction<ViewerPermissions>>;
  onMarkAllSeen: () => void;
  onLogout: () => void;
  onStageChange: (id: string, next: WorkflowStage, paidFull?: boolean) => void;
  onQueueDecision: (id: string, decision: "approved" | "rejected") => void;
  onExportCsv: () => void;
}

export function CockpitView(props: CockpitViewProps) {
  const {
    activeTab,
    setActiveTab,
    role,
    setRole,
    areaSqm,
    setAreaSqm,
    userEmail,
    dataSourceLabel,
    loading,
    summary,
    filteredItems,
    queueItems,
    freshBudgetCount,
    freshQueueCount,
    onlyFresh,
    setOnlyFresh,
    searchQuery,
    setSearchQuery,
    stageFilter,
    setStageFilter,
    lastSeenIso,
    toastMsg,
    viewerPerms,
    setViewerPerms,
    onMarkAllSeen,
    onLogout,
    onStageChange,
    onQueueDecision,
    onExportCsv,
  } = props;

  const isPrivileged = ["co_owner", "pm"].includes(role);
  const canSeeBudget =
    isPrivileged || (role === "viewer" && viewerPerms.canViewBudget);
  const canSeePhotos =
    role !== "viewer" || Boolean(viewerPerms.canViewPhotos);
  const totalFresh = freshBudgetCount + freshQueueCount;

  const [photos, setPhotos] = useState<SitePhotoRecord[]>([]);
  const [photoRoom, setPhotoRoom] = useState<string>(ROOM_OPTIONS[0]);
  const [photoTrade, setPhotoTrade] = useState<string>(TRADE_OPTIONS[0]);
  const [photoCaption, setPhotoCaption] = useState<string>("");
  const [isConcealed, setIsConcealed] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [onlyConcealed, setOnlyConcealed] = useState<boolean>(false);

  const loadPhotos = useCallback(async () => {
    if (!supabase || !canSeePhotos) return;
    const { data, error } = await supabase
      .from("site_photos")
      .select("*")
      .order("taken_at", { ascending: false });

    if (error) {
      setPhotoError(error.message);
      return;
    }

    if (data) {
      const mapped: SitePhotoRecord[] = (
        data as Record<string, unknown>[]
      ).map((row, idx) => ({
        id: String(row.id ?? idx),
        photoUrl: String(row.photo_url || ""),
        roomName: String(row.room_name || "Általános / Közös"),
        tradeLayerName: String(row.trade_layer_name || "Általános"),
        isConcealedWork: Boolean(row.is_concealed_work),
        caption: (row.caption as string | null) ?? null,
        takenAt: String(row.taken_at || new Date().toISOString()),
      }));
      setPhotos(mapped);
    }
  }, [canSeePhotos]);

  useEffect(() => {
    if (activeTab === "execution" && canSeePhotos) {
      loadPhotos();
    }
  }, [activeTab, canSeePhotos, loadPhotos]);

  const handlePhotoUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhotoError(null);
    if (!supabase) {
      setPhotoError("Hiányzik a Supabase kapcsolat.");
      return;
    }
    if (!selectedFile) {
      setPhotoError("Válassz ki egy fotót a feltöltéshez.");
      return;
    }

    setUploadingPhoto(true);
    try {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath =
        "egry36/" +
        Date.now() +
        "_" +
        Math.random().toString(36).slice(2, 8) +
        "." +
        ext;

      const { error: uploadErr } = await supabase.storage
        .from("site-photos")
        .upload(filePath, selectedFile, { upsert: false });

      if (uploadErr) {
        throw new Error("Feltöltési hiba (site-photos): " + uploadErr.message);
      }

      const { data: urlData } = supabase.storage
        .from("site-photos")
        .getPublicUrl(filePath);
      const publicUrl = urlData?.publicUrl || filePath;

      const { data: authData } = await supabase.auth.getUser();
      const { error: insertErr } = await supabase.from("site_photos").insert({
        uploaded_by: authData?.user?.id ?? null,
        photo_url: publicUrl,
        is_concealed_work: isConcealed,
        caption: photoCaption.trim() || null,
        taken_at: new Date().toISOString(),
      });

      if (insertErr) {
        throw new Error("Adatbázis mentési hiba: " + insertErr.message);
      }

      const newRec: SitePhotoRecord = {
        id: String(Date.now()),
        photoUrl: publicUrl,
        roomName: photoRoom,
        tradeLayerName: photoTrade,
        isConcealedWork: isConcealed,
        caption: photoCaption.trim() || null,
        takenAt: new Date().toISOString(),
      };
      setPhotos((prev) => [newRec, ...prev]);
      setPhotoCaption("");
      setIsConcealed(false);
      setSelectedFile(null);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : "Ismeretlen fotófeltöltési hiba."
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const visiblePhotos = onlyConcealed
    ? photos.filter((p) => p.isConcealedWork)
    : photos;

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
                {"1111 Budapest, Egry József u. 36. 7/3 • " +
                  areaSqm +
                  " m²" +
                  (userEmail ? " • " + userEmail : "")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {totalFresh > 0 && (
              <button
                onClick={onMarkAllSeen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 transition"
                title="Minden új tétel megtekintettnek jelölése"
              >
                <span className="w-2 h-2 rounded-full bg-sky-500 animate-pulse" />
                <span>{totalFresh + " új"}</span>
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
              onClick={onLogout}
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
                      <span>{"Egységár (" + areaSqm + " m²):"}</span>
                      <span className="font-semibold tabular-nums">
                        {formatHuf(kpi.perSqm) + "/m²"}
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

            {isPrivileged && (
              <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {"Jóváhagyási várólista (" + queueItems.length + ")"}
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
                                  onQueueDecision(q.id, "rejected")
                                }
                                className="px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/70"
                              >
                                Elvetés
                              </button>
                              <button
                                onClick={() =>
                                  onQueueDecision(q.id, "approved")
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
                  {"Épp futó munkafázisok (" + summary.runningItems.length + ")"}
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
                            {(item.contractorName || "Nincs mester") +
                              " • " +
                              STAGE_META[item.workflowStage].label}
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
                  {"Várakozó / Előkészítés alatt (" +
                    summary.pendingItems.length +
                    ")"}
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
                            {(item.contractorName || "Tervezés / Beszerzés") +
                              " • " +
                              STAGE_META[item.workflowStage].label}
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
                  onClick={onExportCsv}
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
                className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="all">Minden státusz</option>
                {Object.entries(STAGE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setOnlyFresh(!onlyFresh)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                  onlyFresh
                    ? "bg-sky-600 text-white border-sky-600"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
              >
                {"Csak az új / friss tételek (" + freshBudgetCount + ")"}
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 overflow-x-auto shadow-xs">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Sor</th>
                    <th className="py-3 px-4">Tétel & Forrás</th>
                    <th className="py-3 px-4">Vállalkozó</th>
                    {canSeeBudget && (
                      <>
                        <th className="py-3 px-4 text-right">Tervezett</th>
                        <th className="py-3 px-4 text-right">Elfogadott</th>
                        <th className="py-3 px-4 text-right">Kifizetve</th>
                      </>
                    )}
                    <th className="py-3 px-4">Státusz</th>
                    <th className="py-3 px-4 text-right">Művelet</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-8 text-center text-slate-500"
                      >
                        Élő adatok betöltése a Supabase adatbázisból...
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const fresh = isItemFresh(
                        item.updatedAt || item.createdAt,
                        lastSeenIso
                      );
                      const gmailHref = buildGmailUrl({
                        messageId: item.gmailMessageId,
                        threadId: item.gmailThreadId,
                        subject: item.emailSubject || item.title,
                        senderEmail: item.senderEmail,
                        fallbackQuery: [
                          item.contractorName || "",
                          item.title,
                        ]
                          .join(" ")
                          .trim(),
                      });
                      return (
                        <tr
                          key={item.id}
                          className={
                            fresh
                              ? "bg-sky-50/45 hover:bg-sky-50"
                              : "hover:bg-slate-50/80"
                          }
                        >
                          <td className="py-3 px-4 text-xs text-slate-400 tabular-nums">
                            {item.sheetRowId ?? "—"}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              {fresh && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-600 text-white">
                                  FRISS
                                </span>
                              )}
                              <span className="font-medium text-slate-900">
                                {item.title}
                              </span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                              <span>
                                {item.roomName + " • " + item.tradeLayerName}
                              </span>
                              <a
                                href={gmailHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-700 hover:underline font-medium"
                              >
                                Gmail ↗
                              </a>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700">
                            {item.contractorName || "—"}
                          </td>
                          {canSeeBudget && (
                            <>
                              <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                                {formatHuf(item.plannedGross)}
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums font-medium text-slate-900">
                                {formatHuf(item.acceptedGross)}
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums font-semibold text-emerald-700">
                                {formatHuf(item.paidGross)}
                              </td>
                            </>
                          )}
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium border ${
                                STAGE_META[item.workflowStage].badgeClass
                              }`}
                            >
                              {STAGE_META[item.workflowStage].label}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {role === "co_owner" &&
                              item.workflowStage !== "paid" && (
                                <button
                                  onClick={() =>
                                    onStageChange(item.id, "paid", true)
                                  }
                                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700"
                                >
                                  Fizetettre állítás
                                </button>
                              )}
                            {role === "pm" &&
                              item.workflowStage === "completed_reported" && (
                                <button
                                  onClick={() =>
                                    onStageChange(
                                      item.id,
                                      "qc_accepted_payment_ready"
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-700 text-white hover:bg-teal-800"
                                >
                                  Műszaki átvétel OK
                                </button>
                              )}
                            {role === "contractor" &&
                              item.workflowStage === "in_progress" && (
                                <button
                                  onClick={() =>
                                    onStageChange(
                                      item.id,
                                      "completed_reported"
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-600 text-white hover:bg-amber-700"
                                >
                                  Készre jelentés
                                </button>
                              )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === "execution" && (
          <div className="space-y-6">
            {!canSeePhotos ? (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900">
                A fotódokumentáció megtekintése ehhez a nézegetői profilhoz ki van kapcsolva.
              </div>
            ) : (
              <>
                <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Helyszíni fotó feltöltése (site-photos)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Képfájl a Supabase Storage-ba kerül, a bejegyzés a site_photos táblába mentődik
                    </p>
                  </div>

                  <form onSubmit={handlePhotoUpload} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Helyiség
                        </label>
                        <select
                          value={photoRoom}
                          onChange={(e) => setPhotoRoom(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          {ROOM_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Műszaki réteg / Szakág
                        </label>
                        <select
                          value={photoTrade}
                          onChange={(e) => setPhotoTrade(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          {TRADE_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Képfájl kiválasztása
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          setSelectedFile(e.target.files?.[0] || null)
                        }
                        className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Megjegyzés / nyomvonal leírása
                      </label>
                      <input
                        type="text"
                        value={photoCaption}
                        onChange={(e) => setPhotoCaption(e.target.value)}
                        placeholder="Pl. fürdőszoba lefolyó és hideg-meleg kiállások burkolás előtt"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isConcealed}
                        onChange={(e) => setIsConcealed(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-slate-900"
                      />
                      <span>
                        „Falba zárt” (rejtett) szerelés jelölése (vízcső, kábel, klímacső)
                      </span>
                    </label>

                    {photoError && (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
                        {photoError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={uploadingPhoto}
                      className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {uploadingPhoto ? "Feltöltés..." : "Fotó feltöltése"}
                    </button>
                  </form>
                </section>

                <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      {"Helyszíni fotónapló (" + visiblePhotos.length + ")"}
                    </h2>
                    <button
                      onClick={() => setOnlyConcealed(!onlyConcealed)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                        onlyConcealed
                          ? "bg-amber-600 text-white border-amber-600"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      Csak „Falba zárt” szerelések
                    </button>
                  </div>

                  {visiblePhotos.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">
                      Még nincs feltöltött helyszíni fotó.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {visiblePhotos.map((p) => (
                        <article
                          key={p.id}
                          className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/40 flex flex-col"
                        >
                          <img
                            src={p.photoUrl}
                            alt={p.caption || p.roomName}
                            className="w-full h-44 object-cover bg-slate-200"
                          />
                          <div className="p-3 space-y-1 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {p.roomName}
                              </span>
                              {p.isConcealedWork && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                                  FALBA ZÁRT
                                </span>
                              )}
                            </div>
                            <p className="text-slate-500">{p.tradeLayerName}</p>
                            {p.caption && (
                              <p className="text-slate-700 pt-1">{p.caption}</p>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        )}

        {activeTab === "market" && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Piaci Benchmark (ingatlan.com) & Havi Ingatlanpiaci Szemle
              </h2>
              <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-800 border border-indigo-200">
                4. Fázis
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {"Egry József utca • Lágymányos • XI. kerületi aktív kínálat és medián Ft/m² összevetése a lakás jelenlegi önköltségi (" +
                formatHuf(summary.acceptedPerSqm) +
                "/m² felújítási) mutatójával, valamint havi Duna House / Otthon Centrum / ingatlan.com szemle."}
            </p>
          </div>
        )}

        {activeTab === "settings" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">
                Alapterület (m²) & Frissességjelzés
              </h2>
              <div className="flex items-center justify-between gap-4">
                <label className="text-sm text-slate-700">
                  Lakás hasznos alapterülete (m²):
                </label>
                <input
                  type="number"
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(Number(e.target.value) || 73)}
                  className="w-24 rounded-xl border border-slate-300 px-3 py-1.5 text-right font-semibold tabular-nums"
                />
              </div>
              <button
                onClick={onMarkAllSeen}
                className="w-full py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200"
              >
                Minden tétel megtekintettnek jelölése most
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900">
                Nézegetői (Viewer) modulkapcsolók
              </h2>
              {[
                {
                  key: "canViewWorkflows" as const,
                  label: "Munkafolyamatok és ütemterv",
                },
                {
                  key: "canViewPhotos" as const,
                  label: "Fotódokumentáció és hibalista",
                },
                {
                  key: "canViewBlueprints" as const,
                  label: "Tervtár és anyaglista",
                },
                {
                  key: "canViewBudget" as const,
                  label: "Költségvetés és pénzügyek (Ft/m²)",
                },
              ].map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center justify-between py-1.5 text-sm text-slate-700 cursor-pointer"
                >
                  <span>{perm.label}</span>
                  <input
                    type="checkbox"
                    checked={viewerPerms[perm.key]}
                    onChange={(e) =>
                      setViewerPerms((prev) => ({
                        ...prev,
                        [perm.key]: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-slate-900"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </main>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-5">
        {[
          {
            id: "overview" as NavTab,
            label: "Áttekintés",
            badge: queueItems.length,
          },
          { id: "budget" as NavTab, label: "Táblák", badge: freshBudgetCount },
          { id: "execution" as NavTab, label: "Hibalista", badge: 0 },
          { id: "market" as NavTab, label: "Piac", badge: 0 },
          { id: "settings" as NavTab, label: "Beállítás", badge: 0 },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-2.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium relative ${
                active ? "text-slate-900 font-semibold" : "text-slate-500"
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <span className="px-1.5 rounded-full text-[10px] bg-sky-600 text-white">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
