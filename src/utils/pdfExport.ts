import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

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

interface ClassificationResult {
  disease_name: string;
  disease_name_en: string;
  confidence: number;
  severity: string;
  description?: string;
}

interface AnalysisResult {
  classification?: ClassificationResult;
  possible_diseases?: { name: string; probability: number }[];
  detections?: Detection[];
  segments?: Segment[];
  total_affected_area?: number;
  summary?: string;
  recommendations?: string[];
}

interface ReportData {
  imageUrl: string;
  results: Record<string, AnalysisResult>;
  percentages?: Record<string, number>;
}

export const generatePDFReport = async (data: ReportData): Promise<void> => {
  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 15;
  let yPos = margin;

  // Thai font support - use basic font
  pdf.setFont('helvetica');

  // Header
  pdf.setFillColor(220, 38, 38);
  pdf.rect(0, 0, pageWidth, 35, 'F');
  
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(22);
  pdf.text('Strawberry Disease Analysis Report', pageWidth / 2, 15, { align: 'center' });
  
  pdf.setFontSize(10);
  pdf.text(`Generated: ${new Date().toLocaleString('th-TH')}`, pageWidth / 2, 25, { align: 'center' });
  pdf.text('Smart AI Solution Co., Ltd.', pageWidth / 2, 31, { align: 'center' });

  yPos = 45;

  // Add image
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = data.imageUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0);
      const imgData = canvas.toDataURL('image/jpeg', 0.8);
      
      const maxWidth = pageWidth - margin * 2;
      const maxHeight = 80;
      const ratio = Math.min(maxWidth / img.width, maxHeight / img.height);
      const imgWidth = img.width * ratio;
      const imgHeight = img.height * ratio;
      
      pdf.addImage(imgData, 'JPEG', (pageWidth - imgWidth) / 2, yPos, imgWidth, imgHeight);
      yPos += imgHeight + 10;
    }
  } catch (error) {
    console.error('Error adding image to PDF:', error);
    yPos += 10;
  }

  // Classification Section
  const classResult = data.results['classification'];
  if (classResult?.classification) {
    pdf.setTextColor(220, 38, 38);
    pdf.setFontSize(14);
    pdf.text('Classification Results', margin, yPos);
    yPos += 8;

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(11);
    
    const cls = classResult.classification;
    pdf.text(`Disease: ${cls.disease_name_en}`, margin, yPos);
    yPos += 6;
    pdf.text(`Confidence: ${cls.confidence}%`, margin, yPos);
    yPos += 6;
    pdf.text(`Severity: ${cls.severity}`, margin, yPos);
    yPos += 6;
    
    if (cls.description) {
      const descLines = pdf.splitTextToSize(`Description: ${cls.description}`, pageWidth - margin * 2);
      pdf.text(descLines, margin, yPos);
      yPos += descLines.length * 5;
    }
    yPos += 5;
  }

  // Detection Section
  const detResult = data.results['detection'];
  if (detResult?.detections && detResult.detections.length > 0) {
    if (yPos > pageHeight - 60) {
      pdf.addPage();
      yPos = margin;
    }

    pdf.setTextColor(220, 38, 38);
    pdf.setFontSize(14);
    pdf.text('Detection Results', margin, yPos);
    yPos += 8;

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(11);
    pdf.text(`Found ${detResult.detections.length} abnormal areas`, margin, yPos);
    yPos += 6;

    detResult.detections.forEach((det, i) => {
      if (yPos > pageHeight - 20) {
        pdf.addPage();
        yPos = margin;
      }
      pdf.text(`  ${i + 1}. ${det.label} - ${det.confidence}% confidence`, margin, yPos);
      yPos += 5;
    });

    if (detResult.summary) {
      yPos += 2;
      const summaryLines = pdf.splitTextToSize(`Summary: ${detResult.summary}`, pageWidth - margin * 2);
      pdf.text(summaryLines, margin, yPos);
      yPos += summaryLines.length * 5;
    }
    yPos += 5;
  }

  // Segmentation Section
  const segResult = data.results['segmentation'];
  if (segResult?.segments && segResult.segments.length > 0) {
    if (yPos > pageHeight - 60) {
      pdf.addPage();
      yPos = margin;
    }

    pdf.setTextColor(220, 38, 38);
    pdf.setFontSize(14);
    pdf.text('Segmentation Results', margin, yPos);
    yPos += 8;

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(11);
    
    if (segResult.total_affected_area !== undefined) {
      pdf.text(`Total Affected Area: ${segResult.total_affected_area}%`, margin, yPos);
      yPos += 6;
    }

    segResult.segments.forEach((seg, i) => {
      if (yPos > pageHeight - 20) {
        pdf.addPage();
        yPos = margin;
      }
      pdf.text(`  ${i + 1}. ${seg.label} - ${seg.area_percentage}% of image`, margin, yPos);
      yPos += 5;
    });

    if (segResult.summary) {
      yPos += 2;
      const summaryLines = pdf.splitTextToSize(`Summary: ${segResult.summary}`, pageWidth - margin * 2);
      pdf.text(summaryLines, margin, yPos);
      yPos += summaryLines.length * 5;
    }
    yPos += 5;
  }

  // YOLO Detection Results
  if (data.percentages) {
    if (yPos > pageHeight - 80) {
      pdf.addPage();
      yPos = margin;
    }

    pdf.setTextColor(220, 38, 38);
    pdf.setFontSize(14);
    pdf.text('YOLO Detection Statistics', margin, yPos);
    yPos += 8;

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(11);

    Object.entries(data.percentages).forEach(([name, value]) => {
      if (value > 0) {
        if (yPos > pageHeight - 20) {
          pdf.addPage();
          yPos = margin;
        }
        pdf.text(`  ${name}: ${value.toFixed(1)}%`, margin, yPos);
        yPos += 5;
      }
    });
    yPos += 5;
  }

  // Recommendations
  const allRecommendations = Object.values(data.results)
    .flatMap(r => r.recommendations || [])
    .filter((v, i, a) => a.indexOf(v) === i);

  if (allRecommendations.length > 0) {
    if (yPos > pageHeight - 60) {
      pdf.addPage();
      yPos = margin;
    }

    pdf.setTextColor(220, 38, 38);
    pdf.setFontSize(14);
    pdf.text('Recommendations', margin, yPos);
    yPos += 8;

    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(11);

    allRecommendations.forEach((rec, i) => {
      if (yPos > pageHeight - 20) {
        pdf.addPage();
        yPos = margin;
      }
      const recLines = pdf.splitTextToSize(`${i + 1}. ${rec}`, pageWidth - margin * 2 - 5);
      pdf.text(recLines, margin, yPos);
      yPos += recLines.length * 5 + 2;
    });
  }

  // Footer on last page
  pdf.setFontSize(8);
  pdf.setTextColor(128, 128, 128);
  pdf.text(
    'This report was generated by Strawberry Detection AI - Smart AI Solution Co., Ltd.',
    pageWidth / 2,
    pageHeight - 10,
    { align: 'center' }
  );

  // Save PDF
  const filename = `strawberry-report-${new Date().toISOString().slice(0, 10)}.pdf`;
  pdf.save(filename);
};
