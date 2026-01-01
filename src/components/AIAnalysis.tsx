import { useState } from "react";
import { Sparkles, Loader2, AlertTriangle, ShieldCheck, Pill, Ban, Save, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";

interface AIAnalysisProps {
  percentages: Record<string, number>;
  imageUrl?: string;
}

interface AnalysisResult {
  description: string;
  cause: string;
  treatments: string[];
  prevention: string[];
  severity: string;
}

const DISEASE_NAMES = [
  "Anthracnose Fruit Rot",
  "Gray Mold",
  "Powdery Mildew Fruit",
  "Powdery Mildew Leaf",
  "Rotten",
];

const severityColors: Record<string, string> = {
  "เล็กน้อย": "bg-success/20 text-success border-success/30",
  "ปานกลาง": "bg-warning/20 text-warning border-warning/30",
  "รุนแรง": "bg-destructive/20 text-destructive border-destructive/30",
};

const AIAnalysis = ({ percentages, imageUrl }: AIAnalysisProps) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [analyses, setAnalyses] = useState<Record<string, AnalysisResult>>({});
  const [savedDiseases, setSavedDiseases] = useState<Set<string>>(new Set());

  // Find detected diseases (percentage > 0)
  const detectedDiseases = DISEASE_NAMES.filter(
    (name) => percentages[name] && percentages[name] > 0
  );

  const handleAnalyze = async () => {
    if (detectedDiseases.length === 0) {
      toast({
        title: "ไม่พบโรค",
        description: "ไม่มีโรคที่ตรวจพบสำหรับการวิเคราะห์",
      });
      return;
    }

    setIsAnalyzing(true);
    const newAnalyses: Record<string, AnalysisResult> = {};

    try {
      for (const diseaseName of detectedDiseases) {
        const confidence = percentages[diseaseName] / 100;

        const { data, error } = await supabase.functions.invoke("analyze-disease", {
          body: { diseaseName, confidence },
        });

        if (error) {
          console.error(`Error analyzing ${diseaseName}:`, error);
          toast({
            title: "เกิดข้อผิดพลาด",
            description: `ไม่สามารถวิเคราะห์ ${diseaseName} ได้`,
            variant: "destructive",
          });
          continue;
        }

        if (data?.success && data?.analysis) {
          newAnalyses[diseaseName] = data.analysis;
        }
      }

      setAnalyses(newAnalyses);
      setSavedDiseases(new Set()); // Reset saved status

      if (Object.keys(newAnalyses).length > 0) {
        toast({
          title: "วิเคราะห์สำเร็จ",
          description: `วิเคราะห์โรค ${Object.keys(newAnalyses).length} ชนิดเรียบร้อยแล้ว`,
        });
      }
    } catch (error) {
      console.error("AI analysis error:", error);
      toast({
        title: "เกิดข้อผิดพลาด",
        description: "ไม่สามารถเชื่อมต่อกับ AI ได้",
        variant: "destructive",
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSaveToHistory = async (diseaseName: string, analysis: AnalysisResult) => {
    if (!user) {
      toast({
        title: "กรุณาเข้าสู่ระบบ",
        description: "ต้องเข้าสู่ระบบก่อนบันทึกผลการวิเคราะห์",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);

    try {
      const confidence = percentages[diseaseName] / 100;
      
      // Create notes from AI analysis
      const notes = JSON.stringify({
        description: analysis.description,
        cause: analysis.cause,
        treatments: analysis.treatments,
        prevention: analysis.prevention,
      });

      const { error } = await supabase.from("detection_history").insert({
        user_id: user.id,
        disease_name: diseaseName,
        confidence: confidence,
        severity: analysis.severity,
        notes: notes,
        image_url: imageUrl || null,
      });

      if (error) {
        console.error("Error saving to history:", error);
        toast({
          title: "บันทึกล้มเหลว",
          description: error.message,
          variant: "destructive",
        });
        return;
      }

      setSavedDiseases((prev) => new Set([...prev, diseaseName]));
      toast({
        title: "บันทึกสำเร็จ",
        description: `บันทึกผลการวิเคราะห์ ${diseaseName} แล้ว`,
      });
    } catch (error) {
      console.error("Save error:", error);
      toast({
        title: "เกิดข้อผิดพลาด",
        description: "ไม่สามารถบันทึกได้",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAll = async () => {
    if (!user) {
      toast({
        title: "กรุณาเข้าสู่ระบบ",
        description: "ต้องเข้าสู่ระบบก่อนบันทึกผลการวิเคราะห์",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);

    try {
      const records = Object.entries(analyses)
        .filter(([name]) => !savedDiseases.has(name))
        .map(([diseaseName, analysis]) => ({
          user_id: user.id,
          disease_name: diseaseName,
          confidence: percentages[diseaseName] / 100,
          severity: analysis.severity,
          notes: JSON.stringify({
            description: analysis.description,
            cause: analysis.cause,
            treatments: analysis.treatments,
            prevention: analysis.prevention,
          }),
          image_url: imageUrl || null,
        }));

      if (records.length === 0) {
        toast({
          title: "ไม่มีข้อมูลใหม่",
          description: "บันทึกผลทั้งหมดไว้แล้ว",
        });
        return;
      }

      const { error } = await supabase.from("detection_history").insert(records);

      if (error) {
        console.error("Error saving all:", error);
        toast({
          title: "บันทึกล้มเหลว",
          description: error.message,
          variant: "destructive",
        });
        return;
      }

      setSavedDiseases(new Set(Object.keys(analyses)));
      toast({
        title: "บันทึกสำเร็จ",
        description: `บันทึกผลการวิเคราะห์ ${records.length} รายการแล้ว`,
      });
    } catch (error) {
      console.error("Save all error:", error);
      toast({
        title: "เกิดข้อผิดพลาด",
        description: "ไม่สามารถบันทึกได้",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (detectedDiseases.length === 0) {
    return null;
  }

  const hasUnsavedAnalyses = Object.keys(analyses).some((name) => !savedDiseases.has(name));

  return (
    <div className="space-y-4 animate-slide-up">
      <div className="flex justify-center gap-3">
        <Button
          onClick={handleAnalyze}
          disabled={isAnalyzing}
          className="bg-gradient-to-r from-primary to-secondary hover:opacity-90 text-white gap-2"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              กำลังวิเคราะห์...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              วิเคราะห์ด้วย AI
            </>
          )}
        </Button>

        {Object.keys(analyses).length > 0 && hasUnsavedAnalyses && (
          <Button
            onClick={handleSaveAll}
            disabled={isSaving}
            variant="outline"
            className="gap-2 border-success text-success hover:bg-success hover:text-success-foreground"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                กำลังบันทึก...
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                บันทึกทั้งหมด
              </>
            )}
          </Button>
        )}
      </div>

      {Object.entries(analyses).map(([diseaseName, analysis]) => (
        <Card key={diseaseName} className="glass-card border-primary/20">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-warning" />
                {diseaseName}
              </CardTitle>
              <div className="flex items-center gap-2">
                <Badge
                  variant="outline"
                  className={severityColors[analysis.severity] || "bg-muted"}
                >
                  {analysis.severity}
                </Badge>
                {savedDiseases.has(diseaseName) ? (
                  <Badge variant="outline" className="bg-success/20 text-success border-success/30 gap-1">
                    <Check className="w-3 h-3" />
                    บันทึกแล้ว
                  </Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleSaveToHistory(diseaseName, analysis)}
                    disabled={isSaving}
                    className="h-7 px-2 text-muted-foreground hover:text-success"
                  >
                    <Save className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Description */}
            <div>
              <p className="text-muted-foreground">{analysis.description}</p>
            </div>

            {/* Cause */}
            <div className="flex items-start gap-2">
              <Ban className="w-4 h-4 text-destructive mt-1 shrink-0" />
              <div>
                <p className="font-medium text-sm text-foreground">สาเหตุ</p>
                <p className="text-sm text-muted-foreground">{analysis.cause}</p>
              </div>
            </div>

            {/* Treatments */}
            {analysis.treatments && analysis.treatments.length > 0 && (
              <div className="flex items-start gap-2">
                <Pill className="w-4 h-4 text-primary mt-1 shrink-0" />
                <div>
                  <p className="font-medium text-sm text-foreground">วิธีรักษา</p>
                  <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1">
                    {analysis.treatments.map((treatment, idx) => (
                      <li key={idx}>{treatment}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Prevention */}
            {analysis.prevention && analysis.prevention.length > 0 && (
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-success mt-1 shrink-0" />
                <div>
                  <p className="font-medium text-sm text-foreground">วิธีป้องกัน</p>
                  <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1">
                    {analysis.prevention.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
};

export default AIAnalysis;
