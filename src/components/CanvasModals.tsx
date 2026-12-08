import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import {
  Camera,
  Check,
  Circle,
  Crop,
  ImageUp,
  Minus,
  MoveUpRight,
  Pen,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { playBeep, rotateDataUrl, stampCanvas } from '../utils/db';

interface SignatureModalProps {
  label: string;
  initialDataUrl?: string;
  onSave: (dataUrl: string) => void;
  onClose: () => void;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  label,
  onSave,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const movedRef = useRef(false);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current!;
    const rect = cv.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) * cv.width) / rect.width,
      ((e.clientY - rect.top) * cv.height) / rect.height,
    ];
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    cv.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    movedRef.current = true;
    const ctx = cv.getContext('2d')!;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const [x, y] = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d')!;
    const [x, y] = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUp = () => {
    drawingRef.current = false;
  };

  const clear = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    cv.getContext('2d')!.clearRect(0, 0, cv.width, cv.height);
    movedRef.current = false;
  };

  const save = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    onSave(movedRef.current ? cv.toDataURL('image/png') : '');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-5 tactile-card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Signature — {label}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <canvas
          ref={canvasRef}
          width={640}
          height={260}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="w-full h-44 bg-slate-50 rounded-xl border-2 border-dashed border-slate-300 touch-none cursor-crosshair"
        />
        <p className="text-xs text-slate-500 mt-2 mb-4">
          Sign inside the box above with your finger or stylus.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={clear}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
};

interface CameraModalProps {
  shouldStamp: boolean;
  userName: string;
  aspect?: '1:1' | 'free';
  title?: string;
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  shouldStamp,
  userName,
  aspect = '1:1',
  title,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [mode, setMode] = useState<'1:1' | 'free'>(aspect);

  useEffect(() => {
    let mounted = true;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setError('');
    (async () => {
      try {
        let s: MediaStream;
        try {
          s = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing }, width: { ideal: 1600 }, height: { ideal: 1200 } },
          });
        } catch {
          s = await navigator.mediaDevices.getUserMedia({ video: true });
        }
        if (!mounted) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          await videoRef.current.play();
        }
      } catch {
        setError('Camera permission denied or unavailable. Use Gallery upload instead.');
      }
    })();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  const takePhoto = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    if (mode === '1:1') {
      const size = Math.min(v.videoWidth, v.videoHeight);
      const out = Math.min(1200, size);
      c.width = out;
      c.height = out;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(
        v,
        (v.videoWidth - size) / 2,
        (v.videoHeight - size) / 2,
        size,
        size,
        0,
        0,
        out,
        out
      );
    } else {
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(v.videoWidth, v.videoHeight));
      c.width = Math.round(v.videoWidth * scale);
      c.height = Math.round(v.videoHeight * scale);
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    }
    stampCanvas(c, shouldStamp, userName);
    let url = c.toDataURL('image/jpeg', 0.84);
    if (url.length > 680000) url = c.toDataURL('image/jpeg', 0.62);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onCapture(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-5 tactile-card">
        <div className="flex items-center justify-between mb-3 gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Camera className="w-5 h-5 text-sky-600" /> {title || (mode === '1:1' ? '1:1 Square Camera' : 'Full Frame Camera')}
          </h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMode((m) => (m === '1:1' ? 'free' : '1:1'))}
              className="px-2.5 h-8 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {mode === '1:1' ? '1:1' : 'Full'}
            </button>
            <button
              type="button"
              onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
              title="Switch Camera"
              className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        {error ? (
          <div className="py-10 text-center text-sm text-rose-600 dark:text-rose-400">
            {error}
          </div>
        ) : (
          <div
            className={`relative w-full bg-black rounded-xl overflow-hidden mb-4 ${
              mode === '1:1' ? 'aspect-square' : 'aspect-[4/3]'
            }`}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-sm text-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!!error}
            onClick={takePhoto}
            className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm disabled:opacity-40"
          >
            Capture Photo
          </button>
        </div>
      </div>
    </div>
  );
};

interface BarcodeScannerModalProps {
  multi?: boolean;
  beepEnabled: boolean;
  onScan: (code: string) => boolean | void;
  onClose: () => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  multi = true,
  beepEnabled,
  onScan,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const imgInputRef = useRef<HTMLInputElement>(null);

  const [status, setStatus] = useState('Align barcode inside the laser box');
  const [laserState, setLaserState] = useState<'idle' | 'hit' | 'fail'>('idle');
  const [manual, setManual] = useState('');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [cameraErr, setCameraErr] = useState(false);

