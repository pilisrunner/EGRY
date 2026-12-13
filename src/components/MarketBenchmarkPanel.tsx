"use client";

import React, { useMemo, useState } from "react";
import { formatHuf } from "../lib/metrics";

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
  summary: string;
}

export interface MonthlyMarketReport {
  id: string;
  reportMonth: string;
  sourceName: string;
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

const INITIAL_SNAPSHOTS: MarketSnapshotEntry[] = [
  {
    id: "snap-1",
    recordedAt: "2026-12-10",
    zoneLevel: "street",
    zoneName: "Egry József utca és közvetlen környezet",
    areaBand: "60–90 m²",
    conditionLabel: "Felújított / újszerű",
    activeCount: 3,
    avgPerSqm: 1480000,
    medianPerSqm: 1450000,
    summary:
      "Szűk utcaszintű kínálat; a felújított lakások négyzetméterára a lakás eddigi felújítási Ft/m²-e mellett stabil viszonyítási pontot ad.",
  },
  {
    id: "snap-2",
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
    id: "snap-3",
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

const INITIAL_REPORTS: MonthlyMarketReport[] = [
  {
    id: "rep-1",
    reportMonth: "2026-12",
    sourceName: "Duna House Barométer & ingatlan.com havi szemle",
    budapestAvgPerSqm: 1240000,
    districtAvgPerSqm: 1310000,
    momPct: 0.8,
    yoyPct: 7.4,
    summary:
      "Országos és budapesti szinten mérsékelt emelkedés mellett a felújított, jó lokációjú lakások iránti kereslet tartósan erősebb.",
  },
  {
    id: "rep-2",
    reportMonth: "2026-11",
    sourceName: "Otthon Centrum & KSH/MNB kontroll-összefoglaló",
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
  const [snapshots, setSnapshots] =
    useState<MarketSnapshotEntry[]>(INITIAL_SNAPSHOTS);
  const [reports] = useState<MonthlyMarketReport[]>(INITIAL_REPORTS);
  const [zoneFilter, setZoneFilter] = useState<"all" | ZoneLevel>("all");
  const [purchaseInput, setPurchaseInput] = useState<number>(
    purchasePriceGross
  );

  const [newZoneLevel, setNewZoneLevel] = useState<ZoneLevel>("subdistrict");
  const [newZoneName, setNewZoneName] = useState<string>("Lágymányos");
  const [newAreaBand, setNewAreaBand] = useState<string>("60–90 m²");
  const [newCondition, setNewCondition] = useState<string>(
    "Felújított / újszerű"
  );
  const [newCount, setNewCount] = useState<string>("12");
  const [newAvg, setNewAvg] = useState<string>("1400000");
  const [newMedian, setNewMedian] = useState<string>("1375000");
  const [newSummary, setNewSummary] = useState<string>("");

  const safeArea = areaSqm > 0 ? areaSqm : 73;
  const purchasePerSqm =
    purchaseInput > 0 ? Math.round(purchaseInput / safeArea) : 0;
  const totalRenovationPlusPurchasePerSqm = purchasePerSqm + acceptedPerSqm;

  const filteredSnapshots = useMemo(() => {
    if (zoneFilter === "all") return snapshots;
    return snapshots.filter((s) => s.zoneLevel === zoneFilter);
  }, [snapshots, zoneFilter]);

  const lagymanyosMedian = useMemo(() => {
    const found = snapshots.find((s) => s.zoneLevel === "subdistrict");
    return found?.medianPerSqm ?? 1365000;
  }, [snapshots]);

  const handleAddSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const countNum = Math.max(0, Number(newCount) || 0);
    const avgNum = Math.max(0, Number(newAvg) || 0);
    const medianNum = Math.max(0, Number(newMedian) || avgNum);

    if (!newZoneName.trim() || avgNum <= 0) return;

    const entry: MarketSnapshotEntry = {
      id: "snap-" + Date.now(),
      recordedAt: new Date().toISOString().slice(0, 10),
      zoneLevel: newZoneLevel,
      zoneName: newZoneName.trim(),
      areaBand: newAreaBand.trim() || "60–90 m²",
      conditionLabel: newCondition.trim() || "Felújított / újszerű",
      activeCount: countNum,
      avgPerSqm: avgNum,
      medianPerSqm: medianNum,
      summary:
        newSummary.trim() ||
        newZoneName.trim() +
          " (" +
          (newAreaBand.trim() || "60–90 m²") +
          "): " +
          countNum +
          " aktív hirdetés, medián " +
          formatHuf(medianNum) +
          "/m².",
    };

    setSnapshots((prev) => [entry, ...prev]);
    setNewSummary("");
  };

  return (
    <section className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              4. Piaci Benchmark &amp; Havi Szemle
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Kínálati és Ft/m² viszonyítás az{" "}
              <strong>Egry József utcára</strong>,{" "}
              <strong>Lágymányosra</strong> és a{" "}
              <strong>XI. kerületre</strong>, valamint havi országos/budapesti
              piaci riport-összefoglalók.
            </p>
          </div>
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

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Helyi kínálat- és árnapló (Utca • Lágymányos • XI. kerület)
            </h3>
            <p className="text-xs text-slate-500">
              Rendszeres (pl. heti) mintavétel vagy AI-összegzés naplózása a
              hasonló alapterületű hirdetésekből.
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
              className="w-full rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              + Naplózás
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

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">
          Havi ingatlanpiaci szemle (Nagy mintás riportok)
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Duna House Barométer, Otthon Centrum, ingatlan.com lakásárindex és
          negyedéves KSH/MNB kontrolladatok alapján.
        </p>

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
                  {"É/É +" + rep.yoyPct + "% • H/H +" + rep.momPct + "%"}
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
