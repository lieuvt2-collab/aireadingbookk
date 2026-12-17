import { useEffect, useState, type FormEvent } from 'react';
import { Save, X } from 'lucide-react';
import type { CitizenProfile, StudentGender } from '../types/passport';
import {
  BOY_READER_PORTRAIT,
  GIRL_READER_PORTRAIT,
  getCurrentSchoolYear,
  resolveCitizenGender,
} from '../data/passportStore';

interface EditProfileModalProps {
  open: boolean;
  citizen: CitizenProfile;
  allowFullNameEdit?: boolean;
  onClose: () => void;
  onSave: (patch: {
    fullName?: string;
    className: string;
    schoolYear: string;
    nickname: string;
    favoriteGenre: string;
    gender: StudentGender;
  }) => void;
}

export function EditProfileModal({
  open,
  citizen,
  allowFullNameEdit = false,
  onClose,
  onSave,
}: EditProfileModalProps) {
  const [fullName, setFullName] = useState(citizen.fullName);
  const [className, setClassName] = useState(citizen.className);
  const [schoolYear, setSchoolYear] = useState(citizen.schoolYear);
  const [nickname, setNickname] = useState(citizen.nickname);
  const [favoriteGenre, setFavoriteGenre] = useState(citizen.favoriteGenre);
  const [gender, setGender] = useState<StudentGender>(() => resolveCitizenGender(citizen));

  useEffect(() => {
    if (open) {
      setFullName(citizen.fullName);
      setClassName(citizen.className);
      setSchoolYear(citizen.schoolYear);
      setNickname(citizen.nickname);
      setFavoriteGenre(citizen.favoriteGenre);
      setGender(resolveCitizenGender(citizen));
    }
  }, [open, citizen]);

  if (!open) return null;

  const yearPresets = ['2025-2026', '2026-2027', '2027-2028'];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave({
      fullName: allowFullNameEdit ? fullName.trim() : undefined,
      className: className.trim(),
      schoolYear: schoolYear.trim() || getCurrentSchoolYear(),
      nickname: nickname.trim(),
      favoriteGenre: favoriteGenre.trim(),
      gender,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chỉnh sửa thông tin Hộ chiếu"
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
    >
      <div className="passport-paper w-full max-w-lg rounded-xl border border-[#D4CBB8] shadow-xl overflow-hidden max-h-[94dvh] flex flex-col">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E3DCCD] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold text-[#1E3A8A]">
              Chỉnh sửa thông tin Hộ chiếu
            </h2>
            <p className="font-mono text-xs text-slate-500">ID: {citizen.citizenId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại chỉnh sửa thông tin"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-[#EAE3D3]/60 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {allowFullNameEdit && (
            <div>
              <label
                htmlFor="edit-full-name"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Họ và tên <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#CFC6B4] bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>
          )}

          {/* Gender & Interface Illustration Selector (Nam / Nữ) */}
          <div>
            <span className="block text-xs font-semibold text-slate-800 mb-1.5">
              Giới tính &amp; Ảnh giao diện <span className="text-rose-600">*</span>
            </span>
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  id: 'male' as const,
                  label: 'Nam',
                  caption: 'Ảnh bìa & đại diện bạn nam',
                  img: BOY_READER_PORTRAIT,
                  activeRing: 'border-[#1D4ED8] bg-blue-50/80 ring-2 ring-[#1D4ED8]/25',
                },
                {
                  id: 'female' as const,
                  label: 'Nữ',
                  caption: 'Ảnh bìa & đại diện bạn nữ',
                  img: GIRL_READER_PORTRAIT,
                  activeRing: 'border-[#DB2777] bg-pink-50/80 ring-2 ring-[#DB2777]/25',
                },
              ].map((opt) => {
                const active = gender === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGender(opt.id)}
                    aria-pressed={active}
                    className={`p-2.5 rounded-xl border-2 text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                      active ? opt.activeRing : 'border-[#D8D0C0] bg-white hover:bg-[#F3EFE4]/60'
                    }`}
                  >
                    <img
                      src={opt.img}
                      alt={opt.label}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border-2 border-[#FACC15] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900">{opt.label}</p>
                      <p className="text-[10.5px] text-slate-500 leading-tight">{opt.caption}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-class-name"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Lớp học
              </label>
              <input
                id="edit-class-name"
                type="text"
                maxLength={30}
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="Ví dụ: 5A1"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#CFC6B4] bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-school-year"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Năm học <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-school-year"
                type="text"
                required
                maxLength={30}
                value={schoolYear}
                onChange={(e) => setSchoolYear(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#CFC6B4] bg-white font-mono text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {yearPresets.map((preset) => {
              const active = schoolYear.trim() === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSchoolYear(preset)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                      : 'bg-white text-slate-700 border-[#D8D0C0] hover:bg-[#F3EFE4]'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-nickname"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Biệt danh đọc sách <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-nickname"
                type="text"
                required
                maxLength={50}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#CFC6B4] bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-favorite-genre"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Thể loại yêu thích <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-favorite-genre"
                type="text"
                required
                maxLength={60}
                value={favoriteGenre}
                onChange={(e) => setFavoriteGenre(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#CFC6B4] bg-white text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Mọi thay đổi sẽ tự động đồng bộ vào Hộ chiếu, Danh sách trường và Bảng xếp hạng Top 5 (giữ nguyên toàn bộ sách đã đọc và điểm số).
          </p>

          <div className="pt-3 border-t border-[#E3DCCD] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 min-h-[44px] rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 min-h-[44px] rounded-lg bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold hover:bg-[#172E6E] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>Lưu thay đổi</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
