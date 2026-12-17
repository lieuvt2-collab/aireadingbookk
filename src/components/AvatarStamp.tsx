import { useState } from 'react';
import { BookOpen, Compass, Feather, Globe, Sparkles, Star } from 'lucide-react';
import type { AvatarStampId } from '../types/passport';

interface AvatarStampProps {
  stamp: AvatarStampId;
  photoUrl?: string;
  altName: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const STAMP_STYLE: Record<
  AvatarStampId,
  { bg: string; fg: string; ring: string }
> = {
  book: { bg: 'bg-[#1E40AF]', fg: 'text-[#FDE68A]', ring: 'border-[#F59E0B]' },
  compass: { bg: 'bg-[#17306B]', fg: 'text-[#FCD34D]', ring: 'border-[#F59E0B]' },
  owl: { bg: 'bg-[#2C4251]', fg: 'text-[#FDE68A]', ring: 'border-[#F59E0B]' },
  star: { bg: 'bg-[#9A3412]', fg: 'text-[#FDE68A]', ring: 'border-[#F59E0B]' },
  quill: { bg: 'bg-[#166534]', fg: 'text-[#FDE68A]', ring: 'border-[#F59E0B]' },
  globe: { bg: 'bg-[#1D4ED8]', fg: 'text-[#FEF08A]', ring: 'border-[#F59E0B]' },
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg' | 'xl', { box: string; icon: string }> = {
  sm: { box: 'w-10 h-10', icon: 'w-4 h-4' },
  md: { box: 'w-14 h-14', icon: 'w-6 h-6' },
  lg: { box: 'w-20 h-20', icon: 'w-8 h-8' },
  xl: { box: 'w-[104px] h-[104px] sm:w-[114px] sm:h-[114px]', icon: 'w-10 h-10' },
};

export function AvatarStamp({
  stamp,
  photoUrl,
  altName,
  size = 'md',
}: AvatarStampProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const style = STAMP_STYLE[stamp] ?? STAMP_STYLE.book;
  const dims = SIZE_CLASSES[size];

  if (photoUrl && !imgFailed) {
    return (
      <div
        className={`${dims.box} rounded-full overflow-hidden border-[3.5px] border-[#F4C44E] shadow-[0_4px_12px_rgba(244,196,78,0.28)] shrink-0 bg-[#FFF2B8]`}
      >
        <img
          src={photoUrl}
          alt={`Ảnh hộ chiếu của ${altName}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover scale-[1.04]"
        />
      </div>
    );
  }

  const renderIcon = () => {
    switch (stamp) {
      case 'compass':
        return <Compass className={dims.icon} aria-hidden="true" />;
      case 'owl':
        return <Sparkles className={dims.icon} aria-hidden="true" />;
      case 'star':
        return <Star className={dims.icon} aria-hidden="true" />;
      case 'quill':
        return <Feather className={dims.icon} aria-hidden="true" />;
      case 'globe':
        return <Globe className={dims.icon} aria-hidden="true" />;
      case 'book':
      default:
        return <BookOpen className={dims.icon} aria-hidden="true" />;
    }
  };

  return (
    <div
      className={`${dims.box} ${style.bg} ${style.fg} border-[3px] ${style.ring} rounded-full flex items-center justify-center shrink-0 shadow-sm`}
      aria-label={`Biểu tượng hộ chiếu của ${altName}`}
    >
      {renderIcon()}
    </div>
  );
}
