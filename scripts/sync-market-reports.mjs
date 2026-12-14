// scripts/sync-market-reports.mjs
// Heti automatizált ingatlanpiaci szemle figyelő és naplózó (Supabase market_reports)

const SUPABASE_URL = process.env.SUPABASE_URL?.trim();
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const GEMINI_API_KEY = process.env.GEMINI_API_KEY?.trim() || "";
const AREA_SQM = Number(process.env.APARTMENT_AREA_SQM || 73);

// Figyelt havi/negyedéves piaci forrás URL-ek (igény szerint bővíthető)
const REPORT_SOURCES = [
  {
    name: "Duna House Barométer",
    url: process.env.DUNA_HOUSE_REPORT_URL || "",
  },
  {
    name: "Otthon Centrum Elemzés",
    url: process.env.OTTHON_CENTRUM_REPORT_URL || "",
  },
  {
    name: "ingatlan.com Lakásárindex",
    url: process.env.INGATLANCOM_INDEX_URL || "",
  },
];

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Hiányzik a SUPABASE_URL vagy a SUPABASE_SERVICE_ROLE_KEY.");
}

async function supabaseFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Supabase hiba (${path}, HTTP ${res.status}): ${errText}`);
  }

  return res.status === 204 ? null : res.json();
}

async function getOurAcceptedPerSqm() {
  const rows = await supabaseFetch(
    "budget_items?select=planned_gross,accepted_gross,total_gross"
  );
  let total = 0;
  for (const r of rows || []) {
    const v = Number(r.accepted_gross ?? r.total_gross ?? r.planned_gross ?? 0);
    if (!Number.isNaN(v)) total += v;
  }
  const safeArea = AREA_SQM > 0 ? AREA_SQM : 73;
  return Math.round(total / safeArea);
}

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchPageExcerpt(url) {
  if (!url) return "";
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; Egry36MarketMonitor/1.0)",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
  });
  if (!res.ok) {
    throw new Error(`Forrás elérési hiba (${url}): HTTP ${res.status}`);
  }
  const rawText = await res.text();
  return stripHtml(rawText).slice(0, 12000);
}

async function extractReportWithGemini(sourceName, pageText, ourCostPerSqm) {
  const defaultMonth = new Date().toISOString().slice(0, 7) + "-01";

  if (!GEMINI_API_KEY) {
    return {
      report_month: defaultMonth,
      source_name: sourceName,
      national_trend: "Heti forrásellenőrzés lefutott (GEMINI_API_KEY nélkül)",
      budapest_price_per_sqm: null,
      district_price_per_sqm: null,
      mom_change_pct: null,
      yoy_change_pct: null,
      ai_summary: `${sourceName} forrás ellenőrizve (${new Date().toISOString().slice(0, 10)}). Saját elfogadott felújítási szint: ${ourCostPerSqm.toLocaleString("hu-HU")} Ft/m².`,
    };
  }

  const prompt = `
Elemezd az alábbi magyar ingatlanpiaci riport/elemzés szövegét a "${sourceName}" forráshoz, és adj vissza KIZÁRÓLAG érvényes JSON objektumot!
A lakás saját elfogadott felújítási költsége jelenleg: ${ourCostPerSqm} Ft/m².

Mezők:
- report_month: "YYYY-MM-01" (a riport által lefedett hónap első napja)
- source_name: string (pl. "${sourceName}")
- national_trend: rövid magyar összefoglaló az országos trendről (string vagy null)
- budapest_price_per_sqm: egész szám Ft/m²-ben (budapesti átlag/medián ha szerepel, különben null)
- district_price_per_sqm: egész szám Ft/m²-ben (XI. kerület / Újbuda ha szerepel, különben null)
- mom_change_pct: szám (havi változás %, pl. 0.8 vagy -0.3, különben null)
- yoy_change_pct: szám (éves változás %, pl. 7.4, különben null)
- ai_summary: tömör magyar összefoglaló (budapesti/XI. kerületi trend + összevetés a ${ourCostPerSqm} Ft/m² saját felújítási költséggel)

Szöveg:
"""${pageText}"""
`;

  const endpoint =
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
    encodeURIComponent(GEMINI_API_KEY);

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API hiba (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = JSON.parse(rawJson);

  return {
    report_month:
      typeof parsed.report_month === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.report_month)
        ? parsed.report_month
        : defaultMonth,
    source_name: String(parsed.source_name || sourceName),
    national_trend: parsed.national_trend ? String(parsed.national_trend) : null,
    budapest_price_per_sqm:
      typeof parsed.budapest_price_per_sqm === "number"
        ? Math.round(parsed.budapest_price_per_sqm)
        : null,
    district_price_per_sqm:
      typeof parsed.district_price_per_sqm === "number"
        ? Math.round(parsed.district_price_per_sqm)
        : null,
    mom_change_pct:
      typeof parsed.mom_change_pct === "number" ? parsed.mom_change_pct : null,
    yoy_change_pct:
      typeof parsed.yoy_change_pct === "number" ? parsed.yoy_change_pct : null,
    ai_summary: String(
      parsed.ai_summary ||
        `${sourceName} havi szemle frissítve (${ourCostPerSqm.toLocaleString("hu-HU")} Ft/m² saját felújítási viszonyítással).`
    ),
  };
}

async function main() {
  const ourCostPerSqm = await getOurAcceptedPerSqm();
  const existing = await supabaseFetch(
    "market_reports?select=report_month,source_name&order=report_month.desc&limit=50"
  );

  const existingKeys = new Set(
    (existing || []).map(
      (row) => `${String(row.report_month)}::${String(row.source_name)}`
    )
  );

  const toInsert = [];

  for (const src of REPORT_SOURCES) {
    if (!src.url) {
      console.log(`Nincs URL beállítva ehhez a forráshoz: ${src.name} (kihagyva)`);
      continue;
    }

    try {
      const excerpt = await fetchPageExcerpt(src.url);
      if (!excerpt) continue;

      const parsedReport = await extractReportWithGemini(
        src.name,
        excerpt,
        ourCostPerSqm
      );
      const dedupeKey = `${parsedReport.report_month}::${parsedReport.source_name}`;

      if (existingKeys.has(dedupeKey)) {
        console.log(`Már szerepel az adatbázisban: ${dedupeKey}`);
        continue;
      }

      existingKeys.add(dedupeKey);
      toInsert.push(parsedReport);
    } catch (err) {
      console.error(`Hiba a(z) ${src.name} forrás feldolgozásakor:`, err);
    }
  }

  if (toInsert.length === 0) {
    console.log("Nincs új havi szemle bejegyzés a beszúráshoz.");
    return;
  }

  const inserted = await supabaseFetch("market_reports", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(toInsert),
  });

  console.log("Sikeresen rögzített új havi szemle sorok:", inserted.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
