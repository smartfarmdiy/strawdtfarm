import { useState, useEffect, useCallback, useRef } from "react";
import { Wifi, WifiOff, Loader2, Bell, BellOff, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const BACKEND_URL = "https://strawbydetet.onrender.com";
const CHECK_INTERVAL = 30000; // 30 seconds
const MAX_HISTORY = 20; // Keep last 20 checks

type Status = "online" | "offline" | "checking";

interface StatusRecord {
  status: "online" | "offline";
  timestamp: Date;
}

export function BackendStatus() {
  const { toast } = useToast();
  const [status, setStatus] = useState<Status>("checking");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>("default");
  const [statusHistory, setStatusHistory] = useState<StatusRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const previousStatusRef = useRef<Status>("checking");

  // Load history from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem("backend-status-history");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setStatusHistory(parsed.map((r: any) => ({
          ...r,
          timestamp: new Date(r.timestamp)
        })));
      } catch {
        // ignore
      }
    }
  }, []);

  // Save history to localStorage
  useEffect(() => {
    if (statusHistory.length > 0) {
      localStorage.setItem("backend-status-history", JSON.stringify(statusHistory));
    }
  }, [statusHistory]);

  // Check notification permission on mount
  useEffect(() => {
    if ("Notification" in window) {
      setNotificationPermission(Notification.permission);
      setNotificationsEnabled(Notification.permission === "granted");
    }
  }, []);

  // Show notification when server comes back online
  const showOnlineNotification = useCallback(() => {
    if (!notificationsEnabled || !("Notification" in window)) return;

    try {
      const notification = new Notification("🍓 Strawberry Detection", {
        body: "เซิร์ฟเวอร์กลับมาออนไลน์แล้ว! พร้อมใช้งาน",
        icon: "/favicon.ico",
        tag: "server-online",
        requireInteraction: false,
      });

      notification.onclick = () => {
        window.focus();
        notification.close();
      };

      setTimeout(() => notification.close(), 5000);
    } catch (error) {
      console.error("Failed to show notification:", error);
    }
  }, [notificationsEnabled]);

  const checkBackendStatus = useCallback(async () => {
    const prevStatus = previousStatusRef.current;
    setStatus("checking");
    
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(BACKEND_URL, {
        method: "HEAD",
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const newStatus: "online" | "offline" = response.ok ? "online" : "offline";
      setStatus(newStatus);

      // Add to history
      setStatusHistory(prev => {
        const newHistory: StatusRecord[] = [...prev, { status: newStatus, timestamp: new Date() }];
        return newHistory.slice(-MAX_HISTORY);
      });

      if (prevStatus === "offline" && newStatus === "online") {
        showOnlineNotification();
        toast({
          title: "เซิร์ฟเวอร์ออนไลน์แล้ว! 🎉",
          description: "พร้อมใช้งานแล้ว คุณสามารถอัปโหลดรูปได้เลย",
        });
      }

      previousStatusRef.current = newStatus;
    } catch {
      const offlineStatus: "offline" = "offline";
      setStatus(offlineStatus);
      setStatusHistory(prev => {
        const newHistory: StatusRecord[] = [...prev, { status: offlineStatus, timestamp: new Date() }];
        return newHistory.slice(-MAX_HISTORY);
      });
      previousStatusRef.current = offlineStatus;
    }
    setLastChecked(new Date());
  }, [showOnlineNotification, toast]);

  useEffect(() => {
    checkBackendStatus();
    const interval = setInterval(checkBackendStatus, CHECK_INTERVAL);
    return () => clearInterval(interval);
  }, [checkBackendStatus]);

  const requestNotificationPermission = useCallback(async () => {
    if (!("Notification" in window)) {
      toast({
        title: "ไม่รองรับ",
        description: "เบราว์เซอร์ของคุณไม่รองรับการแจ้งเตือน",
        variant: "destructive",
      });
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      
      if (permission === "granted") {
        setNotificationsEnabled(true);
        toast({
          title: "เปิดการแจ้งเตือนแล้ว 🔔",
          description: "คุณจะได้รับการแจ้งเตือนเมื่อเซิร์ฟเวอร์กลับมาออนไลน์",
        });
        new Notification("🍓 Strawberry Detection", {
          body: "เปิดการแจ้งเตือนสำเร็จ!",
          icon: "/favicon.ico",
        });
      } else if (permission === "denied") {
        toast({
          title: "การแจ้งเตือนถูกบล็อก",
          description: "กรุณาเปิดการแจ้งเตือนในการตั้งค่าเบราว์เซอร์",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Failed to request notification permission:", error);
    }
  }, [toast]);

  const toggleNotifications = useCallback(() => {
    if (notificationPermission === "granted") {
      setNotificationsEnabled((prev) => !prev);
      toast({
        title: notificationsEnabled ? "ปิดการแจ้งเตือนแล้ว" : "เปิดการแจ้งเตือนแล้ว",
        description: notificationsEnabled
          ? "คุณจะไม่ได้รับการแจ้งเตือน"
          : "คุณจะได้รับการแจ้งเตือนเมื่อเซิร์ฟเวอร์ออนไลน์",
      });
    } else {
      requestNotificationPermission();
    }
  }, [notificationPermission, notificationsEnabled, requestNotificationPermission, toast]);

  // Calculate uptime percentage
  const uptimePercentage = statusHistory.length > 0
    ? Math.round((statusHistory.filter(r => r.status === "online").length / statusHistory.length) * 100)
    : 0;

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
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-center gap-2">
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

        {/* Notification toggle */}
        <button
          onClick={toggleNotifications}
          className={cn(
            "inline-flex items-center justify-center w-8 h-8 rounded-full border text-xs font-medium transition-all hover:opacity-80",
            notificationsEnabled
              ? "text-primary bg-primary/10 border-primary/20"
              : "text-muted-foreground bg-muted/50 border-muted hover:text-foreground"
          )}
          title={notificationsEnabled ? "ปิดการแจ้งเตือน" : "เปิดการแจ้งเตือน"}
        >
          {notificationsEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </button>

        {/* History toggle */}
        {statusHistory.length > 0 && (
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-full border text-xs font-medium transition-all hover:opacity-80 text-muted-foreground bg-muted/50 border-muted hover:text-foreground"
            title="แสดง/ซ่อนประวัติ"
          >
            <span>Uptime: {uptimePercentage}%</span>
            {showHistory ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        )}
      </div>

      {/* History panel */}
      {showHistory && statusHistory.length > 0 && (
        <div className="w-full max-w-md p-3 rounded-xl bg-card/50 border border-border/50 backdrop-blur-sm animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground">ประวัติสถานะ (20 รายการล่าสุด)</span>
            <span className={cn(
              "text-xs font-bold",
              uptimePercentage >= 80 ? "text-green-500" : uptimePercentage >= 50 ? "text-yellow-500" : "text-red-500"
            )}>
              {uptimePercentage}% Uptime
            </span>
          </div>

          {/* Visual bar chart */}
          <div className="flex items-end gap-0.5 h-12 mb-2">
            {statusHistory.map((record, index) => (
              <div
                key={index}
                className={cn(
                  "flex-1 rounded-t transition-all",
                  record.status === "online" ? "bg-green-500" : "bg-red-500"
                )}
                style={{ height: record.status === "online" ? "100%" : "30%" }}
                title={`${record.status === "online" ? "ออนไลน์" : "ออฟไลน์"} - ${record.timestamp.toLocaleTimeString("th-TH")}`}
              />
            ))}
            {/* Fill empty slots */}
            {Array.from({ length: MAX_HISTORY - statusHistory.length }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="flex-1 rounded-t bg-muted/30"
                style={{ height: "10%" }}
              />
            ))}
          </div>

          {/* Timeline labels */}
          <div className="flex justify-between text-[10px] text-muted-foreground">
            {statusHistory.length > 0 && (
              <>
                <span>{statusHistory[0].timestamp.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>
                <span>{statusHistory[statusHistory.length - 1].timestamp.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>
              </>
            )}
          </div>

          {/* Legend */}
          <div className="flex items-center justify-center gap-4 mt-2 text-[10px]">
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-green-500" />
              <span className="text-muted-foreground">ออนไลน์</span>
            </div>
            <div className="flex items-center gap-1">
              <div className="w-2 h-2 rounded-full bg-red-500" />
              <span className="text-muted-foreground">ออฟไลน์</span>
            </div>
          </div>

          {/* Clear history button */}
          <button
            onClick={() => {
              setStatusHistory([]);
              localStorage.removeItem("backend-status-history");
            }}
            className="w-full mt-2 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
          >
            ล้างประวัติ
          </button>
        </div>
      )}
    </div>
  );
}
