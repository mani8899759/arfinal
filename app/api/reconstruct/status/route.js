import { allowRequest, sameOriginRequest } from "../../../../lib/requestGuard";

export const runtime = "nodejs";

export async function GET(request) {
  if (!sameOriginRequest(request)) return Response.json({ error: "Status requests must come from this site." }, { status: 403 });
  if (!allowRequest(request, "reconstruction-status", 20, 60 * 1000)) {
    return Response.json({ error: "Too many status requests. Wait a minute and retry." }, { status: 429 });
  }
  const apiKey = process.env.KIRI_ENGINE_API_KEY;
  if (!apiKey) return Response.json({ error: "Add KIRI_ENGINE_API_KEY to Vercel to enable MP4 reconstruction." }, { status: 503 });

  const { searchParams } = new URL(request.url);
  const serialize = searchParams.get("serialize");
  if (!serialize || !/^[a-f0-9]{20,64}$/i.test(serialize)) {
    return Response.json({ error: "Invalid reconstruction task." }, { status: 400 });
  }

  try {
    const headers = { Authorization: `Bearer ${apiKey}` };
    const statusResponse = await fetch(`https://api.kiriengine.app/api/v1/open/model/getStatus?serialize=${encodeURIComponent(serialize)}`, { headers });
    const statusData = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok || statusData.code !== 0) {
      return Response.json({ error: statusData.msg || "Could not retrieve reconstruction status." }, { status: 502 });
    }

    const status = statusData.data?.status;
    if (status !== 2) return Response.json({ status });

    const modelResponse = await fetch(`https://api.kiriengine.app/api/v1/open/model/getModelZip?serialize=${encodeURIComponent(serialize)}`, { headers });
    const modelData = await modelResponse.json().catch(() => ({}));
    if (!modelResponse.ok || modelData.code !== 0 || !modelData.data?.modelUrl) {
      return Response.json({ error: modelData.msg || "Reconstruction finished but the GLB download is not ready." }, { status: 502 });
    }
    return Response.json({ status, modelUrl: modelData.data.modelUrl });
  } catch (error) {
    return Response.json({ error: error.message || "Could not contact the reconstruction service." }, { status: 502 });
  }
}
