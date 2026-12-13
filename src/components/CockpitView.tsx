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

type PunchSeverity = "minor" | "major" | "blocking";
type PunchStatus = "open" | "in_fix" | "ready_for_qc" | "closed";

interface PunchItem {
  id: string;
  title: string;
  description: string | null;
  roomName: string;
  tradeLayerName: string;
  severity: PunchSeverity;
  status: PunchStatus;
  beforePhotoUrl: string;
  afterPhotoUrl: string | null;
  dueDate: string | null;
  createdAt: string;
}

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

const PUNCH_STATUS_LABEL: Record<PunchStatus, string> = {
  open: "Nyitott",
  in_fix: "Javítás alatt",
  ready_for_qc: "Javítva (ellenőrzésre vár)",
  closed: "Lezárva / OK",
};

const PUNCH_SEVERITY_LABEL: Record<PunchSeverity, string> = {
  minor: "Apró",
  major: "Esztétikai / Közepes",
  blocking: "Kritikus / Blokkoló",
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
  const canCreatePunch = ["co_owner", "pm"].includes(role);
  const canClosePunch = ["co_owner", "pm"].includes(role);
  const canSeeBudget =
    isPrivileged || (role === "viewer" && viewerPerms.canViewBudget);
  const canSeePhotos = role !== "viewer" || Boolean(viewerPerms.canViewPhotos);
  const totalFresh = freshBudgetCount + freshQueueCount;

  // Hibalista állapotok
  const [punchItems, setPunchItems] = useState<PunchItem[]>([]);
  const [punchTitle, setPunchTitle] = useState<string>("");
  const [punchDesc, setPunchDesc] = useState<string>("");
  const [punchRoom, setPunchRoom] = useState<string>(ROOM_OPTIONS[0]);
  const [punchTrade, setPunchTrade] = useState<string>(TRADE_OPTIONS[0]);
  const [punchSeverity, setPunchSeverity] = useState<PunchSeverity>("minor");
  const [punchDueDate, setPunchDueDate] = useState<string>("");
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFileById, setAfterFileById] = useState<Record<string, File | null>>(
    {}
  );
  const [savingPunch, setSavingPunch] = useState<boolean>(false);
  const [punchError, setPunchError] = useState<string | null>(null);

  // Helyszíni fotónapló állapotok
  const [photos, setPhotos] = useState<SitePhotoRecord[]>([]);
  const [photoRoom, setPhotoRoom] = useState<string>(ROOM_OPTIONS[0]);
  const [photoTrade, setPhotoTrade] = useState<string>(TRADE_OPTIONS[0]);
  const [photoCaption, setPhotoCaption] = useState<string>("");
  const [isConcealed, setIsConcealed] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [onlyConcealed, setOnlyConcealed] = useState<boolean>(false);

  const uploadToStorage = async (file: File, folder: string): Promise<string> => {
    if (!supabase) throw new Error("Hiányzik a Supabase kapcsolat.");
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const filePath =
      "egry36/" +
      folder +
      "/" +
      Date.now() +
      "_" +
      Math.random().toString(36).slice(2, 8) +
      "." +
      ext;

    const { error: uploadErr } = await supabase.storage
      .from("site-photos")
      .upload(filePath, file, { upsert: false });

    if (uploadErr) {
      throw new Error("Feltöltési hiba: " + uploadErr.message);
    }

    const { data: urlData } = supabase.storage
      .from("site-photos")
      .getPublicUrl(filePath);
    return urlData?.publicUrl || filePath;
  };

  const loadPunchAndPhotos = useCallback(async () => {
    if (!supabase || !canSeePhotos) return;

    const [punchRes, photoRes] = await Promise.all([
      supabase
        .from("punch_list_items")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("site_photos")
        .select("*")
        .order("taken_at", { ascending: false }),
    ]);

    if (punchRes.data) {
      const mappedP: PunchItem[] = (
        punchRes.data as Record<string, unknown>[]
      ).map((row, idx) => ({
        id: String(row.id ?? idx),
        title: String(row.title || "Névtelen hibajegy"),
        description: (row.description as string | null) ?? null,
        roomName: String(row.room_name || "Általános / Közös"),
        tradeLayerName: String(row.trade_layer_name || "Általános"),
        severity: (row.severity as PunchSeverity) || "minor",
        status: (row.status as PunchStatus) || "open",
        beforePhotoUrl: String(row.before_photo_url || ""),
        afterPhotoUrl: (row.after_photo_url as string | null) ?? null,
        dueDate: (row.due_date as string | null) ?? null,
        createdAt: String(row.created_at || new Date().toISOString()),
      }));
      setPunchItems(mappedP);
    }

    if (photoRes.error) {
      setPhotoError(photoRes.error.message);
    } else if (photoRes.data) {
      const mappedS: SitePhotoRecord[] = (
        photoRes.data as Record<string, unknown>[]
      ).map((row, idx) => ({
        id: String(row.id ?? idx),
        photoUrl: String(row.photo_url || ""),
        roomName: String(row.room_name || "Általános / Közös"),
        tradeLayerName: String(row.trade_layer_name || "Általános"),
        isConcealedWork: Boolean(row.is_concealed_work),
        caption: (row.caption as string | null) ?? null,
        takenAt: String(row.taken_at || new Date().toISOString()),
      }));
      setPhotos(mappedS);
    }
  }, [canSeePhotos]);

  useEffect(() => {
    if (activeTab === "execution" && canSeePhotos) {
      loadPunchAndPhotos();
    }
  }, [activeTab, canSeePhotos, loadPunchAndPhotos]);

  const handleCreatePunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setPunchError(null);
    if (!punchTitle.trim()) {
      setPunchError("Add meg a hiba rövid megnevezését.");
      return;
    }
    if (!beforeFile) {
      setPunchError(
        "A hiba rögzítéséhez kötelező csatolni a „Hiba előtti” fotót!"
      );
      return;
    }

    setSavingPunch(true);
    try {
      const beforeUrl = await uploadToStorage(beforeFile, "punch-before");
      const { data: authData } = await supabase!.auth.getUser();

      const insertPayload: Record<string, unknown> = {
        title: punchTitle.trim(),
        description: punchDesc.trim() || null,
        severity: punchSeverity,
        status: "open",
        before_photo_url: beforeUrl,
        due_date: punchDueDate || null,
        created_by: authData?.user?.id ?? null,
      };

      const { data: createdRow, error: dbErr } = await supabase!
        .from("punch_list_items")
        .insert(insertPayload)
        .select()
        .single();

      if (dbErr) {
        throw new Error("Hibalista mentési hiba: " + dbErr.message);
      }

      const newItem: PunchItem = {
        id: String(createdRow?.id ?? Date.now()),
        title: punchTitle.trim(),
        description: punchDesc.trim() || null,
        roomName: punchRoom,
        tradeLayerName: punchTrade,
        severity: punchSeverity,
        status: "open",
        beforePhotoUrl: beforeUrl,
        afterPhotoUrl: null,
        dueDate: punchDueDate || null,
        createdAt: new Date().toISOString(),
      };

      setPunchItems((prev) => [newItem, ...prev]);
      setPunchTitle("");
      setPunchDesc("");
      setPunchDueDate("");
      setBeforeFile(null);
    } catch (err) {
      setPunchError(
        err instanceof Error ? err.message : "Hiba a hibajegy mentésekor."
      );
    } finally {
      setSavingPunch(false);
    }
  };

  const handleMarkFixedWithPhoto = async (punchId: string) => {
    setPunchError(null);
    const afterFile = afterFileById[punchId];
    if (!afterFile) {
      setPunchError(
        "A javítás rögzítéséhez kötelező feltölteni a „Javítás utáni” fotót!"
      );
      return;
    }

    setSavingPunch(true);
    try {
      const afterUrl = await uploadToStorage(afterFile, "punch-after");
      const { error: updErr } = await supabase!
        .from("punch_list_items")
        .update({
          after_photo_url: afterUrl,
          status: "ready_for_qc",
        })
        .eq("id", punchId);

      if (updErr) {
        throw new Error("Frissítési hiba: " + updErr.message);
      }

      setPunchItems((prev) =>
        prev.map((p) =>
          p.id === punchId
            ? { ...p, afterPhotoUrl: afterUrl, status: "ready_for_qc" }
            : p
        )
      );
      setAfterFileById((prev) => ({ ...prev, [punchId]: null }));
    } catch (err) {
      setPunchError(
        err instanceof Error ? err.message : "Hiba a javítási fotó mentésekor."
      );
    } finally {
      setSavingPunch(false);
    }
  };

  const handleClosePunch = async (punchId: string) => {
    setPunchError(null);
    const target = punchItems.find((p) => p.id === punchId);
    if (!target || !target.beforePhotoUrl || !target.afterPhotoUrl) {
      setPunchError(
        "Csak előtte és utána fotóval együtt zárható le a hibajegy."
      );
      return;
    }

    const { error: closeErr } = await supabase!
      .from("punch_list_items")
      .update({
        status: "closed",
        resolved_at: new Date().toISOString(),
      })
      .eq("id", punchId);

    if (closeErr) {
      setPunchError("Lezárási hiba: " + closeErr.message);
      return;
    }

    setPunchItems((prev) =>
      prev.map((p) => (p.id === punchId ? { ...p, status: "closed" } : p))
    );
  };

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
      const publicUrl = await uploadToStorage(selectedFile, "journal");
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

  const openBlockingCount = punchItems.filter(
    (p) => p.severity === "blocking" && p.status !== "closed"
  ).length;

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
                badge: punchItems.filter((p) => p.status !== "closed").length,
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
                    title: "Elfogadott ajánlat",
                    amount: summary.acceptedTotal,
                    perSqm: summary.acceptedPerSqm,
                    accent: "text-indigo-700",
                  },
                  {
                    title: "Kifizetve eddig",
                    amount: summary.paidTotal,
                    perSqm: summary.paidPerSqm,
                    accent: "text-emerald-700",
                  },
                  {
                    title: "Hátralévő vállalás",
                    amount: summary.remainingTotal,
                    perSqm: summary.remainingPerSqm,
                    accent: "text-amber-700",
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.title}
                    className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm"
                  >
                    <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                      {kpi.title}
                    </p>
                    <p className={`mt-2 text-2xl font-bold tracking-tight ${kpi.accent}`}>
                      {formatHuf(kpi.amount)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {`${formatHuf(kpi.perSqm)} / m²`}
                    </p>
                  </div>
                ))}
              </section>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
                A pénzügyi összegzés jelenleg rejtve van ebben a nézetben.
              </div>
            )}

            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Jóváhagyási várólista ({queueItems.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Beérkezett ajánlatok, készre jelentések és várakozó tételek
                  </p>
                </div>
                {openBlockingCount > 0 && (
                  <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 border border-rose-200">
                    {`${openBlockingCount} blokkoló hibajegy nyitva`}
                  </span>
                )}
              </div>

              {queueItems.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Jelenleg nincs függő tétel a jóváhagyási várólistán.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {queueItems.map((q) => {
                    const fresh = isItemFresh(q.createdAt, lastSeenIso);
                    const gmailHref = buildGmailUrl({
                      messageId: q.gmailMessageId,
                      threadId: q.gmailThreadId,
                      subject: q.emailSubject,
                      senderEmail: q.senderEmail,
                      fallbackQuery: q.title,
                    });
                    return (
                      <div
                        key={q.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm text-slate-900">
                              {q.title}
                            </span>
                            {fresh && (
                              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 border border-sky-200">
                                Új
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">
                            {[
                              q.contractorName,
                              q.amountGross ? formatHuf(q.amountGross) : null,
                              q.discrepancyNote || q.summary,
                            ]
                              .filter(Boolean)
                              .join(" • ")}
                          </p>
                          {gmailHref && (
                            <a
                              href={gmailHref}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block text-xs font-medium text-sky-700 hover:underline"
                            >
                              Eredeti Gmail levél megnyitása →
                            </a>
                          )}
                        </div>

                        {isPrivileged && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onQueueDecision(q.id, "approved")}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              Elfogadás
                            </button>
                            <button
                              type="button"
                              onClick={() => onQueueDecision(q.id, "rejected")}
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Elutasítás
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "budget" && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Költségvetési tételek ({filteredItems.length})
                </h2>
                <p className="text-xs text-slate-500">
                  {loading ? "Adatok betöltése..." : `Forrás: ${dataSourceLabel}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={SHEETS_BUDGET_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Google Táblázat
                </a>
                <a
                  href={SHEETS_INTERIOR_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Drive tervek
                </a>
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  CSV export
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Keresés tétel, mester, helyiség..."
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white"
              >
                <option value="all">Minden státusz</option>
                {(Object.keys(STAGE_META) as WorkflowStage[]).map((st) => (
                  <option key={st} value={st}>
                    {STAGE_META[st].label}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 px-2">
                <input
                  type="checkbox"
                  checked={onlyFresh}
                  onChange={(e) => setOnlyFresh(e.target.checked)}
                />
                <span>Csak friss változások</span>
              </label>
            </div>

            {!canSeeBudget ? (
              <p className="text-sm text-slate-500">
                Ehhez a nézethez nincs költségvetési jogosultság.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const meta = STAGE_META[item.workflowStage] || STAGE_META.planned;
                  const amount = item.acceptedGross || item.plannedGross || 0;
                  return (
                    <div
                      key={item.id}
                      className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-sm text-slate-900">
                            {item.title}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {[
                            item.roomName,
                            item.tradeLayerName,
                            item.contractorName,
                            `Összeg: ${formatHuf(amount)}`,
                            `Fizetve: ${formatHuf(item.paidGross || 0)}`,
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </p>
                      </div>

                      {isPrivileged && (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={item.workflowStage}
                            onChange={(e) =>
                              onStageChange(item.id, e.target.value as WorkflowStage)
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                          >
                            {(Object.keys(STAGE_META) as WorkflowStage[]).map((st) => (
                              <option key={st} value={st}>
                                {STAGE_META[st].label}
                              </option>
                            ))}
                          </select>
                          {role === "co_owner" && item.workflowStage !== "paid" && (
                            <button
                              type="button"
                              onClick={() => onStageChange(item.id, "paid", true)}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              Fizetettre állítás
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === "execution" && (
          <div className="space-y-6">
            {!canSeePhotos ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
                A fotónapló és a hibalista megtekintéséhez nincs jogosultság.
              </div>
            ) : (
              <>
                <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Hibalista ({punchItems.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Új hibánál kötelező a „Hiba előtti” fotó, javításnál és lezárásnál pedig az „Előtte + Utána” fotópár.
                    </p>
                  </div>

                  {punchError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
                      {punchError}
                    </div>
                  )}

                  {canCreatePunch && (
                    <form
                      onSubmit={handleCreatePunch}
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <input
                        type="text"
                        value={punchTitle}
                        onChange={(e) => setPunchTitle(e.target.value)}
                        placeholder="Hiba megnevezése *"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <select
                        value={punchRoom}
                        onChange={(e) => setPunchRoom(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {ROOM_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <select
                        value={punchTrade}
                        onChange={(e) => setPunchTrade(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {TRADE_OPTIONS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <select
                        value={punchSeverity}
                        onChange={(e) =>
                          setPunchSeverity(e.target.value as PunchSeverity)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {(Object.keys(PUNCH_SEVERITY_LABEL) as PunchSeverity[]).map(
                          (sev) => (
                            <option key={sev} value={sev}>
                              {PUNCH_SEVERITY_LABEL[sev]}
                            </option>
                          )
                        )}
                      </select>
                      <input
                        type="date"
                        value={punchDueDate}
                        onChange={(e) => setPunchDueDate(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          setBeforeFile(e.target.files?.[0] ?? null)
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={punchDesc}
                        onChange={(e) => setPunchDesc(e.target.value)}
                        placeholder="Részletes leírás (opcionális)"
                        className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={savingPunch}
                        className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        {savingPunch ? "Mentés..." : "Hibajegy felvétele"}
                      </button>
                    </form>
                  )}

                  <div className="divide-y divide-slate-100">
                    {punchItems.map((p) => (
                      <div key={p.id} className="py-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900">
                                {p.title}
                              </span>
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                                {PUNCH_STATUS_LABEL[p.status]}
                              </span>
                              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 border border-amber-200">
                                {PUNCH_SEVERITY_LABEL[p.severity]}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {[
                                p.roomName,
                                p.tradeLayerName,
                                p.dueDate ? `Határidő: ${p.dueDate}` : null,
                                p.description,
                              ]
                                .filter(Boolean)
                                .join(" • ")}
                            </p>
                          </div>

                          {p.status !== "closed" && (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  setAfterFileById((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.files?.[0] ?? null,
                                  }))
                                }
                                className="text-xs max-w-[190px]"
                              />
                              <button
                                type="button"
                                disabled={savingPunch}
                                onClick={() => handleMarkFixedWithPhoto(p.id)}
                                className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                              >
                                Javítva (utána fotóval)
                              </button>
                              {canClosePunch && (
                                <button
                                  type="button"
                                  disabled={savingPunch}
                                  onClick={() => handleClosePunch(p.id)}
                                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Lezárás
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {p.beforePhotoUrl && (
                            <div className="space-y-1">
                              <span className="text-[11px] font-semibold uppercase text-slate-500">
                                Előtte fotó
                              </span>
                              <img
                                src={p.beforePhotoUrl}
                                alt="Hiba előtti állapot"
                                className="h-44 w-full object-cover rounded-xl border border-slate-200"
                              />
                            </div>
                          )}
                          {p.afterPhotoUrl && (
                            <div className="space-y-1">
                              <span className="text-[11px] font-semibold uppercase text-slate-500">
                                Utána fotó
                              </span>
                              <img
                                src={p.afterPhotoUrl}
                                alt="Javítás utáni állapot"
                                className="h-44 w-full object-cover rounded-xl border border-slate-200"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Helyszíni fotónapló ({visiblePhotos.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        Helyiségek, szakágak és takart munkák dokumentálása
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={onlyConcealed}
                        onChange={(e) => setOnlyConcealed(e.target.checked)}
                      />
                      <span>Csak takart munkák</span>
                    </label>
                  </div>

                  {photoError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
                      {photoError}
                    </div>
                  )}

                  <form
                    onSubmit={handlePhotoUpload}
                    className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <select
                      value={photoRoom}
                      onChange={(e) => setPhotoRoom(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {ROOM_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <select
                      value={photoTrade}
                      onChange={(e) => setPhotoTrade(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {TRADE_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      placeholder="Megjegyzés (opcionális)"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) =>
                        setSelectedFile(e.target.files?.[0] ?? null)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={isConcealed}
                        onChange={(e) => setIsConcealed(e.target.checked)}
                      />
                      <span>Takart munka (eltakarás előtt dokumentálva)</span>
                    </label>
                    <button
                      type="submit"
                      disabled={uploadingPhoto}
                      className="sm:col-span-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {uploadingPhoto ? "Feltöltés..." : "Fotó feltöltése"}
                    </button>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {visiblePhotos.map((ph) => (
                      <div
                        key={ph.id}
                        className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                      >
                        <img
                          src={ph.photoUrl}
                          alt={ph.caption || ph.roomName}
                          className="h-44 w-full object-cover"
                        />
                        <div className="p-3 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
                            <span>{`${ph.roomName} • ${ph.tradeLayerName}`}</span>
                            {ph.isConcealedWork && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">
                                Takart
                              </span>
                            )}
                          </div>
                          {ph.caption && (
                            <p className="text-xs text-slate-600">{ph.caption}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {activeTab === "market" && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-2">
            <h2 className="text-base font-semibold text-slate-900">
              Piaci Benchmark & Szemle
            </h2>
            <p className="text-sm text-slate-600">
              {`Jelenlegi fajlagos keret: ${formatHuf(summary.plannedPerSqm)} / m² (${areaSqm} m² alapterületre számolva).`}
            </p>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Beállítások & Jogosultságok
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-700">Alapterület (m²)</span>
                <input
                  type="number"
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(Number(e.target.value) || 73)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Nézegető szerepkör jogosultságai
              </p>
              <div className="flex flex-wrap gap-4 text-sm text-slate-700">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(viewerPerms.canViewBudget)}
                    onChange={(e) =>
                      setViewerPerms((prev) => ({
                        ...prev,
                        canViewBudget: e.target.checked,
                      }))
                    }
                  />
                  <span>Költségvetés látható</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(viewerPerms.canViewPhotos)}
                    onChange={(e) =>
                      setViewerPerms((prev) => ({
                        ...prev,
                        canViewPhotos: e.target.checked,
                      }))
                    }
                  />
                  <span>Fotók & hibalista látható</span>
                </label>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

