import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const RENDER_API_BASE_URL = "https://strawbydetet.onrender.com";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const authHeader = req.headers.get("authorization") ?? "";

    const incomingForm = await req.formData();
    const image = incomingForm.get("image");

    if (!(image instanceof File)) {
      return new Response(JSON.stringify({ error: "No image uploaded" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log("proxy-upload-image: forwarding", {
      hasAuth: Boolean(authHeader),
      filename: image.name,
      size: image.size,
      type: image.type,
    });

    // Forward to Render as multipart/form-data
    const forwardForm = new FormData();
    forwardForm.set("image", image, image.name);

    const upstream = await fetch(`${RENDER_API_BASE_URL}/upload_image`, {
      method: "POST",
      headers: authHeader ? { Authorization: authHeader } : undefined,
      body: forwardForm,
    });

    const contentType = upstream.headers.get("content-type") || "";
    const bodyText = await upstream.text();

    console.log("proxy-upload-image: upstream", {
      status: upstream.status,
      contentType,
      bodyPreview: bodyText.slice(0, 200),
    });

    // Always respond with JSON so the client can surface details.
    if (!upstream.ok) {
      let parsed: any = null;
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        // ignore
      }

      return new Response(
        JSON.stringify({
          error: parsed?.error || parsed?.message || bodyText || "Upstream error",
          upstream_status: upstream.status,
        }),
        {
          status: upstream.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(bodyText, {
      status: upstream.status,
      headers: { ...corsHeaders, "Content-Type": contentType || "application/json" },
    });
  } catch (error) {
    console.error("proxy-upload-image error:", error);
    return new Response(JSON.stringify({ error: "Proxy failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
