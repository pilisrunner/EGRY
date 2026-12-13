"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { formatHuf } from "../lib/metrics";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

export type ZoneLevel = "street" | "subdistrict" | "district";

export interface MarketSnapshotEntry {
  id: string;
  recordedAt: string;
  zoneLevel: ZoneLevel;
  zoneName: string;
  areaBand: string;
  conditionLabel: string;
  activeCount: number;
  avgPerSqm: number;
  medianPerSqm: number;
  ourCostPerSqm?: number | null;
  summary: string;
}

export interface MonthlyMarketReport {
  id: string;
  reportMonth: string;
  sourceName: string;
  nationalTrend?: string | null;
  budapestAvgPerSqm: number;
  districtAvgPerSqm: number;
  momPct: number;
  yoyPct: number;
  summary: string;
}

interface MarketBenchmarkPanelProps {
  areaSqm?: number;
  acceptedPerSqm?: number;
  paidPerSqm?: number;
  purchasePriceGross?: number;
}

const SEED_SNAPSHOTS: MarketSnapshotEntry[] = [
  {
    id: "seed-snap-1",
    recordedAt: "2026-12-10",
    zoneLevel: "street",
    zoneName: "Egry József utca és közvetlen környezet",
    areaBand: "60–90 m²",
    conditionLabel: "Felújított / újszerű",
    activeCount: 3,
    avgPerSqm: 1480000,
    medianPerSqm: 1450000,
    summary:
      "Szűk utcaszintű kínálat; a felújított lakások négyzetméterára a lakás felújítási Ft/m²-e mellett stabil viszonyítási pontot ad.",
  },
  {
    id: "seed-snap-2",
    recordedAt: "2026-12-10",
    zoneLevel: "subdistrict",
    zoneName: "Lágymányos (XI. kerület)",
    areaBand: "60–90 m²",
    conditionLabel: "Felújított / újszerű",
    activeCount: 14,
    avgPerSqm: 1390000,
    medianPerSqm: 1365000,
    summary:
      "Kiegyensúlyozott kínálat a környékrészben; jól mutatja a fizetőképességi plafont a hasonló méretű lakásoknál.",
  },
  {
    id: "seed-snap-3",
    recordedAt: "2026-12-10",
    zoneLevel: "district",
    zoneName: "XI. kerület (Újbuda)",
    areaBand: "60–90 m²",
    conditionLabel: "Minden állapot / összehasonlító",
    activeCount: 68,
    avgPerSqm: 1295000,
    medianPerSqm: 1270000,
    summary:
      "Széles kerületi bázis a felújítandó és korszerűsített ingatlanok közötti négyzetméterár-különbség nyomon követéséhez.",
  },
];

const SEED_REPORTS: MonthlyMarketReport[] = [
  {
    id: "seed-rep-1",
    reportMonth: "2026-12",
    sourceName: "Duna House Barométer & ingatlan.com havi szemle",
    nationalTrend: "Mérsékelt emelkedés, felújított ingatlanoknál erős kereslet",
    budapestAvgPerSqm: 1240000,
    districtAvgPerSqm: 1310000,
    momPct: 0.8,
    yoyPct: 7.4,
    summary:
      "Országos és budapesti szinten mérsékelt emelkedés mellett a felújított, jó lokációjú lakások iránti kereslet tartósan erősebb.",
  },
  {
    id: "seed-rep-2",
    reportMonth: "2026-11",
    sourceName: "Otthon Centrum & KSH/MNB kontroll-összefoglaló",
    nationalTrend: "Tranzakciós és kínálati adatok stabil ártartása",
    budapestAvgPerSqm: 1230000,
    districtAvgPerSqm: 1298000,
    momPct: 0.5,
    yoyPct: 6.9,
    summary:
      "A tranzakciós és kínálati adatok alapján a magas műszaki tartalmú felújításoknál a minőség és a korszerű gépészet/nyílászáró támogatja az ártartást.",
  },
];

const ZONE_LABELS: Record<ZoneLevel, string> = {
  street: "1. Utca",
  subdistrict: "2. Lágymányos",
  district: "3. XI. kerület",
};

