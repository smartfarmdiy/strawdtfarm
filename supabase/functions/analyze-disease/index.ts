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
    const { diseaseName, confidence, imageBase64 } = await req.json();

    if (!diseaseName) {
      return new Response(
        JSON.stringify({ error: "Disease name is required" }),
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

    console.log(`Analyzing disease: ${diseaseName} with confidence: ${confidence}`);

    const systemPrompt = `คุณเป็นผู้เชี่ยวชาญด้านโรคพืชสตรอว์เบอร์รี่ ให้คำแนะนำเป็นภาษาไทย กระชับและเข้าใจง่าย

สำหรับแต่ละโรคที่ตรวจพบ ให้ข้อมูลดังนี้:
1. คำอธิบายโรค (สั้นๆ 1-2 ประโยค)
2. สาเหตุหลัก
3. วิธีรักษาและป้องกัน (3-5 ข้อ)
4. ระดับความรุนแรง (เล็กน้อย/ปานกลาง/รุนแรง)

ตอบในรูปแบบ JSON ดังนี้:
{
  "description": "คำอธิบายโรค",
  "cause": "สาเหตุ",
  "treatments": ["วิธีรักษา 1", "วิธีรักษา 2"],
  "prevention": ["วิธีป้องกัน 1", "วิธีป้องกัน 2"],
  "severity": "ระดับความรุนแรง"
}`;

    const userMessage = `ตรวจพบโรค: ${diseaseName}
ความเชื่อมั่น: ${(confidence * 100).toFixed(1)}%

กรุณาวิเคราะห์และให้คำแนะนำสำหรับโรคนี้`;

    const messages: any[] = [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage }
    ];

    // If image is provided, include it for visual analysis
    if (imageBase64) {
      messages[1] = {
        role: "user",
        content: [
          { type: "text", text: userMessage },
          {
            type: "image_url",
            image_url: { url: imageBase64 }
          }
        ]
      };
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages,
        temperature: 0.3,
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

    console.log("AI analysis completed successfully");

    // Try to parse JSON from the response
    let analysis;
    try {
      // Extract JSON from markdown code blocks if present
      const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/) || content.match(/```\s*([\s\S]*?)\s*```/);
      const jsonStr = jsonMatch ? jsonMatch[1] : content;
      analysis = JSON.parse(jsonStr.trim());
    } catch {
      // If JSON parsing fails, return raw content
      analysis = {
        description: content,
        cause: "ไม่สามารถวิเคราะห์ได้",
        treatments: [],
        prevention: [],
        severity: "ไม่ทราบ"
      };
    }

    return new Response(
      JSON.stringify({ success: true, analysis }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error in analyze-disease function:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
