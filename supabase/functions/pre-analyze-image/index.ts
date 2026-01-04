import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { imageBase64 } = await req.json();

    if (!imageBase64) {
      return new Response(
        JSON.stringify({ error: "Image is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY is not configured");
      return new Response(
        JSON.stringify({ error: "AI service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Starting pre-analysis of image...");

    const systemPrompt = `คุณเป็นผู้เชี่ยวชาญด้านการตรวจสอบภาพสตรอว์เบอร์รี่ ตอบเป็นภาษาไทย

วิเคราะห์ภาพและประเมิน:
1. ภาพนี้มีสตรอว์เบอร์รี่หรือไม่
2. คุณภาพภาพเหมาะสมสำหรับการตรวจจับโรคหรือไม่
3. สังเกตเบื้องต้นเกี่ยวกับสภาพของสตรอว์เบอร์รี่
4. คำแนะนำ (ถ้ามี)

ตอบในรูปแบบ JSON:
{
  "hasStrawberry": true/false,
  "imageQuality": "good" | "fair" | "poor",
  "qualityIssues": ["ปัญหา 1", "ปัญหา 2"],
  "initialObservation": "สังเกตเบื้องต้น...",
  "possibleConditions": ["สภาพที่อาจพบ 1", "สภาพที่อาจพบ 2"],
  "recommendation": "คำแนะนำ",
  "confidence": 0.0-1.0
}`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: "วิเคราะห์ภาพนี้เพื่อเตรียมส่งตรวจจับโรคสตรอว์เบอร์รี่" },
              {
                type: "image_url",
                image_url: { url: imageBase64 }
              }
            ]
          }
        ],
        temperature: 0.2,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again later." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits depleted. Please add credits." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      return new Response(
        JSON.stringify({ error: "AI analysis failed" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      console.error("No content in AI response");
      return new Response(
        JSON.stringify({ error: "Empty AI response" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Pre-analysis completed successfully");

    // Try to parse JSON from the response
    let analysis;
    try {
      const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/) || content.match(/```\s*([\s\S]*?)\s*```/);
      const jsonStr = jsonMatch ? jsonMatch[1] : content;
      analysis = JSON.parse(jsonStr.trim());
    } catch {
      // Fallback if JSON parsing fails
      analysis = {
        hasStrawberry: true,
        imageQuality: "fair",
        qualityIssues: [],
        initialObservation: content.slice(0, 200),
        possibleConditions: [],
        recommendation: "ลองส่งตรวจจับเพื่อผลลัพธ์ที่แม่นยำ",
        confidence: 0.5
      };
    }

    return new Response(
      JSON.stringify({ success: true, analysis }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error in pre-analyze-image function:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
