"use client";

import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { UserRole } from "../types/project";

export interface SitePhotoRecord {
  id: string;
  photo_url: string;
  caption: string | null;
  is_concealed_work: boolean;
  taken_at: string;
  room_id: string | null;
  trade_layer_id: string | null;
  budget_item_id: string | null;
  room_name?: string | null;
  trade_layer_name?: string | null;
}

interface LookupOption {
  id: string;
  name: string;
}

interface PhotoJournalPanelProps {
  role: UserRole;
  userId: string;
  canViewPhotos: boolean;
}

export const PhotoJournalPanel: React.FC<PhotoJournalPanelProps> = ({
  role,
  userId,
  canViewPhotos,
}) => {
  const [photos, setPhotos] = useState<SitePhotoRecord[]>([]);
  const [rooms, setRooms] = useState<LookupOption[]>([]);
  const [tradeLayers, setTradeLayers] = useState<LookupOption[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Szűrők
  const [filterRoomId, setFilterRoomId] = useState<string>("all");
  const [filterTradeId, setFilterTradeId] = useState<string>("all");
  const [onlyConcealed, setOnlyConcealed] = useState<boolean>(false);

  // Feltöltő űrlap mezői
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [roomId, setRoomId] = useState<string>("");
  const [tradeLayerId, setTradeLayerId] = useState<string>("");
  const [isConcealed, setIsConcealed] = useState<boolean>(false);
  const [caption, setCaption] = useState<string>("");

  const canUpload = role === "co_owner" || role === "pm" || role === "contractor";

  const loadLookupsAndPhotos = useCallback(async () => {
    if (!supabase || !canViewPhotos) return;
    setLoading(true);
    setStatusMessage(null);

    const [{ data: roomsData }, { data: tradesData }, { data: photosData, error: photosErr }] =
      await Promise.all([
        supabase.from("rooms").select("id, name").order("name", { ascending: true }),
        supabase
          .from("trade_layers")
          .select("id, name")
          .order("sequence_order", { ascending: true }),
        supabase
          .from("site_photos")
          .select(
            "id, photo_url, caption, is_concealed_work, taken_at, room_id, trade_layer_id, budget_item_id, rooms(name), trade_layers(name)"
          )
          .order("taken_at", { ascending: false }),
      ]);

    const roomList: LookupOption[] = (roomsData ?? []).map((r) => ({
      id: String(r.id),
      name: String(r.name),
    }));
    const tradeList: LookupOption[] = (tradesData ?? []).map((t) => ({
      id: String(t.id),
      name: String(t.name),
    }));

    setRooms(roomList);
    setTradeLayers(tradeList);
    if (!roomId && roomList.length > 0) setRoomId(roomList[0].id);
    if (!tradeLayerId && tradeList.length > 0) setTradeLayerId(tradeList[0].id);

    if (photosErr) {
      setStatusMessage(`Hiba a fotók betöltésekor: ${photosErr.message}`);
      setLoading(false);
      return;
    }

    const mapped: SitePhotoRecord[] = (photosData ?? []).map((row) => {
      const roomObj = Array.isArray(row.rooms) ? row.rooms[0] : row.rooms;
      const tradeObj = Array.isArray(row.trade_layers)
        ? row.trade_layers[0]
        : row.trade_layers;
      return {
        id: String(row.id),
        photo_url: String(row.photo_url),
        caption: row.caption ? String(row.caption) : null,
        is_concealed_work: Boolean(row.is_concealed_work),
        taken_at: row.taken_at ? String(row.taken_at) : new Date().toISOString(),
        room_id: row.room_id ? String(row.room_id) : null,
        trade_layer_id: row.trade_layer_id ? String(row.trade_layer_id) : null,
        budget_item_id: row.budget_item_id ? String(row.budget_item_id) : null,
        room_name: roomObj?.name ? String(roomObj.name) : null,
        trade_layer_name: tradeObj?.name ? String(tradeObj.name) : null,
      };
    });

    setPhotos(mapped);
    setLoading(false);
  }, [canViewPhotos, roomId, tradeLayerId]);

  useEffect(() => {
    loadLookupsAndPhotos();
  }, [loadLookupsAndPhotos]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canUpload) return;
    if (!selectedFile) {
      setStatusMessage("Válassz ki egy fotót a feltöltéshez.");
      return;
    }

    setUploading(true);
    setStatusMessage(null);

    try {
      const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from("site-photos")
        .upload(filePath, selectedFile, {
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadErr) {
        throw new Error(`Storage feltöltési hiba: ${uploadErr.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from("site-photos")
        .getPublicUrl(filePath);

      const { error: insertErr } = await supabase.from("site_photos").insert({
        room_id: roomId || null,
        trade_layer_id: tradeLayerId || null,
        uploaded_by: userId,
        photo_url: publicUrlData.publicUrl,
        is_concealed_work: isConcealed,
        caption: caption.trim() || null,
        taken_at: new Date().toISOString(),
      });

      if (insertErr) {
        throw new Error(`Adatbázis mentési hiba: ${insertErr.message}`);
      }

      setSelectedFile(null);
      setCaption("");
      setIsConcealed(false);
      setStatusMessage("Fotó sikeresen feltöltve a helyszíni naplóba.");
      await loadLookupsAndPhotos();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Ismeretlen hiba történt.");
    } finally {
      setUploading(false);
    }
  };

  if (!canViewPhotos) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
        A fotódokumentáció megtekintése ehhez a fiókhoz jelenleg nincs engedélyezve.
      </section>
    );
  }

  const filteredPhotos = photos.filter((p) => {
    if (filterRoomId !== "all" && p.room_id !== filterRoomId) return false;
    if (filterTradeId !== "all" && p.trade_layer_id !== filterTradeId) return false;
    if (onlyConcealed && !p.is_concealed_work) return false;
    return true;
  });

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Fotódokumentáció és Helyszíni Napló
          </h2>
          <p className="text-xs text-slate-500">
            Helyiséghez és műszaki réteghez kötött fotók, külön jelöléssel a falba zárt szerelésekhez.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
          {filteredPhotos.length} / {photos.length} fotó
        </span>
      </div>

      {statusMessage && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-800">
          {statusMessage}
        </div>
      )}

      {canUpload && (
        <form
          onSubmit={handleUpload}
          className="grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 md:grid-cols-2 lg:grid-cols-4"
        >
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Kép kiválasztása</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Helyiség</label>
            <select
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Műszaki réteg</label>
            <select
              value={tradeLayerId}
              onChange={(e) => setTradeLayerId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            >
              {tradeLayers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">Megjegyzés</label>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="pl. Víz- és villanykiállás vakolás előtt"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
            />
          </div>

          <div className="flex items-center justify-between gap-3 md:col-span-2 lg:col-span-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-amber-900">
              <input
                type="checkbox"
                checked={isConcealed}
                onChange={(e) => setIsConcealed(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Falba zárt / rejtett szerelés (burkolás vagy vakolás előtt)</span>
            </label>

            <button
              type="submit"
              disabled={uploading}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {uploading ? "Feltöltés..." : "Fotó feltöltése"}
            </button>
          </div>
        </form>
      )}

      {/* Szűrősáv */}
      <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3 text-xs">
        <select
          value={filterRoomId}
          onChange={(e) => setFilterRoomId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700"
        >
          <option value="all">Minden helyiség</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>

        <select
          value={filterTradeId}
          onChange={(e) => setFilterTradeId(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-700"
        >
          <option value="all">Minden műszaki réteg</option>
          {tradeLayers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setOnlyConcealed((prev) => !prev)}
          className={`rounded-lg border px-3 py-1.5 font-medium transition ${
            onlyConcealed
              ? "border-amber-400 bg-amber-50 text-amber-900"
              : "border-slate-300 bg-white text-slate-600"
          }`}
        >
          Csak falba zárt szerelések: {onlyConcealed ? "BE" : "KI"}
        </button>
      </div>

      {/* Fotórács */}
      {loading ? (
        <p className="py-4 text-xs text-slate-500">Fotók betöltése...</p>
      ) : filteredPhotos.length === 0 ? (
        <p className="py-4 text-xs text-slate-500">
          Nincs a szűrésnek megfelelő fotó a helyszíni naplóban.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredPhotos.map((photo) => (
            <article
              key={photo.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
            >
              <img
                src={photo.photo_url}
                alt={photo.caption || "Helyszíni fotó"}
                className="h-44 w-full object-cover bg-slate-200"
              />
              <div className="space-y-1.5 p-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {photo.room_name && (
                    <span className="rounded bg-slate-200 px-2 py-0.5 font-medium text-slate-800">
                      {photo.room_name}
                    </span>
                  )}
                  {photo.trade_layer_name && (
                    <span className="rounded bg-blue-100 px-2 py-0.5 font-medium text-blue-800">
                      {photo.trade_layer_name}
                    </span>
                  )}
                  {photo.is_concealed_work && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                      Falba zárt
                    </span>
                  )}
                </div>
                {photo.caption && (
                  <p className="text-slate-800 font-medium">{photo.caption}</p>
                )}
                <p className="text-[11px] text-slate-500">
                  {photo.taken_at.slice(0, 10)}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
