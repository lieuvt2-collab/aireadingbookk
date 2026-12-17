import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, Trash2, Upload, X } from 'lucide-react';
import type { AvatarStampId } from '../types/passport';
import {
  AVATAR_STAMP_OPTIONS,
  BOY_READER_PORTRAIT,
  GIRL_READER_PORTRAIT,
} from '../data/passportStore';
import { AvatarStamp } from './AvatarStamp';

interface AvatarModalProps {
  open: boolean;
  fullName: string;
  currentStamp: AvatarStampId;
  currentPhotoUrl?: string;
  onClose: () => void;
  onSaveAvatar: (payload: { avatarStamp: AvatarStampId; avatarPhoto: string | null }) => void;
}

function cropToSquareDataUrl(source: HTMLImageElement | HTMLVideoElement, sw: number, sh: number): string {
  const size = 240;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo khung xử lý ảnh.');

  const minSide = Math.min(sw, sh);
  const sx = Math.floor((sw - minSide) / 2);
  const sy = Math.floor((sh - minSide) / 2);
  ctx.drawImage(source, sx, sy, minSide, minSide, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.82);
}

export function AvatarModal({
  open,
  fullName,
  currentStamp,
  currentPhotoUrl,
  onClose,
  onSaveAvatar,
}: AvatarModalProps) {
  const [selectedStamp, setSelectedStamp] = useState<AvatarStampId>(currentStamp);
  const [photoPreview, setPhotoPreview] = useState<string | null>(currentPhotoUrl ?? null);
  const [cameraActive, setCameraActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (open) {
      setSelectedStamp(currentStamp);
      setPhotoPreview(currentPhotoUrl ?? null);
      setErrorMsg(null);
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, currentStamp, currentPhotoUrl]);

  if (!open) return null;

  const handleStartCamera = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Trình duyệt hiện tại không hỗ trợ mở camera trực tiếp. Bạn hãy chọn ảnh từ máy nhé.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setErrorMsg('Chưa thể bật camera trên thiết bị này. Bạn có thể chọn ảnh có sẵn từ máy tính hoặc điện thoại.');
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setErrorMsg('Camera chưa sẵn sàng hình ảnh. Vui lòng đợi một giây rồi thử chụp lại.');
      return;
    }
    try {
      const dataUrl = cropToSquareDataUrl(video, video.videoWidth, video.videoHeight);
      setPhotoPreview(dataUrl);
      stopCamera();
    } catch {
      setErrorMsg('Không thể chụp ảnh từ camera.');
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Dung lượng ảnh phải nhỏ hơn 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const dataUrl = cropToSquareDataUrl(img, img.naturalWidth, img.naturalHeight);
          setPhotoPreview(dataUrl);
          stopCamera();
        } catch {
          setErrorMsg('Không thể xử lý tệp ảnh đã chọn.');
        }
      };
      img.onerror = () => setErrorMsg('Vui lòng chọn tệp ảnh JPG, PNG hoặc WebP hợp lệ.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    stopCamera();
    onSaveAvatar({ avatarStamp: selectedStamp, avatarPhoto: photoPreview });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cập nhật ảnh đại diện Hộ chiếu"
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="passport-paper w-full max-w-lg rounded-xl border border-[#D4CBB8] shadow-xl overflow-hidden max-h-[94dvh] flex flex-col">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E3DCCD] flex items-center justify-between gap-4 shrink-0">
          <h2 className="font-display text-lg font-bold text-[#1E3A8A]">
            Ảnh đại diện & Biểu tượng Hộ chiếu
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ ảnh đại diện"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-[#EAE3D3]/60 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5 flex-1 overflow-y-auto">
          <div className="flex flex-col min-[400px]:flex-row items-center min-[400px]:items-start gap-4">
            <AvatarStamp
              stamp={selectedStamp}
              photoUrl={photoPreview ?? undefined}
              altName={fullName}
              size="lg"
            />
            <div className="space-y-1.5 text-center min-[400px]:text-left">
              <p className="text-sm font-semibold text-slate-900">{fullName}</p>
              <p className="text-xs text-slate-600">
                {photoPreview
                  ? 'Đang dùng ảnh đại diện cá nhân'
                  : 'Đang dùng biểu tượng con dấu Hộ chiếu'}
              </p>
              <div className="flex flex-wrap justify-center min-[400px]:justify-start gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 min-h-[44px] rounded-md border border-[#CFC6B4] bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Chọn ảnh từ máy</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartCamera}
                  className="px-3.5 py-2 min-h-[44px] rounded-md border border-[#CFC6B4] bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mở camera</span>
                </button>
                {photoPreview && (
                  <button
                    type="button"
                    onClick={() => setPhotoPreview(null)}
                    className="px-3 py-2 min-h-[44px] rounded-md text-xs font-medium text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Gỡ ảnh</span>
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          {cameraActive && (
            <div className="space-y-3 rounded-lg border border-[#D4CBB8] bg-slate-900 p-3">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full max-h-60 rounded object-cover"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-3 py-1.5 rounded-md bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Hủy camera
                </button>
                <button
                  type="button"
                  onClick={handleCapturePhoto}
                  className="px-4 py-1.5 rounded-md bg-[#D4AF37] text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Chụp ảnh ngay
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-800">
              Chọn nhanh ảnh chân dung bạn đọc (Nam / Nữ):
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                {
                  label: 'Bạn đọc Nam',
                  caption: 'Nhân vật nam đọc sách',
                  src: BOY_READER_PORTRAIT,
                  activeClass: 'border-[#1D4ED8] bg-blue-50/80 ring-2 ring-[#1D4ED8]/25',
                },
                {
                  label: 'Bạn đọc Nữ',
                  caption: 'Nhân vật nữ đọc sách',
                  src: GIRL_READER_PORTRAIT,
                  activeClass: 'border-[#DB2777] bg-pink-50/80 ring-2 ring-[#DB2777]/25',
                },
              ].map((preset) => {
                const active = photoPreview === preset.src;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPhotoPreview(preset.src)}
                    className={`p-2.5 rounded-xl border-2 text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                      active ? preset.activeClass : 'border-[#D8D0C0] bg-white hover:bg-[#F3EFE4]/60'
                    }`}
                  >
                    <img
                      src={preset.src}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-full object-cover border-2 border-[#FACC15] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{preset.label}</p>
                      <p className="text-[11px] text-slate-500 truncate">{preset.caption}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-800">
              Hoặc chọn con dấu biểu tượng Hộ chiếu:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {AVATAR_STAMP_OPTIONS.map((opt) => {
                const active = !photoPreview && selectedStamp === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSelectedStamp(opt.id);
                      setPhotoPreview(null);
                    }}
                    className={`p-3 rounded-lg border text-left flex items-center gap-2.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1E3A8A] bg-blue-50/70'
                        : 'border-[#D8D0C0] bg-white hover:bg-[#F3EFE4]/60'
                    }`}
                  >
                    <AvatarStamp stamp={opt.id} altName={opt.label} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{opt.caption}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#E3DCCD] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 min-h-[44px] rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 min-h-[44px] rounded-lg bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold hover:bg-[#172E6E] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>Lưu ảnh đại diện</span>
          </button>
        </div>
      </div>
    </div>
  );
}
