import { allowRequest, sameOriginRequest } from "../../../../lib/requestGuard";
import { getResumableUploadEndpoint, getSupabaseAdmin, WALKTHROUGH_BUCKET } from "../../../../lib/supabaseAdmin";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 120 * 1024 * 1024;

export async function POST(request) {
  if (!sameOriginRequest(request)) return Response.json({ error: "Upload requests must come from this site." }, { status: 403 });
  if (!allowRequest(request, "reconstruction-upload", 3, 60 * 60 * 1000)) {
    return Response.json({ error: "Upload limit reached. Wait an hour and try again." }, { status: 429 });
  }
  if (!process.env.KIRI_ENGINE_API_KEY) {
    return Response.json({ error: "3D conversion is not configured yet. Add KIRI_ENGINE_API_KEY to Vercel." }, { status: 503 });
  }

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid upload request." }, { status: 400 }); }
  const { uploadId, fileName, fileSize } = body || {};
  if (typeof uploadId !== "string" || !/^[0-9a-f-]{36}$/i.test(uploadId)) {
    return Response.json({ error: "Invalid upload session." }, { status: 400 });
  }
  if (typeof fileName !== "string" || !fileName.toLowerCase().endsWith(".mp4") || !Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_UPLOAD_BYTES) {
    return Response.json({ error: "Choose an MP4 up to 120 MB." }, { status: 400 });
  }

  const safeName = fileName.replace(/[^a-z0-9._-]/gi, "-").slice(-120);
  const path = `${uploadId}-${safeName}`;
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage.from(WALKTHROUGH_BUCKET).createSignedUploadUrl(path, { upsert: true });
    if (error) throw error;
    return Response.json({ bucket: WALKTHROUGH_BUCKET, path, token: data.token, endpoint: getResumableUploadEndpoint() });
  } catch (error) {
    return Response.json({ error: error.message || "Could not prepare the resumable Supabase upload." }, { status: 503 });
  }
}
