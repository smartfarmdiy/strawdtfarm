import { useState, useEffect, useCallback, useRef } from "react";
import { Wifi, WifiOff, Loader2, Bell, BellOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const BACKEND_URL = "https://strawbydetet.onrender.com";
const CHECK_INTERVAL = 30000; // 30 seconds

type Status = "online" | "offline" | "checking";

export function BackendStatus() {
  const { toast } = useToast();
  const [status, setStatus] = useState<Status>("checking");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>("default");
  const previousStatusRef = useRef<Status>("checking");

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

      // Auto close after 5 seconds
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
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout

      const response = await fetch(BACKEND_URL, {
        method: "HEAD",
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      const newStatus = response.ok ? "online" : "offline";
      setStatus(newStatus);

      // If transitioning from offline to online, show notification
      if (prevStatus === "offline" && newStatus === "online") {
        showOnlineNotification();
        toast({
          title: "เซิร์ฟเวอร์ออนไลน์แล้ว! 🎉",
          description: "พร้อมใช้งานแล้ว คุณสามารถอัปโหลดรูปได้เลย",
        });
      }

      previousStatusRef.current = newStatus;
    } catch {
      setStatus("offline");
      previousStatusRef.current = "offline";
    }
    setLastChecked(new Date());
  }, [showOnlineNotification, toast]);

  useEffect(() => {
    checkBackendStatus();
    const interval = setInterval(checkBackendStatus, CHECK_INTERVAL);
    return () => clearInterval(interval);
  }, [checkBackendStatus]);

  // Request notification permission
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
        
        // Show test notification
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

      {/* Notification toggle button */}
      <button
        onClick={toggleNotifications}
        className={cn(
          "inline-flex items-center justify-center w-8 h-8 rounded-full border text-xs font-medium transition-all hover:opacity-80",
          notificationsEnabled
            ? "text-primary bg-primary/10 border-primary/20"
            : "text-muted-foreground bg-muted/50 border-muted hover:text-foreground"
        )}
        title={
          notificationsEnabled
            ? "ปิดการแจ้งเตือน"
            : notificationPermission === "denied"
            ? "การแจ้งเตือนถูกบล็อก"
            : "เปิดการแจ้งเตือนเมื่อเซิร์ฟเวอร์ออนไลน์"
        }
      >
        {notificationsEnabled ? (
          <Bell className="h-4 w-4" />
        ) : (
          <BellOff className="h-4 w-4" />
        )}
      </button>
    </div>
  );
}
