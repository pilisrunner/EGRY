"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { UserRole } from "../types/project";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
const supabase =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

const ROOM_LIST = [
  "Előszoba",
  "Nappali–Konyha",
  "Hálószoba",
  "Gyerekszoba",
  "Fürdőszoba",
  "WC",
  "Kamra",
  "Általános / Közös",
];

const TRADE_LIST = [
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

type Severity = "minor" | "major" | "blocking";
type PunchStatus = "open" | "in_fix" | "ready_for_qc" | "closed";

interface PunchRecord {
  id: string;
  title: string;
  description: string | null;
  roomName: string;
  tradeLayerName: string;
  severity: Severity;
  status: PunchStatus;
  beforePhotoUrl: string;
  afterPhotoUrl: string | null;
  dueDate: string | null;
}

interface PunchListPanelProps {
  role: UserRole;
  onOpenCountChange?: (count: number) => void;
}

export function PunchListPanel({ role, onOpenCountChange }: PunchListPanelProps) {
  const canCreate = ["co_owner", "pm"].includes(role);
  const canClose = ["co_owner", "pm"].includes(role);

  const [items, setItems] = useState<PunchRecord[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [roomName, setRoomName] = useState(ROOM_LIST[0]);
  const [tradeLayerName, setTradeLayerName] = useState(TRADE_LIST[0]);
  const [severity, setSeverity] = useState<Severity>("minor");
  const [dueDate, setDueDate] = useState("");
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFiles, setAfterFiles] = useState<Record<string, File | null>>({});
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPunch = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("punch_list_items")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    if (data) {
      const mapped: PunchRecord[] = (data as Record<string, unknown>[]).map(
        (r, i) => ({
          id: String(r.id ?? i),
          title: String(r.title || "Névtelen hibajegy"),
          description: (r.description as string | null) ?? null,
          roomName: String(r.room_name || "Általános / Közös"),
          tradeLayerName: String(r.trade_layer_name || "Általános"),
          severity: (r.severity as Severity) || "minor",
          status: (r.status as PunchStatus) || "open",
          beforePhotoUrl: String(r.before_photo_url || ""),
          afterPhotoUrl: (r.after_photo_url as string | null) ?? null,
          dueDate: (r.due_date as string | null) ?? null,
        })
      );
      setItems(mapped);
      if (onOpenCountChange) {
        onOpenCountChange(mapped.filter((x) => x.status !== "closed").length);
      }
    }
  }, [onOpenCountChange]);

  useEffect(() => {
    loadPunch();
  }, [loadPunch]);

  const uploadPhoto = async (file: File, subFolder: string): Promise<string> => {
    if (!supabase) throw new Error("Nincs Supabase kapcsolat.");
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path =
      "egry36/" +
      subFolder +
      "/" +
      Date.now() +
      "_" +
      Math.random().toString(36).slice(2, 7) +
      "." +
      ext;

    const { error } = await supabase.storage
      .from("site-photos")
      .upload(path, file, { upsert: false });
    if (error) throw new Error("Fotófeltöltési hiba: " + error.message);

    const { data } = supabase.storage.from("site-photos").getPublicUrl(path);
    return data?.publicUrl || path;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!supabase) {
      setErrorMsg("Nincs Supabase kapcsolat.");
      return;
    }
    if (!title.trim()) {
      setErrorMsg("Add meg a hiba megnevezését.");
      return;
    }
    if (!beforeFile) {
      setErrorMsg("A hiba felvételekor kötelező a „Hiba előtti” fotó!");
      return;
    }

    setBusy(true);
    try {
      const beforeUrl = await uploadPhoto(beforeFile, "punch-before");
      const { data: authData } = await supabase.auth.getUser();

      const { data: inserted, error } = await supabase
        .from("punch_list_items")
        .insert({
          title: title.trim(),
          description: description.trim() || null,
          severity,
          status: "open",
          before_photo_url: beforeUrl,
          due_date: dueDate || null,
          created_by: authData?.user?.id ?? null,
        })
        .select()
        .single();

      if (error) throw new Error("Mentési hiba: " + error.message);

      const created: PunchRecord = {
        id: String(inserted?.id ?? Date.now()),
        title: title.trim(),
        description: description.trim() || null,
        roomName,
        tradeLayerName,
        severity,
        status: "open",
        beforePhotoUrl: beforeUrl,
        afterPhotoUrl: null,
        dueDate: dueDate || null,
      };

      const nextList = [created, ...items];
      setItems(nextList);
      if (onOpenCountChange) {
        onOpenCountChange(nextList.filter((x) => x.status !== "closed").length);
      }

      setTitle("");
      setDescription("");
      setDueDate("");
      setBeforeFile(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Ismeretlen hiba.");
    } finally {
      setBusy(false);
    }
  };

  const handleMarkFixed = async (id: string) => {
    setErrorMsg(null);
    if (!supabase) return;
    const file = afterFiles[id];
    if (!file) {
      setErrorMsg("Javítás jelöléséhez kötelező a „Javítás utáni” fotó!");
      return;
    }

    setBusy(true);
    try {
      const afterUrl = await uploadPhoto(file, "punch-after");
      const { error } = await supabase
        .from("punch_list_items")
        .update({ after_photo_url: afterUrl, status: "ready_for_qc" })
        .eq("id", id);
      if (error) throw new Error("Frissítési hiba: " + error.message);

      setItems((prev) =>
        prev.map((x) =>
          x.id === id
            ? { ...x, afterPhotoUrl: afterUrl, status: "ready_for_qc" }
            : x
        )
      );
      setAfterFiles((prev) => ({ ...prev, [id]: null }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Ismeretlen hiba.");
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async (id: string) => {
    setErrorMsg(null);
    if (!supabase) return;
    const target = items.find((x) => x.id === id);
    if (!target || !target.beforePhotoUrl || !target.afterPhotoUrl) {
      setErrorMsg("Csak előtte és utána fotóval zárható le.");
      return;
    }

    const { error } = await supabase
      .from("punch_list_items")
      .update({ status: "closed", resolved_at: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      setErrorMsg("Lezárási hiba: " + error.message);
      return;
    }

    const nextList = items.map((x) =>
      x.id === id ? { ...x, status: "closed" as PunchStatus } : x
    );
    setItems(nextList);
    if (onOpenCountChange) {
      onOpenCountChange(nextList.filter((x) => x.status !== "closed").length);
    }
  };

  const blockingOpen = items.filter(
    (x) => x.severity === "blocking" && x.status !== "closed"
  ).length;

  return (
    <section className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm space-y-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          {"Hibalista (Punch List) (" + items.length + ")"}
        </h2>
        <p className="text-xs text-slate-500">
          Hiba felvételekor kötelező a „Hiba előtti” fotó, javításkor pedig a „Javítás utáni” fotó.
        </p>
      </div>

      {blockingOpen > 0 && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
          {"Figyelem: " + blockingOpen + " nyitott kritikus/blokkoló hiba van a listán!"}
        </div>
      )}

      {canCreate && (
        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Új hibajegy felvétele
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Hiba megnevezése (pl. karcos él)"
              className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Severity)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="minor">Apró hiba</option>
              <option value="major">Esztétikai / Közepes</option>
              <option value="blocking">Kritikus / Blokkoló</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {ROOM_LIST.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={tradeLayerName}
              onChange={(e) => setTradeLayerName(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {TRADE_LIST.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Részletes leírás (opcionális)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          />

          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              „Hiba előtti” fotó (kötelező) *
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setBeforeFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white"
            />
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {busy ? "Mentés..." : "Hibajegy rögzítése"}
          </button>
        </form>
      )}

      {items.length === 0 ? (
        <p className="text-sm text-slate-500">Nincs rögzített hibajegy.</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 p-4 bg-slate-50/40 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-slate-900">
                      {item.title}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                      {item.status}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                      {item.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.roomName +
                      " • " +
                      item.tradeLayerName +
                      (item.dueDate ? " • Határidő: " + item.dueDate : "")}
                  </p>
                  {item.description && (
                    <p className="text-xs text-slate-700 mt-1">
                      {item.description}
                    </p>
                  )}
                </div>

                {canClose && item.status !== "closed" && item.afterPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => handleClose(item.id)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Lezárás / OK
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Hiba előtt
                  </div>
                  {item.beforePhotoUrl ? (
                    <img
                      src={item.beforePhotoUrl}
                      alt="Hiba előtt"
                      className="w-full h-36 object-cover rounded-lg border border-slate-200 bg-white"
                    />
                  ) : (
                    <div className="w-full h-36 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-xs text-slate-400">
                      Nincs fotó
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Javítás után
                  </div>
                  {item.afterPhotoUrl ? (
                    <img
                      src={item.afterPhotoUrl}
                      alt="Javítás után"
                      className="w-full h-36 object-cover rounded-lg border border-slate-200 bg-white"
                    />
                  ) : (
                    <div className="rounded-lg border border-dashed border-slate-300 p-3 bg-white space-y-2">
                      <p className="text-xs text-slate-500">
                        Javítás jelöléséhez kötelező a javítás utáni fotó:
                      </p>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          setAfterFiles((prev) => ({
                            ...prev,
                            [item.id]: e.target.files?.[0] || null,
                          }))
                        }
                        className="block w-full text-xs text-slate-600"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleMarkFixed(item.id)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-60"
                      >
                        Javítva (fotóval)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
