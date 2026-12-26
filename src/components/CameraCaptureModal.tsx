import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';
import { compressImageFile } from '../lib/imageUtils';
import type { LocalAttachmentDraft } from '../types/form';

interface CameraCaptureModalProps {
  isOpen: boolean;
  kind: 'id_card' | 'personal_photo';
  onClose: () => void;
  onCaptured: (photo: LocalAttachmentDraft) => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  kind,
  onClose,
  onCaptured,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    kind === 'personal_photo' ? 'user' : 'environment'
  );
  const [cameraError, setCameraError] = useState('');
  const [starting, setStarting] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError('');
      setStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('ئەم وێبگەڕە پشتگیری کامێرای ڕاستەوخۆ ناکات. دەتوانیت لە ڕێگەی دوگمەی خوارەوە کامێرای مۆبایل بکەیتەوە.');
        setStarting(false);
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 960 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available camera if facingMode is unsupported
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch {
        setCameraError(
          'نەتوانرا دەستگەیشتن بە کامێرا بکرێت. تکایە مۆڵەتی کامێرا بدە یان لە ڕێگەی دوگمەی خوارەوە کامێرای ئامێرەکەت بەکاربهێنە.'
        );
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (isOpen) {
      const initialMode = kind === 'personal_photo' ? 'user' : 'environment';
      setFacingMode(initialMode);
      void startCamera(initialMode);
    } else {
      stopStream();
    }
    return () => {
      stopStream();
    };
  }, [isOpen, kind, startCamera, stopStream]);

  const handleFlipCamera = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    void startCamera(nextMode);
  };

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    setCapturing(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
      );
      if (!blob) return;

      const fileName =
        kind === 'personal_photo'
          ? `personal-camera-${Date.now()}.jpg`
          : `id-camera-${Date.now()}.jpg`;
      const file = new File([blob], fileName, { type: 'image/jpeg' });
      const compressed = await compressImageFile(
        file,
        kind,
        kind === 'personal_photo' ? 760 : 1100
      );

      stopStream();
      onCaptured(compressed);
      onClose();
    } catch {
      setCameraError('کێشەیەک لە گرتنی وێنەکەدا ڕوویدا، تکایە دووبارە هەوڵ بدەوە.');
    } finally {
      setCapturing(false);
    }
  };

  const handleNativeCameraFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturing(true);
    try {
      const compressed = await compressImageFile(
        file,
        kind,
        kind === 'personal_photo' ? 760 : 1100
      );
      stopStream();
      onCaptured(compressed);
      onClose();
    } catch {
      setCameraError('نەتوانرا وێنەکە بپارێزرێت، تکایە دووبارە هەوڵ بدەوە.');
    } finally {
      setCapturing(false);
      e.target.value = '';
    }
  };

  if (!isOpen) return null;

  return (
    <div
      dir="rtl"
      className="no-print fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white border border-neutral-300 rounded-t-xl sm:rounded-lg w-full max-w-lg overflow-hidden">
        <div className="px-4 py-3.5 border-b border-neutral-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-neutral-900">
            {kind === 'personal_photo'
              ? 'گرتنی وێنەی کەسی بە کامێرا'
              : 'گرتنی وێنەی ناسنامە بە کامێرا'}
          </h3>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="داخستن"
            className="p-2 text-neutral-500 hover:text-neutral-900 rounded cursor-pointer"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture={kind === 'personal_photo' ? 'user' : 'environment'}
            onChange={handleNativeCameraFallback}
            className="hidden"
          />

          {cameraError ? (
            <div className="bg-neutral-50 border border-neutral-200 rounded-md p-5 text-center space-y-3">
              <p className="text-xs font-medium text-neutral-700 leading-relaxed">{cameraError}</p>
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2 text-sm sm:text-xs font-semibold text-white bg-[#A97250] hover:bg-[#915E3F] rounded-md cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                کردنەوەی کامێرای ئامێرەکە
              </button>
            </div>
          ) : (
            <div className="relative bg-neutral-950 rounded-md overflow-hidden aspect-[4/3] flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white text-xs font-medium">
                  کردنەوەی کامێرا...
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              {!cameraError && (
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  disabled={starting || capturing}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  گۆڕینی کامێرا
                </button>
              )}
              <button
                type="button"
                onClick={() => nativeCameraInputRef.current?.click()}
                disabled={capturing}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-semibold text-neutral-700 bg-white border border-neutral-300 hover:bg-neutral-50 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                کامێرای مۆبایل
              </button>
            </div>

            {!cameraError && (
              <button
                type="button"
                onClick={() => void handleCapture()}
                disabled={starting || capturing}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2 text-sm sm:text-xs font-bold text-white bg-[#A97250] hover:bg-[#915E3F] disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                {capturing ? 'چاوەڕوانبە...' : 'وێنەگرتن'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
