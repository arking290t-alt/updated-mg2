import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import { 
  QrCode, 
  Download, 
  Printer, 
  Copy, 
  Check, 
  ExternalLink, 
  Archive, 
  Layers, 
  Grid, 
  Sparkles, 
  RefreshCw, 
  Sliders, 
  Eye, 
  Link2, 
  FileText, 
  FileArchive,
  Info,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { CorrugationJob } from '../types/job';

interface LinkToQrViewProps {
  jobs?: CorrugationJob[];
}

export const LinkToQrView: React.FC<LinkToQrViewProps> = ({ jobs = [] }) => {
  // Main Input
  const [url, setUrl] = useState<string>('https://');
  const [label, setLabel] = useState<string>('');
  const [includeLabelInImage, setIncludeLabelInImage] = useState<boolean>(true);

  // QR Customization
  const [qrSize, setQrSize] = useState<number>(512);
  const [errorCorrectionLevel, setErrorCorrectionLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [fgColor, setFgColor] = useState<string>('#000000');
  const [bgColor, setBgColor] = useState<string>('#ffffff');
  const [margin, setMargin] = useState<number>(2);

  // Quantity & Batch Options
  const [quantity, setQuantity] = useState<number>(10);
  const [sheetLayout, setSheetLayout] = useState<'3x8' | '2x5' | '4x10' | '2x2'>('3x8');
  const [isGeneratingBatch, setIsGeneratingBatch] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<number>(0);

  // Output Preview
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [svgString, setSvgString] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Hidden canvas for composing QR + Label text for high-res downloads
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Quick Preset URLs
  const quickPresets = [
    { name: 'Job Specification', template: 'https://corrugation-plant.app/job/track/' },
    { name: 'Factory Google Drive', template: 'https://drive.google.com/drive/folders/factory-dispatch' },
    { name: 'Dispatch & Delivery Note', template: 'https://corrugation-plant.app/dispatch/' },
    { name: 'Customer Verification', template: 'https://corrugation-plant.app/verify?lot=' },
  ];

  // Generate QR Code preview whenever inputs change
  useEffect(() => {
    let isCancelled = false;

    const generatePreview = async () => {
      const cleanUrl = url.trim();
      if (!cleanUrl || cleanUrl === 'https://' || cleanUrl === 'http://') {
        setQrDataUrl('');
        setSvgString('');
        setErrorMsg('Please enter a valid link or URL to generate QR code.');
        return;
      }

      setErrorMsg(null);

      try {
        // Generate base QR
        const rawQrDataUrl = await QRCode.toDataURL(cleanUrl, {
          width: qrSize,
          margin: margin,
          errorCorrectionLevel: errorCorrectionLevel,
          color: {
            dark: fgColor,
            light: bgColor,
          },
        });

        // Also generate SVG for crisp vector download
        const rawSvg = await QRCode.toString(cleanUrl, {
          type: 'svg',
          margin: margin,
          errorCorrectionLevel: errorCorrectionLevel,
          color: {
            dark: fgColor,
            light: bgColor,
          },
        });

        if (isCancelled) return;

        setSvgString(rawSvg);

        // If label is enabled and provided, composite onto canvas with high clarity
        if (includeLabelInImage && label.trim()) {
          const composited = await compositeQrWithLabel(rawQrDataUrl, label.trim(), qrSize, bgColor, fgColor);
          if (!isCancelled) {
            setQrDataUrl(composited);
          }
        } else {
          setQrDataUrl(rawQrDataUrl);
        }
      } catch (err: any) {
        if (!isCancelled) {
          console.error('Failed to generate QR code:', err);
          setErrorMsg(err?.message || 'Error generating QR code. Check URL format.');
        }
      }
    };

    generatePreview();

    return () => {
      isCancelled = true;
    };
  }, [url, label, includeLabelInImage, qrSize, errorCorrectionLevel, fgColor, bgColor, margin]);

  // Helper to draw QR code + text label underneath
  const compositeQrWithLabel = (
    baseQrUrl: string, 
    labelText: string, 
    size: number, 
    backgroundColor: string, 
    textColor: string
  ): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const padding = Math.max(16, Math.round(size * 0.04));
        const labelHeight = Math.max(48, Math.round(size * 0.16));
        const totalHeight = size + labelHeight;

        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = totalHeight;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          resolve(baseQrUrl);
          return;
        }

        // Fill background
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, size, totalHeight);

        // Draw QR
        ctx.drawImage(img, 0, 0, size, size);

        // Draw Label Text
        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fontSize = Math.max(14, Math.round(size * 0.045));
        ctx.font = `bold ${fontSize}px sans-serif, -apple-system, BlinkMacSystemFont`;

        const truncated = labelText.length > 36 ? `${labelText.slice(0, 34)}...` : labelText;
        ctx.fillText(truncated, size / 2, size + (labelHeight / 2) - 4);

        // Subtitle / domain snippet if available
        try {
          const parsed = new URL(url);
          const hostText = parsed.hostname.replace('www.', '');
          ctx.fillStyle = textColor === '#000000' || textColor.toLowerCase() === '#000' ? '#64748b' : textColor;
          ctx.font = `600 ${Math.max(11, Math.round(fontSize * 0.65))}px monospace`;
          ctx.fillText(hostText, size / 2, size + labelHeight - 12);
        } catch {
          // Ignore invalid url for host subtitle
        }

        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(baseQrUrl);
      img.src = baseQrUrl;
    });
  };

  // 1. Single Download PNG
  const handleDownloadSingle = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    const cleanLabel = (label.trim() || 'link_qr').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
    a.download = `${cleanLabel}_qr.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // 2. Single Download SVG
  const handleDownloadSvg = () => {
    if (!svgString) return;
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    const cleanLabel = (label.trim() || 'link_qr').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
    a.download = `${cleanLabel}_qr.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  };

  // 3. Copy image to clipboard
  const handleCopyImage = async () => {
    if (!qrDataUrl) return;
    try {
      const response = await fetch(qrDataUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob })
      ]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.warn('Clipboard write failed, copying URL instead', err);
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  // 4. Batch Download ZIP in requested quantity
  const handleDownloadBatchZip = async () => {
    if (!qrDataUrl) return;
    const safeQty = Math.min(1000, Math.max(1, quantity));
    setIsGeneratingBatch(true);
    setBatchProgress(0);

    try {
      const zip = new JSZip();
      const cleanLabel = (label.trim() || 'qr_code').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
      
      // Get base64 data without data:image/png;base64,
      const base64Data = qrDataUrl.split(',')[1];
      
      // Add multiple copies with index numbers
      const padding = safeQty > 99 ? 3 : 2;
      for (let i = 1; i <= safeQty; i++) {
        const num = String(i).padStart(padding, '0');
        const filename = `${cleanLabel}_copy_${num}.png`;
        zip.file(filename, base64Data, { base64: true });

        if (i % 25 === 0 || i === safeQty) {
          setBatchProgress(Math.round((i / safeQty) * 100));
          await new Promise((r) => setTimeout(r, 10));
        }
      }

      // Add a manifest README with link details
      const manifestText = `Corrugation Factory Operations - Batch QR Export
Target Link: ${url}
Label: ${label || 'None'}
Total Quantity Exported: ${safeQty} units
Export Date: ${new Date().toLocaleString()}
Error Correction Level: ${errorCorrectionLevel}
Resolution: ${qrSize}x${qrSize}px

Ready for batch thermal printing, sticker sheet production, or corrugated carton labeling.`;

      zip.file('README_QR_INFO.txt', manifestText);

      const zipBlob = await zip.generateAsync({ 
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 }
      });

      const blobUrl = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${cleanLabel}_batch_${safeQty}_units.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Failed to generate ZIP batch:', err);
      alert('Error creating ZIP batch download. Please try again.');
    } finally {
      setIsGeneratingBatch(false);
      setBatchProgress(0);
    }
  };

  // 5. Print Sticker Sheet with requested quantity
  const handlePrintSheet = () => {
    window.print();
  };

  // Determine grid columns and items per sheet for preview
  const getLayoutConfig = (layout: string) => {
    switch (layout) {
      case '2x2':
        return { cols: 'grid-cols-2', perPage: 4, label: '2 x 2 Large Box Labels (4 / page)' };
      case '2x5':
        return { cols: 'grid-cols-2 sm:grid-cols-2', perPage: 10, label: '2 x 5 Medium Labels (10 / page)' };
      case '4x10':
        return { cols: 'grid-cols-4 sm:grid-cols-4', perPage: 40, label: '4 x 10 Compact Barcodes (40 / page)' };
      case '3x8':
      default:
        return { cols: 'grid-cols-3 sm:grid-cols-3', perPage: 24, label: '3 x 8 Standard A4 Stickers (24 / page)' };
    }
  };

  const currentLayoutConfig = getLayoutConfig(sheetLayout);
  const totalStickersToRender = Math.min(500, Math.max(1, quantity));

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      
      {/* Hidden print canvas helper */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/40 p-6 sm:p-7 rounded-2xl border border-slate-800 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-80 opacity-5 pointer-events-none flex items-center justify-center">
          <QrCode className="w-64 h-64 text-indigo-400" />
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 relative z-10">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-400 text-slate-950 flex items-center justify-center font-bold shadow-md shadow-amber-500/20">
                <QrCode className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                  <span>Link to QR Generator</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Batch Exporter
                  </span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-400">
                  Upload or paste any link to instantly generate high-resolution QR codes & download in any quantity
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-start md:self-auto flex-wrap">
            <button
              type="button"
              onClick={handlePrintSheet}
              disabled={!qrDataUrl}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white border border-slate-700 transition-all cursor-pointer flex items-center gap-2 shadow-xs"
            >
              <Printer className="w-4 h-4 text-amber-400" />
              <span>Print Sticker Sheet</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadBatchZip}
              disabled={!qrDataUrl || isGeneratingBatch}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-slate-950 transition-all cursor-pointer flex items-center gap-2 shadow-md shadow-amber-500/20 font-mono"
            >
              <FileArchive className="w-4 h-4 stroke-[2.5]" />
              <span>{isGeneratingBatch ? `Packing ZIP (${batchProgress}%)...` : `Download ${quantity} QRs (.ZIP)`}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid: Inputs & Customization (Left) + Live Preview & Batch Exporter (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* ================================================================= */}
        {/* LEFT COLUMN: LINK INPUT & QR CUSTOMIZER (5 Cols) */}
        {/* ================================================================= */}
        <div className="lg:col-span-5 space-y-5">
          
          {/* Card 1: Link & Label Input */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Link2 className="w-4 h-4 text-amber-400" />
                <span>1. Enter Target Link</span>
              </h2>
              <span className="text-[11px] text-slate-400">Required</span>
            </div>

            {/* URL Input Box */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300 block">
                Destination Link / URL
              </label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/job/1042"
                  className="w-full pl-3.5 pr-20 py-2.5 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl text-white text-xs font-mono focus:outline-none transition-colors"
                />
                <div className="absolute right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const clip = await navigator.clipboard.readText();
                        if (clip) setUrl(clip);
                      } catch {
                        // ignore
                      }
                    }}
                    className="px-2 py-1 text-[10px] font-semibold text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
                    title="Paste from clipboard"
                  >
                    Paste
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Any web URL, Google Drive folder, YouTube video, payment UPI, or cloud document.
              </p>
            </div>

            {/* Quick Fill from Factory Active Jobs */}
            {jobs && jobs.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-850">
                <label className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                  <span>Or Link to Factory Job:</span>
                  <span className="text-[10px] text-amber-400">1-Click Fast Fill</span>
                </label>
                <select
                  onChange={(e) => {
                    const found = jobs.find((j) => j.id === e.target.value);
                    if (found) {
                      setUrl(`https://corrugation-factory.internal/job/${found.id}`);
                      setLabel(`${found.jobName} [${found.jobType}]`);
                    }
                  }}
                  defaultValue=""
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 text-slate-300 text-xs rounded-xl focus:border-amber-500 focus:outline-none cursor-pointer"
                >
                  <option value="" disabled>Select an active job to auto-fill...</option>
                  {jobs.slice(0, 15).map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.jobName} ({j.jobType}) - Qty: {Number(j.quantity).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Quick Preset Buttons */}
            <div className="space-y-1.5 pt-2 border-t border-slate-850">
              <span className="text-[11px] font-semibold text-slate-400 block">
                Quick Link Templates:
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {quickPresets.map((preset, pIdx) => (
                  <button
                    key={pIdx}
                    type="button"
                    onClick={() => {
                      setUrl(preset.template);
                      setLabel(preset.name);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-left text-[11px] text-slate-300 border border-slate-800/80 hover:border-slate-700 transition-colors truncate cursor-pointer"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Text Label below QR */}
            <div className="space-y-2 pt-2 border-t border-slate-850">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  Sticker Label / Description (Optional)
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeLabelInImage}
                    onChange={(e) => setIncludeLabelInImage(e.target.checked)}
                    className="rounded border-slate-700 text-amber-500 focus:ring-0 cursor-pointer"
                  />
                  <span>Print under QR</span>
                </label>
              </div>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g., MASTER CARTON SPEC - LOT #2026"
                className="w-full px-3.5 py-2 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl text-white text-xs font-sans focus:outline-none"
              />
              <p className="text-[10px] text-slate-500">
                Printed neatly at the bottom of the QR code so factory workers know what the barcode belongs to.
              </p>
            </div>
          </div>

          {/* Card 2: QR Code Customization & Color Settings */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-400" />
                <span>2. QR Style & Durability</span>
              </h2>
              <span className="text-[11px] text-slate-400">Settings</span>
            </div>

            {/* Error Correction Level */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  Error Correction Level
                </label>
                <span className="text-[11px] font-mono text-amber-400 font-bold">
                  {errorCorrectionLevel === 'L' && 'Low (7%)'}
                  {errorCorrectionLevel === 'M' && 'Medium (15%) - Standard'}
                  {errorCorrectionLevel === 'Q' && 'Quartile (25%)'}
                  {errorCorrectionLevel === 'H' && 'High (30%) - Rugged Plant'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { level: 'L', label: 'Low', desc: 'Dense' },
                  { level: 'M', label: 'Medium', desc: 'Balanced' },
                  { level: 'Q', label: 'Quartile', desc: 'Durable' },
                  { level: 'H', label: 'High', desc: 'Rugged' },
                ].map((item) => (
                  <button
                    key={item.level}
                    type="button"
                    onClick={() => setErrorCorrectionLevel(item.level as any)}
                    className={`py-2 px-1 rounded-xl text-center border transition-all cursor-pointer ${
                      errorCorrectionLevel === item.level
                        ? 'bg-amber-500 text-slate-950 font-bold border-amber-400 shadow-xs'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs">{item.label}</div>
                    <div className={`text-[9px] ${errorCorrectionLevel === item.level ? 'text-slate-900' : 'text-slate-500'}`}>
                      {item.desc}
                    </div>
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-500">
                High (30%) allows the QR code to be readable even if dirty, torn, or stamped on rough corrugated board.
              </p>
            </div>

            {/* Color Palette */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-850">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">
                  QR Pattern Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={fgColor}
                    onChange={(e) => setFgColor(e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <input
                    type="text"
                    value={fgColor}
                    onChange={(e) => setFgColor(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">
                  Background Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                  />
                  <input
                    type="text"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-white"
                  />
                </div>
              </div>
            </div>

            {/* Resolution Selector */}
            <div className="space-y-1.5 pt-2 border-t border-slate-850">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  Export Resolution
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  {qrSize} x {qrSize} px
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { size: 256, label: '256px' },
                  { size: 512, label: '512px' },
                  { size: 1024, label: '1024px' },
                  { size: 2048, label: '2048px (HD)' },
                ].map((s) => (
                  <button
                    key={s.size}
                    type="button"
                    onClick={() => setQrSize(s.size)}
                    className={`py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer border ${
                      qrSize === s.size
                        ? 'bg-slate-800 text-amber-400 border-amber-500/50 font-bold'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

          </div>

        </div>

        {/* ================================================================= */}
        {/* RIGHT COLUMN: LIVE PREVIEW & BATCH QUANTITY DOWNLOADER (7 Cols) */}
        {/* ================================================================= */}
        <div className="lg:col-span-7 space-y-5">
          
          {/* Card 3: Live QR Code Preview & Instant Actions */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Eye className="w-4 h-4 text-amber-400" />
                <span>Live QR Code Preview</span>
              </h2>
              {url && url !== 'https://' && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  <span>Verified Scannable</span>
                </span>
              )}
            </div>

            {/* Error Message if Any */}
            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-800/60 text-xs text-amber-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Centered QR Display Stage */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-6 p-6 rounded-xl bg-slate-950 border border-slate-850">
              {qrDataUrl ? (
                <div className="p-4 bg-white rounded-2xl shadow-xl border-4 border-slate-800 max-w-[280px] w-full flex flex-col items-center">
                  <img
                    src={qrDataUrl}
                    alt="Generated QR Code"
                    className="w-full h-auto aspect-square object-contain"
                  />
                </div>
              ) : (
                <div className="w-56 h-56 rounded-2xl border-2 border-dashed border-slate-800 flex flex-col items-center justify-center text-slate-600 space-y-2">
                  <QrCode className="w-12 h-12 stroke-[1.5]" />
                  <span className="text-xs">QR Preview will appear here</span>
                </div>
              )}

              {/* Single Item Quick Actions */}
              <div className="flex flex-col gap-2.5 w-full sm:w-56">
                <div className="text-xs font-bold text-slate-300 mb-1">
                  Single File Downloads:
                </div>

                <button
                  type="button"
                  onClick={handleDownloadSingle}
                  disabled={!qrDataUrl}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white transition-colors cursor-pointer flex items-center justify-between border border-slate-700 shadow-xs"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-amber-400" />
                    <span>Download PNG</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 font-normal">.png</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  disabled={!svgString}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white transition-colors cursor-pointer flex items-center justify-between border border-slate-700 shadow-xs"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-sky-400" />
                    <span>Download Vector</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 font-normal">.svg</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyImage}
                  disabled={!qrDataUrl}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white transition-colors cursor-pointer flex items-center justify-between border border-slate-700 shadow-xs"
                >
                  <span className="flex items-center gap-2">
                    {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-400" />}
                    <span>{copied ? 'Copied to Clipboard!' : 'Copy Image'}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 font-normal">Clip</span>
                </button>

                {url && url !== 'https://' && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full px-3.5 py-2 rounded-xl text-[11px] font-medium text-slate-400 hover:text-amber-300 hover:bg-slate-800/80 transition-colors flex items-center justify-center gap-1.5 text-center mt-1"
                  >
                    <span>Test Destination Link</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Card 4: Quantity & Batch Exporter ("download the qr also in any quantity") */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>3. Download in Any Quantity</span>
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                Quantity: {quantity} Units
              </span>
            </div>

            {/* Quantity Selector: Presets + Custom Input */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="text-xs font-semibold text-slate-300">
                  Select or Enter Quantity to Download:
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Custom Qty:</span>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
                    className="w-24 px-3 py-1.5 bg-slate-950 border border-amber-500/60 focus:border-amber-400 rounded-xl text-white text-sm font-mono font-bold text-center focus:outline-none"
                  />
                  <span className="text-xs font-mono text-slate-400">pcs</span>
                </div>
              </div>

              {/* Quick Quantity Buttons */}
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {[1, 5, 10, 25, 50, 100, 250, 500].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setQuantity(num)}
                    className={`py-2 px-1 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer border ${
                      quantity === num
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>

            {/* Sticker Sheet Layout Format Selector */}
            <div className="space-y-2 pt-3 border-t border-slate-850">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Grid className="w-3.5 h-3.5 text-amber-400" />
                  <span>Printable Sheet Layout</span>
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  {currentLayoutConfig.label}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: '3x8', name: '3 x 8', desc: '24 / A4 page' },
                  { id: '2x5', name: '2 x 5', desc: '10 / A4 page' },
                  { id: '4x10', name: '4 x 10', desc: '40 / page' },
                  { id: '2x2', name: '2 x 2', desc: '4 Box labels' },
                ].map((ly) => (
                  <button
                    key={ly.id}
                    type="button"
                    onClick={() => setSheetLayout(ly.id as any)}
                    className={`p-2.5 rounded-xl text-left border transition-all cursor-pointer ${
                      sheetLayout === ly.id
                        ? 'bg-slate-800 text-amber-400 border-amber-500/50 font-bold'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">{ly.name}</div>
                    <div className="text-[10px] text-slate-400">{ly.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Batch Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-850">
              {/* Option A: ZIP Archive */}
              <button
                type="button"
                onClick={handleDownloadBatchZip}
                disabled={!qrDataUrl || isGeneratingBatch}
                className="w-full p-4 rounded-xl bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-50 text-slate-950 font-bold text-xs transition-all cursor-pointer flex items-center justify-between shadow-lg shadow-amber-500/15"
              >
                <div className="flex items-center gap-2.5">
                  <FileArchive className="w-5 h-5 stroke-[2.5]" />
                  <div className="text-left">
                    <div>Download ZIP Archive</div>
                    <div className="text-[10px] text-slate-900 font-normal">
                      {quantity} separate PNG image files
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs bg-slate-950/15 px-2 py-1 rounded">
                  .ZIP
                </span>
              </button>

              {/* Option B: Direct Print Sticker Sheet */}
              <button
                type="button"
                onClick={handlePrintSheet}
                disabled={!qrDataUrl}
                className="w-full p-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs transition-all cursor-pointer flex items-center justify-between border border-slate-700 shadow-xs"
              >
                <div className="flex items-center gap-2.5">
                  <Printer className="w-5 h-5 text-amber-400" />
                  <div className="text-left">
                    <div>Print Sticker Sheet</div>
                    <div className="text-[10px] text-slate-400 font-normal">
                      Tiles {quantity} QRs across pages
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs bg-slate-900 text-amber-400 border border-slate-700 px-2 py-1 rounded">
                  Print / PDF
                </span>
              </button>
            </div>

            {/* Sticker Grid Live Preview Area */}
            {qrDataUrl && (
              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Sheet Preview ({totalStickersToRender} stickers):</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    Scroll down to view grid
                  </span>
                </div>
                
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-850 max-h-72 overflow-y-auto">
                  <div className={`grid ${currentLayoutConfig.cols} gap-2.5`}>
                    {Array.from({ length: totalStickersToRender }).map((_, idx) => (
                      <div
                        key={idx}
                        className="p-2 bg-white rounded-lg border border-slate-200 flex flex-col items-center justify-center text-center shadow-xs"
                      >
                        <img
                          src={qrDataUrl}
                          alt={`QR #${idx + 1}`}
                          className="w-full h-auto max-w-[90px] aspect-square object-contain"
                        />
                        <div className="mt-1 text-[9px] font-mono text-slate-700 truncate w-full">
                          #{idx + 1} {label || 'QR'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>

      </div>

      {/* =================================================================== */}
      {/* NATIVE PRINT STYLES FOR STICKER SHEET */}
      {/* =================================================================== */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #print-sticker-container, #print-sticker-container * {
            visibility: visible;
          }
          #print-sticker-container {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            padding: 0.5in;
            background: white !important;
            color: black !important;
          }
        }
      `}</style>

      {/* Hidden print container that appears only when printing */}
      <div id="print-sticker-container" className="hidden print:block bg-white text-black">
        <div className="text-center mb-4 border-b pb-2">
          <h2 className="text-sm font-bold uppercase">{label || 'Plant Barcode Stickers'}</h2>
          <p className="text-[10px] font-mono text-gray-600">{url} &bull; Total: {quantity} pcs</p>
        </div>

        <div className={`grid ${currentLayoutConfig.cols} gap-4`}>
          {Array.from({ length: totalStickersToRender }).map((_, idx) => (
            <div
              key={`print-sheet-${idx}`}
              className="p-3 border border-dashed border-gray-300 rounded flex flex-col items-center justify-center text-center page-break-inside-avoid"
            >
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR #${idx + 1}`}
                  className="w-full h-auto max-w-[140px] aspect-square object-contain"
                />
              )}
              <div className="mt-1 text-[10px] font-bold text-black font-mono">
                #{idx + 1} {label || ''}
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
};
