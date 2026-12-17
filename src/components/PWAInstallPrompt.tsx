import { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

const DISMISS_SESSION_KEY = 'hcds_pwa_banner_dismissed_v1';

interface PWAInstallButtonProps {
  variant?: 'header-dark' | 'header-light';
}

/**
 * Compact header install button:
 * - Chromium (Android / Windows / macOS): 1-tap native install via beforeinstallprompt.
 * - iOS / iPadOS (Safari): opens compact "Share -> Thêm vào MH chính" guide.
 * - Standalone mode (already installed): hidden completely.
 */
export function PWAInstallButton({ variant = 'header-dark' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const buttonClass =
    variant === 'header-light'
      ? 'px-3 py-1.5 min-h-[40px] sm:min-h-[34px] rounded-full bg-white/96 hover:bg-white border border-white shadow-[0_4px_12px_rgba(14,74,132,0.16)] text-[#0D3478] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : 'px-3 py-2 min-h-[44px] sm:min-h-[40px] rounded-full bg-white/14 hover:bg-white/24 text-white border border-sky-200/40 text-xs sm:text-sm font-display font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      {isInstallable ? (
        <button
          type="button"
          onClick={() => void install()}
          aria-label="Cài đặt ứng dụng Hộ Chiếu Đọc Sách"
          className={buttonClass}
        >
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Cài đặt ứng dụng</span>
          <span className="sm:hidden">Cài app</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Hướng dẫn cài đặt trên iPhone và iPad"
          className={buttonClass}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Cài đặt iOS</span>
          <span className="sm:hidden">Cài app</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hướng dẫn cài đặt ứng dụng trên iPhone hoặc iPad"
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white border-2 border-[#BFDBFE] shadow-2xl p-5 text-[#0B224C] space-y-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png?v=9"
                  alt=""
                  className="w-12 h-12 rounded-xl border border-slate-200 shadow-xs shrink-0"
                />
                <div>
                  <h3 className="font-display text-base font-extrabold text-[#08307E] leading-tight">
                    Cài đặt trên iPhone / iPad
                  </h3>
                  <p className="text-[11px] text-slate-500">Mở toàn màn hình như app thật</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Đóng hướng dẫn"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="space-y-2 text-xs sm:text-sm text-slate-700 bg-[#F4FAFF] rounded-2xl p-3.5 border border-[#DBEAFE]">
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#08307E] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <span>
                  Bấm biểu tượng <strong>Chia sẻ</strong>{' '}
                  <Share className="inline w-4 h-4 text-[#1D4ED8] -mt-0.5" aria-hidden="true" />{' '}
                  trên thanh Safari
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#08307E] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  Chọn <strong>&ldquo;Thêm vào MH chính&rdquo;</strong>{' '}
                  <PlusSquare className="inline w-4 h-4 text-[#1D4ED8] -mt-0.5" aria-hidden="true" />
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#08307E] hover:bg-[#0A3E9E] text-white font-display text-sm font-bold cursor-pointer transition-colors"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Compact, dismissible floating smart banner placed neatly in bottom corner so main content stays clear.
 * Automatically hidden in standalone mode or when neither installable nor iOS Safari.
 */
export function PWAInstallBanner({ hidden = false }: { hidden?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (hidden || isInstalled || dismissed) return null;
  if (!isInstallable && !isIOS) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } catch {
      // ignore storage failure
    }
  };

  return (
    <aside
      aria-label="Gợi ý cài đặt ứng dụng"
      className="no-print fixed bottom-20 md:bottom-4 right-3 left-3 sm:left-auto sm:right-4 sm:max-w-[340px] z-30 rounded-2xl bg-[#08307E]/96 backdrop-blur-md text-white border border-sky-200/35 shadow-[0_12px_32px_rgba(4,20,58,0.42)] px-3.5 py-3"
    >
      <div className="flex items-start gap-2.5">
        <img
          src="/pwa-192x192.png?v=9"
          alt=""
          className="w-12 h-12 rounded-xl border border-amber-300/60 shrink-0 shadow-xs"
        />

        <div className="flex-1 min-w-0">
          <p className="font-display text-xs sm:text-[13px] font-extrabold text-[#FFE57F] leading-snug">
            Cài đặt Hộ Chiếu Đọc Sách
          </p>

          {isInstallable ? (
            <>
              <p className="text-[11px] text-sky-100/90 leading-snug mt-0.5">
                Mở nhanh toàn màn hình trên điện thoại và máy tính.
              </p>
              <button
                type="button"
                onClick={() => void install()}
                className="mt-2 min-h-[44px] px-4 py-1.5 rounded-full bg-gradient-to-b from-[#FFF199] via-[#FDBB2D] to-[#F59E0B] hover:brightness-105 text-[#0B224C] border border-[#FFFCE0] text-xs font-display font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cài đặt ứng dụng</span>
              </button>
            </>
          ) : (
            <p className="text-[11px] text-sky-100/95 leading-relaxed mt-0.5">
              Bấm biểu tượng{' '}
              <strong className="text-white inline-flex items-center gap-0.5">
                Chia sẻ <Share className="w-3 h-3 inline text-[#FFE57F]" aria-hidden="true" />
              </strong>{' '}
              rồi chọn <strong className="text-[#FFE57F]">&ldquo;Thêm vào MH chính&rdquo;</strong>.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Đóng thông báo cài đặt"
          className="min-w-[44px] min-h-[44px] -mt-1 -mr-1 flex items-center justify-center rounded-lg text-sky-200/80 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}

/**
 * Lightweight offline notice only displayed when device loses connectivity.
 */
export function OfflineStatusBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-20 md:bottom-3 left-3 z-30 rounded-full bg-amber-500 text-white px-3.5 py-1.5 text-xs font-bold shadow-lg inline-flex items-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Đang ngoại tuyến — đang dùng dữ liệu đã lưu</span>
    </div>
  );
}
