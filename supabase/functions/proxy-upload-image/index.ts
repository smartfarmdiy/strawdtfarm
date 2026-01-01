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

    // Forward to Render as multipart/form-data
    const forwardForm = new FormData();
    forwardForm.set("image", image, image.name);

    const upstream = await fetch(`${RENDER_API_BASE_URL}/upload_image`, {
      method: "POST",
      headers: authHeader ? { Authorization: authHeader } : undefined,
      body: forwardForm,
    });

    const contentType = upstream.headers.get("content-type") || "application/json";
    const bodyText = await upstream.text();

    return new Response(bodyText, {
      status: upstream.status,
      headers: { ...corsHeaders, "Content-Type": contentType },
    });
  } catch (error) {
    console.error("proxy-upload-image error:", error);
    return new Response(JSON.stringify({ error: "Proxy failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
