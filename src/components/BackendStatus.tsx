import { useState, useEffect, useCallback } from "react";
import { Wifi, WifiOff, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const BACKEND_URL = "https://strawbydetet.onrender.com";
const CHECK_INTERVAL = 30000; // 30 seconds

type Status = "online" | "offline" | "checking";

export function BackendStatus() {
  const [status, setStatus] = useState<Status>("checking");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  const checkBackendStatus = useCallback(async () => {
    setStatus("checking");
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

      const response = await fetch(BACKEND_URL, {
        method: "HEAD",
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      setStatus(response.ok ? "online" : "offline");
    } catch {
      setStatus("offline");
    }
    setLastChecked(new Date());
  }, []);

  useEffect(() => {
    checkBackendStatus();
    const interval = setInterval(checkBackendStatus, CHECK_INTERVAL);
    return () => clearInterval(interval);
  }, [checkBackendStatus]);

  const statusConfig = {
    online: {
      icon: Wifi,
      text: "ออนไลน์",
      className: "text-green-500 bg-green-500/10 border-green-500/20",
      dotClassName: "bg-green-500",
    },
    offline: {
      icon: WifiOff,
      text: "ออฟไลน์",
      className: "text-red-500 bg-red-500/10 border-red-500/20",
      dotClassName: "bg-red-500",
    },
    checking: {
      icon: Loader2,
      text: "กำลังตรวจสอบ...",
      className: "text-muted-foreground bg-muted/50 border-muted",
      dotClassName: "bg-muted-foreground",
    },
  };

  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <button
      onClick={checkBackendStatus}
      className={cn(
        "inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-all hover:opacity-80",
        config.className
      )}
      title={lastChecked ? `ตรวจสอบล่าสุด: ${lastChecked.toLocaleTimeString("th-TH")}` : "กำลังตรวจสอบ..."}
    >
      <span className="relative flex h-2 w-2">
        {status === "online" && (
          <span className={cn("animate-ping absolute inline-flex h-full w-full rounded-full opacity-75", config.dotClassName)} />
        )}
        <span className={cn("relative inline-flex rounded-full h-2 w-2", config.dotClassName)} />
      </span>
      <Icon className={cn("h-3.5 w-3.5", status === "checking" && "animate-spin")} />
      <span>Backend: {config.text}</span>
    </button>
  );
}
