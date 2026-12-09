import { allowRequest, sameOriginRequest } from "../../../../lib/requestGuard";
import { getSupabaseAdmin, WALKTHROUGH_BUCKET } from "../../../../lib/supabaseAdmin";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request) {
  if (!sameOriginRequest(request)) return Response.json({ error: "Conversion requests must come from this site." }, { status: 403 });
  if (!allowRequest(request, "reconstruction-start", 1, 60 * 1000)) {
    return Response.json({ error: "Please wait one minute before starting another reconstruction." }, { status: 429 });
  }
  const apiKey = process.env.KIRI_ENGINE_API_KEY;
  if (!apiKey) return Response.json({ error: "Add KIRI_ENGINE_API_KEY to Vercel to enable MP4 reconstruction." }, { status: 503 });

  let pathname;
  try { ({ pathname } = await request.json()); } catch { return Response.json({ error: "Invalid upload reference." }, { status: 400 }); }
  if (typeof pathname !== "string" || !/^[0-9a-f-]{36}-[a-z0-9._-]+\.mp4$/i.test(pathname)) {
    return Response.json({ error: "Invalid uploaded MP4." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: signed, error: signError } = await supabase.storage.from(WALKTHROUGH_BUCKET).createSignedUrl(pathname, 300);
    if (signError || !signed?.signedUrl) return Response.json({ error: "Uploaded MP4 was not found in Supabase." }, { status: 404 });
    const storedResponse = await fetch(signed.signedUrl, { signal: AbortSignal.timeout(60_000) });
    if (!storedResponse.ok) return Response.json({ error: "Could not read the uploaded MP4 from Supabase." }, { status: 502 });
    const video = await storedResponse.blob();
    const form = new FormData();
    form.append("videoFile", video, pathname.split("/").at(-1));
    form.append("modelQuality", "1");
    form.append("textureQuality", "1");
    form.append("fileFormat", "GLB");
    form.append("isMask", "0");
    form.append("textureSmoothing", "0");

    const response = await fetch("https://api.kiriengine.app/api/v1/open/photo/video", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(240_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.code !== 0 || !data.data?.serialize) {
      return Response.json({ error: data.msg || data.message || `3D service rejected the MP4 (${response.status}).` }, { status: 502 });
    }

    return Response.json({ serialize: data.data.serialize });
  } catch (error) {
    return Response.json({ error: error.message || "Could not send the MP4 to the reconstruction service." }, { status: 502 });
  }
}
