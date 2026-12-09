import { handleUpload } from "@vercel/blob/client";
import { allowRequest, sameOriginRequest } from "../../../../lib/requestGuard";

export const runtime = "nodejs";

export async function POST(request) {
  if (!sameOriginRequest(request)) return Response.json({ error: "Upload requests must come from this site." }, { status: 403 });
  if (!allowRequest(request, "reconstruction-upload", 3, 60 * 60 * 1000)) {
    return Response.json({ error: "Upload limit reached. Wait an hour and try again." }, { status: 429 });
  }
  if (!process.env.KIRI_ENGINE_API_KEY) {
    return Response.json({ error: "3D conversion is not configured yet. Add KIRI_ENGINE_API_KEY to the Vercel project." }, { status: 503 });
  }

  try {
    const body = await request.json();
    const response = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("arfinal/reconstruction/") || !pathname.toLowerCase().endsWith(".mp4")) {
          throw new Error("Only MP4 files are allowed for reconstruction.");
        }
        return {
          allowedContentTypes: ["video/mp4"],
          maximumSizeInBytes: 120 * 1024 * 1024,
          addRandomSuffix: true,
          validUntil: Date.now() + 10 * 60 * 1000,
        };
      },
    });
    return Response.json(response);
  } catch (error) {
    return Response.json({ error: error.message || "Could not authorize this video upload." }, { status: 400 });
  }
}
