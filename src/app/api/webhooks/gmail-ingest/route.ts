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

interface DuplicateCheckResult {
  classification: "new_item" | "same_item_update" | "likely_duplicate";
  matched_budget_item_id: string | null;
  reason: string;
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

async function classifyAgainstExistingItems(
  extracted: GmailExtractedPayload,
  subject: string,
  from: string,
  existingBudgetItems: Array<{
    id: string;
    title: string;
    total_gross: number | null;
    workflow_stage: string | null;
    notes: string | null;
  }>,
  pendingQueueItems: Array<{
    id: string;
    queue_type: string;
    discrepancy_note: string | null;
    payload: unknown;
  }>
): Promise<DuplicateCheckResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || existingBudgetItems.length === 0) {
    return {
      classification: "new_item",
      matched_budget_item_id: null,
      reason: "Nincs automatikus összehasonlítási alap.",
    };
  }

  const compactItems = existingBudgetItems.map((b) => ({
    id: b.id,
    title: b.title,
    total_gross: b.total_gross,
    workflow_stage: b.workflow_stage,
    notes: b.notes,
  }));

  const compactPending = pendingQueueItems.map((q) => {
    const p = q.payload && typeof q.payload === "object" ? (q.payload as Record<string, unknown>) : {};
    return {
      id: q.id,
      title: p.title ?? null,
      subject: p.subject ?? null,
      amount_gross: p.amount_gross ?? null,
    };
  });

  const prompt = `
Egy lakásfelújítási projekt (Egry 36) pénzügyi és műszaki asszisztense vagy.
Feladatod eldönteni, hogy a most beérkezett e-mail adata:
1. "likely_duplicate": már létező tétel vagy már függőben lévő várólistás elem ismétlődése / duplikátuma (azonos mester, azonos munkanem és hasonló/azonos összeg, új érdemi változás nélkül).
2. "same_item_update": egy már létező költségvetési tétel frissítése (pl. készre jelentés, részszámla, módosított ár, pótköltség vagy új határidő).
3. "new_item": ténylegesen új, még nem szereplő munkatétel vagy ajánlat.

Adj vissza kizárólag érvényes JSON objektumot ezzel a 3 mezővel:
- classification: "new_item" | "same_item_update" | "likely_duplicate"
- matched_budget_item_id: a meglévő budget_items elem pontos UUID azonosítója ("id") vagy null
- reason: rövid, 1 mondatos magyar indoklás (pl. melyik meglévő tétellel egyezik)

Beérkezett e-mail:
${JSON.stringify({ from, subject, extracted })}

Meglévő budget_items tételek:
${JSON.stringify(compactItems)}

Függőben lévő approval_queue elemek:
${JSON.stringify(compactPending)}
`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
      }
    );

    if (!response.ok) {
      return {
        classification: "new_item",
        matched_budget_item_id: null,
        reason: `AI ellenőrzés kihagyva (HTTP ${response.status}).`,
      };
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
    const parsed = JSON.parse(rawText) as Partial<DuplicateCheckResult>;

    const validIds = new Set(existingBudgetItems.map((i) => i.id));
    const safeMatchedId =
      parsed.matched_budget_item_id && validIds.has(parsed.matched_budget_item_id)
        ? parsed.matched_budget_item_id
        : null;

    const classification =
      parsed.classification === "likely_duplicate" ||
      parsed.classification === "same_item_update" ||
      parsed.classification === "new_item"
        ? parsed.classification
        : safeMatchedId
        ? "same_item_update"
        : "new_item";

    return {
      classification,
      matched_budget_item_id: safeMatchedId,
      reason: typeof parsed.reason === "string" && parsed.reason.trim()
        ? parsed.reason.trim()
        : "AI összehasonlítás elvégezve.",
    };
  } catch {
    return {
      classification: "new_item",
      matched_budget_item_id: null,
      reason: "AI ellenőrzés nem adott választ.",
    };
  }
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
      return NextResponse.json(
        { ok: false, error: "Missing message_id or subject" },
        { status: 400 }
      );
    }

    const sourceHash = sha256(`gmail|${messageId}|${from}|${subject}`);
    const supabaseAdmin = getAdminSupabase();

    // 1. Determinisztikus levél-duplikáció szűrés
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
      /készre|elkészült|átadás|befejez/i.test(
        `${subject} ${extracted.extra_cost_note ?? ""}`
      );

    const queueType = isCompletion ? "gmail_completion" : "gmail_quote";
    const title =
      extracted.item_title?.trim() || subject || "Beérkezett Gmail tétel (EGRY)";

    // 2. Meglévő tételek és függőben lévő várólistás elemek betöltése az AI összevetéshez
    const [{ data: budgetCandidates }, { data: pendingCandidates }] = await Promise.all([
      supabaseAdmin
        .from("budget_items")
        .select("id, title, total_gross, workflow_stage, notes")
        .limit(150),
      supabaseAdmin
        .from("approval_queue")
        .select("id, queue_type, discrepancy_note, payload")
        .eq("status", "pending")
        .limit(50),
    ]);

    const aiCheck = await classifyAgainstExistingItems(
      extracted,
      subject,
      from,
      budgetCandidates ?? [],
      pendingCandidates ?? []
    );

    const discrepancyParts: string[] = [];
    if (aiCheck.classification === "likely_duplicate") {
      discrepancyParts.push(`⚠️ LEHETSÉGES DUPLIKÁTUM: ${aiCheck.reason}`);
    } else if (aiCheck.classification === "same_item_update") {
      discrepancyParts.push(`🔄 Meglévő tétel frissítése: ${aiCheck.reason}`);
    } else {
      discrepancyParts.push(`🆕 Új tétel jelölt: ${aiCheck.reason}`);
    }

    if (extracted.extra_cost_note) {
      discrepancyParts.push(String(extracted.extra_cost_note));
    }
    if (extracted.completion_date) {
      discrepancyParts.push(`Dátum: ${extracted.completion_date}`);
    }

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from("approval_queue")
      .insert({
        queue_type: queueType,
        matched_budget_item_id: aiCheck.matched_budget_item_id,
        payload: {
          gmail_source_hash: sourceHash,
          message_id: messageId,
          from,
          subject,
          title,
          amount_gross: extracted.total_gross ?? null,
          duplicate_classification: aiCheck.classification,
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
        discrepancy_note: discrepancyParts.join(" • "),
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
      classification: aiCheck.classification,
      matched_budget_item_id: aiCheck.matched_budget_item_id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ismeretlen szerverhiba";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
