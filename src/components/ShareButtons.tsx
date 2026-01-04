import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MessageCircle, Facebook, Share2, Image, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface ShareButtonsProps {
  percentages: Record<string, number>;
  imageUrl?: string;
}

const DETECTION_NAMES_TH: Record<string, string> = {
  "Anthracnose Fruit Rot": "โรคแอนแทรคโนส",
  "Gray Mold": "โรคราสีเทา",
  "Powdery Mildew Fruit": "โรคราแป้ง (ผล)",
  "Powdery Mildew Leaf": "โรคราแป้ง (ใบ)",
  "Ripe": "สุก",
  "Unripe": "ยังไม่สุก",
  "Rotten": "เน่าเสีย",
};

const ShareButtons = ({ percentages, imageUrl }: ShareButtonsProps) => {
  const { toast } = useToast();
  const [isSharing, setIsSharing] = useState(false);

  // Get dominant detection
  const getDominantDetection = () => {
    const entries = Object.entries(percentages);
    if (entries.length === 0) return { name: "", confidence: 0 };

    const [name, confidence] = entries.reduce((max, current) =>
      current[1] > max[1] ? current : max
    );

    return {
      name: DETECTION_NAMES_TH[name] || name,
      confidence: confidence.toFixed(1),
    };
  };

  const detection = getDominantDetection();

  const getShareText = () => {
    return `🍓 ผลการตรวจจับสตรอว์เบอร์รี่\n\n📊 ผลลัพธ์: ${detection.name}\n📈 ความแม่นยำ: ${detection.confidence}%\n\n🤖 ตรวจจับด้วย Strawberry Detection AI\n🔗 `;
  };

  const getShareUrl = () => {
    return window.location.origin;
  };

  // Convert image URL to File for Web Share API
  const urlToFile = async (url: string): Promise<File | null> => {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const fileName = `strawberry-detection-${Date.now()}.jpg`;
      return new File([blob], fileName, { type: blob.type || "image/jpeg" });
    } catch (error) {
      console.error("Failed to convert image to file:", error);
      return null;
    }
  };

  // Native share with image using Web Share API
  const handleNativeShareWithImage = async () => {
    if (!navigator.share) {
      toast({
        title: "ไม่รองรับ",
        description: "เบราว์เซอร์ของคุณไม่รองรับการแชร์แบบนี้ กรุณาใช้ปุ่มอื่น",
        variant: "destructive",
      });
      return;
    }

    setIsSharing(true);

    try {
      const shareData: ShareData = {
        title: "ผลการตรวจจับสตรอว์เบอร์รี่",
        text: getShareText() + getShareUrl(),
      };

      // Try to share with image if available and supported
      if (imageUrl && navigator.canShare) {
        const file = await urlToFile(imageUrl);
        if (file) {
          const filesShareData = { ...shareData, files: [file] };
          if (navigator.canShare(filesShareData)) {
            await navigator.share(filesShareData);
            toast({
              title: "แชร์สำเร็จ!",
              description: "แชร์รูปภาพและข้อความเรียบร้อยแล้ว",
            });
            setIsSharing(false);
            return;
          }
        }
      }

      // Fallback to sharing without image
      await navigator.share(shareData);
      toast({
        title: "แชร์สำเร็จ!",
        description: "แชร์ข้อความเรียบร้อยแล้ว",
      });
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        toast({
          title: "เกิดข้อผิดพลาด",
          description: "ไม่สามารถแชร์ได้ กรุณาลองใหม่",
          variant: "destructive",
        });
      }
    } finally {
      setIsSharing(false);
    }
  };

  const handleShareLine = () => {
    const text = encodeURIComponent(getShareText() + getShareUrl());
    const lineUrl = `https://social-plugins.line.me/lineit/share?text=${text}`;
    window.open(lineUrl, "_blank", "width=600,height=500");
    
    toast({
      title: "แชร์ไปยัง LINE",
      description: "เปิดหน้าต่างแชร์ LINE แล้ว",
    });
  };

  const handleShareFacebook = () => {
    const url = encodeURIComponent(getShareUrl());
    const quote = encodeURIComponent(getShareText());
    const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${url}&quote=${quote}`;
    window.open(fbUrl, "_blank", "width=600,height=500");
    
    toast({
      title: "แชร์ไปยัง Facebook",
      description: "เปิดหน้าต่างแชร์ Facebook แล้ว",
    });
  };

  const handleCopyLink = async () => {
    const text = getShareText() + getShareUrl();
    try {
      await navigator.clipboard.writeText(text);
      toast({
        title: "คัดลอกแล้ว!",
        description: "คัดลอกข้อความแชร์ไปยังคลิปบอร์ดแล้ว",
      });
    } catch {
      toast({
        title: "ไม่สามารถคัดลอกได้",
        description: "กรุณาลองใหม่อีกครั้ง",
        variant: "destructive",
      });
    }
  };

  // Download image for manual sharing
  const handleDownloadImage = async () => {
    if (!imageUrl) {
      toast({
        title: "ไม่มีรูปภาพ",
        description: "ไม่พบรูปภาพสำหรับดาวน์โหลด",
        variant: "destructive",
      });
      return;
    }

    setIsSharing(true);

    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `strawberry-detection-${Date.now()}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "ดาวน์โหลดสำเร็จ!",
        description: "บันทึกรูปภาพแล้ว คุณสามารถแชร์ได้จากแกลเลอรี่",
      });
    } catch (error) {
      console.error("Failed to download image:", error);
      toast({
        title: "เกิดข้อผิดพลาด",
        description: "ไม่สามารถดาวน์โหลดรูปภาพได้",
        variant: "destructive",
      });
    } finally {
      setIsSharing(false);
    }
  };

  const hasNativeShare = typeof navigator !== "undefined" && !!navigator.share;

  return (
    <div className="flex flex-col items-center gap-3 animate-fade-in">
      <p className="text-sm text-muted-foreground">แชร์ผลการตรวจจับ</p>
      
      {/* Primary share row */}
      <div className="flex flex-wrap justify-center gap-2">
        {/* Native Share with Image (Mobile-friendly) */}
        {hasNativeShare && (
          <Button
            variant="default"
            size="sm"
            onClick={handleNativeShareWithImage}
            disabled={isSharing}
            className="gap-2"
          >
            {isSharing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Image className="w-4 h-4" />
            )}
            แชร์พร้อมรูป
          </Button>
        )}

        {/* LINE Share Button */}
        <Button
          variant="outline"
          size="sm"
          onClick={handleShareLine}
          className="gap-2 bg-[#00B900]/10 border-[#00B900]/30 text-[#00B900] hover:bg-[#00B900] hover:text-white transition-all"
        >
          <MessageCircle className="w-4 h-4" />
          LINE
        </Button>

        {/* Facebook Share Button */}
        <Button
          variant="outline"
          size="sm"
          onClick={handleShareFacebook}
          className="gap-2 bg-[#1877F2]/10 border-[#1877F2]/30 text-[#1877F2] hover:bg-[#1877F2] hover:text-white transition-all"
        >
          <Facebook className="w-4 h-4" />
          Facebook
        </Button>
      </div>

      {/* Secondary actions row */}
      <div className="flex gap-2">
        {/* Download Image Button */}
        {imageUrl && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDownloadImage}
            disabled={isSharing}
            className="gap-2 text-muted-foreground hover:text-foreground"
          >
            {isSharing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Image className="w-4 h-4" />
            )}
            บันทึกรูป
          </Button>
        )}

        {/* Copy Link Button */}
        <Button
          variant="ghost"
          size="sm"
          onClick={handleCopyLink}
          className="gap-2 text-muted-foreground hover:text-foreground"
        >
          <Share2 className="w-4 h-4" />
          คัดลอก
        </Button>
      </div>
    </div>
  );
};

export default ShareButtons;
