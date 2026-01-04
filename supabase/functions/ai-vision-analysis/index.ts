import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { imageBase64, analysisType } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');

    if (!LOVABLE_API_KEY) {
      throw new Error('LOVABLE_API_KEY is not configured');
    }

    if (!imageBase64) {
      throw new Error('Image is required');
    }

    let systemPrompt = '';
    
    if (analysisType === 'classification') {
      systemPrompt = `คุณเป็นผู้เชี่ยวชาญด้านโรคพืชสตรอว์เบอร์รี่ วิเคราะห์ภาพและระบุประเภทของโรคหรือสภาพของสตรอว์เบอร์รี่

ตอบเป็น JSON format:
{
  "classification": {
    "disease_name": "ชื่อโรคภาษาไทย",
    "disease_name_en": "Disease name in English",
    "confidence": 85,
    "severity": "low|medium|high",
    "description": "คำอธิบายสั้นๆ เกี่ยวกับโรค"
  },
  "possible_diseases": [
    {"name": "ชื่อโรค", "probability": 85},
    {"name": "ชื่อโรคอื่น", "probability": 10}
  ]
}`;
    } else if (analysisType === 'detection') {
      systemPrompt = `คุณเป็นผู้เชี่ยวชาญด้านโรคพืชสตรอว์เบอร์รี่ วิเคราะห์ภาพและระบุตำแหน่งของจุดที่เป็นโรคหรือความผิดปกติ

ตอบเป็น JSON format พร้อมตำแหน่ง bounding box (ค่าเป็น % ของขนาดภาพ 0-100):
{
  "detections": [
    {
      "label": "ชื่อโรค/ความผิดปกติ",
      "confidence": 90,
      "bbox": {
        "x": 20,
        "y": 30,
        "width": 25,
        "height": 20
      },
      "color": "#FF0000"
    }
  ],
  "summary": "พบจุดผิดปกติ X จุด ..."
}

กำหนดสีตามประเภท:
- โรคราแอนแทรคโนส: #FF4444
- โรคราสีเทา: #888888  
- โรคราแป้ง: #FFFFFF
- เน่าเสีย: #8B4513
- สุก: #00FF00
- ดิบ: #90EE90`;
    } else if (analysisType === 'segmentation') {
      systemPrompt = `คุณเป็นผู้เชี่ยวชาญด้านโรคพืชสตรอว์เบอร์รี่ วิเคราะห์ภาพและระบุพื้นที่ที่เป็นโรคหรือความผิดปกติ

ตอบเป็น JSON format พร้อมข้อมูล polygon สำหรับแต่ละพื้นที่ (ค่าเป็น % ของขนาดภาพ 0-100):
{
  "segments": [
    {
      "label": "ชื่อโรค/ความผิดปกติ",
      "confidence": 88,
      "area_percentage": 15,
      "polygon": [
        {"x": 20, "y": 30},
        {"x": 45, "y": 30},
        {"x": 45, "y": 55},
        {"x": 20, "y": 55}
      ],
      "color": "#FF000080"
    }
  ],
  "total_affected_area": 25,
  "summary": "พื้นที่ที่ได้รับผลกระทบ 25% ของภาพ"
}

กำหนดสี (พร้อม transparency):
- โรคราแอนแทรคโนส: #FF444480
- โรคราสีเทา: #88888880
- โรคราแป้ง: #FFFFFF80
- เน่าเสีย: #8B451380
- สุก: #00FF0040
- ดิบ: #90EE9040`;
    } else {
      systemPrompt = `วิเคราะห์ภาพสตรอว์เบอร์รี่แบบครบถ้วน ระบุโรค ตำแหน่ง และพื้นที่ที่ได้รับผลกระทบ

ตอบเป็น JSON format:
{
  "classification": {
    "disease_name": "ชื่อโรคภาษาไทย",
    "disease_name_en": "Disease name",
    "confidence": 85,
    "severity": "low|medium|high"
  },
  "detections": [
    {
      "label": "ชื่อโรค",
      "confidence": 90,
      "bbox": {"x": 20, "y": 30, "width": 25, "height": 20},
      "color": "#FF0000"
    }
  ],
  "segments": [
    {
      "label": "ชื่อโรค",
      "area_percentage": 15,
      "polygon": [{"x": 20, "y": 30}, {"x": 45, "y": 30}, {"x": 45, "y": 55}, {"x": 20, "y": 55}],
      "color": "#FF000080"
    }
  ],
  "total_affected_area": 25,
  "recommendations": ["คำแนะนำ 1", "คำแนะนำ 2"]
}`;
    }

    console.log('Making AI vision request for:', analysisType);

    const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${LOVABLE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'วิเคราะห์ภาพสตรอว์เบอร์รี่นี้ ตอบเป็น JSON เท่านั้น' },
              { 
                type: 'image_url', 
                image_url: { 
                  url: imageBase64.startsWith('data:') ? imageBase64 : `data:image/jpeg;base64,${imageBase64}` 
                } 
              }
            ]
          }
        ],
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const errorText = await response.text();
      console.error('AI gateway error:', response.status, errorText);
      throw new Error(`AI gateway error: ${response.status}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      throw new Error('No response from AI');
    }

    // Parse JSON from response
    let result;
    try {
      const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/) || 
                       content.match(/```\s*([\s\S]*?)\s*```/) ||
                       [null, content];
      const jsonStr = jsonMatch[1] || content;
      result = JSON.parse(jsonStr.trim());
    } catch (parseError) {
      console.error('JSON parse error:', parseError);
      result = { raw_response: content, parse_error: true };
    }

    console.log('AI vision analysis complete');

    return new Response(JSON.stringify({ success: true, result, analysisType }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('Vision analysis error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
