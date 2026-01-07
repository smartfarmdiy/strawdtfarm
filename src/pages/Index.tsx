import { useState, useCallback, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Leaf, AlertCircle, CheckCircle2, History, Volume2, VolumeX } from "lucide-react";
import StrawberryIcon from "@/components/ui/StrawberryIcon";
import UploadZone from "@/components/UploadZone";
import ResultDisplay from "@/components/ResultDisplay";
import DetectionStats from "@/components/DetectionStats";
import AIAnalysis from "@/components/AIAnalysis";
import HistoryStatsModal from "@/components/HistoryStatsModal";
import ShareButtons from "@/components/ShareButtons";
import PreAnalysisResult from "@/components/PreAnalysisResult";
import StrawberryChat from "@/components/StrawberryChat";
import AIVisionAnalysis from "@/components/AIVisionAnalysis";
import HeatMapOverlay from "@/components/HeatMapOverlay";
import HeatMapComparison, { HeatMapData } from "@/components/HeatMapComparison";
import UserMenu from "@/components/UserMenu";
import LanguageToggle from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useSoundEffects } from "@/hooks/useSoundEffects";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";
import confetti from "canvas-confetti";

const API_BASE_URL = "https://strawbydetet.onrender.com";

// Helper function to determine severity based on disease type
const getSeverityFromDisease = (diseaseName: string): string => {
  const lowSeverity = ["Ripe", "Unripe"];
  const highSeverity = ["Rotten", "Anthracnose Fruit Rot", "Gray Mold"];
  if (lowSeverity.includes(diseaseName)) return "low";
  if (highSeverity.includes(diseaseName)) return "high";
  return "medium";
};

const CLASS_NAMES = [
  "Anthracnose Fruit Rot",
  "Gray Mold",
  "Powdery Mildew Fruit",
  "Powdery Mildew Leaf",
  "Ripe",
  "Unripe",
  "Rotten",
];

const initialPercentages = CLASS_NAMES.reduce(
  (acc, name) => ({ ...acc, [name]: 0 }),
  {} as Record<string, number>
);

// Allowed file types and size limits
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/jpg", "image/webp"];
const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_VIDEO_SIZE = 100 * 1024 * 1024; // 100MB

// Request timeout and rate limiting
const REQUEST_TIMEOUT_MS = 30000; // 30 seconds
const UPLOAD_DEBOUNCE_MS = 1000; // 1 second debounce between uploads

// Fetch with timeout wrapper
const fetchWithTimeout = async (
  url: string,
  options: RequestInit,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<Response> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("การเชื่อมต่อหมดเวลา กรุณาลองใหม่อีกครั้ง");
    }
    throw error;
  }
};

const readResponsePayload = async (response: Response) => {
  const text = await response.text();
  const contentType = response.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    try {
      return { json: JSON.parse(text), text } as { json: any; text: string };
    } catch {
      return { json: null, text } as { json: any; text: string };
    }
  }

  return { json: null, text } as { json: any; text: string };
};

