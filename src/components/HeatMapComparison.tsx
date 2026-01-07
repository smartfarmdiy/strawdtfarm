import React, { useState, useCallback, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { 
  Flame, 
  Plus, 
  X, 
  Columns, 
  Grid3X3, 
  Play, 
  Pause, 
  Maximize2,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';
import { Dialog, DialogContent } from '@/components/ui/dialog';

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

export interface HeatMapData {
  id: string;
  imageUrl: string;
  detections?: Detection[];
  segments?: Segment[];
  percentages?: Record<string, number>;
  timestamp?: Date;
  label?: string;
}

interface HeatMapComparisonProps {
  initialData?: HeatMapData;
  savedHeatMaps?: HeatMapData[];
  onAddHeatMap?: () => void;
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

const getSeverityFromConfidence = (confidence: number): keyof typeof SEVERITY_GRADIENT => {
  if (confidence >= 90) return 'critical';
  if (confidence >= 70) return 'high';
  if (confidence >= 50) return 'medium';
  return 'low';
};

// Individual Heat Map Panel Component
const HeatMapPanel: React.FC<{
  data: HeatMapData;
  isAnimating: boolean;
  animationSpeed: number;
  intensity: number;
  blurRadius: number;
  onRemove?: () => void;
  isFullscreen?: boolean;
}> = ({ data, isAnimating, animationSpeed, intensity, blurRadius, onRemove, isFullscreen }) => {
  const { t } = useLanguage();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const imageRef = React.useRef<HTMLImageElement>(null);
  const animationRef = React.useRef<number | null>(null);
  const heatPointsRef = React.useRef<HeatPoint[]>([]);

  const initializeHeatPoints = useCallback(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;

    canvas.width = image.clientWidth;
    canvas.height = image.clientHeight;

    const points: HeatPoint[] = [];
    const { detections = [], segments = [], percentages = {} } = data;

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
  }, [data]);

  const drawHeatMap = useCallback((time: number = 0) => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = image.clientWidth;
    canvas.height = image.clientHeight;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const intensityValue = intensity / 100;
    const speedMultiplier = animationSpeed / 50;

    heatPointsRef.current.forEach(point => {
      const animatedPhase = isAnimating 
        ? point.phase + time * point.speed * speedMultiplier 
        : point.phase;
      
      const pulseIntensity = 1 + Math.sin(animatedPhase) * 0.3;
      const breathingRadius = 1 + Math.sin(animatedPhase * 0.7) * 0.1;
      const ripplePhase = animatedPhase * 1.5;
      const rippleExpand = (Math.sin(ripplePhase) + 1) * 0.5;
      
      const finalRadius = point.radius * (1 + blurRadius / 50) * breathingRadius;
      const finalIntensity = intensityValue * point.baseIntensity * pulseIntensity;
      const { r, g, b, a } = point.color;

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

    // Inner glow particles
    if (isAnimating) {
      heatPointsRef.current.forEach(point => {
        const particleCount = Math.floor(point.baseIntensity * 3);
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
  }, [intensity, blurRadius, isAnimating, animationSpeed]);

  // Animation loop
  useEffect(() => {
    if (!isAnimating) {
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
  }, [isAnimating, drawHeatMap]);

  useEffect(() => {
    initializeHeatPoints();
  }, [initializeHeatPoints]);

  useEffect(() => {
    if (!isAnimating) {
      drawHeatMap(0);
    }
  }, [intensity, blurRadius, drawHeatMap, isAnimating]);

  const handleImageLoad = () => {
    initializeHeatPoints();
    drawHeatMap(0);
  };

  // Calculate stats
  const severityStats = { critical: 0, high: 0, medium: 0, low: 0 };
  const { detections = [], segments = [] } = data;

  detections.forEach(det => {
    severityStats[getSeverityFromConfidence(det.confidence)]++;
  });

  segments.forEach(seg => {
    severityStats[getSeverityFromConfidence(seg.confidence || seg.area_percentage * 3)]++;
  });

  return (
    <div className={`relative border rounded-lg overflow-hidden bg-card ${isFullscreen ? 'h-full' : ''}`}>
      {/* Header */}
      <div className="absolute top-0 left-0 right-0 z-10 bg-gradient-to-b from-black/50 to-transparent p-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {data.label && (
              <Badge variant="secondary" className="text-xs">
                {data.label}
              </Badge>
            )}
            {data.timestamp && (
              <span className="text-xs text-white/70">
                {data.timestamp.toLocaleDateString()}
              </span>
            )}
          </div>
          {onRemove && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-white hover:bg-white/20"
              onClick={onRemove}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {/* Image with Heat Map */}
      <div className="relative">
        <img
          ref={imageRef}
          src={data.imageUrl}
          alt="Heat Map"
          className="w-full h-auto"
          onLoad={handleImageLoad}
        />
        <canvas
          ref={canvasRef}
          className="absolute top-0 left-0 w-full h-full pointer-events-none"
          style={{ mixBlendMode: 'screen' }}
        />
      </div>

      {/* Stats Footer */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-2">
        <div className="flex justify-center gap-2">
          {[
            { key: 'low', value: severityStats.low, color: 'rgba(34, 197, 94, 0.9)' },
            { key: 'medium', value: severityStats.medium, color: 'rgba(234, 179, 8, 0.9)' },
            { key: 'high', value: severityStats.high, color: 'rgba(239, 68, 68, 0.9)' },
            { key: 'critical', value: severityStats.critical, color: 'rgba(139, 0, 0, 0.9)' },
          ].map(stat => (
            <div key={stat.key} className="flex items-center gap-1">
              <div 
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: stat.color }}
              />
              <span className="text-xs text-white font-medium">{stat.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const HeatMapComparison: React.FC<HeatMapComparisonProps> = ({
  initialData,
  savedHeatMaps = [],
  onAddHeatMap
}) => {
  const { t } = useLanguage();
  const [comparisonData, setComparisonData] = useState<HeatMapData[]>([]);
  const [layout, setLayout] = useState<'side' | 'grid'>('side');
  const [isAnimating, setIsAnimating] = useState(true);
  const [animationSpeed, setAnimationSpeed] = useState([50]);
  const [intensity, setIntensity] = useState([70]);
  const [blurRadius, setBlurRadius] = useState([25]);
  const [fullscreenIndex, setFullscreenIndex] = useState<number | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);

  // Add initial data if provided
  useEffect(() => {
    if (initialData && comparisonData.length === 0) {
      setComparisonData([initialData]);
    }
  }, [initialData]);

  const addToComparison = useCallback((data: HeatMapData) => {
    setComparisonData(prev => {
      if (prev.find(d => d.id === data.id)) return prev;
      if (prev.length >= 4) {
        return [...prev.slice(1), data];
      }
      return [...prev, data];
    });
  }, []);

  const removeFromComparison = useCallback((id: string) => {
    setComparisonData(prev => prev.filter(d => d.id !== id));
  }, []);

  const clearComparison = useCallback(() => {
    setComparisonData([]);
  }, []);

  const handlePrevSlide = () => {
    setSlideIndex(prev => Math.max(0, prev - 1));
  };

  const handleNextSlide = () => {
    setSlideIndex(prev => Math.min(comparisonData.length - 1, prev + 1));
  };

  if (comparisonData.length === 0 && !initialData) {
    return null;
  }

  return (
    <Card className="w-full animate-fade-in">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <Flame className={`h-5 w-5 text-orange-500 ${isAnimating ? 'animate-pulse' : ''}`} />
            {t('comparisonMode') || 'โหมดเปรียบเทียบ Heat Map'}
            {comparisonData.length > 0 && (
              <Badge variant="secondary">{comparisonData.length}/4</Badge>
            )}
          </CardTitle>
          <div className="flex items-center gap-2">
            {/* Layout Toggle */}
            <div className="flex gap-1 bg-muted rounded-lg p-1">
              <Button
                variant={layout === 'side' ? 'secondary' : 'ghost'}
                size="icon"
                className="h-7 w-7"
                onClick={() => setLayout('side')}
              >
                <Columns className="h-4 w-4" />
              </Button>
              <Button
                variant={layout === 'grid' ? 'secondary' : 'ghost'}
                size="icon"
                className="h-7 w-7"
                onClick={() => setLayout('grid')}
              >
                <Grid3X3 className="h-4 w-4" />
              </Button>
            </div>
            
            {/* Animation Toggle */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsAnimating(!isAnimating)}
              className="gap-1"
            >
              {isAnimating ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isAnimating ? (t('pause') || 'หยุด') : (t('play') || 'เล่น')}
            </Button>

            {comparisonData.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearComparison}
                className="text-destructive hover:text-destructive"
              >
                {t('clearAll') || 'ล้างทั้งหมด'}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Available Heat Maps to Add */}
        {savedHeatMaps.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {t('selectToCompare') || 'เลือกภาพเพื่อเปรียบเทียบ:'}
            </p>
            <div className="flex gap-2 flex-wrap">
              {savedHeatMaps.map(heatMap => (
                <Button
                  key={heatMap.id}
                  variant={comparisonData.find(d => d.id === heatMap.id) ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => addToComparison(heatMap)}
                  disabled={comparisonData.length >= 4 && !comparisonData.find(d => d.id === heatMap.id)}
                  className="gap-1"
                >
                  <Plus className="h-3 w-3" />
                  {heatMap.label || `ภาพ ${heatMap.id.slice(0, 4)}`}
                </Button>
              ))}
            </div>
          </div>
        )}

        {/* Legend */}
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

        {/* Comparison Grid */}
        {comparisonData.length > 0 && (
          <>
            {/* Mobile Slide View */}
            <div className="md:hidden relative">
              <div className="overflow-hidden">
                <div 
                  className="flex transition-transform duration-300"
                  style={{ transform: `translateX(-${slideIndex * 100}%)` }}
                >
                  {comparisonData.map((data) => (
                    <div key={data.id} className="w-full flex-shrink-0 px-1">
                      <HeatMapPanel
                        data={data}
                        isAnimating={isAnimating}
                        animationSpeed={animationSpeed[0]}
                        intensity={intensity[0]}
                        blurRadius={blurRadius[0]}
                        onRemove={() => removeFromComparison(data.id)}
                      />
                    </div>
                  ))}
                </div>
              </div>
              
              {/* Slide Navigation */}
              {comparisonData.length > 1 && (
                <div className="flex items-center justify-center gap-2 mt-3">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={handlePrevSlide}
                    disabled={slideIndex === 0}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="flex gap-1">
                    {comparisonData.map((_, i) => (
                      <div
                        key={i}
                        className={`w-2 h-2 rounded-full transition-colors ${
                          i === slideIndex ? 'bg-primary' : 'bg-muted'
                        }`}
                      />
                    ))}
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={handleNextSlide}
                    disabled={slideIndex === comparisonData.length - 1}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>

            {/* Desktop Grid View */}
            <div className={`hidden md:grid gap-3 ${
              layout === 'side' 
                ? 'grid-cols-2' 
                : comparisonData.length <= 2 
                  ? 'grid-cols-2' 
                  : 'grid-cols-2 lg:grid-cols-2'
            }`}>
              {comparisonData.map((data, index) => (
                <div key={data.id} className="relative group">
                  <HeatMapPanel
                    data={data}
                    isAnimating={isAnimating}
                    animationSpeed={animationSpeed[0]}
                    intensity={intensity[0]}
                    blurRadius={blurRadius[0]}
                    onRemove={() => removeFromComparison(data.id)}
                  />
                  <Button
                    variant="secondary"
                    size="icon"
                    className="absolute bottom-10 right-2 h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => setFullscreenIndex(index)}
                  >
                    <Maximize2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Controls */}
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

        {/* Fullscreen Dialog */}
        <Dialog open={fullscreenIndex !== null} onOpenChange={() => setFullscreenIndex(null)}>
          <DialogContent className="max-w-4xl p-0">
            {fullscreenIndex !== null && comparisonData[fullscreenIndex] && (
              <div className="p-4">
                <HeatMapPanel
                  data={comparisonData[fullscreenIndex]}
                  isAnimating={isAnimating}
                  animationSpeed={animationSpeed[0]}
                  intensity={intensity[0]}
                  blurRadius={blurRadius[0]}
                  isFullscreen
                />
              </div>
            )}
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
};

export default HeatMapComparison;