  const handleDecoded = useCallback(
    (raw: string) => {
      const code = String(raw || '').trim();
      if (!code) return;
      if (
        code === lastScanRef.current.code &&
        Date.now() - lastScanRef.current.at < 1800
      ) {
        return;
      }
      lastScanRef.current = { code, at: Date.now() };
      playBeep(beepEnabled);
      setLaserState('hit');
      setTimeout(() => setLaserState('idle'), 850);
      const added = onScan(code);
      if (!multi) {
        setTimeout(() => onClose(), 280);
      } else {
        setStatus(
          added === false
            ? `Already scanned: ${code}`
            : `Scanned: ${code}`
        );
      }
    },
    [beepEnabled, multi, onClose, onScan]
  );

  useEffect(() => {
    let mounted = true;
    let bdTimer = 0;

    streamRef.current?.getTracks().forEach((t) => t.stop());
    controlsRef.current?.stop();
    setCameraErr(false);
    setStatus('Opening camera scanner...');

    (async () => {
      try {
        let s: MediaStream;
        try {
          s = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facing }, width: { ideal: 1280 } },
          });
        } catch {
          s = await navigator.mediaDevices.getUserMedia({ video: true });
        }

        if (!mounted) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          await videoRef.current.play();
          setStatus('Align barcode inside the laser box');
        }

        // Engine 1: @zxing/browser universal multi-format decoder
        const reader = new BrowserMultiFormatReader();
        if (videoRef.current) {
          reader
            .decodeFromStream(s, videoRef.current, (result) => {
              if (!mounted || !result) return;
              handleDecoded(result.getText());
            })
            .then((controls) => {
              if (!mounted) {
                controls.stop();
              } else {
                controlsRef.current = controls;
              }
            })
            .catch(() => {
              // ignore stream decode setup failures if BD works
            });
        }

