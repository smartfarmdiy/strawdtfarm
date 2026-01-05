import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Flame, Eye, EyeOff, Play, Pause } from 'lucide-react';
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
  low: { r: 34, g: 197, b: 94, a: 0.4 },
  medium: { r: 234, g: 179, b: 8, a: 0.5 },
  high: { r: 239, g: 68, b: 68, a: 0.7 },
  critical: { r: 139, g: 0, b: 0, a: 0.85 }
};

interface HeatPoint {
  x: number;
  y: number;
  radius: number;
  color: typeof SEVERITY_GRADIENT[keyof typeof SEVERITY_GRADIENT];
  phase: number;
  speed: number;
  baseIntensity: number;
}

const HeatMapOverlay: React.FC<HeatMapOverlayProps> = ({
  imageUrl,
  detections = [],
  segments = [],
  percentages = {}
}) => {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const animationRef = useRef<number | null>(null);
  const heatPointsRef = useRef<HeatPoint[]>([]);
  
  const [showHeatMap, setShowHeatMap] = useState(true);
  const [intensity, setIntensity] = useState([70]);
  const [blurRadius, setBlurRadius] = useState([25]);
  const [isAnimating, setIsAnimating] = useState(true);
  const [animationSpeed, setAnimationSpeed] = useState([50]);

  const getSeverityFromConfidence = (confidence: number): keyof typeof SEVERITY_GRADIENT => {
    if (confidence >= 90) return 'critical';
    if (confidence >= 70) return 'high';
    if (confidence >= 50) return 'medium';
    return 'low';
  };

  // Initialize heat points from data
  const initializeHeatPoints = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;

    canvas.width = image.clientWidth;
    canvas.height = image.clientHeight;

    const points: HeatPoint[] = [];

    // From detections
    detections.forEach(det => {
      const centerX = ((det.bbox.x + det.bbox.width / 2) / 100) * canvas.width;
      const centerY = ((det.bbox.y + det.bbox.height / 2) / 100) * canvas.height;
      const radiusX = (det.bbox.width / 100) * canvas.width / 1.5;
      const radiusY = (det.bbox.height / 100) * canvas.height / 1.5;
      const radius = Math.max(radiusX, radiusY);
      const severity = getSeverityFromConfidence(det.confidence);

      points.push({
        x: centerX,
        y: centerY,
        radius,
        color: SEVERITY_GRADIENT[severity],
        phase: Math.random() * Math.PI * 2,
        speed: 0.02 + Math.random() * 0.03,
        baseIntensity: det.confidence / 100
      });
    });

    // From segments
    segments.forEach(seg => {
      if (!seg.polygon || seg.polygon.length === 0) return;

      let centerX = 0, centerY = 0;
      seg.polygon.forEach(p => {
        centerX += (p.x / 100) * canvas.width;
        centerY += (p.y / 100) * canvas.height;
      });
      centerX /= seg.polygon.length;
      centerY /= seg.polygon.length;

      let maxDist = 0;
      seg.polygon.forEach(p => {
        const px = (p.x / 100) * canvas.width;
        const py = (p.y / 100) * canvas.height;
        const dist = Math.sqrt((px - centerX) ** 2 + (py - centerY) ** 2);
        maxDist = Math.max(maxDist, dist);
      });

      const severity = getSeverityFromConfidence(seg.confidence || seg.area_percentage * 3);

      points.push({
        x: centerX,
        y: centerY,
        radius: maxDist,
        color: SEVERITY_GRADIENT[severity],
        phase: Math.random() * Math.PI * 2,
        speed: 0.015 + Math.random() * 0.025,
        baseIntensity: (seg.confidence || seg.area_percentage * 3) / 100
      });
    });

    // From percentages if no detections/segments
    if (points.length === 0 && Object.keys(percentages).length > 0) {
      const diseaseEntries = Object.entries(percentages).filter(([name]) => 
        !['Ripe', 'Unripe'].includes(name)
      );

      diseaseEntries.forEach(([, percentage]) => {
        if (percentage <= 0) return;

        const gridSize = Math.ceil(Math.sqrt(percentage / 5));
        const severity = getSeverityFromConfidence(percentage);

        for (let i = 0; i < gridSize; i++) {
          for (let j = 0; j < gridSize; j++) {
            const baseX = (canvas.width / (gridSize + 1)) * (i + 1);
            const baseY = (canvas.height / (gridSize + 1)) * (j + 1);
            const offsetX = (Math.random() - 0.5) * (canvas.width / gridSize) * 0.8;
            const offsetY = (Math.random() - 0.5) * (canvas.height / gridSize) * 0.8;

            points.push({
              x: baseX + offsetX,
              y: baseY + offsetY,
              radius: (canvas.width / gridSize) * 0.4,
              color: SEVERITY_GRADIENT[severity],
              phase: Math.random() * Math.PI * 2,
              speed: 0.02 + Math.random() * 0.04,
              baseIntensity: percentage / 100
            });
          }
        }
      });
    }

    heatPointsRef.current = points;
  }, [detections, segments, percentages]);

  const drawHeatMap = useCallback((time: number = 0) => {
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
    const speedMultiplier = animationSpeed[0] / 50;

    heatPointsRef.current.forEach(point => {
      // Animate phase for pulsing effect
      const animatedPhase = isAnimating 
        ? point.phase + time * point.speed * speedMultiplier 
        : point.phase;
      
      // Pulsing intensity (0.7 to 1.3 range)
      const pulseIntensity = 1 + Math.sin(animatedPhase) * 0.3;
      
      // Breathing radius (0.9 to 1.1 range)
      const breathingRadius = 1 + Math.sin(animatedPhase * 0.7) * 0.1;
      
      // Ripple effect - secondary expanding ring
      const ripplePhase = animatedPhase * 1.5;
      const rippleExpand = (Math.sin(ripplePhase) + 1) * 0.5; // 0 to 1
      
      const finalRadius = point.radius * (1 + blur / 50) * breathingRadius;
      const finalIntensity = intensityValue * point.baseIntensity * pulseIntensity;
      const { r, g, b, a } = point.color;

      // Main heat gradient
      const gradient = ctx.createRadialGradient(
        point.x, point.y, 0,
        point.x, point.y, finalRadius
      );

      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${Math.min(1, a * finalIntensity)})`);
      gradient.addColorStop(0.3, `rgba(${r}, ${g}, ${b}, ${a * finalIntensity * 0.7})`);
      gradient.addColorStop(0.6, `rgba(${r}, ${g}, ${b}, ${a * finalIntensity * 0.4})`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(point.x, point.y, finalRadius, 0, Math.PI * 2);
      ctx.fill();

      // Ripple ring effect
      if (isAnimating && rippleExpand > 0.1) {
        const rippleRadius = finalRadius * (0.5 + rippleExpand * 0.8);
        const rippleAlpha = (1 - rippleExpand) * 0.3 * finalIntensity;
        
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${rippleAlpha})`;
        ctx.lineWidth = 2 + (1 - rippleExpand) * 3;
        ctx.beginPath();
        ctx.arc(point.x, point.y, rippleRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    });

    // Inner glow particles effect
    if (isAnimating) {
      heatPointsRef.current.forEach(point => {
        const particleCount = Math.floor(point.baseIntensity * 5);
        const { r, g, b } = point.color;
        
        for (let i = 0; i < particleCount; i++) {
          const particlePhase = time * 0.001 * speedMultiplier + i * (Math.PI * 2 / particleCount) + point.phase;
          const orbitRadius = point.radius * 0.3 * (0.5 + Math.sin(particlePhase * 2) * 0.5);
          const particleX = point.x + Math.cos(particlePhase) * orbitRadius;
          const particleY = point.y + Math.sin(particlePhase) * orbitRadius;
          const particleSize = 2 + Math.sin(particlePhase * 3) * 1;
          const particleAlpha = 0.3 + Math.sin(particlePhase * 2) * 0.2;

          const particleGradient = ctx.createRadialGradient(
            particleX, particleY, 0,
            particleX, particleY, particleSize * 3
          );
          particleGradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${particleAlpha})`);
          particleGradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

          ctx.fillStyle = particleGradient;
          ctx.beginPath();
          ctx.arc(particleX, particleY, particleSize * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }
  }, [showHeatMap, intensity, blurRadius, isAnimating, animationSpeed]);

  // Animation loop
  useEffect(() => {
    if (!isAnimating || !showHeatMap) {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
      drawHeatMap(0);
      return;
    }

    let startTime: number | null = null;
    
    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const elapsed = timestamp - startTime;
      
      drawHeatMap(elapsed);
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isAnimating, showHeatMap, drawHeatMap]);

  // Initialize points when data changes
  useEffect(() => {
    initializeHeatPoints();
  }, [initializeHeatPoints]);

  // Redraw when settings change
  useEffect(() => {
    if (!isAnimating) {
      drawHeatMap(0);
    }
  }, [intensity, blurRadius, drawHeatMap, isAnimating]);

  const handleImageLoad = () => {
    initializeHeatPoints();
    drawHeatMap(0);
  };

  // Calculate severity stats
  const severityStats = { critical: 0, high: 0, medium: 0, low: 0 };

  detections.forEach(det => {
    severityStats[getSeverityFromConfidence(det.confidence)]++;
  });

  segments.forEach(seg => {
    severityStats[getSeverityFromConfidence(seg.confidence || seg.area_percentage * 3)]++;
  });

  const totalPoints = detections.length + segments.length;

  return (
    <Card className="w-full animate-fade-in">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Flame className={`h-5 w-5 text-orange-500 ${isAnimating ? 'animate-pulse' : ''}`} />
            {t('heatMap') || 'Heat Map'}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsAnimating(!isAnimating)}
              className="gap-1"
            >
              {isAnimating ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isAnimating ? (t('pause') || 'หยุด') : (t('play') || 'เล่น')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowHeatMap(!showHeatMap)}
            >
              {showHeatMap ? <Eye className="h-4 w-4 mr-1" /> : <EyeOff className="h-4 w-4 mr-1" />}
              {showHeatMap ? (t('hideOverlay') || 'ซ่อน') : (t('showOverlay') || 'แสดง')}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Heat Map Legend */}
        <div className="flex flex-wrap gap-2 items-center justify-center">
          {[
            { key: 'low', color: 'rgba(34, 197, 94, 0.7)', label: t('low') || 'เล็กน้อย' },
            { key: 'medium', color: 'rgba(234, 179, 8, 0.7)', label: t('medium') || 'ปานกลาง' },
            { key: 'high', color: 'rgba(239, 68, 68, 0.7)', label: t('high') || 'รุนแรง' },
            { key: 'critical', color: 'rgba(139, 0, 0, 0.85)', label: t('critical') || 'วิกฤต' },
          ].map(item => (
            <div key={item.key} className="flex items-center gap-1">
              <div 
                className={`w-4 h-4 rounded ${isAnimating ? 'animate-pulse' : ''}`} 
                style={{ backgroundColor: item.color }} 
              />
              <span className="text-xs">{item.label}</span>
            </div>
          ))}
        </div>

        {/* Image with Heat Map Overlay */}
        <div className="relative rounded-lg overflow-hidden shadow-lg">
          <img
            ref={imageRef}
            src={imageUrl}
            alt="Heat Map Analysis"
            className="w-full h-auto"
            onLoad={handleImageLoad}
          />
          <canvas
            ref={canvasRef}
            className="absolute top-0 left-0 w-full h-full pointer-events-none transition-opacity duration-300"
            style={{ 
              mixBlendMode: 'screen',
              opacity: showHeatMap ? 1 : 0
            }}
          />
        </div>

        {/* Controls */}
        {showHeatMap && (
          <div className="space-y-4 p-3 bg-muted/30 rounded-lg animate-fade-in">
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
            {isAnimating && (
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>{t('animationSpeed') || 'ความเร็วแอนิเมชัน'}</span>
                  <span>{animationSpeed[0]}%</span>
                </div>
                <Slider
                  value={animationSpeed}
                  onValueChange={setAnimationSpeed}
                  min={10}
                  max={100}
                  step={10}
                  className="w-full"
                />
              </div>
            )}
          </div>
        )}

        {/* Statistics */}
        {totalPoints > 0 && (
          <div className="grid grid-cols-4 gap-2">
            {[
              { key: 'low' as const, value: severityStats.low, bgClass: 'bg-green-500/10', textClass: 'text-green-600' },
              { key: 'medium' as const, value: severityStats.medium, bgClass: 'bg-yellow-500/10', textClass: 'text-yellow-600' },
              { key: 'high' as const, value: severityStats.high, bgClass: 'bg-red-500/10', textClass: 'text-red-600' },
              { key: 'critical' as const, value: severityStats.critical, bgClass: 'bg-red-900/10', textClass: 'text-red-900' },
            ].map(stat => (
              <div key={stat.key} className={`text-center p-2 rounded-lg ${stat.bgClass} transition-transform hover:scale-105`}>
                <p className={`text-lg font-bold ${stat.textClass}`}>{stat.value}</p>
                <p className="text-xs text-muted-foreground">{t(stat.key)}</p>
              </div>
            ))}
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
