import { Award, BookMarked, Shield } from 'lucide-react';
import type { LeaderboardData } from '../types/passport';
import { AvatarStamp } from './AvatarStamp';

interface LeaderboardCardProps {
  data: LeaderboardData;
  currentCitizenId?: string;
  onOpenAdmin?: () => void;
}

export function LeaderboardCard({
  data,
  currentCitizenId,
  onOpenAdmin,
}: LeaderboardCardProps) {
  const entries = data.allTime.entries;

  return (
    <section
      aria-label="Bảng xếp hạng Top 5 Reader FSC"
      className="bg-white/96 rounded-[24px] border border-[#DCEBFA] shadow-[0_8px_24px_rgba(18,58,128,0.1)] p-5 sm:p-6 h-full flex flex-col"
    >
      <div className="pb-4 border-b border-slate-100">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#143772]">
              Top 5 Reader FSC
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
              Vinh danh 5 bạn đọc nhiều sách nhất
            </p>
          </div>
          <Award className="w-6 h-6 text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="py-10 text-center my-auto px-2">
          <BookMarked className="w-8 h-8 text-slate-400 mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm text-slate-700 font-medium">
            Chưa có sách được xác nhận trên bảng xếp hạng.
          </p>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            Hãy là Reader FSC đầu tiên hoàn thành thử thách đọc hiểu để ghi danh lên bảng vàng.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-[#EAE3D5] mt-2 flex-1">
          {entries.map((entry) => {
            const isCurrent =
              Boolean(currentCitizenId) &&
              entry.citizenId.toUpperCase() === currentCitizenId?.toUpperCase();
            return (
              <li
                key={entry.citizenId}
                className={`py-3 px-2.5 rounded-lg transition-colors flex items-center justify-between gap-3 ${
                  isCurrent ? 'bg-blue-50/80' : 'hover:bg-[#F3EFE4]/75'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0 ${
                      entry.rank === 1
                        ? 'bg-[#D4AF37] text-slate-950'
                        : entry.rank === 2
                          ? 'bg-slate-300 text-slate-900'
                          : entry.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-[#EAE3D3] text-slate-700'
                    }`}
                  >
                    #{entry.rank}
                  </span>
                  <AvatarStamp
                    stamp={entry.avatarStamp}
                    photoUrl={entry.avatarPhoto}
                    altName={entry.fullName}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {entry.fullName}
                    </p>
                    <p className="text-xs text-slate-600 truncate">
                      <span>Lớp {entry.className}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{entry.nickname}</span>
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-bold text-[#1E3A8A] tabular-nums">
                    {entry.bookCount} cuốn
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                    TB {entry.avgQuizScore}%
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {onOpenAdmin && (
        <div className="pt-4 mt-4 border-t border-[#E3DCCD] flex items-center justify-between gap-3 text-xs text-slate-600">
          <span>Xếp hạng theo số sách đã đọc</span>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2 -mr-2 font-semibold text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Quản trị & Thống kê</span>
          </button>
        </div>
      )}
    </section>
  );
}