export default function MarketBenchmarkPanel({
  areaSqm = 73,
  acceptedPerSqm = 431035,
  paidPerSqm = 237753,
  purchasePriceGross = 0,
}: MarketBenchmarkPanelProps) {
  const [snapshots, setSnapshots] = useState<MarketSnapshotEntry[]>(SEED_SNAPSHOTS);
  const [reports, setReports] = useState<MonthlyMarketReport[]>(SEED_REPORTS);
  const [isLiveDb, setIsLiveDb] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [zoneFilter, setZoneFilter] = useState<"all" | ZoneLevel>("all");
  const [purchaseInput, setPurchaseInput] = useState<number>(purchasePriceGross);

  // Helyi zóna naplózó űrlap
  const [newZoneLevel, setNewZoneLevel] = useState<ZoneLevel>("subdistrict");
  const [newZoneName, setNewZoneName] = useState<string>("Lágymányos");
  const [newAreaBand, setNewAreaBand] = useState<string>("60–90 m²");
  const [newCondition, setNewCondition] = useState<string>("Felújított / újszerű");
  const [newCount, setNewCount] = useState<string>("12");
  const [newAvg, setNewAvg] = useState<string>("1400000");
  const [newMedian, setNewMedian] = useState<string>("1375000");
  const [newSummary, setNewSummary] = useState<string>("");

  // Havi piaci szemle űrlap
  const [repMonth, setRepMonth] = useState<string>("2026-12");
  const [repSource, setRepSource] = useState<string>("Duna House Barométer");
  const [repBpSqm, setRepBpSqm] = useState<string>("1250000");
  const [repDistSqm, setRepDistSqm] = useState<string>("1320000");
  const [repMom, setRepMom] = useState<string>("0.6");
  const [repYoy, setRepYoy] = useState<string>("7.1");
  const [repSummary, setRepSummary] = useState<string>("");

  const safeArea = areaSqm > 0 ? areaSqm : 73;
  const purchasePerSqm =
    purchaseInput > 0 ? Math.round(purchaseInput / safeArea) : 0;
  const totalRenovationPlusPurchasePerSqm = purchasePerSqm + acceptedPerSqm;

  const loadMarketData = useCallback(async () => {
    if (!supabase) return;

    const [snapRes, repRes] = await Promise.all([
      supabase
        .from("market_snapshots")
        .select("*")
        .order("recorded_at", { ascending: false }),
      supabase
        .from("market_reports")
        .select("*")
        .order("report_month", { ascending: false }),
    ]);

    if (snapRes.data && snapRes.data.length > 0) {
      const mappedSnaps: MarketSnapshotEntry[] = (
        snapRes.data as Record<string, unknown>[]
      ).map((r, i) => ({
        id: String(r.id ?? i),
        recordedAt: String(r.recorded_at || "").slice(0, 10) || "2026-12-13",
        zoneLevel: (r.zone_level as ZoneLevel) || "subdistrict",
        zoneName: String(r.zone_name || "Lágymányos"),
        areaBand: String(r.area_band || "60–90 m²"),
        conditionLabel: String(r.condition_filter || "Felújított / újszerű"),
        activeCount: Number(r.active_listings_count ?? 0),
        avgPerSqm: Number(r.avg_price_per_sqm ?? 0),
        medianPerSqm: Number(r.median_price_per_sqm ?? 0),
        ourCostPerSqm:
          r.our_cost_per_sqm !== null && r.our_cost_per_sqm !== undefined
            ? Number(r.our_cost_per_sqm)
            : null,
        summary: String(r.ai_summary || r.source_note || ""),
      }));
      setSnapshots(mappedSnaps);
      setIsLiveDb(true);
    }

    if (repRes.data && repRes.data.length > 0) {
      const mappedReps: MonthlyMarketReport[] = (
        repRes.data as Record<string, unknown>[]
      ).map((r, i) => ({
        id: String(r.id ?? i),
        reportMonth: String(r.report_month || "").slice(0, 7) || "2026-12",
        sourceName: String(r.source_name || "Havi piaci riport"),
        nationalTrend: (r.national_trend as string | null) ?? null,
        budapestAvgPerSqm: Number(r.budapest_price_per_sqm ?? 0),
        districtAvgPerSqm: Number(r.district_price_per_sqm ?? 0),
        momPct: Number(r.mom_change_pct ?? 0),
        yoyPct: Number(r.yoy_change_pct ?? 0),
        summary: String(r.ai_summary || ""),
      }));
      setReports(mappedReps);
      setIsLiveDb(true);
    }
  }, []);

  useEffect(() => {
    loadMarketData();
  }, [loadMarketData]);

  const filteredSnapshots = useMemo(() => {
    if (zoneFilter === "all") return snapshots;
    return snapshots.filter((s) => s.zoneLevel === zoneFilter);
  }, [snapshots, zoneFilter]);

  const lagymanyosMedian = useMemo(() => {
    const found = snapshots.find((s) => s.zoneLevel === "subdistrict");
    return found?.medianPerSqm ?? 1365000;
  }, [snapshots]);

  const handleSeedDefaultsToDb = async () => {
    if (!supabase) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData?.user?.id ?? null;

      const { error: sErr } = await supabase.from("market_snapshots").insert(
        SEED_SNAPSHOTS.map((s) => ({
          recorded_at: s.recordedAt + "T12:00:00Z",
          zone_level: s.zoneLevel,
          zone_name: s.zoneName,
          area_band: s.areaBand,
          condition_filter: s.conditionLabel,
          active_listings_count: s.activeCount,
          avg_price_per_sqm: s.avgPerSqm,
          median_price_per_sqm: s.medianPerSqm,
          our_cost_per_sqm:
            purchaseInput > 0 ? totalRenovationPlusPurchasePerSqm : acceptedPerSqm,
          ai_summary: s.summary,
          source_note: "Kezdő piaci referencia (ingatlan.com)",
          created_by: uid,
        }))
      );
      if (sErr) throw new Error(sErr.message);

      const { error: rErr } = await supabase.from("market_reports").insert(
        SEED_REPORTS.map((rep) => ({
          report_month: rep.reportMonth + "-01",
          source_name: rep.sourceName,
          national_trend: rep.nationalTrend || null,
          budapest_price_per_sqm: rep.budapestAvgPerSqm,
          district_price_per_sqm: rep.districtAvgPerSqm,
          mom_change_pct: rep.momPct,
          yoy_change_pct: rep.yoyPct,
          ai_summary: rep.summary,
        }))
      );
      if (rErr) throw new Error(rErr.message);

      await loadMarketData();
      setStatusMsg("Alap piaci adatok elmentve a Supabase adatbázisba.");
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "Hiba a mentés során."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const countNum = Math.max(0, Number(newCount) || 0);
    const avgNum = Math.max(0, Number(newAvg) || 0);
    const medianNum = Math.max(0, Number(newMedian) || avgNum);

    if (!newZoneName.trim() || avgNum <= 0) return;

    const ourBenchmarkSqm =
      purchaseInput > 0 ? totalRenovationPlusPurchasePerSqm : acceptedPerSqm;
    const summaryText =
      newSummary.trim() ||
      newZoneName.trim() +
        " (" +
        (newAreaBand.trim() || "60–90 m²") +
        "): " +
        countNum +
        " aktív hirdetés, medián " +
        formatHuf(medianNum) +
        "/m² (saját viszonyítás: " +
        formatHuf(ourBenchmarkSqm) +
        "/m²).";

    const nowIso = new Date().toISOString();
    const localEntry: MarketSnapshotEntry = {
      id: "snap-" + Date.now(),
      recordedAt: nowIso.slice(0, 10),
      zoneLevel: newZoneLevel,
      zoneName: newZoneName.trim(),
      areaBand: newAreaBand.trim() || "60–90 m²",
      conditionLabel: newCondition.trim() || "Felújított / újszerű",
      activeCount: countNum,
      avgPerSqm: avgNum,
      medianPerSqm: medianNum,
      ourCostPerSqm: ourBenchmarkSqm,
      summary: summaryText,
    };

    if (supabase) {
      setBusy(true);
      const { data: authData } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("market_snapshots")
        .insert({
          recorded_at: nowIso,
          zone_level: newZoneLevel,
          zone_name: newZoneName.trim(),
          area_band: newAreaBand.trim() || "60–90 m²",
          condition_filter: newCondition.trim() || "Felújított / újszerű",
          active_listings_count: countNum,
          avg_price_per_sqm: avgNum,
          median_price_per_sqm: medianNum,
          our_cost_per_sqm: ourBenchmarkSqm,
          ai_summary: summaryText,
          source_note: "ingatlan.com / kézi-AI naplózás",
          created_by: authData?.user?.id ?? null,
        })
        .select()
        .single();
      setBusy(false);

      if (error) {
        setStatusMsg("Supabase mentési hiba: " + error.message);
        setSnapshots((prev) => [localEntry, ...prev]);
        return;
      }

      if (data) {
        localEntry.id = String((data as Record<string, unknown>).id ?? localEntry.id);
        setIsLiveDb(true);
      }
      setStatusMsg("Piaci pillanatkép elmentve a Supabase-be.");
    }

    setSnapshots((prev) => [localEntry, ...prev]);
    setNewSummary("");
  };

  const handleAddReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    const bpNum = Math.max(0, Number(repBpSqm) || 0);
    const distNum = Math.max(0, Number(repDistSqm) || 0);
    const momNum = Number(repMom) || 0;
    const yoyNum = Number(repYoy) || 0;
    const cleanMonth = /^\d{4}-\d{2}$/.test(repMonth.trim())
      ? repMonth.trim()
      : "2026-12";

    const summaryText =
      repSummary.trim() ||
      repSource.trim() +
        " (" +
        cleanMonth +
        "): Budapest " +
        formatHuf(bpNum) +
        "/m², XI. kerület " +
        formatHuf(distNum) +
        "/m² (É/É " +
        (yoyNum >= 0 ? "+" : "") +
        yoyNum +
        "%).";

    const newRep: MonthlyMarketReport = {
      id: "rep-" + Date.now(),
      reportMonth: cleanMonth,
      sourceName: repSource.trim() || "Havi ingatlanpiaci szemle",
      budapestAvgPerSqm: bpNum,
      districtAvgPerSqm: distNum,
      momPct: momNum,
      yoyPct: yoyNum,
      summary: summaryText,
    };

    if (supabase) {
      setBusy(true);
      const { data, error } = await supabase
        .from("market_reports")
        .insert({
          report_month: cleanMonth + "-01",
          source_name: newRep.sourceName,
          budapest_price_per_sqm: bpNum,
          district_price_per_sqm: distNum,
          mom_change_pct: momNum,
          yoy_change_pct: yoyNum,
          ai_summary: summaryText,
        })
        .select()
        .single();
      setBusy(false);

      if (error) {
        setStatusMsg("Havi szemle mentési hiba: " + error.message);
      } else {
        if (data) {
          newRep.id = String((data as Record<string, unknown>).id ?? newRep.id);
        }
        setIsLiveDb(true);
        setStatusMsg("Havi piaci szemle elmentve a Supabase-be.");
      }
    }

    setReports((prev) => [newRep, ...prev]);
    setRepSummary("");
  };

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900">
                4. Piaci Benchmark &amp; Havi Szemle
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                  isLiveDb
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                {isLiveDb ? "Supabase élő adat" : "Alap referencia (még nincs mentve)"}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Kínálati és Ft/m² viszonyítás az{" "}
              <strong>Egry József utcára</strong>,{" "}
              <strong>Lágymányosra</strong> és a{" "}
              <strong>XI. kerületre</strong>, valamint havi országos/budapesti
              piaci riport-összefoglalók.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isLiveDb && supabase && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedDefaultsToDb}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
              >
                Alap minták mentése Supabase-be
              </button>
            )}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <span>Vételár (opcionális, Ft):</span>
              <input
                type="number"
                min={0}
                step={100000}
                value={purchaseInput || ""}
                placeholder="0"
                onChange={(e) =>
                  setPurchaseInput(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-36 rounded-lg border border-slate-300 px-2.5 py-1 text-right text-sm"
              />
            </label>
          </div>
        </div>

        {statusMsg && (
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            {statusMsg}
          </p>
        )}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-500">
              Felújítás eddig kifizetve / m²
            </div>
            <div className="mt-1 text-base font-bold text-slate-900">
              {formatHuf(paidPerSqm) + " / m²"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {safeArea + " m² alapterületre vetítve"}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-500">
              Felújítás elfogadott összesen / m²
            </div>
            <div className="mt-1 text-base font-bold text-blue-800">
              {formatHuf(acceptedPerSqm) + " / m²"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Tervezett/elfogadott kivitelezési szint
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-500">
              Lágymányosi medián kínálat / m²
            </div>
            <div className="mt-1 text-base font-bold text-emerald-800">
              {formatHuf(lagymanyosMedian) + " / m²"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Aktuális naplózott referencia
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs text-slate-500">
              {purchaseInput > 0
                ? "Összes önköltség (vételár + felújítás) / m²"
                : "Felújítási arány a lágymányosi mediánhoz"}
            </div>
            <div className="mt-1 text-base font-bold text-slate-900">
              {purchaseInput > 0
                ? formatHuf(totalRenovationPlusPurchasePerSqm) + " / m²"
                : Math.round(
                    (acceptedPerSqm / Math.max(1, lagymanyosMedian)) * 100
                  ) + "%"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {purchaseInput > 0
                ? "Mediánhoz képest: " +
                  formatHuf(totalRenovationPlusPurchasePerSqm - lagymanyosMedian) +
                  "/m²"
                : "Csak a felújítási költség aránya"}
            </div>
          </div>
        </div>
      </div>

      {/* Helyi piaci naplózás */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Helyi kínálat- és árnapló (Utca • Lágymányos • XI. kerület)
            </h3>
            <p className="text-xs text-slate-500">
              Heti mintavétel vagy AI-összegzés naplózása a hasonló
              alapterületű hirdetésekből.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "Összes zóna"],
                ["street", "Utca"],
                ["subdistrict", "Lágymányos"],
                ["district", "XI. kerület"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setZoneFilter(key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  zoneFilter === key
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleAddSnapshot}
          className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Zóna szint
            </label>
            <select
              value={newZoneLevel}
              onChange={(e) => {
                const lvl = e.target.value as ZoneLevel;
                setNewZoneLevel(lvl);
                if (lvl === "street") setNewZoneName("Egry József utca");
                if (lvl === "subdistrict") setNewZoneName("Lágymányos");
                if (lvl === "district") setNewZoneName("XI. kerület");
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="street">Utca</option>
              <option value="subdistrict">Lágymányos</option>
              <option value="district">XI. kerület</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Terület / sáv
            </label>
            <input
              type="text"
              value={newAreaBand}
              onChange={(e) => setNewAreaBand(e.target.value)}
              placeholder="60–90 m²"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Állapot szűrő
            </label>
            <input
              type="text"
              value={newCondition}
              onChange={(e) => setNewCondition(e.target.value)}
              placeholder="Felújított"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Hirdetések (db)
            </label>
            <input
              type="number"
              min={0}
              value={newCount}
              onChange={(e) => setNewCount(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Átlag / Medián Ft/m²
            </label>
            <div className="mt-1 flex gap-1">
              <input
                type="number"
                min={0}
                step={10000}
                value={newAvg}
                onChange={(e) => setNewAvg(e.target.value)}
                placeholder="Átlag"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
              <input
                type="number"
                min={0}
                step={10000}
                value={newMedian}
                onChange={(e) => setNewMedian(e.target.value)}
                placeholder="Medián"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy ? "Mentés..." : "+ Naplózás"}
            </button>
          </div>

          <div className="sm:col-span-2 lg:col-span-6">
            <input
              type="text"
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="Rövid megjegyzés vagy AI-összefoglaló (opcionális)..."
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
        </form>

        <div className="mt-4 divide-y divide-slate-100">
          {filteredSnapshots.map((snap) => (
            <div
              key={snap.id}
              className="flex flex-col justify-between gap-3 py-3.5 md:flex-row md:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                    {ZONE_LABELS[snap.zoneLevel]}
                  </span>
                  <span className="text-sm font-semibold text-slate-900">
                    {snap.zoneName}
                  </span>
                  <span className="text-xs text-slate-500">
                    {"• " +
                      snap.areaBand +
                      " • " +
                      snap.conditionLabel +
                      " • " +
                      snap.activeCount +
                      " db hirdetés"}
                  </span>
                </div>
                <p className="text-xs text-slate-600">{snap.summary}</p>
              </div>

              <div className="shrink-0 text-left md:text-right">
                <div className="text-sm font-bold text-slate-900">
                  {"Medián: " + formatHuf(snap.medianPerSqm) + " / m²"}
                </div>
                <div className="text-xs text-slate-500">
                  {"Átlag: " +
                    formatHuf(snap.avgPerSqm) +
                    " / m² • " +
                    snap.recordedAt}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Havi ingatlanpiaci szemle */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">
          Havi ingatlanpiaci szemle (Nagy mintás riportok)
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Duna House Barométer, Otthon Centrum, ingatlan.com lakásárindex és
          negyedéves KSH/MNB kontrolladatok alapján.
        </p>

        <form
          onSubmit={handleAddReport}
          className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Hónap (ÉÉÉÉ-HH)
            </label>
            <input
              type="text"
              value={repMonth}
              onChange={(e) => setRepMonth(e.target.value)}
              placeholder="2026-12"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600">
              Riport forrása
            </label>
            <input
              type="text"
              value={repSource}
              onChange={(e) => setRepSource(e.target.value)}
              placeholder="Duna House Barométer / Otthon Centrum"
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              Budapest / XI. ker. Ft/m²
            </label>
            <div className="mt-1 flex gap-1">
              <input
                type="number"
                min={0}
                step={10000}
                value={repBpSqm}
                onChange={(e) => setRepBpSqm(e.target.value)}
                placeholder="Bp"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
              <input
                type="number"
                min={0}
                step={10000}
                value={repDistSqm}
                onChange={(e) => setRepDistSqm(e.target.value)}
                placeholder="XI."
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600">
              H/H % • É/É %
            </label>
            <div className="mt-1 flex gap-1">
              <input
                type="number"
                step="0.1"
                value={repMom}
                onChange={(e) => setRepMom(e.target.value)}
                placeholder="H/H"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
              <input
                type="number"
                step="0.1"
                value={repYoy}
                onChange={(e) => setRepYoy(e.target.value)}
                placeholder="É/É"
                className="w-1/2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              + Szemle mentése
            </button>
          </div>

          <div className="sm:col-span-2 lg:col-span-6">
            <input
              type="text"
              value={repSummary}
              onChange={(e) => setRepSummary(e.target.value)}
              placeholder="Rövid havi szemle összefoglaló (opcionális)..."
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
        </form>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {rep.reportMonth}
                </span>
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                  {"É/É " +
                    (rep.yoyPct >= 0 ? "+" : "") +
                    rep.yoyPct +
                    "% • H/H " +
                    (rep.momPct >= 0 ? "+" : "") +
                    rep.momPct +
                    "%"}
                </span>
              </div>
              <div className="mt-1.5 text-sm font-semibold text-slate-900">
                {rep.sourceName}
              </div>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-700">
                <span>
                  Budapest:{" "}
                  <strong>{formatHuf(rep.budapestAvgPerSqm) + "/m²"}</strong>
                </span>
                <span>
                  XI. kerület:{" "}
                  <strong>{formatHuf(rep.districtAvgPerSqm) + "/m²"}</strong>
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {rep.summary}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
