'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import styles from './lesson.module.css';
import { speak } from '@/lib/useTTS';

const HAN = /[㐀-鿿豈-﫿]/;
// Giữ chữ Hán + dấu câu CJK, bỏ pinyin / tiếng Việt lẫn vào vùng chọn
const NON_ZH = /[^㐀-鿿豈-﫿　-〿＀-￯]/g;

type Popup = { text: string; x: number; y: number; below: boolean };

/** Bôi đen chữ Hán bên trong children → hiện nút 🔊 nổi để nghe đoạn đã chọn */
export default function SelectionSpeaker({ children }: { children: ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [popup, setPopup] = useState<Popup | null>(null);

  useEffect(() => {
    // Trên điện thoại menu copy/paste của hệ thống nằm phía trên vùng chọn → đặt nút bên dưới
    const coarse = window.matchMedia('(pointer: coarse)').matches;

    const update = () => {
      const sel = window.getSelection();
      const wrap = wrapRef.current;
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !wrap) { setPopup(null); return; }
      const range = sel.getRangeAt(0);
      if (!wrap.contains(range.commonAncestorContainer)) { setPopup(null); return; }
      const raw = sel.toString();
      if (!HAN.test(raw)) { setPopup(null); return; }
      const rect = range.getBoundingClientRect();
      if (!rect.width && !rect.height) { setPopup(null); return; }
      const below = coarse || rect.top < 60;
      const x = Math.min(Math.max(rect.left + rect.width / 2, 28), window.innerWidth - 28);
      setPopup({ text: raw.replace(NON_ZH, ''), x, y: below ? rect.bottom : rect.top, below });
    };

    document.addEventListener('selectionchange', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      document.removeEventListener('selectionchange', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div ref={wrapRef}>
      {children}
      {popup && createPortal(
        <button
          type="button"
          className={`${styles.selSpeakBtn} ${popup.below ? styles.selSpeakBtnBelow : ''}`}
          style={{ left: popup.x, top: popup.y }}
          // Phát ngay khi nhấn: nếu đợi click thì vùng chọn đã bị bỏ trên điện thoại
          onPointerDown={e => { e.preventDefault(); speak(popup.text); }}
          onClick={e => { if (e.detail === 0) speak(popup.text); }}
          title="Nghe phần đã chọn"
          aria-label={`Nghe: ${popup.text}`}
        >
          🔊
        </button>,
        document.body,
      )}
    </div>
  );
}
