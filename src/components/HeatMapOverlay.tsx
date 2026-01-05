import React, { useRef, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Flame, Eye, EyeOff } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';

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

interface HeatMapOverlayProps {
  imageUrl: string;
  detections?: Detection[];
  segments?: Segment[];
  percentages?: Record<string, number>;
}

// Severity colors for heat map gradient
const SEVERITY_GRADIENT = {
  low: { r: 34, g: 197, b: 94, a: 0.4 },      // Green
  medium: { r: 234, g: 179, b: 8, a: 0.5 },   // Yellow
  high: { r: 239, g: 68, b: 68, a: 0.7 },     // Red
  critical: { r: 139, g: 0, b: 0, a: 0.85 }   // Dark Red
};

const HeatMapOverlay: React.FC<HeatMapOverlayProps> = ({
  imageUrl,
  detections = [],
  segments = [],
  percentages = {}
}) => {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [showHeatMap, setShowHeatMap] = useState(true);
  const [intensity, setIntensity] = useState([70]);
  const [blurRadius, setBlurRadius] = useState([25]);

  const getSeverityFromConfidence = (confidence: number): keyof typeof SEVERITY_GRADIENT => {
    if (confidence >= 90) return 'critical';
    if (confidence >= 70) return 'high';
    if (confidence >= 50) return 'medium';
    return 'low';
  };

  const drawHeatMap = () => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image || !showHeatMap) {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = image.clientWidth;
    canvas.height = image.clientHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const intensityValue = intensity[0] / 100;
    const blur = blurRadius[0];

    // Draw heat points from detections
    detections.forEach(det => {
      const centerX = ((det.bbox.x + det.bbox.width / 2) / 100) * canvas.width;
      const centerY = ((det.bbox.y + det.bbox.height / 2) / 100) * canvas.height;
      const radiusX = (det.bbox.width / 100) * canvas.width / 1.5;
      const radiusY = (det.bbox.height / 100) * canvas.height / 1.5;
      const radius = Math.max(radiusX, radiusY);

      const severity = getSeverityFromConfidence(det.confidence);
      const color = SEVERITY_GRADIENT[severity];

      // Create radial gradient for heat effect
      const gradient = ctx.createRadialGradient(
        centerX, centerY, 0,
        centerX, centerY, radius * (1 + blur / 50)
      );

      gradient.addColorStop(0, `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a * intensityValue})`);
      gradient.addColorStop(0.4, `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a * intensityValue * 0.6})`);
      gradient.addColorStop(0.7, `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a * intensityValue * 0.3})`);
      gradient.addColorStop(1, `rgba(${color.r}, ${color.g}, ${color.b}, 0)`);

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius * (1 + blur / 50), 0, Math.PI * 2);
      ctx.fill();
    });

    // Draw heat areas from segments
    segments.forEach(seg => {
      if (!seg.polygon || seg.polygon.length === 0) return;

      const severity = getSeverityFromConfidence(seg.confidence || seg.area_percentage * 3);
      const color = SEVERITY_GRADIENT[severity];

      // Calculate center of polygon
      let centerX = 0, centerY = 0;
      seg.polygon.forEach(p => {
        centerX += (p.x / 100) * canvas.width;
        centerY += (p.y / 100) * canvas.height;
      });
      centerX /= seg.polygon.length;
      centerY /= seg.polygon.length;

      // Calculate approximate radius
      let maxDist = 0;
      seg.polygon.forEach(p => {
        const px = (p.x / 100) * canvas.width;
        const py = (p.y / 100) * canvas.height;
        const dist = Math.sqrt((px - centerX) ** 2 + (py - centerY) ** 2);
        maxDist = Math.max(maxDist, dist);
      });

      const gradient = ctx.createRadialGradient(
        centerX, centerY, 0,
        centerX, centerY, maxDist * (1 + blur / 50)
      );

      gradient.addColorStop(0, `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a * intensityValue})`);
      gradient.addColorStop(0.5, `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a * intensityValue * 0.5})`);
      gradient.addColorStop(1, `rgba(${color.r}, ${color.g}, ${color.b}, 0)`);

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(centerX, centerY, maxDist * (1 + blur / 50), 0, Math.PI * 2);
      ctx.fill();
    });

    // If no detections/segments, create heat map from percentages
    if (detections.length === 0 && segments.length === 0 && Object.keys(percentages).length > 0) {
      const diseaseEntries = Object.entries(percentages).filter(([name]) => 
        !['Ripe', 'Unripe'].includes(name)
      );

      diseaseEntries.forEach(([name, percentage], index) => {
        if (percentage <= 0) return;

        // Distribute heat points across the image
        const gridSize = Math.ceil(Math.sqrt(percentage / 5));
        const severity = getSeverityFromConfidence(percentage);
        const color = SEVERITY_GRADIENT[severity];

        for (let i = 0; i < gridSize; i++) {
          for (let j = 0; j < gridSize; j++) {
            const baseX = (canvas.width / (gridSize + 1)) * (i + 1);
            const baseY = (canvas.height / (gridSize + 1)) * (j + 1);
            
            // Add some randomness
            const offsetX = (Math.random() - 0.5) * (canvas.width / gridSize) * 0.8;
            const offsetY = (Math.random() - 0.5) * (canvas.height / gridSize) * 0.8;
            
            const x = baseX + offsetX;
            const y = baseY + offsetY;
            const radius = (canvas.width / gridSize) * 0.4 * (1 + blur / 50);

            const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
            gradient.addColorStop(0, `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a * intensityValue * (percentage / 100)})`);
            gradient.addColorStop(0.5, `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a * intensityValue * 0.3 * (percentage / 100)})`);
            gradient.addColorStop(1, `rgba(${color.r}, ${color.g}, ${color.b}, 0)`);

            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      });
    }
  };

  useEffect(() => {
    drawHeatMap();
  }, [detections, segments, percentages, showHeatMap, intensity, blurRadius]);

  const handleImageLoad = () => {
    drawHeatMap();
  };

  // Calculate overall severity stats
  const severityStats = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0
  };

  detections.forEach(det => {
    const sev = getSeverityFromConfidence(det.confidence);
    severityStats[sev]++;
  });

  segments.forEach(seg => {
    const sev = getSeverityFromConfidence(seg.confidence || seg.area_percentage * 3);
    severityStats[sev]++;
  });

  const totalPoints = detections.length + segments.length;

  return (
    <Card className="w-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Flame className="h-5 w-5 text-orange-500" />
            {t('heatMap') || 'Heat Map'}
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowHeatMap(!showHeatMap)}
          >
            {showHeatMap ? <Eye className="h-4 w-4 mr-1" /> : <EyeOff className="h-4 w-4 mr-1" />}
            {showHeatMap ? (t('hideOverlay') || 'ซ่อน') : (t('showOverlay') || 'แสดง')}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Heat Map Legend */}
        <div className="flex flex-wrap gap-2 items-center justify-center">
          <div className="flex items-center gap-1">
            <div className="w-4 h-4 rounded" style={{ backgroundColor: `rgba(34, 197, 94, 0.7)` }} />
            <span className="text-xs">{t('low') || 'เล็กน้อย'}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-4 h-4 rounded" style={{ backgroundColor: `rgba(234, 179, 8, 0.7)` }} />
            <span className="text-xs">{t('medium') || 'ปานกลาง'}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-4 h-4 rounded" style={{ backgroundColor: `rgba(239, 68, 68, 0.7)` }} />
            <span className="text-xs">{t('high') || 'รุนแรง'}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-4 h-4 rounded" style={{ backgroundColor: `rgba(139, 0, 0, 0.85)` }} />
            <span className="text-xs">{t('critical') || 'วิกฤต'}</span>
          </div>
        </div>

        {/* Image with Heat Map Overlay */}
        <div className="relative rounded-lg overflow-hidden">
          <img
            ref={imageRef}
            src={imageUrl}
            alt="Heat Map Analysis"
            className="w-full h-auto"
            onLoad={handleImageLoad}
          />
          <canvas
            ref={canvasRef}
            className="absolute top-0 left-0 w-full h-full pointer-events-none"
            style={{ mixBlendMode: 'multiply' }}
          />
        </div>

        {/* Controls */}
        {showHeatMap && (
          <div className="space-y-4 p-3 bg-muted/30 rounded-lg">
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>{t('intensity') || 'ความเข้ม'}</span>
                <span>{intensity[0]}%</span>
              </div>
              <Slider
                value={intensity}
                onValueChange={setIntensity}
                min={10}
                max={100}
                step={5}
                className="w-full"
              />
            </div>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>{t('blurRadius') || 'รัศมีการกระจาย'}</span>
                <span>{blurRadius[0]}px</span>
              </div>
              <Slider
                value={blurRadius}
                onValueChange={setBlurRadius}
                min={5}
                max={50}
                step={5}
                className="w-full"
              />
            </div>
          </div>
        )}

        {/* Statistics */}
        {totalPoints > 0 && (
          <div className="grid grid-cols-4 gap-2">
            <div className="text-center p-2 rounded-lg bg-green-500/10">
              <p className="text-lg font-bold text-green-600">{severityStats.low}</p>
              <p className="text-xs text-muted-foreground">{t('low') || 'เล็กน้อย'}</p>
            </div>
            <div className="text-center p-2 rounded-lg bg-yellow-500/10">
              <p className="text-lg font-bold text-yellow-600">{severityStats.medium}</p>
              <p className="text-xs text-muted-foreground">{t('medium') || 'ปานกลาง'}</p>
            </div>
            <div className="text-center p-2 rounded-lg bg-red-500/10">
              <p className="text-lg font-bold text-red-600">{severityStats.high}</p>
              <p className="text-xs text-muted-foreground">{t('high') || 'รุนแรง'}</p>
            </div>
            <div className="text-center p-2 rounded-lg bg-red-900/10">
              <p className="text-lg font-bold text-red-900">{severityStats.critical}</p>
              <p className="text-xs text-muted-foreground">{t('critical') || 'วิกฤต'}</p>
            </div>
          </div>
        )}

        {totalPoints === 0 && Object.keys(percentages).length > 0 && (
          <p className="text-sm text-center text-muted-foreground">
            {t('heatMapFromPercentages') || 'Heat map แสดงจากข้อมูลเปอร์เซ็นต์การตรวจจับ'}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default HeatMapOverlay;
