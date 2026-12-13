import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "crypto";

interface GmailExtractedPayload {
  contractor_name?: string | null;
  item_title?: string | null;
  event_kind?: "quote" | "completion" | "payment" | "extra_cost" | string;
  material_net?: number | null;
  labor_net?: number | null;
  vat_rate?: number | null;
  total_gross?: number | null;
  completion_date?: string | null;
  extra_cost_note?: string | null;
}

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function getAdminSupabase() {
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    throw new Error("Hiányzik a Supabase URL vagy a SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(req: NextRequest) {
  try {
    const secretHeader = req.headers.get("x-ingest-secret");
    const expectedSecret =
      process.env.GMAIL_INGEST_SECRET?.trim() || process.env.SMS_WEBHOOK_SECRET?.trim();

    if (!expectedSecret || secretHeader !== expectedSecret) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const messageId = String(body?.message_id ?? "").trim();
    const subject = String(body?.subject ?? "").trim();
    const from = String(body?.from ?? "").trim();
    const extracted = (body?.extracted ?? {}) as GmailExtractedPayload;

    if (!messageId && !subject) {
      return NextResponse.json({ ok: false, error: "Missing message_id or subject" }, { status: 400 });
    }

    const sourceHash = sha256(`gmail|${messageId}|${from}|${subject}`);
    const supabaseAdmin = getAdminSupabase();

    // Duplikáció-ellenőrzés a már beérkezett Gmail várólistás tételek között
    const { data: existingQueue } = await supabaseAdmin
      .from("approval_queue")
      .select("id, status")
      .contains("payload", { gmail_source_hash: sourceHash })
      .limit(1);

    if (existingQueue && existingQueue.length > 0) {
      return NextResponse.json({
        ok: true,
        duplicate: true,
        queue_id: existingQueue[0].id,
      });
    }

    const isCompletion =
      extracted.event_kind === "completion" ||
      /készre|elkészült|átadás|befejez/i.test(`${subject} ${extracted.extra_cost_note ?? ""}`);

    const queueType = isCompletion ? "gmail_completion" : "gmail_quote";
    const title =
      extracted.item_title?.trim() ||
      subject ||
      "Beérkezett Gmail tétel (EGRY)";

    // Meglévő budget_items tétel keresése cím alapján
    let matchedItemId: string | null = null;
    const { data: budgetCandidates } = await supabaseAdmin
      .from("budget_items")
      .select("id, title, total_gross")
      .limit(100);

    if (budgetCandidates && title) {
      const normalizedTitle = title.toLowerCase();
      const match = budgetCandidates.find((b) => {
        const bTitle = String(b.title || "").toLowerCase();
        return (
          bTitle.length > 3 &&
          (normalizedTitle.includes(bTitle) || bTitle.includes(normalizedTitle))
        );
      });
      if (match) {
        matchedItemId = match.id;
      }
    }

    const discrepancyParts: string[] = [];
    if (extracted.extra_cost_note) {
      discrepancyParts.push(String(extracted.extra_cost_note));
    }
    if (extracted.completion_date) {
      discrepancyParts.push(`Dátum: ${extracted.completion_date}`);
    }
    if (!matchedItemId) {
      discrepancyParts.push("Nincs automatikus egyezés meglévő tétellel – ellenőrizendő.");
    }

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("approval_queue")
      .insert({
        queue_type: queueType,
        matched_budget_item_id: matchedItemId,
        payload: {
          gmail_source_hash: sourceHash,
          message_id: messageId,
          from,
          subject,
          title,
          amount_gross: extracted.total_gross ?? null,
          parsed: {
            beneficiary_name: extracted.contractor_name ?? (from || null),
            amount_gross: extracted.total_gross ?? null,
            completion_date: extracted.completion_date ?? null,
          },
          mapped: {
            title,
            total_gross: extracted.total_gross ?? null,
            material_net: extracted.material_net ?? null,
            labor_net: extracted.labor_net ?? null,
          },
          extracted,
        },
        discrepancy_note:
          discrepancyParts.join(" • ") || "Gmailből kinyert tétel – jóváhagyásra vár.",
        status: "pending",
      })
      .select("id")
      .single();

    if (insertError) {
      return NextResponse.json({ ok: false, error: insertError.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      queue_id: inserted.id,
      queue_type: queueType,
      matched_budget_item_id: matchedItemId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ismeretlen szerverhiba";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
