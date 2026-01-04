import React, { useState, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Loader2, Scan, Grid3X3, Layers, Eye, EyeOff, FileDown } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { generatePDFReport } from '@/utils/pdfExport';

interface Detection {
  label: string;
  confidence: number;
  bbox: { x: number; y: number; width: number; height: number };
  color: string;
}

interface Segment {
  label: string;
  confidence?: number;
  area_percentage: number;
  polygon: { x: number; y: number }[];
  color: string;
}

interface ClassificationResult {
  disease_name: string;
  disease_name_en: string;
  confidence: number;
  severity: string;
  description?: string;
}

interface AnalysisResult {
  classification?: ClassificationResult;
  possible_diseases?: { name: string; probability: number }[];
  detections?: Detection[];
  segments?: Segment[];
  total_affected_area?: number;
  summary?: string;
  recommendations?: string[];
}

interface AIVisionAnalysisProps {
  imageUrl: string;
  percentages?: Record<string, number>;
  onClose?: () => void;
}

const AIVisionAnalysis: React.FC<AIVisionAnalysisProps> = ({ imageUrl, percentages, onClose }) => {
  const [activeTab, setActiveTab] = useState('classification');
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [results, setResults] = useState<Record<string, AnalysisResult>>({});
  const [showOverlay, setShowOverlay] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const { toast } = useToast();

  const analyzeImage = async (analysisType: string) => {
    if (results[analysisType]) return;
    
    setIsLoading(true);
    try {
      // Convert image URL to base64
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(blob);
      });

      const { data, error } = await supabase.functions.invoke('ai-vision-analysis', {
        body: { imageBase64: base64, analysisType }
      });

      if (error) throw error;

      if (data.success && data.result) {
        setResults(prev => ({ ...prev, [analysisType]: data.result }));
      } else if (data.error) {
        throw new Error(data.error);
      }
    } catch (error) {
      console.error('Analysis error:', error);
      toast({
        title: 'เกิดข้อผิดพลาด',
        description: error instanceof Error ? error.message : 'ไม่สามารถวิเคราะห์ภาพได้',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    analyzeImage(activeTab);
  }, [activeTab]);

  useEffect(() => {
    drawOverlay();
  }, [results, activeTab, showOverlay]);

  const drawOverlay = () => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image || !showOverlay) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = image.clientWidth;
    canvas.height = image.clientHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const result = results[activeTab];
    if (!result) return;

    // Draw detections
    if (activeTab === 'detection' && result.detections) {
      result.detections.forEach(det => {
        const x = (det.bbox.x / 100) * canvas.width;
        const y = (det.bbox.y / 100) * canvas.height;
        const w = (det.bbox.width / 100) * canvas.width;
        const h = (det.bbox.height / 100) * canvas.height;

        ctx.strokeStyle = det.color;
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, w, h);

        // Label background
        ctx.fillStyle = det.color;
        const labelText = `${det.label} ${det.confidence}%`;
        ctx.font = 'bold 12px sans-serif';
        const textWidth = ctx.measureText(labelText).width;
        ctx.fillRect(x, y - 20, textWidth + 10, 20);

        // Label text
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(labelText, x + 5, y - 6);
      });
    }

    // Draw segments
    if (activeTab === 'segmentation' && result.segments) {
      result.segments.forEach(seg => {
        if (seg.polygon && seg.polygon.length > 0) {
          ctx.beginPath();
          const firstPoint = seg.polygon[0];
          ctx.moveTo(
            (firstPoint.x / 100) * canvas.width,
            (firstPoint.y / 100) * canvas.height
          );
          seg.polygon.slice(1).forEach(point => {
            ctx.lineTo(
              (point.x / 100) * canvas.width,
              (point.y / 100) * canvas.height
            );
          });
          ctx.closePath();
          ctx.fillStyle = seg.color;
          ctx.fill();
          ctx.strokeStyle = seg.color.slice(0, 7);
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      });
    }
  };

  const handleImageLoad = () => {
    drawOverlay();
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'high': return 'bg-destructive text-destructive-foreground';
      case 'medium': return 'bg-yellow-500 text-white';
      case 'low': return 'bg-green-500 text-white';
      default: return 'bg-muted';
    }
  };

  const handleExportPDF = async () => {
    setIsExporting(true);
    try {
      await generatePDFReport({
        imageUrl,
        results,
        percentages
      });
      toast({
        title: 'ส่งออก PDF สำเร็จ',
        description: 'ไฟล์ถูกดาวน์โหลดแล้ว',
      });
    } catch (error) {
      console.error('Export error:', error);
      toast({
        title: 'เกิดข้อผิดพลาด',
        description: 'ไม่สามารถส่งออก PDF ได้',
        variant: 'destructive',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const currentResult = results[activeTab];

  return (
    <Card className="w-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg flex items-center gap-2">
            <Scan className="h-5 w-5 text-primary" />
            AI Vision Analysis
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPDF}
              disabled={isExporting || Object.keys(results).length === 0}
            >
              {isExporting ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileDown className="h-4 w-4 mr-1" />}
              ส่งออก PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowOverlay(!showOverlay)}
            >
              {showOverlay ? <Eye className="h-4 w-4 mr-1" /> : <EyeOff className="h-4 w-4 mr-1" />}
              {showOverlay ? 'ซ่อน' : 'แสดง'}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="classification" className="gap-1">
              <Grid3X3 className="h-4 w-4" />
              Classification
            </TabsTrigger>
            <TabsTrigger value="detection" className="gap-1">
              <Scan className="h-4 w-4" />
              Detection
            </TabsTrigger>
            <TabsTrigger value="segmentation" className="gap-1">
              <Layers className="h-4 w-4" />
              Segmentation
            </TabsTrigger>
          </TabsList>

          <div className="relative mt-4 rounded-lg overflow-hidden">
            <img
              ref={imageRef}
              src={imageUrl}
              alt="Analysis"
              className="w-full h-auto"
              onLoad={handleImageLoad}
            />
            <canvas
              ref={canvasRef}
              className="absolute top-0 left-0 w-full h-full pointer-events-none"
            />
            {isLoading && (
              <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                <div className="text-center">
                  <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                  <p className="mt-2 text-sm text-muted-foreground">กำลังวิเคราะห์...</p>
                </div>
              </div>
            )}
          </div>

          <TabsContent value="classification" className="mt-4">
            {currentResult?.classification && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-lg">{currentResult.classification.disease_name}</h3>
                    <p className="text-sm text-muted-foreground">{currentResult.classification.disease_name_en}</p>
                  </div>
                  <div className="text-right">
                    <Badge className={getSeverityColor(currentResult.classification.severity)}>
                      {currentResult.classification.severity === 'high' ? 'รุนแรง' : 
                       currentResult.classification.severity === 'medium' ? 'ปานกลาง' : 'เล็กน้อย'}
                    </Badge>
                    <p className="text-sm mt-1">ความมั่นใจ: {currentResult.classification.confidence}%</p>
                  </div>
                </div>
                {currentResult.classification.description && (
                  <p className="text-sm text-muted-foreground">{currentResult.classification.description}</p>
                )}
                {currentResult.possible_diseases && currentResult.possible_diseases.length > 1 && (
                  <div className="mt-3">
                    <p className="text-sm font-medium mb-2">โรคที่เป็นไปได้อื่นๆ:</p>
                    <div className="flex flex-wrap gap-2">
                      {currentResult.possible_diseases.slice(1).map((d, i) => (
                        <Badge key={i} variant="outline">
                          {d.name} ({d.probability}%)
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="detection" className="mt-4">
            {currentResult?.detections && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  พบจุดผิดปกติ {currentResult.detections.length} จุด
                </p>
                <div className="grid gap-2">
                  {currentResult.detections.map((det, i) => (
                    <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-muted/50">
                      <div className="flex items-center gap-2">
                        <div 
                          className="w-4 h-4 rounded" 
                          style={{ backgroundColor: det.color }}
                        />
                        <span className="font-medium">{det.label}</span>
                      </div>
                      <Badge variant="secondary">{det.confidence}%</Badge>
                    </div>
                  ))}
                </div>
                {currentResult.summary && (
                  <p className="text-sm mt-2">{currentResult.summary}</p>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="segmentation" className="mt-4">
            {currentResult?.segments && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    พบ {currentResult.segments.length} พื้นที่ที่ได้รับผลกระทบ
                  </p>
                  {currentResult.total_affected_area !== undefined && (
                    <Badge variant="destructive">
                      พื้นที่รวม: {currentResult.total_affected_area}%
                    </Badge>
                  )}
                </div>
                <div className="grid gap-2">
                  {currentResult.segments.map((seg, i) => (
                    <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-muted/50">
                      <div className="flex items-center gap-2">
                        <div 
                          className="w-4 h-4 rounded" 
                          style={{ backgroundColor: seg.color.slice(0, 7) }}
                        />
                        <span className="font-medium">{seg.label}</span>
                      </div>
                      <Badge variant="secondary">{seg.area_percentage}%</Badge>
                    </div>
                  ))}
                </div>
                {currentResult.summary && (
                  <p className="text-sm mt-2">{currentResult.summary}</p>
                )}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {currentResult?.recommendations && currentResult.recommendations.length > 0 && (
          <div className="mt-4 p-3 rounded-lg bg-primary/10">
            <p className="font-medium mb-2">💡 คำแนะนำ:</p>
            <ul className="list-disc list-inside text-sm space-y-1">
              {currentResult.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default AIVisionAnalysis;
