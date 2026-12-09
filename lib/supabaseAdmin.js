import { createClient } from "@supabase/supabase-js";

export const WALKTHROUGH_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "walkthroughs";

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("Supabase is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to Vercel.");
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function getResumableUploadEndpoint() {
  const url = new URL(process.env.SUPABASE_URL);
  const hostname = url.hostname.replace(/\.supabase\.co$/i, ".storage.supabase.co");
  return `${url.protocol}//${hostname}/storage/v1/upload/resumable`;
}
