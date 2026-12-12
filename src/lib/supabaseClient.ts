import { createClient } from "@supabase/supabase-js";

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const rawAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

const isValidHttpUrl =
  typeof rawUrl === "string" &&
  (rawUrl.startsWith("https://") || rawUrl.startsWith("http://"));

export const supabase =
  isValidHttpUrl && rawAnonKey
    ? createClient(rawUrl, rawAnonKey)
    : null;
