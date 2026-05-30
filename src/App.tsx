/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  UploadCloud, 
  Image as ImageIcon, 
  Download, 
  Trash2, 
  Plus, 
  RefreshCw, 
  Sliders, 
  Crop, 
  FileImage, 
  Check, 
  Sparkles, 
  Layers, 
  Settings2, 
  Maximize2, 
  Info, 
  X, 
  ChevronRight, 
  FolderArchive
} from 'lucide-react';
import { ImagePage, FormatterMode } from './types';
import { renderPageToCanvas, determineInitialMode } from './utils/canvasHelper';

export default function App() {
  const [pages, setPages] = useState<ImagePage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState({ current: 0, total: 0 });
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sidebarFileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Active page selection memoization
  const activePage = useMemo(() => {
    return pages.find(p => p.id === activePageId) || null;
  }, [pages, activePageId]);

  // Dismiss toast notifications automatically
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
  };

  // Synchronize canvas rendering using the side effect loop
  useEffect(() => {
    if (!activePage || !canvasRef.current) return;
    
    let isMounted = true;
    const draw = async () => {
      try {
        await renderPageToCanvas(activePage, canvasRef.current!);
      } catch (err) {
        console.error('Error rendering page:', err);
        if (isMounted) {
          showToast('Failed to render current image. Check format support.', 'error');
        }
      }
    };

    draw();
    return () => {
      isMounted = false;
    };
  }, [
    activePage,
    activePage?.mode,
    activePage?.blurRadius,
    activePage?.blurOpacity,
    activePage?.blurBrightness,
    activePage?.cropPosition
  ]);

  // Process files imported from uploaders / drag drops
  const processFiles = async (files: FileList | File[]) => {
    const newPages: ImagePage[] = [];
    
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) {
        showToast(`Skipped "${file.name}" - file must be an image.`, 'error');
        continue;
      }

      const objectUrl = URL.createObjectURL(file);
      
      try {
        const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve({ width: img.width, height: img.height });
          img.onerror = () => reject(new Error('Failed to resolve image dimensions'));
          img.src = objectUrl;
        });

        const width = dimensions.width;
        const height = dimensions.height;
        const mode = determineInitialMode(width, height);
        
        // Calculate aspect ratios for the descriptive UI badges
        const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
        const divisor = gcd(width, height);
        const aspectW = width / divisor;
        const aspectH = height / divisor;
        const ratioText = (aspectW < 30 && aspectH < 30) ? `${aspectW}:${aspectH}` : '';
        const originalSizeLabel = `${width} × ${height} px`;
        const aspectRatioLabel = ratioText ? ` (${ratioText})` : '';

        const page: ImagePage = {
          id: Math.random().toString(36).substring(2, 11),
          name: file.name,
          file,
          objectUrl,
          width,
          height,
          mode,
          blurRadius: 40,
          blurOpacity: 0.22,
          blurBrightness: 100,
          cropPosition: 'center',
          zoom: 1.0,
          aspectRatioLabel,
          originalSizeLabel
        };

        newPages.push(page);
      } catch (err) {
        console.error('File parsing error:', err);
        showToast(`Could not load "${file.name}".`, 'error');
      }
    }

    if (newPages.length > 0) {
      setPages(prev => {
        const merged = [...prev, ...newPages];
        if (!activePageId) {
          setActivePageId(newPages[0].id);
        }
        return merged;
      });
      showToast(`Processed ${newPages.length} image layout pages!`, 'success');
    }
  };

  // Drag and drop events with robust flickering index defense
  const dragCounterRef = useRef(0);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current++;
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current--;
    if (dragCounterRef.current <= 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    
    // 1. Handle standard local files dropped (from Windows Explorer or other file systems)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processFiles(e.dataTransfer.files);
      return;
    }

    // 2. Handle links, urls or images dragged directly from external webpages (e.g. Google Search, other browser tabs)
    let droppedUrl = e.dataTransfer.getData('text/uri-list') || 
                     e.dataTransfer.getData('URL') || 
                     e.dataTransfer.getData('text/plain');

    // Parse dropped text/html to locate any nested img source (common on modern browsers like Chrome/Edge/Firefox)
    const htmlData = e.dataTransfer.getData('text/html');
    if (htmlData) {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlData, 'text/html');
        const imgEl = doc.querySelector('img');
        if (imgEl) {
          const srcCandidate = imgEl.getAttribute('data-src') || 
                               imgEl.getAttribute('src');
          if (srcCandidate) {
            droppedUrl = srcCandidate;
          } else if (imgEl.getAttribute('srcset')) {
            const srcsetParts = imgEl.getAttribute('srcset')!.trim().split(',');
            const lastPart = srcsetParts[srcsetParts.length - 1].trim().split(/\s+/);
            if (lastPart[0]) {
              droppedUrl = lastPart[0];
            }
          }
        }
      } catch (err) {
        console.error('Error parsing dropped HTML nodes:', err);
      }
    }

    // Process valid URL sources
    if (droppedUrl) {
      let cleanUrl = droppedUrl.trim();
      
      // Smart extraction for Google search results dynamic wrappers (e.g., pulling out the direct image target link)
      try {
        const parsed = new URL(cleanUrl);
        if (parsed.hostname.includes('google.') && parsed.searchParams.has('imgurl')) {
          const unpacked = parsed.searchParams.get('imgurl');
          if (unpacked) {
            cleanUrl = unpacked;
          }
        }
      } catch {
        // Fall back to original url if not a valid absolute URL
      }

      const isHttp = cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://');
      const isDataUri = cleanUrl.startsWith('data:');

      if (isHttp || isDataUri) {
        showToast('Fetching and formatting dropped image...', 'info');
        try {
          let fileObj: File;

          if (isDataUri) {
            const res = await fetch(cleanUrl);
            const blob = await res.blob();
            const extension = blob.type.split('/')[1] || 'png';
            fileObj = new File([blob], `dragged-data-${Date.now()}.${extension}`, { type: blob.type });
          } else {
            // Rely on our local backend proxy image processor to handle CORS and prevent tainted canvas
            const proxyEndpoint = `/api/proxy-image?url=${encodeURIComponent(cleanUrl)}`;
            const response = await fetch(proxyEndpoint);
            if (!response.ok) {
              throw new Error(`Proxy replied with HTTP status ${response.status}`);
            }
            const blob = await response.blob();
            const extension = blob.type.split('/')[1] || 'png';
            fileObj = new File([blob], `dragged-google-${Date.now()}.${extension}`, { type: blob.type });
          }

          await processFiles([fileObj]);
        } catch (err: any) {
          console.error('Failed to proxy dynamic external drops:', err);
          showToast('Failed to acquire external image. Please right-click, Copy Image, and use paste (Ctrl+V) instead!', 'error');
        }
      }
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processFiles(e.target.files);
    }
  };

  // Clipboard Paste support
  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          pastedFiles.push(file);
        }
      }
    }

    if (pastedFiles.length > 0) {
      const filesWithNames = pastedFiles.map((f, index) => {
        const nowStr = new Date().toISOString().substring(11, 19).replace(/:/g, '-');
        return new File([f], `pasted-${nowStr}-${index + 1}.png`, { type: f.type });
      });
      showToast('Imported image from clip clipboard paste!');
      await processFiles(filesWithNames);
    }
  };

  // Generate test demo items to demonstrate the formatting rule beautifully in seconds!
  const loadTestingSamples = async () => {
    showToast('Injecting standard test suites...', 'info');
    
    const samples = [
      {
        name: 'starry-landscape-small.jpg',
        width: 800,
        height: 500,
        gradient: ['#1e1b4b', '#3b0764', '#0f172a'],
        text: 'Sunset View (800x500)'
      },
      {
        name: 'forest-portrait-tall.jpg',
        width: 600,
        height: 900,
        gradient: ['#064e3b', '#14532d', '#115e59'],
        text: 'Forest Path (600x900)'
      },
      {
        name: 'mountain-hires-large.jpg',
        width: 3200,
        height: 2000,
        gradient: ['#0369a1', '#1d4ed8', '#1e1b4b'],
        text: 'Hi-Res Peak (3200x2000)'
      },
      {
        name: 'cyberpunk-neon-portrait.jpg',
        width: 2160,
        height: 3840,
        gradient: ['#581c87', '#701a75', '#4a044e'],
        text: 'Neon Alley (2160x3840)'
      }
    ];

    const processedFiles: File[] = [];
    
    for (const s of samples) {
      const canvas = document.createElement('canvas');
      canvas.width = s.width;
      canvas.height = s.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      // Premium abstract mesh gradient representation
      const grad = ctx.createLinearGradient(0, 0, s.width, s.height);
      grad.addColorStop(0, s.gradient[0]);
      grad.addColorStop(0.5, s.gradient[1]);
      grad.addColorStop(1, s.gradient[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s.width, s.height);

      // Creative wireframes to verify crop borders easily
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = Math.max(3, Math.floor(s.width / 150));
      for (let r = 100; r < Math.max(s.width, s.height); r += 160) {
        ctx.beginPath();
        ctx.arc(s.width / 2, s.height / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.moveTo(0, s.height / 2);
      ctx.lineTo(s.width, s.height / 2);
      ctx.moveTo(s.width / 2, 0);
      ctx.lineTo(s.width / 2, s.height);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      
      ctx.font = `bold ${Math.max(20, Math.floor(s.width / 15))}px "Space Grotesk", sans-serif`;
      ctx.fillText(s.text, s.width / 2, s.height / 2 - 20);

      ctx.font = `${Math.max(12, Math.floor(s.width / 28))}px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      const isSmall = s.width < 1920 && s.height < 1080;
      ctx.fillText(isSmall ? 'Fit to 16:9 + Blur Pad' : 'Crop to fill aspect (1920x1080)', s.width / 2, s.height / 2 + 30);

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9);
      });

      if (blob) {
        processedFiles.push(new File([blob], s.name, { type: 'image/jpeg' }));
      }
    }

    await processFiles(processedFiles);
  };

  const updateActivePage = (updater: (prev: ImagePage) => Partial<ImagePage>) => {
    if (!activePageId) return;
    setPages(prev => prev.map(p => {
      if (p.id === activePageId) {
        return { ...p, ...updater(p) };
      }
      return p;
    }));
  };

  // Bulk synchronizer
  const applySettingsToAll = () => {
    if (!activePage) return;
    setPages(prev => prev.map(p => ({
      ...p,
      mode: activePage.mode,
      blurRadius: activePage.blurRadius,
      blurOpacity: activePage.blurOpacity,
      blurBrightness: activePage.blurBrightness,
      cropPosition: activePage.cropPosition
    })));
    showToast('Applied editing template to all presentation pages!', 'success');
  };

  const removePage = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    
    setPages(prev => {
      const filtered = prev.filter(p => p.id !== id);
      const target = prev.find(p => p.id === id);
      if (target) {
        URL.revokeObjectURL(target.objectUrl);
      }
      if (activePageId === id) {
        setActivePageId(filtered.length > 0 ? filtered[0].id : null);
      }
      return filtered;
    });
    showToast('Deleted formatted slide page.', 'info');
  };

  const clearAllPages = () => {
    pages.forEach(p => URL.revokeObjectURL(p.objectUrl));
    setPages([]);
    setActivePageId(null);
    showToast('Canvas queue cleared completely.', 'info');
  };

  // Download individual slide
  const downloadActivePage = async () => {
    if (!activePage || !canvasRef.current) return;
    const base = activePage.name.replace(/\.[^/.]+$/, "");
    
    try {
      showToast('Rasterizing HD Canvas...', 'info');
      await renderPageToCanvas(activePage, canvasRef.current);
      const dataUrl = canvasRef.current.toDataURL('image/png', 1.0);
      
      const link = document.createElement('a');
      link.download = `formatted_1920x1085_${base}.png`;
      link.href = dataUrl;
      link.click();
      showToast('Download initialized!', 'success');
    } catch (err) {
      console.error(err);
      showToast('Download failed.', 'error');
    }
  };

  // Download all as individual PNGs sequentially
  const downloadAllPagesAsImages = async () => {
    if (pages.length === 0) return;
    
    setIsDownloadingAll(true);
    setDownloadProgress({ current: 0, total: pages.length });

    try {
      const offscreenCanvas = document.createElement('canvas');
      offscreenCanvas.width = 1920;
      offscreenCanvas.height = 1080;
      
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        setDownloadProgress({ current: i + 1, total: pages.length });
        
        await renderPageToCanvas(page, offscreenCanvas);
        
        const dataUrl = offscreenCanvas.toDataURL('image/png', 1.0);
        
        const rawName = page.name.replace(/\.[^/.]+$/, "");
        const cleanName = `${i + 1}_1920x1080_${rawName}.png`;
        
        const link = document.createElement('a');
        link.download = cleanName;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        // Keep 300ms delay to prevent browser download restrictions or queue blocks
        await new Promise((resolve) => setTimeout(resolve, 300));
      }

      showToast('All slides downloaded sequentially!', 'success');
    } catch (err) {
      console.error(err);
      showToast('Failed to download some images.', 'error');
    } finally {
      setIsDownloadingAll(false);
    }
  };

  return (
    <div 
      className="h-screen w-full bg-slate-50 text-slate-900 font-sans flex flex-col overflow-hidden relative"
      onPaste={handlePaste}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Full-viewport Drag Overlay Feedback */}
      <AnimatePresence>
        {isDragging && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-indigo-950/65 backdrop-blur-md z-50 flex items-center justify-center p-8 pointer-events-none"
          >
            <motion.div 
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 220 }}
              className="max-w-xl w-full border-2 border-dashed border-white/50 bg-white/10 rounded-2xl p-12 text-center text-white space-y-6 shadow-2xl"
            >
              <div className="mx-auto w-16 h-16 rounded-full bg-indigo-500/20 border border-white/10 flex items-center justify-center animate-pulse">
                <UploadCloud className="w-8 h-8 text-white" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold tracking-tight font-display">Drop to Format Slide</h2>
                <p className="text-sm text-indigo-100">
                  Release items anywhere on the workstation to append files instantly.
                </p>
                <div className="pt-2 flex flex-wrap gap-2 justify-center">
                  <span className="text-[10px] font-mono font-bold bg-white/10 border border-white/15 px-2.5 py-1 rounded-full uppercase tracking-wider">
                    Windows Explorer
                  </span>
                  <span className="text-[10px] font-mono font-bold bg-white/10 border border-white/15 px-2.5 py-1 rounded-full uppercase tracking-wider">
                    Google Chrome / Safari / Edge
                  </span>
                  <span className="text-[10px] font-mono font-bold bg-white/10 border border-white/15 px-2.5 py-1 rounded-full uppercase tracking-wider">
                    Other Browser Tabs
                  </span>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Notifications */}
      <AnimatePresence>
        {toast && (
          <motion.div 
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed top-20 right-8 z-50 flex items-center gap-3 px-5 py-3 rounded-lg border shadow-lg bg-white border-slate-200 text-slate-800"
          >
            <div className={`w-2.5 h-2.5 rounded-full ${
              toast.type === 'success' ? 'bg-indigo-600' :
              toast.type === 'error' ? 'bg-red-500' : 'bg-amber-500'
            }`} />
            <p className="text-sm font-semibold tracking-tight">{toast.message}</p>
            <button 
              onClick={() => setToast(null)}
              className="p-1 -mr-1 rounded-md text-slate-400 hover:text-slate-800 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Download All Progress Dialog Overlay */}
      <AnimatePresence>
        {isDownloadingAll && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="max-w-md w-full bg-white border border-slate-200 p-8 rounded-xl shadow-xl text-center space-y-6"
            >
              <div className="mx-auto w-12 h-12 rounded-full bg-indigo-50 flex items-center justify-center">
                <RefreshCw className="w-5 h-5 text-indigo-600 animate-spin" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-display font-bold text-slate-900">Downloading All Slides</h3>
                <p className="text-xs text-slate-500">
                  Rescaling, padding, and saving PNG files sequentially to your Downloads folder.
                </p>
              </div>
              
              <div className="space-y-2">
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${(downloadProgress.current / downloadProgress.total) * 100}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-slate-450 uppercase font-bold tracking-widest">
                  <span>Download Progress</span>
                  <span>{downloadProgress.current} / {downloadProgress.total} slides</span>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* HEADER / NAVIGATION BAR */}
      <nav className="h-16 border-b border-slate-200 bg-white flex items-center justify-between px-8 shrink-0 shadow-sm z-20">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-indigo-600 rounded flex items-center justify-center">
            <div className="w-4 h-4 border-2 border-white rounded-sm"></div>
          </div>
          <div>
            <span className="font-bold text-lg tracking-tight uppercase text-slate-800 font-display">
              LensCanvas 1080
            </span>
            <span className="ml-2.5 font-mono text-[10px] text-slate-400 font-bold bg-slate-100 px-1.5 py-0.5 rounded tracking-wide uppercase">
              Geometric Balance
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button 
            onClick={loadTestingSamples}
            className="text-xs px-3.5 py-2 font-semibold text-indigo-600 bg-indigo-50 border border-transparent rounded hover:bg-indigo-100 active:scale-95 transition cursor-pointer flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Seed Mock Portfolio
          </button>
          
          <div className="h-6 w-[1px] bg-slate-200"></div>

          {pages.length > 0 ? (
            <button 
              onClick={downloadAllPagesAsImages}
              className="px-4 py-2 bg-indigo-600 text-white rounded text-xs font-semibold hover:bg-indigo-700 active:scale-95 transition cursor-pointer flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              Download All PNGs ({pages.length})
            </button>
          ) : (
            <button 
              disabled
              className="px-4 py-2 bg-slate-100 text-slate-400 rounded text-xs font-semibold cursor-not-allowed flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              No Slides Created
            </button>
          )}
        </div>
      </nav>

      {/* MAIN CONTAINER STREAM */}
      <main className="flex-1 flex overflow-hidden">
        
        {/* ASIDE: STATIC RESOLUTION INFO & DIRECT CONTROLLER */}
        <aside className="w-80 border-r border-slate-200 bg-white p-6 flex flex-col gap-6 shrink-0 overflow-y-auto">
          
          {/* Resolution Badge Panel block */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Output Resolution Specification</label>
            <div className="flex items-center justify-between p-3 border border-slate-200 rounded bg-slate-50">
              <span className="text-sm font-mono font-bold text-slate-800">1920 × 1080 px</span>
              <div className="flex items-center gap-1.5 bg-green-100 text-green-700 rounded-full py-0.5 px-2 text-[10px] uppercase font-bold tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span>
                UHD 16:9
              </div>
            </div>
          </div>

          {/* Quick Uploader Trigger Box */}
          <div className="flex flex-col gap-3">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Upload New Assets</label>
            <div 
              onClick={() => sidebarFileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-250 hover:border-indigo-500 rounded-lg p-7 flex flex-col items-center justify-center gap-2.5 bg-slate-50 hover:bg-slate-100/50 transition duration-200 cursor-pointer text-center group"
            >
              <div className="w-10 h-10 rounded-full bg-indigo-50 flex items-center justify-center group-hover:scale-110 transition duration-200">
                <UploadCloud className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <span className="text-xs font-bold text-slate-800 block">Click to add images</span>
                <span className="text-[10px] text-slate-400 block mt-0.5">Supports PNG, JPG, WEBP, SVG</span>
              </div>
            </div>
            
            <input 
              type="file" 
              ref={sidebarFileInputRef}
              onChange={handleFileInputChange}
              multiple 
              accept="image/*"
              className="hidden" 
            />
          </div>

          {/* Render Mode Settings Card for Active item */}
          {activePage ? (
            <div className="border border-slate-200 hover:border-slate-300 rounded-lg p-4 bg-slate-50/50 space-y-4">
              <div className="flex items-center gap-2 pb-2.5 border-b border-indigo-50/80">
                <Settings2 className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">Page Modifiers</span>
              </div>

              {/* Mode Toggle Pills */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Formatting Rule</label>
                <div className="grid grid-cols-2 p-1 bg-white rounded-md border border-slate-200">
                  <button
                    onClick={() => updateActivePage(() => ({ mode: 'blur-fit' }))}
                    className={`py-1.5 text-[10px] font-bold tracking-tight rounded transition-all text-center flex items-center justify-center gap-1 cursor-pointer ${
                      activePage.mode === 'blur-fit'
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-slate-500 hover:text-slate-850'
                    }`}
                  >
                    <Sliders className="w-3 h-3" />
                    Padding Blur
                  </button>
                  <button
                    onClick={() => updateActivePage(() => ({ mode: 'cropped-cover' }))}
                    className={`py-1.5 text-[10px] font-bold tracking-tight rounded transition-all text-center flex items-center justify-center gap-1 cursor-pointer ${
                      activePage.mode === 'cropped-cover'
                        ? 'bg-indigo-600 text-white shadow'
                        : 'text-slate-500 hover:text-slate-850'
                    }`}
                  >
                    <Crop className="w-3 h-3" />
                    Smart Crop
                  </button>
                </div>
              </div>

              {/* Modifiers Parameters Sliders for Blur Mode */}
              {activePage.mode === 'blur-fit' ? (
                <div className="space-y-3.5 pt-1">
                  
                  {/* Slider: Blur radius */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-medium text-slate-500">
                      <span>Blur Strength</span>
                      <span className="font-mono text-indigo-600 font-semibold">{activePage.blurRadius}px</span>
                    </div>
                    <input 
                      type="range"
                      min="0"
                      max="80"
                      value={activePage.blurRadius}
                      onChange={(e) => updateActivePage(() => ({ blurRadius: parseInt(e.target.value) }))}
                      className="w-full accent-indigo-600 h-1 bg-slate-200 rounded appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Slider: Overlay darkness */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-medium text-slate-500">
                      <span>Shadow Mask Tint</span>
                      <span className="font-mono text-indigo-600 font-semibold">{Math.round(activePage.blurOpacity * 100)}%</span>
                    </div>
                    <input 
                      type="range"
                      min="0"
                      max="90"
                      step="5"
                      value={activePage.blurOpacity * 100}
                      onChange={(e) => updateActivePage(() => ({ blurOpacity: parseFloat(e.target.value) / 100 }))}
                      className="w-full accent-indigo-600 h-1 bg-slate-200 rounded appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Slider: Brightness */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-medium text-slate-500">
                      <span>Backlight Brightness</span>
                      <span className="font-mono text-indigo-600 font-semibold">{activePage.blurBrightness}%</span>
                    </div>
                    <input 
                      type="range"
                      min="40"
                      max="160"
                      step="5"
                      value={activePage.blurBrightness}
                      onChange={(e) => updateActivePage(() => ({ blurBrightness: parseInt(e.target.value) }))}
                      className="w-full accent-indigo-600 h-1 bg-slate-200 rounded appearance-none cursor-pointer"
                    />
                  </div>

                </div>
              ) : (
                /* Crop Alignment Anchors */
                <div className="space-y-2 pt-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Alignment Anchor Anchor
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-white rounded border border-slate-200">
                    {['top', 'center', 'bottom', 'left', 'right'].map((pos) => (
                      <button
                        key={pos}
                        onClick={() => updateActivePage(() => ({ cropPosition: pos as any }))}
                        className={`py-1.5 text-[9px] font-mono font-bold uppercase rounded text-center transition cursor-pointer ${
                          activePage.cropPosition === pos
                            ? 'bg-indigo-50 text-indigo-600 border border-indigo-250'
                            : 'text-slate-500 hover:text-slate-800 border border-transparent'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                    <button disabled className="opacity-10 py-1.5 font-mono text-[9px] bg-transparent text-slate-100">-</button>
                  </div>
                </div>
              )}

              {pages.length > 1 && (
                <div className="pt-2 border-t border-slate-200">
                  <button 
                    onClick={applySettingsToAll}
                    className="w-full text-center py-2 bg-indigo-50 hover:bg-indigo-100 text-[10px] font-bold uppercase tracking-wider text-indigo-700 rounded transition cursor-pointer"
                  >
                    Sync Style with All Slides
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {/* Informational Guidance Block bottom sidebar */}
          <div className="mt-auto p-4 bg-indigo-50 rounded-lg border border-indigo-100">
            <p className="text-[11px] text-indigo-705 leading-relaxed font-semibold flex gap-2">
              <Info className="w-4 h-4 text-indigo-500 shrink-0" />
              <span>All formatted pages maintain full 1920x1080 high-fidelity dimensions when downloaded or bundled.</span>
            </p>
          </div>
        </aside>

        {/* WORKSPACE PREVIEW CENTER & DOCUMENT GRID */}
        {pages.length === 0 ? (
          /* EMPTY FALLBACK DISPLAY - Beautiful Minimal geometric prompt area */
          <section className="flex-1 p-8 bg-slate-100 flex flex-col items-center justify-center text-center">
            <div className="max-w-md space-y-6">
              <div 
                onClick={() => sidebarFileInputRef.current?.click()}
                className="mx-auto w-16 h-16 rounded-xl bg-indigo-50 border border-slate-200 flex items-center justify-center cursor-pointer hover:border-indigo-400 hover:bg-indigo-100/30 hover:scale-105 transition-all duration-300"
              >
                <Plus className="w-8 h-8 text-indigo-600" />
              </div>
              
              <div className="space-y-2">
                <h3 className="font-display font-bold text-slate-800 text-lg uppercase tracking-wide">
                  Waiting for presentation slides
                </h3>
                <p className="text-sm text-slate-500 leading-relaxed">
                  Provide template images using the file browser option, drop files onto this page background, or click above to populate the interactive formatting array.
                </p>
              </div>

              <div className="pt-1">
                <button
                  onClick={loadTestingSamples}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-semibold text-xs transition shadow-md cursor-pointer inline-flex items-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  Seed Abstract Dimensions Portfolio
                </button>
              </div>
            </div>
          </section>
        ) : (
          /* WORKSPACE EDITING CONTAINER & GRID STREAM */
          <section className="flex-1 p-6 bg-slate-100 flex flex-col gap-6 overflow-y-auto">
            
            {/* WORKSPACE MIDDLE: ACTIVE SINGLE PREVIEW WRAPPER */}
            <div className="bg-white p-4 rounded-lg shadow-sm border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-5 shrink-0">
              
              {/* Primary 16:9 Canvas box */}
              <div className="md:col-span-8 flex flex-col gap-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 uppercase tracking-wider font-bold">
                  <span>Current Layout Preview Viewport</span>
                  <span className="text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                    Exactly 1920 x 1080 Rendering Bounds
                  </span>
                </div>

                <div className="relative aspect-video w-full bg-slate-900 rounded overflow-hidden flex items-center justify-center border border-slate-200 shadow-inner group/board">
                  {/* Invisible real image on top of canvas if needed, but our helper works directly */}
                  <canvas 
                    ref={canvasRef}
                    className="max-h-full max-w-full rounded"
                    style={{ aspectRatio: '16/9' }}
                  />

                  {/* Aesthetic geometric corners decoration to represent precision framing */}
                  <div className="absolute top-2.5 left-2.5 w-3 h-3 border-t-2 border-l-2 border-white/20 pointer-events-none" />
                  <div className="absolute top-2.5 right-2.5 w-3 h-3 border-t-2 border-r-2 border-white/20 pointer-events-none" />
                  <div className="absolute bottom-2.5 left-2.5 w-3 h-3 border-b-2 border-l-2 border-white/20 pointer-events-none" />
                  <div className="absolute bottom-2.5 right-2.5 w-3 h-3 border-b-2 border-r-2 border-white/20 pointer-events-none" />
                </div>
              </div>

              {/* Active info box details panel */}
              <div className="md:col-span-4 flex flex-col justify-between py-1 gap-4">
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Selected Slide Name</label>
                    <span className="text-sm font-bold text-slate-850 block truncate pr-3" title={activePage?.name}>
                      {activePage?.name}
                    </span>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Original Size Dimensions</label>
                    <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded inline-block mt-0.5">
                      {activePage?.originalSizeLabel} {activePage?.aspectRatioLabel}
                    </span>
                  </div>

                  {activePage && (
                    <div className="p-3 rounded border border-slate-150 bg-slate-50 text-xs text-slate-550 leading-relaxed font-medium">
                      {activePage.mode === 'blur-fit' ? (
                        <span>
                          <strong className="text-slate-800">Rule Imposed:</strong> Fitted centrally inside the 16:9 boundaries. Remaining borders are padded with high-quality box-filtered gaussian pixel blurring of this source image file.
                        </span>
                      ) : (
                        <span>
                          <strong className="text-slate-800">Rule Imposed:</strong> Expanded and cropped to fully fill the presentation layout canvas without displaying margin bands. Center points are protected according to anchors.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-105 flex items-center justify-between gap-3">
                  <button 
                    onClick={() => {
                      if (activePageId) removePage(activePageId);
                    }}
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded transition cursor-pointer"
                    title="Remove this image page"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>

                  <button 
                    onClick={downloadActivePage}
                    className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-98 text-white rounded text-xs font-bold uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    Download Active Slide
                  </button>
                </div>

              </div>

            </div>

            {/* SEPARATOR GAP TITLE */}
            <div className="flex items-center justify-between text-xs font-bold text-slate-450 uppercase tracking-widest font-display shrink-0">
              <span className="flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-600" />
                Individual Slide layout Grid ({pages.length} Pages Created)
              </span>

              <button 
                onClick={clearAllPages}
                className="text-[10px] text-red-600 hover:underline cursor-pointer"
              >
                Clear layouts queue
              </button>
            </div>

            {/* DOCUMENT GRID: GEOMETRIC CARDS FOR EVERY IMAGE SLIDE */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 content-start pb-8">
              <AnimatePresence initial={false}>
                {pages.map((p, index) => {
                  const isActive = p.id === activePageId;
                  
                  return (
                    <motion.div 
                      key={p.id}
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      onClick={() => setActivePageId(p.id)}
                      className={`bg-white p-2.5 rounded-lg shadow-sm hover:shadow transition duration-200 border flex flex-col justify-between group relative cursor-pointer ${
                        isActive ? 'border-indigo-600 ring-2 ring-indigo-100 bg-white' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {/* Interactive slide number tag inside card header */}
                      <div className="absolute top-4 left-4 z-10 w-5 h-5 rounded-full text-[10px] font-mono font-bold flex items-center justify-center bg-black/70 text-white backdrop-blur-sm shadow">
                        {index + 1}
                      </div>

                      {/* Display thumbnail aspect ratio container */}
                      <div className="aspect-video w-full relative bg-slate-900 rounded overflow-hidden flex items-center justify-center border border-slate-100 shadow-sm">
                        
                        {p.mode === 'cropped-cover' ? (
                          <img 
                            src={p.objectUrl} 
                            className="w-full h-full object-cover select-none" 
                            referrerPolicy="no-referrer"
                            alt="Preview thumb" 
                          />
                        ) : (
                          // Renders realistic layout simulation thumbnail format
                          <div className="w-full h-full relative flex items-center justify-center bg-slate-950">
                            <img 
                              src={p.objectUrl} 
                              className="absolute inset-0 w-full h-full object-cover blur-[5px] scale-125 opacity-55" 
                              referrerPolicy="no-referrer"
                              alt="Blur back preview" 
                            />
                            <div className="absolute inset-0 bg-indigo-950/20" />
                            <img 
                              src={p.objectUrl} 
                              className="absolute inset-0 m-auto max-w-[85%] max-h-[85%] object-contain shadow-md" 
                              referrerPolicy="no-referrer"
                              alt="Foreground preview"
                            />
                          </div>
                        )}

                        <div className="absolute bottom-2 right-2 bg-black/60 text-white text-[10px] font-mono px-2 py-0.5 rounded backdrop-blur-sm uppercase">
                          {p.mode === 'cropped-cover' ? 'Crop' : 'Blur-Fit'}
                        </div>
                      </div>

                      <div className="mt-2.5 flex justify-between items-center px-1">
                        <div className="min-w-0 pr-3">
                          <span className="text-xs font-semibold text-slate-800 block truncate" title={p.name}>
                            {p.name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                            Original: {p.width}x{p.height}
                          </span>
                        </div>
                        
                        <div className="flex items-center gap-1 shrink-0">
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              // Direct fast canvas render and download loop
                              const tempCanvas = document.createElement('canvas');
                              tempCanvas.width = 1920;
                              tempCanvas.height = 1080;
                              renderPageToCanvas(p, tempCanvas).then(() => {
                                const url = tempCanvas.toDataURL('image/png', 1.0);
                                const a = document.createElement('a');
                                a.download = `formatted_1920x1080_${p.name.replace(/\.[^/.]+$/, "")}.png`;
                                a.href = url;
                                a.click();
                                showToast(`Exported Page ${index + 1}`);
                              });
                            }}
                            className="p-1 px-2 border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 text-indigo-600 rounded text-[10px] font-mono font-bold uppercase transition"
                          >
                            PNG
                          </button>
                          
                          <button 
                            onClick={(e) => removePage(p.id, e)}
                            className="p-1 text-slate-400 hover:text-red-650 hover:bg-slate-100 rounded transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {/* DUMMY ADD SLIDE TRIGGER AT THE END OF THE GRID GRID */}
              <div 
                onClick={() => sidebarFileInputRef.current?.click()}
                className="bg-slate-200/40 hover:bg-slate-200/70 border-2 border-dashed border-slate-250 hover:border-indigo-400 rounded-lg flex flex-col items-center justify-center gap-2.5 p-6 hover:scale-98 transition duration-200 cursor-pointer min-h-[140px]"
              >
                <div className="w-9 h-9 rounded-full bg-white flex items-center justify-center shadow-sm">
                  <Plus className="w-4 h-4 text-slate-500" />
                </div>
                <span className="text-xs font-bold text-slate-450 uppercase tracking-widest">
                  Append Layout File
                </span>
              </div>
            </div>

          </section>
        )}

      </main>

      {/* FOOTER METADATA STATUS BAR */}
      <footer className="h-10 bg-white border-t border-slate-200 px-8 flex items-center justify-between shrink-0 text-[10px] text-slate-400 uppercase tracking-widest font-bold z-10">
        <span>Project Workstation: 1920x1080 Image Blank Page Formatter</span>
        <span className="flex items-center gap-1">
          Ready for Export • {pages.length} Assets in Queue
        </span>
      </footer>
    </div>
  );
}
