import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis } from "recharts";
import { History, TrendingUp, CheckCircle, AlertTriangle, ExternalLink } from "lucide-react";
import { useNavigate } from "react-router-dom";

interface DetectionRecord {
  disease_name: string;
  confidence: number;
  severity: string | null;
}

interface HistoryStatsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CHART_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--secondary))",
  "hsl(142, 76%, 36%)",
  "hsl(48, 96%, 53%)",
  "hsl(0, 84%, 60%)",
];

const HistoryStatsModal = ({ open, onOpenChange }: HistoryStatsModalProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<{
    total: number;
    healthy: number;
    diseased: number;
    diseaseDistribution: { name: string; count: number }[];
  }>({
    total: 0,
    healthy: 0,
    diseased: 0,
    diseaseDistribution: [],
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (open && user) {
      fetchStats();
    }
  }, [open, user]);

  const fetchStats = async () => {
    if (!user) return;
    setIsLoading(true);

    try {
      const { data, error } = await supabase
        .from("detection_history")
        .select("disease_name, confidence, severity")
        .eq("user_id", user.id);

      if (error) throw error;

      const records = data as DetectionRecord[];
      const total = records.length;
      const healthy = records.filter(
        (r) =>
          r.disease_name.toLowerCase().includes("healthy") ||
          r.disease_name === "ปกติ" ||
          r.disease_name === "Ripe"
      ).length;
      const diseased = total - healthy;

      // Disease distribution
      const diseaseMap = new Map<string, number>();
      records.forEach((record) => {
        const count = diseaseMap.get(record.disease_name) || 0;
        diseaseMap.set(record.disease_name, count + 1);
      });

      const diseaseDistribution = Array.from(diseaseMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      setStats({
        total,
        healthy,
        diseased,
        diseaseDistribution,
      });
    } catch (error) {
      console.error("Error fetching stats:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const pieData = [
    { name: "สุขภาพดี", value: stats.healthy, color: "hsl(142, 76%, 36%)" },
    { name: "พบโรค", value: stats.diseased, color: "hsl(0, 84%, 60%)" },
  ].filter((d) => d.value > 0);

  const handleViewHistory = () => {
    onOpenChange(false);
    navigate("/history");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl">
            <History className="w-5 h-5 text-primary" />
            สถิติการตรวจจับของคุณ
          </DialogTitle>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-8 h-8 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
          </div>
        ) : stats.total === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <History className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>นี่คือการตรวจจับครั้งแรกของคุณ!</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Quick Stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="text-center p-3 rounded-xl bg-primary/10 animate-fade-in" style={{ animationDelay: "0ms" }}>
                <TrendingUp className="w-5 h-5 mx-auto mb-1 text-primary" />
                <p className="text-2xl font-bold text-primary">{stats.total}</p>
                <p className="text-xs text-muted-foreground">ทั้งหมด</p>
              </div>
              <div className="text-center p-3 rounded-xl bg-green-500/10 animate-fade-in" style={{ animationDelay: "100ms" }}>
                <CheckCircle className="w-5 h-5 mx-auto mb-1 text-green-500" />
                <p className="text-2xl font-bold text-green-500">{stats.healthy}</p>
                <p className="text-xs text-muted-foreground">สุขภาพดี</p>
              </div>
              <div className="text-center p-3 rounded-xl bg-red-500/10 animate-fade-in" style={{ animationDelay: "200ms" }}>
                <AlertTriangle className="w-5 h-5 mx-auto mb-1 text-red-500" />
                <p className="text-2xl font-bold text-red-500">{stats.diseased}</p>
                <p className="text-xs text-muted-foreground">พบโรค</p>
              </div>
            </div>

            {/* Charts */}
            {pieData.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-4">
                {/* Pie Chart - Health vs Disease */}
                <div className="p-4 rounded-xl bg-muted/50 animate-scale-in" style={{ animationDelay: "150ms" }}>
                  <h4 className="text-sm font-medium mb-2 text-center">สัดส่วนสุขภาพ</h4>
                  <ChartContainer
                    config={{
                      value: { label: "จำนวน" },
                    }}
                    className="h-[140px]"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          cx="50%"
                          cy="50%"
                          innerRadius={35}
                          outerRadius={55}
                          paddingAngle={2}
                          dataKey="value"
                          animationBegin={200}
                          animationDuration={800}
                          animationEasing="ease-out"
                        >
                          {pieData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <ChartTooltip content={<ChartTooltipContent />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </ChartContainer>
                  <div className="flex justify-center gap-4 text-xs mt-2">
                    {pieData.map((d, i) => (
                      <div key={i} className="flex items-center gap-1 animate-fade-in" style={{ animationDelay: `${400 + i * 100}ms` }}>
                        <div
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: d.color }}
                        />
                        <span>{d.name}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bar Chart - Top Diseases */}
                {stats.diseaseDistribution.length > 0 && (
                  <div className="p-4 rounded-xl bg-muted/50 animate-scale-in" style={{ animationDelay: "250ms" }}>
                    <h4 className="text-sm font-medium mb-2 text-center">ที่ตรวจพบบ่อย</h4>
                    <ChartContainer
                      config={{
                        count: { label: "จำนวน", color: "hsl(var(--primary))" },
                      }}
                      className="h-[140px]"
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={stats.diseaseDistribution.slice(0, 3)}
                          layout="vertical"
                          margin={{ left: 0, right: 10 }}
                        >
                          <XAxis type="number" hide />
                          <YAxis
                            dataKey="name"
                            type="category"
                            width={70}
                            tick={{ fontSize: 10 }}
                            tickLine={false}
                            axisLine={false}
                          />
                          <ChartTooltip content={<ChartTooltipContent />} />
                          <Bar 
                            dataKey="count" 
                            radius={[0, 4, 4, 0]}
                            animationBegin={300}
                            animationDuration={600}
                            animationEasing="ease-out"
                          >
                            {stats.diseaseDistribution.slice(0, 3).map((_, index) => (
                              <Cell
                                key={`cell-${index}`}
                                fill={CHART_COLORS[index % CHART_COLORS.length]}
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </ChartContainer>
                  </div>
                )}
              </div>
            )}

            {/* View History Button */}
            <Button
              onClick={handleViewHistory}
              className="w-full gap-2"
              variant="outline"
            >
              <ExternalLink className="w-4 h-4" />
              ดูประวัติทั้งหมด
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default HistoryStatsModal;
