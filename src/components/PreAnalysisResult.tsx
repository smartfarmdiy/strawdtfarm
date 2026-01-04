import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { 
  CheckCircle, 
  XCircle, 
  AlertTriangle, 
  Sparkles, 
  ChevronDown, 
  ChevronUp,
  ImageIcon,
  Eye
} from "lucide-react";

interface PreAnalysis {
  hasStrawberry: boolean;
  imageQuality: "good" | "fair" | "poor";
  qualityIssues: string[];
  initialObservation: string;
  possibleConditions: string[];
  recommendation: string;
  confidence: number;
}

interface PreAnalysisResultProps {
  analysis: PreAnalysis | null;
  isLoading: boolean;
  onProceed: () => void;
  onCancel: () => void;
}

const PreAnalysisResult = ({ 
  analysis, 
  isLoading, 
  onProceed, 
  onCancel 
}: PreAnalysisResultProps) => {
  const [isExpanded, setIsExpanded] = useState(true);

  if (isLoading) {
    return (
      <Card className="glass-card animate-fade-in">
        <CardContent className="p-6">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Sparkles className="w-8 h-8 text-primary animate-pulse" />
              <div className="absolute inset-0 w-8 h-8 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
            </div>
            <div>
              <p className="font-medium">AI กำลังวิเคราะห์ภาพ...</p>
              <p className="text-sm text-muted-foreground">ตรวจสอบคุณภาพและเนื้อหาภาพ</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!analysis) return null;

  const qualityConfig = {
    good: { color: "bg-green-500", label: "ดี", icon: CheckCircle },
    fair: { color: "bg-yellow-500", label: "พอใช้", icon: AlertTriangle },
    poor: { color: "bg-red-500", label: "ไม่ดี", icon: XCircle },
  };

  const quality = qualityConfig[analysis.imageQuality];
  const QualityIcon = quality.icon;

  return (
    <Card className="glass-card animate-scale-in overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Eye className="w-5 h-5 text-primary" />
            ผลการวิเคราะห์เบื้องต้น
          </CardTitle>
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={() => setIsExpanded(!isExpanded)}
            className="h-8 w-8 p-0"
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
        </div>
      </CardHeader>
      
      <CardContent className="pt-0">
        {/* Quick Status */}
        <div className="flex flex-wrap gap-2 mb-4">
          <Badge 
            variant={analysis.hasStrawberry ? "default" : "destructive"}
            className="gap-1"
          >
            {analysis.hasStrawberry ? (
              <CheckCircle className="w-3 h-3" />
            ) : (
              <XCircle className="w-3 h-3" />
            )}
            {analysis.hasStrawberry ? "พบสตรอว์เบอร์รี่" : "ไม่พบสตรอว์เบอร์รี่"}
          </Badge>
          
          <Badge variant="outline" className={`gap-1 ${quality.color} text-white border-0`}>
            <QualityIcon className="w-3 h-3" />
            คุณภาพภาพ: {quality.label}
          </Badge>
          
          <Badge variant="secondary" className="gap-1">
            <Sparkles className="w-3 h-3" />
            ความมั่นใจ: {(analysis.confidence * 100).toFixed(0)}%
          </Badge>
        </div>

        {isExpanded && (
          <div className="space-y-4 animate-fade-in">
            {/* Initial Observation */}
            <div className="p-3 rounded-lg bg-muted/50">
              <p className="text-sm font-medium mb-1 flex items-center gap-1">
                <ImageIcon className="w-4 h-4" />
                สังเกตเบื้องต้น
              </p>
              <p className="text-sm text-muted-foreground">{analysis.initialObservation}</p>
            </div>

            {/* Possible Conditions */}
            {analysis.possibleConditions.length > 0 && (
              <div>
                <p className="text-sm font-medium mb-2">สภาพที่อาจพบ:</p>
                <div className="flex flex-wrap gap-1">
                  {analysis.possibleConditions.map((condition, i) => (
                    <Badge key={i} variant="outline" className="text-xs">
                      {condition}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Quality Issues */}
            {analysis.qualityIssues.length > 0 && (
              <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
                <p className="text-sm font-medium mb-1 text-yellow-600 dark:text-yellow-400">
                  ⚠️ ปัญหาที่พบ:
                </p>
                <ul className="text-sm text-muted-foreground list-disc list-inside">
                  {analysis.qualityIssues.map((issue, i) => (
                    <li key={i}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Recommendation */}
            <div className="p-3 rounded-lg bg-primary/10">
              <p className="text-sm font-medium mb-1 text-primary">💡 คำแนะนำ:</p>
              <p className="text-sm">{analysis.recommendation}</p>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-2 mt-4 pt-4 border-t">
          {analysis.hasStrawberry ? (
            <>
              <Button onClick={onProceed} className="flex-1 gap-2">
                <CheckCircle className="w-4 h-4" />
                ดำเนินการตรวจจับ
              </Button>
              <Button onClick={onCancel} variant="outline">
                ยกเลิก
              </Button>
            </>
          ) : (
            <>
              <Button onClick={onProceed} variant="outline" className="flex-1 gap-2">
                <AlertTriangle className="w-4 h-4" />
                ตรวจจับต่อไป
              </Button>
              <Button onClick={onCancel} variant="destructive">
                เลือกภาพใหม่
              </Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default PreAnalysisResult;