        // Engine 2: Native BarcodeDetector boost where supported
        const BD = (window as any).BarcodeDetector;
        if (BD) {
          const det = new BD();
          bdTimer = window.setInterval(async () => {
            const v = videoRef.current;
            if (!v || !v.videoWidth || !mounted) return;
            try {
              const codes = await det.detect(v);
              if (codes?.length && codes[0].rawValue) {
                handleDecoded(String(codes[0].rawValue));
              }
            } catch {
              // ignore frame detection error
            }
          }, 260);
        }
      } catch {
        if (!mounted) return;
        setCameraErr(true);
        setLaserState('fail');
        setStatus('Camera blocked or unavailable. Upload barcode photo or type below.');
      }
    })();

    return () => {
      mounted = false;
      if (bdTimer) clearInterval(bdTimer);
      controlsRef.current?.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing, handleDecoded]);

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      const reader = new BrowserMultiFormatReader();
      const res = await reader.decodeFromImageUrl(url);
      if (res?.getText()) {
        handleDecoded(res.getText());
        return;
      }
      setLaserState('fail');
      setStatus('Barcode not detected in image. Try clearer focus.');
      setTimeout(() => setLaserState('idle'), 900);
    } catch {
      setLaserState('fail');
      setStatus('No readable barcode found in photo.');
      setTimeout(() => setLaserState('idle'), 900);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const submitManual = () => {
    const val = manual.trim();
    if (!val) {
      setLaserState('fail');
      setTimeout(() => setLaserState('idle'), 700);
      return;
    }
    handleDecoded(val);
    setManual('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-5 tactile-card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-emerald-500" />
            {multi ? 'Scan Barcodes' : 'Scan Carton Barcode'}
          </h3>
          <div className="flex items-center gap-1">
            {!cameraErr && (
              <button
                type="button"
                onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
                title="Switch Camera"
                className="w-8 h-8 rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {!cameraErr && (
          <div className="relative aspect-[4/3] bg-black rounded-xl overflow-hidden mb-3">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div
              className={`absolute left-[12%] right-[12%] top-[24%] bottom-[24%] border-2 rounded-xl transition-all ${
                laserState === 'hit'
                  ? 'border-emerald-400 laser-hit'
                  : laserState === 'fail'
                    ? 'border-rose-500 laser-fail'
                    : 'border-white/85'
              }`}
            >
              <div className="laser-beam" />
            </div>
          </div>
        )}

        <p
          className={`text-xs font-semibold mb-3 text-center ${
            laserState === 'hit'
              ? 'text-emerald-600 dark:text-emerald-400'
              : laserState === 'fail'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {status}
        </p>

        <div className="flex gap-2 mb-3">
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitManual()}
            placeholder="Or type barcode manually"
            className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onClick={submitManual}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white font-semibold text-sm"
          >
            Add
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => imgInputRef.current?.click()}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-xs text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5"
          >
            <ImageUp className="w-4 h-4" /> Scan Photo File
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm"
          >
            Done
          </button>
        </div>
        <input
          ref={imgInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImageFile}
        />
      </div>
    </div>
  );
};

interface AnnotateModalProps {
  src: string;
  onSave: (newSrc: string) => void;
  onClose: () => void;
}

export const AnnotateModal: React.FC<AnnotateModalProps> = ({ src, onSave, onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<'pen' | 'circle' | 'arrow' | 'text' | 'crop'>('pen');
  const [cropAspect, setCropAspect] = useState<'free' | '1:1' | '16:9'>('free');
  const [cropBox, setCropBox] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null
  );
  const [curSrc, setCurSrc] = useState(src);
  const historyRef = useRef<ImageData[]>([]);
  const baseShotRef = useRef<ImageData | null>(null);
  const draggingRef = useRef(false);
  const startPosRef = useRef<[number, number]>([0, 0]);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 1, h: 1 });

  useEffect(() => {
    const im = new Image();
    im.onload = () => {
      const cv = canvasRef.current;
      if (!cv) return;
      cv.width = im.width;
      cv.height = im.height;
      setDims({ w: im.width, h: im.height });
      const ctx = cv.getContext('2d')!;
      ctx.drawImage(im, 0, 0);
      historyRef.current = [ctx.getImageData(0, 0, cv.width, cv.height)];
      setCropBox(null);
    };
    im.src = curSrc;
  }, [curSrc]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const cv = canvasRef.current!;
    const rect = cv.getBoundingClientRect();
    return [
      Math.max(0, Math.min(cv.width, ((e.clientX - rect.left) * cv.width) / rect.width)),
      Math.max(0, Math.min(cv.height, ((e.clientY - rect.top) * cv.height) / rect.height)),
    ];
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d')!;
    const [x, y] = getPos(e);

    if (tool === 'crop') {
      cv.setPointerCapture(e.pointerId);
      draggingRef.current = true;
      startPosRef.current = [x, y];
      setCropBox({ x, y, w: 0, h: 0 });
      return;
    }

    const strokeW = Math.max(4, Math.round(cv.width / 160));
    ctx.strokeStyle = '#ef4444';
    ctx.fillStyle = '#ef4444';
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';

    if (tool === 'text') {
      const label = window.prompt('Enter label text:');
      if (!label) return;
      const fs = Math.max(22, Math.round(cv.width / 24));
      ctx.font = `700 ${fs}px sans-serif`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(x - 6, y - fs, tw + 12, fs + 10);
      ctx.fillStyle = '#dc2626';
      ctx.fillText(label, x, y);
      historyRef.current.push(ctx.getImageData(0, 0, cv.width, cv.height));
      return;
    }

    cv.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    startPosRef.current = [x, y];
    baseShotRef.current = ctx.getImageData(0, 0, cv.width, cv.height);
    if (tool === 'pen') {
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current || !canvasRef.current) return;
    const cv = canvasRef.current;
    const [x, y] = getPos(e);
    const [sx, sy] = startPosRef.current;

    if (tool === 'crop') {
      let rx = Math.min(sx, x);
      let ry = Math.min(sy, y);
      let rw = Math.abs(x - sx);
      let rh = Math.abs(y - sy);
      if (cropAspect === '1:1') {
        const side = Math.min(rw, rh);
        rw = side;
        rh = side;
        rx = x >= sx ? sx : sx - side;
        ry = y >= sy ? sy : sy - side;
      } else if (cropAspect === '16:9') {
        rh = rw * (9 / 16);
        if (ry + rh > cv.height) {
          rh = cv.height - ry;
          rw = rh * (16 / 9);
        }
      }
      setCropBox({
        x: Math.max(0, rx),
        y: Math.max(0, ry),
        w: Math.min(cv.width - Math.max(0, rx), rw),
        h: Math.min(cv.height - Math.max(0, ry), rh),
      });
      return;
    }

    const ctx = cv.getContext('2d')!;
    if (tool === 'pen') {
      ctx.lineTo(x, y);
      ctx.stroke();
      return;
    }

    if (baseShotRef.current) ctx.putImageData(baseShotRef.current, 0, 0);
    ctx.beginPath();
    if (tool === 'circle') {
      ctx.ellipse(
        (sx + x) / 2,
        (sy + y) / 2,
        Math.abs(x - sx) / 2,
        Math.abs(y - sy) / 2,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    } else if (tool === 'arrow') {
      const a = Math.atan2(y - sy, x - sx);
      const h = Math.max(18, cv.width / 34);
      ctx.moveTo(sx, sy);
      ctx.lineTo(x, y);
      ctx.lineTo(x - h * Math.cos(a - 0.5), y - h * Math.sin(a - 0.5));
      ctx.moveTo(x, y);
      ctx.lineTo(x - h * Math.cos(a + 0.5), y - h * Math.sin(a + 0.5));
      ctx.stroke();
    }
  };

  const handleUp = () => {
    if (!draggingRef.current || !canvasRef.current) return;
    draggingRef.current = false;
    if (tool === 'crop') return;
    const cv = canvasRef.current;
    historyRef.current.push(cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height));
  };

  const applyCrop = () => {
    const cv = canvasRef.current;
    if (!cv || !cropBox || cropBox.w < 20 || cropBox.h < 20) return;
    const out = document.createElement('canvas');
    out.width = Math.round(cropBox.w);
    out.height = Math.round(cropBox.h);
    out
      .getContext('2d')!
      .drawImage(
        cv,
        cropBox.x,
        cropBox.y,
        cropBox.w,
        cropBox.h,
        0,
        0,
        out.width,
        out.height
      );
    setCurSrc(out.toDataURL('image/jpeg', 0.9));
    setCropBox(null);
    setTool('pen');
  };

  const undo = () => {
    const cv = canvasRef.current;
    if (!cv || historyRef.current.length <= 1) return;
    historyRef.current.pop();
    cv.getContext('2d')!.putImageData(historyRef.current[historyRef.current.length - 1], 0, 0);
  };

  const rotate = async (deg: number) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const rotated = await rotateDataUrl(cv.toDataURL('image/jpeg', 0.9), deg);
    setCurSrc(rotated);
  };

  const finish = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    let out = cv.toDataURL('image/jpeg', 0.8);
    if (out.length > 680000) out = cv.toDataURL('image/jpeg', 0.58);
    onSave(out);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-4 tactile-card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Edit &amp; Annotate Photo
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-2">
          {[
            ['pen', 'Pen', Pen],
            ['circle', 'Circle', Circle],
            ['arrow', 'Arrow', MoveUpRight],
            ['text', 'Text', Type],
            ['crop', 'Crop', Crop],
          ].map(([k, l, Icon]: any) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setTool(k);
                if (k !== 'crop') setCropBox(null);
              }}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 border ${
                tool === k
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {l}
            </button>
          ))}
          <button
            type="button"
            onClick={() => rotate(-90)}
            title="Rotate Left"
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => rotate(90)}
            title="Rotate Right"
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={undo}
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
          >
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </button>
        </div>

        {tool === 'crop' && (
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-2.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold text-amber-800 dark:text-amber-200 mr-1">
                Aspect:
              </span>
              {(['free', '1:1', '16:9'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setCropAspect(a)}
                  className={`px-2 py-1 rounded text-[11px] font-bold ${
                    cropAspect === a
                      ? 'bg-amber-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {a.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!cropBox || cropBox.w < 20}
              onClick={applyCrop}
              className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-40"
            >
              Apply Crop
            </button>
          </div>
        )}

        <div className="max-h-[54vh] overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-950 flex items-center justify-center mb-3 p-1">
          <div className="relative inline-block max-w-full max-h-[52vh]">
            <canvas
              ref={canvasRef}
              onPointerDown={handleDown}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
              onPointerCancel={handleUp}
              className="max-w-full max-h-[52vh] block object-contain touch-none cursor-crosshair"
            />
            {tool === 'crop' && cropBox && cropBox.w > 2 && cropBox.h > 2 && (
              <div
                style={{
                  left: `${(cropBox.x / dims.w) * 100}%`,
                  top: `${(cropBox.y / dims.h) * 100}%`,
                  width: `${(cropBox.w / dims.w) * 100}%`,
                  height: `${(cropBox.h / dims.h) * 100}%`,
                }}
                className="absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.48)] pointer-events-none"
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 font-semibold text-sm text-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={finish}
            className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-sm flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4" /> Done
          </button>
        </div>
      </div>
    </div>
  );
};

interface LightboxModalProps {
  src: string;
  caption?: string;
  onClose: () => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({ src, caption, onClose }) => {
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xs flex flex-col items-center justify-center p-4"
    >
      <img
        src={src}
        alt={caption || 'Photo'}
        onClick={(e) => e.stopPropagation()}
        className="max-w-full max-h-[82vh] rounded-xl object-contain"
      />
      {caption && (
        <p className="text-white text-sm mt-3 text-center max-w-lg">{caption}</p>
      )}
      <button
        type="button"
        onClick={onClose}
        className="mt-4 min-h-[40px] px-5 rounded-xl bg-white/15 text-white text-sm font-semibold hover:bg-white/25"
      >
        <Minus className="w-4 h-4 inline mr-1" /> Close
      </button>
    </div>
  );
};