const Index = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const { playSuccess, playError } = useSoundEffects();
  const [isProcessing, setIsProcessing] = useState(false);
  const [status, setStatus] = useState("พร้อมใช้งาน");
  const [imageSrc, setImageSrc] = useState<string>("");
  const [videoSrc, setVideoSrc] = useState<string>("");
  const [percentages, setPercentages] = useState(initialPercentages);
  const [hasResults, setHasResults] = useState(false);
  const [lastRequestUrl, setLastRequestUrl] = useState<string>("");
  const [lastErrorDetail, setLastErrorDetail] = useState<string>("");
  const [isServerWaking, setIsServerWaking] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [preAnalysis, setPreAnalysis] = useState<any>(null);
  const [isPreAnalyzing, setIsPreAnalyzing] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [heatMapHistory, setHeatMapHistory] = useState<HeatMapData[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    const saved = localStorage.getItem("soundEnabled");
    return saved !== null ? JSON.parse(saved) : true;
  });

  // Save sound preference to localStorage
  useEffect(() => {
    localStorage.setItem("soundEnabled", JSON.stringify(soundEnabled));
  }, [soundEnabled]);

  // Wrapper functions for conditional sound playback
  const playSoundSuccess = useCallback(() => {
    if (soundEnabled) playSuccess();
  }, [soundEnabled, playSuccess]);

  const playSoundError = useCallback(() => {
    if (soundEnabled) playError();
  }, [soundEnabled, playError]);
  const retryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const MAX_RETRIES = 3;
  const RETRY_DELAY_SECONDS = 15;

  useEffect(() => {
    // eslint-disable-next-line no-console
    console.log("[debug] API_BASE_URL =", API_BASE_URL);
  }, []);
  
  // Rate limiting refs
  const lastUploadTime = useRef<number>(0);
  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Get authorization headers
  const getAuthHeaders = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  // Check rate limit
  const checkRateLimit = useCallback((): boolean => {
    const now = Date.now();
    if (now - lastUploadTime.current < UPLOAD_DEBOUNCE_MS) {
      toast({
        title: "กรุณารอสักครู่",
        description: "โปรดรอก่อนอัปโหลดไฟล์ใหม่",
        variant: "destructive",
      });
      return false;
    }
    lastUploadTime.current = now;
    return true;
  }, [toast]);

  // Handle auth errors specifically
  const handleAuthError = useCallback((response: Response) => {
    if (response.status === 401 || response.status === 403) {
      toast({
        title: "การยืนยันตัวตนล้มเหลว",
        description: "กรุณาเข้าสู่ระบบใหม่อีกครั้ง",
        variant: "destructive",
      });
      return true;
    }
    return false;
  }, [toast]);

  // Trigger confetti for healthy strawberries
  const triggerHealthyConfetti = useCallback(() => {
    const count = 200;
    const defaults = {
      origin: { y: 0.7 },
      zIndex: 9999,
    };

    function fire(particleRatio: number, opts: confetti.Options) {
      confetti({
        ...defaults,
        ...opts,
        particleCount: Math.floor(count * particleRatio),
      });
    }

    // Red and green colors for strawberry theme
    fire(0.25, { spread: 26, startVelocity: 55, colors: ['#22c55e', '#ef4444', '#ffffff'] });
    fire(0.2, { spread: 60, colors: ['#22c55e', '#ef4444'] });
    fire(0.35, { spread: 100, decay: 0.91, scalar: 0.8, colors: ['#22c55e', '#ef4444', '#fbbf24'] });
    fire(0.1, { spread: 120, startVelocity: 25, decay: 0.92, scalar: 1.2, colors: ['#22c55e'] });
    fire(0.1, { spread: 120, startVelocity: 45, colors: ['#ef4444', '#22c55e'] });
  }, []);

  // Check if detection is healthy
  const isHealthyDetection = useCallback((percentages: Record<string, number>): boolean => {
    const entries = Object.entries(percentages);
    if (entries.length === 0) return false;

    const [dominantClass] = entries.reduce((max, current) =>
      current[1] > max[1] ? current : max
    );

    // "Ripe" is considered healthy
    return dominantClass === "Ripe";
  }, []);

  // Save detection history to database
  const saveDetectionHistory = useCallback(
    async (percentages: Record<string, number>, imageUrl: string) => {
      if (!user) return; // Only save if user is logged in

      // Find the dominant class (highest percentage)
      const entries = Object.entries(percentages);
      if (entries.length === 0) return;

      const [diseaseName, confidence] = entries.reduce((max, current) =>
        current[1] > max[1] ? current : max
      );

      // Only save if there's a meaningful detection (confidence > 0)
      if (confidence <= 0) return;

      // Trigger confetti if healthy
      if (isHealthyDetection(percentages)) {
        triggerHealthyConfetti();
      }

      try {
        const { error } = await supabase.from("detection_history").insert({
          user_id: user.id,
          disease_name: diseaseName,
          confidence: confidence,
          image_url: imageUrl || null,
          severity: getSeverityFromDisease(diseaseName),
        });

        if (error) {
          console.error("Failed to save detection history:", error);
        } else {
          console.log("Detection history saved successfully");
          // Show stats modal instead of simple toast
          setShowStatsModal(true);
        }
      } catch (err) {
        console.error("Error saving detection history:", err);
      }
    },
    [user, isHealthyDetection, triggerHealthyConfetti]
  );

  // Validate file type and size
  const validateFile = useCallback(
    (file: File, allowedTypes: string[], maxSize: number): string | null => {
      if (!allowedTypes.includes(file.type)) {
        return `ประเภทไฟล์ไม่รองรับ กรุณาใช้ไฟล์ ${allowedTypes.map(t => t.split('/')[1]).join(', ')}`;
      }
      if (file.size > maxSize) {
        const maxSizeMB = Math.round(maxSize / (1024 * 1024));
        return `ไฟล์มีขนาดใหญ่เกินไป (สูงสุด ${maxSizeMB}MB)`;
      }
      // Sanitize filename check - reject suspicious patterns
      if (/[<>:"/\\|?*\x00-\x1f]/.test(file.name) || file.name.includes('..')) {
        return "ชื่อไฟล์ไม่ถูกต้อง";
      }
      return null;
    },
    []
  );

  // Pre-analyze image with AI
  const preAnalyzeImage = useCallback(
    async (file: File) => {
      setIsPreAnalyzing(true);
      setPreAnalysis(null);
      setPendingImageFile(file);

      try {
        // Convert file to base64
        const reader = new FileReader();
        const base64Promise = new Promise<string>((resolve, reject) => {
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const imageBase64 = await base64Promise;

        const { data, error } = await supabase.functions.invoke("pre-analyze-image", {
          body: { imageBase64 },
        });

        if (error) {
          console.error("Pre-analysis error:", error);
          // If pre-analysis fails, proceed without it
          toast({
            title: "ไม่สามารถวิเคราะห์เบื้องต้นได้",
            description: "กำลังดำเนินการตรวจจับโดยตรง...",
          });
          await processImageUpload(file);
          return;
        }

        if (data?.analysis) {
          setPreAnalysis(data.analysis);
        } else {
          await processImageUpload(file);
        }
      } catch (err) {
        console.error("Pre-analysis error:", err);
        await processImageUpload(file);
      } finally {
        setIsPreAnalyzing(false);
      }
    },
    [toast]
  );

  // Handle proceeding after pre-analysis
  const handleProceedAfterPreAnalysis = useCallback(() => {
    if (pendingImageFile) {
      setPreAnalysis(null);
      processImageUpload(pendingImageFile);
    }
  }, [pendingImageFile]);

  // Cancel pre-analysis
  const handleCancelPreAnalysis = useCallback(() => {
    setPreAnalysis(null);
    setPendingImageFile(null);
    setIsPreAnalyzing(false);
  }, []);

  // Process image upload (actual detection)
  const processImageUpload = useCallback(
    async (file: File) => {
      setIsProcessing(true);
      setStatus("กำลังอัปโหลดภาพ...");
      setImageSrc("");
      setVideoSrc("");

      const formData = new FormData();
      formData.append("image", file);

      let uploadUrl = "";
      try {
        setLastErrorDetail("");

        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          throw new Error("กรุณาเข้าสู่ระบบก่อนอัปโหลด");
        }

        // Proactively refresh session to avoid 401 from backend functions when token is stale
        try {
          await supabase.auth.refreshSession();
        } catch {
          // ignore - we'll handle auth failure from the response below
        }

        setLastRequestUrl(`functions.invoke(proxy-upload-image) -> ${API_BASE_URL}/upload_image`);
        console.log("[upload_image] invoke", "proxy-upload-image");

        const { data, error } = await supabase.functions.invoke("proxy-upload-image", {
          body: formData,
        });

        if (error) {
          const anyErr = error as any;
          const ctx = anyErr?.context;

          const upstreamStatus = ctx?.status ?? ctx?.upstream_status;
          const upstreamError = ctx?.body?.error || ctx?.body?.message;

          if (upstreamStatus === 401) {
            await supabase.auth.signOut();
            navigate("/auth");
            throw new Error("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง");
          }

          if (upstreamStatus === 502 || upstreamStatus === 503) {
            setIsServerWaking(true);
            setPendingFile(file);
            setRetryCount(prev => prev + 1);
            setStatus(upstreamStatus === 503 
              ? "เซิร์ฟเวอร์ถูกระงับชั่วคราว กำลังพยายามเชื่อมต่อใหม่..." 
              : "เซิร์ฟเวอร์กำลังเริ่มต้น กรุณารอสักครู่...");
            setIsProcessing(false);
            return;
          }

          const message =
            upstreamError ||
            (upstreamStatus ? `Edge Function error (HTTP ${upstreamStatus})` : null) ||
            anyErr?.message ||
            "เรียกใช้งานบริการไม่สำเร็จ";

          throw new Error(message);
        }

        const json = data as any;

        if (json && !json.error) {
          setStatus("ประมวลผลภาพสำเร็จ");
          const fullImageUrl = `${API_BASE_URL}${json.image_url}`;
          setImageSrc(fullImageUrl);
          setPercentages(json.percentages);
          setHasResults(true);

          // Add to heat map history for comparison
          const newHeatMapData: HeatMapData = {
            id: `hm-${Date.now()}`,
            imageUrl: fullImageUrl,
            percentages: json.percentages,
            timestamp: new Date(),
            label: `ภาพที่ ${heatMapHistory.length + 1}`
          };
          setHeatMapHistory(prev => [...prev.slice(-9), newHeatMapData]);

          await saveDetectionHistory(json.percentages, fullImageUrl);

          playSoundSuccess();

          toast({
            title: "สำเร็จ!",
            description: "ตรวจจับสภาพสตรอว์เบอร์รี่เรียบร้อยแล้ว",
          });
        } else {
          const errorMessage =
            (json && (json.error || json.message)) ||
            "เซิร์ฟเวอร์ตอบกลับผิดพลาด";
          throw new Error(errorMessage);
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : "ไม่สามารถอัปโหลดภาพได้";
        console.error("[upload_image] failed", { uploadUrl, error });
        setStatus("เกิดข้อผิดพลาด");
        setLastErrorDetail(msg);

        playSoundError();

        toast({
          title: "ข้อผิดพลาด",
          description: msg + (uploadUrl ? ` (URL: ${uploadUrl})` : ""),
          variant: "destructive",
        });
      } finally {
        setIsProcessing(false);
        setPendingImageFile(null);
      }
    },
    [toast, navigate, playSoundSuccess, playSoundError, saveDetectionHistory]
  );

  const handleImageUpload = useCallback(
    async (file: File) => {
      // Rate limit check
      if (!checkRateLimit()) return;

      // Validate file before upload
      const validationError = validateFile(file, ALLOWED_IMAGE_TYPES, MAX_IMAGE_SIZE);
      if (validationError) {
        toast({
          title: "ไฟล์ไม่ถูกต้อง",
          description: validationError,
          variant: "destructive",
        });
        return;
      }

      // Start pre-analysis
      await preAnalyzeImage(file);
    },
    [toast, validateFile, checkRateLimit, preAnalyzeImage]
  );


  // Clear retry timers
  const clearRetryTimers = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  }, []);

  // Retry handler for server wake-up
  const handleRetry = useCallback(() => {
    if (pendingFile) {
      clearRetryTimers();
      setIsServerWaking(false);
      setCountdown(0);
      handleImageUpload(pendingFile);
    }
  }, [pendingFile, handleImageUpload, clearRetryTimers]);

  // Cancel retry handler
  const handleCancelRetry = useCallback(() => {
    clearRetryTimers();
    setIsServerWaking(false);
    setPendingFile(null);
    setRetryCount(0);
    setCountdown(0);
    setStatus("พร้อมใช้งาน");
  }, [clearRetryTimers]);

  // Auto-retry effect
  useEffect(() => {
    if (isServerWaking && pendingFile && retryCount <= MAX_RETRIES) {
      // Start countdown
      setCountdown(RETRY_DELAY_SECONDS);
      
      countdownIntervalRef.current = setInterval(() => {
        setCountdown(prev => {
          if (prev <= 1) {
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      // Schedule auto-retry
      retryTimerRef.current = setTimeout(() => {
        if (retryCount < MAX_RETRIES) {
          setIsServerWaking(false);
          handleImageUpload(pendingFile);
        }
      }, RETRY_DELAY_SECONDS * 1000);

      return () => clearRetryTimers();
    }
  }, [isServerWaking, pendingFile, retryCount, handleImageUpload, clearRetryTimers]);

  // Reset retry count on successful upload
  useEffect(() => {
    if (hasResults) {
      setRetryCount(0);
    }
  }, [hasResults]);

  const handleVideoUpload = useCallback(
    async (file: File) => {
      // Rate limit check
      if (!checkRateLimit()) return;

      // Validate file before upload
      const validationError = validateFile(file, ALLOWED_VIDEO_TYPES, MAX_VIDEO_SIZE);
      if (validationError) {
        toast({
          title: "ไฟล์ไม่ถูกต้อง",
          description: validationError,
          variant: "destructive",
        });
        return;
      }

      setIsProcessing(true);
      setStatus("กำลังอัปโหลดวิดีโอ...");
      setImageSrc("");
      setVideoSrc("");

      const formData = new FormData();
      formData.append("video", file);

      try {
        const authHeaders = await getAuthHeaders();
        const response = await fetchWithTimeout(`${API_BASE_URL}/upload_video`, {
          method: "POST",
          headers: authHeaders,
          body: formData,
        }, 60000); // 60 second timeout for video uploads

        // Handle auth errors
        if (handleAuthError(response)) {
          setIsProcessing(false);
          setStatus("เกิดข้อผิดพลาด");
          return;
        }

        const contentType = response.headers.get("content-type") || "";
        const data = contentType.includes("application/json") ? await response.json() : null;
        const rawText = !data ? await response.text() : "";

        if (response.ok && (!data || !data.error)) {
          setStatus("กำลังประมวลผลวิดีโอ...");
          setVideoSrc(`${API_BASE_URL}/video_feed?${Date.now()}`);
          setHasResults(true);

          // Clear any existing poll interval
          if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
          }

          // Start polling for detection counts
          pollIntervalRef.current = setInterval(async () => {
            try {
              const pollAuthHeaders = await getAuthHeaders();
              const countsRes = await fetchWithTimeout(
                `${API_BASE_URL}/detection_counts`,
                {
                  headers: pollAuthHeaders,
                },
                5000
              );

              if (handleAuthError(countsRes)) {
                if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
                setIsProcessing(false);
                return;
              }

              const counts = await countsRes.json();
              setPercentages(counts);

              const finalRes = await fetchWithTimeout(
                `${API_BASE_URL}/final_counts`,
                {
                  headers: pollAuthHeaders,
                },
                5000
              );

              const finalData = await finalRes.json();

              if (finalData.complete) {
                setPercentages(finalData.percentages);
                setStatus("ประมวลผลวิดีโอสำเร็จ");
                setIsProcessing(false);
                if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
                
                // Auto-save detection history for video
                await saveDetectionHistory(finalData.percentages, "");
                
                toast({
                  title: "สำเร็จ!",
                  description: "ประมวลผลวิดีโอเรียบร้อยแล้ว",
                });
              }
            } catch (e) {
              // Silently handle polling errors
            }
          }, 500);
        } else {
          const errorMessage =
            (data && (data.error || data.message)) ||
            rawText ||
            `เซิร์ฟเวอร์ตอบกลับผิดพลาด (${response.status})`;
          throw new Error(errorMessage);
        }
      } catch (error) {
        setStatus("เกิดข้อผิดพลาด");
        setIsProcessing(false);
        toast({
          title: "ข้อผิดพลาด",
          description: error instanceof Error ? error.message : "ไม่สามารถอัปโหลดวิดีโอได้",
          variant: "destructive",
        });
      }
    },
    [toast, validateFile, getAuthHeaders, checkRateLimit, handleAuthError]
  );

  const handleCameraStart = useCallback(() => {
    toast({
      title: "ฟีเจอร์กล้อง",
      description: "กรุณาใช้งานผ่าน Flask backend โดยตรง",
    });
  }, [toast]);

  const handleClear = useCallback(async () => {
    // Clear any polling interval
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    try {
      const authHeaders = await getAuthHeaders();
      await fetchWithTimeout(`${API_BASE_URL}/stop_stream`, { 
        method: "POST",
        headers: authHeaders,
      }, 5000);
    } catch (e) {
      // Silently handle stop stream errors
    }

    setImageSrc("");
    setVideoSrc("");
    setPercentages(initialPercentages);
    setStatus("พร้อมใช้งาน");
    setIsProcessing(false);
    setHasResults(false);
  }, [getAuthHeaders]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-accent/20 to-background">
      {/* Background Pattern */}
      <div className="fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute top-20 left-10 w-72 h-72 bg-primary/10 rounded-full blur-3xl animate-float" />
        <div className="absolute bottom-20 right-10 w-96 h-96 bg-secondary/10 rounded-full blur-3xl animate-float" style={{ animationDelay: "3s" }} />
      </div>

      <div className="container mx-auto px-4 py-8 max-w-6xl">
        {/* Header */}
        <header className="text-center mb-12 animate-slide-up relative">
          {/* User Menu - positioned top right */}
          <div className="absolute right-0 top-0">
            <UserMenu />
          </div>
          
          <div className="inline-flex items-center gap-3 mb-4">
            <StrawberryIcon className="w-14 h-14 animate-float" />
            <Leaf className="w-8 h-8 text-primary animate-float" style={{ animationDelay: "1s" }} />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold mb-3">
            <span className="gradient-text">{t('appTitle').split(' ')[0]}</span>{" "}
            <span className="text-foreground">{t('appTitle').split(' ')[1]}</span>
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
            {t('appSubtitle')}
            <br />
            <span className="text-sm">{t('companyName')}</span>
          </p>
        </header>

        {/* Status Bar */}
        <div className="flex flex-col items-center justify-center gap-2 mb-8">
          {/* Sound Toggle and Theme Toggle */}
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="h-9 w-9 rounded-full"
              title={soundEnabled ? "ปิดเสียงแจ้งเตือน" : "เปิดเสียงแจ้งเตือน"}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-primary" />
              ) : (
                <VolumeX className="h-4 w-4 text-muted-foreground" />
              )}
            </Button>
            <LanguageToggle />
            <ThemeToggle />
          </div>
          
          <div
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-all ${
              isProcessing
                ? "bg-warning/20 text-warning"
                : hasResults
                ? "bg-success/20 text-success"
                : status === "เกิดข้อผิดพลาด"
                ? "bg-destructive/15 text-destructive"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {isProcessing ? (
              <AlertCircle className="w-4 h-4 animate-pulse-soft" />
            ) : hasResults ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : null}
            {status}
          </div>

          {status === "เกิดข้อผิดพลาด" && lastErrorDetail ? (
            <p className="max-w-3xl text-center text-xs text-muted-foreground">
              รายละเอียด: <span className="font-mono break-all">{lastErrorDetail}</span>
            </p>
          ) : null}

          {isServerWaking && (
            <div className="flex flex-col items-center gap-3 mt-2 p-4 bg-warning/10 rounded-xl border border-warning/20">
              <div className="flex items-center gap-2 text-warning">
                <div className="w-4 h-4 rounded-full border-2 border-warning/30 border-t-warning animate-spin" />
                <span className="text-sm font-medium">เซิร์ฟเวอร์กำลังเริ่มต้น กรุณารอสักครู่...</span>
              </div>
              
              {retryCount <= MAX_RETRIES ? (
                <>
                  <div className="flex items-center gap-2">
                    <div className="relative w-12 h-12">
                      <svg className="w-12 h-12 transform -rotate-90">
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          stroke="currentColor"
                          strokeWidth="4"
                          fill="none"
                          className="text-warning/20"
                        />
                        <circle
                          cx="24"
                          cy="24"
                          r="20"
                          stroke="currentColor"
                          strokeWidth="4"
                          fill="none"
                          strokeDasharray={125.6}
                          strokeDashoffset={125.6 * (1 - countdown / RETRY_DELAY_SECONDS)}
                          className="text-warning transition-all duration-1000"
                        />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-warning">
                        {countdown}
                      </span>
                    </div>
                    <div className="text-left">
                      <p className="text-xs text-muted-foreground">
                        ลองใหม่อัตโนมัติครั้งที่ {retryCount}/{MAX_RETRIES}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        ใน {countdown} วินาที...
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={handleRetry}
                      variant="outline"
                      size="sm"
                      className="border-warning text-warning hover:bg-warning hover:text-warning-foreground"
                    >
                      ลองใหม่เดี๋ยวนี้
                    </Button>
                    <Button
                      onClick={handleCancelRetry}
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-foreground"
                    >
                      ยกเลิก
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-destructive text-center max-w-md">
                    ลองใหม่ครบ {MAX_RETRIES} ครั้งแล้ว เซิร์ฟเวอร์อาจไม่พร้อมใช้งานชั่วคราว
                  </p>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => {
                        setRetryCount(0);
                        handleRetry();
                      }}
                      variant="outline"
                      size="sm"
                      className="border-warning text-warning hover:bg-warning hover:text-warning-foreground"
                    >
                      ลองใหม่อีกครั้ง
                    </Button>
                    <Button
                      onClick={handleCancelRetry}
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground hover:text-foreground"
                    >
                      ยกเลิก
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Main Content */}
        <div className="space-y-8">
          <UploadZone
            onImageUpload={handleImageUpload}
            onVideoUpload={handleVideoUpload}
            onCameraStart={handleCameraStart}
            isProcessing={isProcessing || isPreAnalyzing}
          />

          {/* Pre-Analysis Result */}
          {(isPreAnalyzing || preAnalysis) && (
            <PreAnalysisResult
              analysis={preAnalysis}
              isLoading={isPreAnalyzing}
              onProceed={handleProceedAfterPreAnalysis}
              onCancel={handleCancelPreAnalysis}
            />
          )}

          <ResultDisplay
            imageSrc={imageSrc}
            videoSrc={videoSrc}
            isProcessing={isProcessing}
            status={status}
            onClear={handleClear}
          />

          {hasResults && (
            <>
              <DetectionStats percentages={percentages} showChart={true} />
              {imageSrc && <HeatMapOverlay imageUrl={imageSrc} percentages={percentages} />}
              {imageSrc && heatMapHistory.length > 1 && (
                <HeatMapComparison 
                  initialData={heatMapHistory[heatMapHistory.length - 1]}
                  savedHeatMaps={heatMapHistory}
                />
              )}
              {imageSrc && <AIVisionAnalysis imageUrl={imageSrc} percentages={percentages} />}
              <AIAnalysis percentages={percentages} imageUrl={imageSrc} />
              <ShareButtons percentages={percentages} imageUrl={imageSrc} />
              <div className="flex justify-center">
                <Button
                  variant="outline"
                  onClick={handleClear}
                  className="border-secondary text-secondary hover:bg-secondary hover:text-secondary-foreground"
                >
                  ล้างผลลัพธ์
                </Button>
              </div>
          </>
          )}
        </div>

        {/* History Stats Modal */}
        <HistoryStatsModal open={showStatsModal} onOpenChange={setShowStatsModal} />

        {/* Footer */}
        <footer className="mt-16 text-center text-muted-foreground text-sm">
          <p>{t('copyright')}</p>
          <p className="mt-1">{t('poweredBy')}</p>
        </footer>
      </div>
      
      <StrawberryChat />
    </div>
  );
};

export default Index;