import type { ChallengeVisualMotif, PuzzleSceneTheme } from '../types/passport.ts';

function normalizeSceneText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function buildBookGameThemeTitle(bookTitle: string): string {
  const clean = bookTitle.trim();
  if (!clean) return 'GIẢI MÃ NHÂN VẬT – KHÁM PHÁ THẾ GIỚI SÁCH';
  return `GIẢI MÃ THẾ GIỚI ${clean.toUpperCase()}`;
}

export function inferChallengeMotif(
  bookTitle: string,
  focusKeyword = '',
  contextText = ''
): ChallengeVisualMotif {
  const bookNorm = normalizeSceneText(bookTitle);
  const targetNorm = normalizeSceneText(`${focusKeyword} ${contextText}`);

  if (bookNorm.includes('tam cam') || targetNorm.includes('tam cam')) {
    if (targetNorm.includes('ca bong') || targetNorm.includes('gieng')) return 'tam_ca_bong';
    if (targetNorm.includes('qua thi') || targetNorm.includes('cay thi') || targetNorm.includes('ba lao')) {
      return 'tam_qua_thi';
    }
    if (targetNorm.includes('but') || targetNorm.includes('phep') || targetNorm.includes('chim se')) {
      return 'tam_but';
    }
    if (targetNorm.includes('hai theu') || targetNorm.includes('le hoi') || targetNorm.includes('chiec hai')) {
      return 'tam_hai_theu';
    }
    if (/\bcam\b/.test(targetNorm) && !targetNorm.includes('tam cam')) return 'tam_cam';
    if (/\btam\b/.test(targetNorm) || targetNorm.includes('co tam') || targetNorm.includes('trau tem')) {
      return 'tam_co_tam';
    }
  }

  if (
    /(trau|dan than|nieu com|hoa hong|tui than|qua dua|hai theu|chiec luoc|do vat|bau vat|vat pham|long kinh|ngoi nha|con tau|toa tau)/.test(
      targetNorm
    )
  ) {
    return 'object';
  }
  if (/(hanh tinh|lang sen|ben nha rong|dong co|truong|tomoe|pho co|bien|sa pa|vung dat|boi canh)/.test(targetNorm)) {
    return 'place';
  }
  if (/(ban|dong hanh|de trui|de choat|chu cao|thay|co giao|me|cha)/.test(targetNorm)) {
    return 'companion';
  }
  if (/(su kien|bien co|hanh trinh|thu thach|tinh tiet|cao trao|ket cuc)/.test(targetNorm)) {
    return 'event';
  }
  if (/(thong diep|bai hoc|y nghia|chu de|nhan ai|doan ket|long dung cam)/.test(targetNorm)) {
    return 'theme';
  }
  return 'character';
}

export function inferPuzzleSceneTheme(
  title: string,
  bookThemeTag = '',
  caption = ''
): PuzzleSceneTheme {
  const text = normalizeSceneText(`${title} ${bookThemeTag} ${caption}`);

  if (text.includes('tam cam') || text.includes('qua thi') || text.includes('ca bong')) {
    return 'folktale_tamcam';
  }
  if (text.includes('thach sanh') || text.includes('dan than') || text.includes('nieu com')) {
    return 'folktale_thachsanh';
  }
  if (text.includes('cay tre') || text.includes('tram dot') || text.includes('khac nhap')) {
    return 'folktale_caytre';
  }
  if (text.includes('thanh giong') || text.includes('ngua sat') || text.includes('phu dong')) {
    return 'folktale_thanhgiong';
  }
  if (
    text.includes('co tich') ||
    text.includes('son tinh') ||
    text.includes('su tich') ||
    text.includes('chu cuoi') ||
    text.includes('so dua') ||
    text.includes('dan gian')
  ) {
    return 'folktale_vn';
  }
  if (
    text.includes('de men') ||
    text.includes('de choat') ||
    text.includes('de trui') ||
    text.includes('con trung') ||
    text.includes('dong co') ||
    text.includes('thien nhien')
  ) {
    return 'nature_insect';
  }
  if (
    text.includes('hoang tu be') ||
    text.includes('b612') ||
    text.includes('tieu hanh tinh') ||
    text.includes('vu tru') ||
    text.includes('hoa hong')
  ) {
    return 'space_prince';
  }
  if (
    text.includes('dua hau') ||
    text.includes('mai an tiem') ||
    text.includes('hai van dam') ||
    text.includes('dao hoang') ||
    text.includes('bien ca') ||
    text.includes('phieu luu') ||
    text.includes('robinson')
  ) {
    return 'adventure_sea';
  }
  if (
    text.includes('totto') ||
    text.includes('tomoe') ||
    text.includes('toa tau') ||
    text.includes('tuoi tho') ||
    text.includes('hoa vang') ||
    text.includes('kinh van hoa') ||
    text.includes('ngoi truong') ||
    text.includes('lop hoc') ||
    text.includes('cay cam ngot')
  ) {
    return 'school_childhood';
  }
  if (
    text.includes('bup sen xanh') ||
    text.includes('lang sen') ||
    text.includes('bac ho') ||
    text.includes('nguyen sinh cung') ||
    text.includes('nguyen tat thanh')
  ) {
    return 'history_hero';
  }
  if (
    text.includes('dat nuoc') ||
    text.includes('viet bac') ||
    text.includes('tay tien') ||
    text.includes('nguoi ha noi') ||
    text.includes('chiec luoc nga') ||
    text.includes('dat rung phuong nam') ||
    text.includes('tuoi tho du doi') ||
    text.includes('vo bo') ||
    text.includes('lang le sa pa') ||
    text.includes('lich su') ||
    text.includes('anh hung')
  ) {
    return 'vietnam_homeland';
  }
  if (
    text.includes('khoa hoc') ||
    text.includes('doraemon') ||
    text.includes('conan') ||
    text.includes('vu tru') ||
    text.includes('tri tue')
  ) {
    return 'science_discovery';
  }
  return 'classic_literature';
}
