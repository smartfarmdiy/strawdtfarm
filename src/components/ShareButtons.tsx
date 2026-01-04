import { Button } from "@/components/ui/button";
import { MessageCircle, Facebook, Share2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface ShareButtonsProps {
  percentages: Record<string, number>;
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

const ShareButtons = ({ percentages }: ShareButtonsProps) => {
  const { toast } = useToast();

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

  return (
    <div className="flex flex-col items-center gap-3 animate-fade-in">
      <p className="text-sm text-muted-foreground">แชร์ผลการตรวจจับ</p>
      <div className="flex gap-2">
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

        {/* Copy Link Button */}
        <Button
          variant="outline"
          size="sm"
          onClick={handleCopyLink}
          className="gap-2 hover:bg-primary hover:text-primary-foreground transition-all"
        >
          <Share2 className="w-4 h-4" />
          คัดลอก
        </Button>
      </div>
    </div>
  );
};

export default ShareButtons;
