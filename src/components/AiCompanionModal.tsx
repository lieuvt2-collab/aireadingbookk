import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Bot, Loader2, Send, Sparkles, X } from 'lucide-react';
import type { CitizenProfile, CitizenStats } from '../types/passport';

const ROBOT_AVATAR_IMG = '/src/assets/images/sidebar_reading_robot_1796870870256.jpg';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface AiCompanionModalProps {
  open: boolean;
  citizen: CitizenProfile;
  stats: CitizenStats;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'Gợi ý 3 cuốn sách hay phù hợp với lớp của mình',
  'Tóm tắt ngắn cuốn Hoàng tử bé (không tiết lộ kết)',
  'Cách viết cảm nhận sách thật hay để Check-in',
  'Giới thiệu sách hay về Bác Hồ và quê hương Việt Nam',
];

export function AiCompanionModal({
  open,
  citizen,
  stats,
  initialPrompt,
  onConsumeInitialPrompt,
  onClose,
}: AiCompanionModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'model',
      text: `Chào ${citizen.fullName}! Mình là Robot AI Thông Minh của AI Reading Passport - Hộ chiếu sách thông minh. Bạn muốn mình gợi ý sách hay trong 6 Tủ sách Book World, tóm tắt tác phẩm hay hỗ trợ viết cảm nhận Check-in không?`,
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || sending) return;

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/ai/reading-companion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: historyForApi,
          studentContext: {
            fullName: citizen.fullName,
            className: citizen.className,
            favoriteGenre: citizen.favoriteGenre,
            totalBooks: stats.totalBooks,
            stageLabel: stats.stage.label,
          },
        }),
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new Error(
          'Trợ lý Robot AI cần kết nối máy chủ AI. Bạn vẫn có thể sử dụng đầy đủ Check-in, Đọc hiểu và Hộ chiếu đọc sách nhé!'
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Robot AI tạm thời chưa trả lời được, bạn thử lại nhé!');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: String(data.reply || ''),
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Không thể kết nối Robot AI lúc này. Bạn vui lòng thử lại sau vài giây nhé!'
      );
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (open && initialPrompt && !sending) {
      const prompt = initialPrompt;
      onConsumeInitialPrompt?.();
      void sendPrompt(prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPrompt]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, sending, open]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendPrompt(input);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Trò chuyện cùng Robot AI Thông Minh"
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-2.5 sm:p-5"
    >
      <div className="bg-white w-full max-w-xl h-[82vh] max-h-[680px] rounded-[24px] border-2 border-[#B3DCFA] shadow-[0_24px_60px_rgba(6,32,64,0.38)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#0A5A6C] via-[#0B4363] to-[#12346B] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#073446] border-2 border-[#FDE047]/80 overflow-hidden shrink-0 flex items-center justify-center shadow-md">
              {!avatarFailed ? (
                <img
                  src={ROBOT_AVATAR_IMG}
                  alt="Robot AI Thông Minh"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover scale-115"
                />
              ) : (
                <Bot className="w-6 h-6 text-[#FDE047]" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-extrabold leading-tight flex items-center gap-1.5">
                <span>Robot AI Thông Minh</span>
                <Sparkles className="w-4 h-4 text-[#FDE047] shrink-0" aria-hidden="true" />
              </h2>
              <p className="text-[11.5px] text-cyan-100/90 truncate">
                Bạn đồng hành gợi ý sách & giải đáp đọc hiểu cho {citizen.fullName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ Robot AI"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-cyan-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3.5 bg-gradient-to-b from-[#F4FAFF] to-[#FFFDF8]">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-full bg-[#0A4D5E] border border-[#FACC15] overflow-hidden shrink-0 flex items-center justify-center">
                    {!avatarFailed ? (
                      <img
                        src={ROBOT_AVATAR_IMG}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover scale-115"
                      />
                    ) : (
                      <Bot className="w-4 h-4 text-[#FDE047]" aria-hidden="true" />
                    )}
                  </div>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-line shadow-xs ${
                    isUser
                      ? 'bg-gradient-to-r from-[#2563EB] to-[#174099] text-white rounded-br-sm font-medium'
                      : 'bg-white border border-[#D9EBFA] text-slate-800 rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-end gap-2.5 justify-start">
              <div className="w-8 h-8 rounded-full bg-[#0A4D5E] border border-[#FACC15] flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-[#FDE047]" aria-hidden="true" />
              </div>
              <div className="rounded-2xl rounded-bl-sm bg-white border border-[#D9EBFA] px-4 py-2.5 text-xs text-slate-600 inline-flex items-center gap-2 shadow-xs">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" aria-hidden="true" />
                <span>Robot AI đang suy nghĩ câu trả lời...</span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Quick suggested questions when conversation just started */}
          {messages.length <= 2 && !sending && (
            <div className="pt-2 space-y-2">
              <p className="text-[11px] font-bold text-slate-500">Gợi ý câu hỏi nhanh:</p>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendPrompt(q)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-white hover:bg-[#FFF9DF] border border-[#CFE4F9] hover:border-[#F59E0B] text-xs font-semibold text-[#103369] text-left transition-colors cursor-pointer shadow-2xs"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="px-4 py-3 bg-white border-t border-[#DCEBFA] flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            placeholder="Nhập câu hỏi về sách, nhân vật, gợi ý đọc..."
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-[#CBDDF4] bg-[#F8FBFF] focus:bg-white text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Gửi câu hỏi cho Robot AI"
            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#0E7490] hover:from-[#1D4ED8] hover:to-[#0C5F76] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Hỏi AI</span>
          </button>
        </form>
      </div>
    </div>
  );
}
