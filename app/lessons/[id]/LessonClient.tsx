'use client';

import { Fragment, useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import styles from './lesson.module.css';
import SelectionSpeaker from './SelectionSpeaker';
import { speak, initVoices } from '@/lib/useTTS';
import { pinyin as pinyinConvert } from 'pinyin-pro';
import { useTheme } from '@/app/ThemeProvider';
import { bookName, groupByBook, lessonNumber } from '@/lib/lessons';

function toPinyin(text: string): string {
  if (!text) return '';
  return pinyinConvert(text, { toneType: 'symbol', separator: ' ' });
}

type Lesson = { id: number; book: number; title_vn: string; title_zh: string; subtitle: string };
type Vocab = {
  id: number; lesson_id: number; order_num: number;
  word_zh: string; pinyin: string; word_type: string;
  meaning_vn: string;
  meaning_en: string;
  meaning_hv: string;
  example_zh: string;
  example_pinyin: string;
  example_vn: string;
  example_en: string;
};
type Grammar = {
  id: number; lesson_id: number; order_num: number;
  title: string; explanation: string; examples: string;
};
type Dialogue = {
  id: number; lesson_id: number; dialogue_num: number; line_order: number;
  speaker: string; text_zh: string; pinyin: string; translation_vn: string; translation_en: string;
};
type ExerciseQuestion = {
  id: number; exercise_id: number; question: string; answer: string; hint: string; image?: string;
};
type Exercise = {
  id: number; lesson_id: number; title: string; questions: ExerciseQuestion[];
  kind?: string; grammar_order?: number; instruction?: string; image?: string;
};
type LessonData = { lesson: Lesson; vocabulary: Vocab[]; grammar: Grammar[]; dialogues: Dialogue[]; exercises: Exercise[] };

type LessonItem = { id: number; book: number; title_vn: string; title_zh: string };

type Tab = 'vocab' | 'grammar' | 'dialogue' | 'exercise';

export default function LessonClient({ allLessons }: { allLessons: LessonItem[] }) {
  const params = useParams();
  const router = useRouter();
  const lessonId = Number(params.id);

  const [data, setData] = useState<LessonData | null>(null);
  const [tab, setTab] = useState<Tab>('vocab');
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [openBooks, setOpenBooks] = useState<Record<number, boolean>>({});
  const [sidebarWidth, setSidebarWidth] = useState(260);
  const [isDragging, setIsDragging] = useState(false);
  const [expandedVocab, setExpandedVocab] = useState<Set<number>>(new Set());
  const [expandedGrammar, setExpandedGrammar] = useState<Set<number>>(new Set());
  const [exerciseAnswers, setExerciseAnswers] = useState<Record<number, string>>({});
  const [showExerciseAnswers, setShowExerciseAnswers] = useState<Record<number, boolean>>({});
  const [exerciseGraded, setExerciseGraded] = useState<Record<number, boolean>>({});
  const [showPinyin, setShowPinyin] = useState(true);
  const [showVocabPinyin, setShowVocabPinyin] = useState(true);
  const [showVn, setShowVn] = useState(true);
  const [showEn, setShowEn] = useState(true);
  const { theme, toggleTheme } = useTheme();

  // Handle Sidebar Resize
  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      // Limit sidebar width between 200px and 500px
      const newWidth = Math.min(Math.max(e.clientX, 200), 500);
      setSidebarWidth(newWidth);
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  const fetchLesson = useCallback(async (id: number) => {
    setLoading(true);
    setExpandedVocab(new Set());
    setExpandedGrammar(new Set());
    try {
      const res = await fetch(`/api/lessons/${id}`);
      const json = await res.json();
      setData(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchLesson(lessonId); }, [lessonId, fetchLesson]);

  // Auto-close sidebar on mobile initial load
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setSidebarOpen(false);
    }
  }, []);

  // Init TTS voices on mount
  useEffect(() => { initVoices(); }, []);

  const speakText = (text: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    speak(text);
  };

  const toggleVocab = (id: number) => {
    setExpandedVocab(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleGrammar = (id: number) => {
    setExpandedGrammar(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const groupedDialogues = data?.dialogues.reduce<Record<number, Dialogue[]>>((acc, d) => {
    if (!acc[d.dialogue_num]) acc[d.dialogue_num] = [];
    acc[d.dialogue_num].push(d);
    return acc;
  }, {}) ?? {};

  // Bài tập: nhóm theo điểm ngữ pháp như trong sách; hoạt động trên lớp xếp cuối
  const ACTIVITY_RANK = 1000;
  const exerciseRank = (ex: Exercise) => (ex.kind === 'activity' ? ACTIVITY_RANK : ex.grammar_order ?? 0);
  const exerciseItems = (data?.exercises ?? [])
    .map((ex, i) => ({ ex, i }))
    .sort((a, b) => exerciseRank(a.ex) - exerciseRank(b.ex) || a.i - b.i);
  const exerciseHeading = (rank: number): string | null => {
    if (rank === 0) return null;
    if (rank === ACTIVITY_RANK) return 'Hoạt động trên lớp';
    const g = data?.grammar.find(x => x.order_num === rank);
    return g ? `Mẫu ngữ pháp ${rank}: ${g.title}` : `Mẫu ngữ pháp ${rank}`;
  };
  const parseSample = (raw: string): string[] => {
    try {
      const v = JSON.parse(raw);
      if (Array.isArray(v)) return v.map(String);
    } catch {
      // câu trả lời mẫu dạng chữ thường
    }
    return [raw];
  };

  return (
    <div 
      className={styles.layout} 
      data-sidebar={sidebarOpen ? 'open' : 'closed'}
      data-dragging={isDragging}
      style={{ '--sidebar-width': `${sidebarWidth}px` } as React.CSSProperties}
    >
      {/* ── SIDEBAR ── */}
      <nav className={styles.sidebar}>
        {/* Resizer Handle */}
        <div 
          className={styles.resizer} 
          onMouseDown={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }} 
        />
        <div className={styles.sidebarLogo}>
          <div className={styles.logoIcon}>中</div>
          <div className={styles.logoText}>
            <span className={styles.logoMain}>Đương Đại 1</span>
            <span className={styles.logoSub}>Tiếng Trung</span>
          </div>
        </div>

        <div className={styles.navSection}>
          <div className={styles.navLabel}>Công cụ</div>
          <Link href="/flashcard" className={`${styles.navItem} ${styles.navFlashcard}`}>
            <span className={styles.navFlashIcon}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="15" height="15">
                <rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>
              </svg>
            </span>
            <span className={styles.navText}>
              <span className={styles.navTitle}>Ôn Flashcard</span>
              <span className={styles.navSub}>Lưu loát từ vựng</span>
            </span>
          </Link>

          <Link href="/game" className={`${styles.navItem} ${styles.navFlashcard}`}>
            <span className={styles.navFlashIcon}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="15" height="15">
                <line x1="12" y1="3" x2="12" y2="15"/><polyline points="7 10 12 15 17 10"/><line x1="5" y1="21" x2="19" y2="21"/>
              </svg>
            </span>
            <span className={styles.navText}>
              <span className={styles.navTitle}>Game Chữ Rơi</span>
              <span className={styles.navSub}>Vừa chơi vừa học</span>
            </span>
          </Link>

          <div className={styles.navLabel} style={{ marginTop: 16 }}>Bài Học</div>
          {groupByBook(allLessons).map(group => {
            const activeBook = allLessons.find(l => l.id === lessonId)?.book;
            const isOpen = openBooks[group.book] ?? group.book === activeBook;
            return (
              <div key={group.book} className={styles.bookGroup}>
                <button
                  type="button"
                  className={`${styles.bookHeader} ${group.book === activeBook ? styles.bookHeaderActive : ''}`}
                  onClick={() => setOpenBooks(prev => ({ ...prev, [group.book]: !isOpen }))}
                  aria-expanded={isOpen}
                >
                  <span className={`${styles.bookChevron} ${isOpen ? styles.bookChevronOpen : ''}`} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="12" height="12">
                      <polyline points="9 6 15 12 9 18"/>
                    </svg>
                  </span>
                  <span className={styles.bookName}>{bookName(group.book)}</span>
                  <span className={styles.bookCount}>{group.lessons.length} bài</span>
                </button>
                {isOpen && group.lessons.map(l => (
                  <Link
                    key={l.id}
                    href={`/lessons/${l.id}`}
                    className={`${styles.navItem} ${styles.navItemNested} ${l.id === lessonId ? styles.navItemActive : ''}`}
                    onClick={() => {
                      if (window.innerWidth <= 768) setSidebarOpen(false);
                    }}
                  >
                    <span className={styles.navNum}>{String(lessonNumber(l.id)).padStart(2, '0')}</span>
                    <span className={styles.navText}>
                      <span className={styles.navTitle}>{l.title_vn}</span>
                      <span className={styles.navSub}>{l.title_zh}</span>
                    </span>
                  </Link>
                ))}
              </div>
            );
          })}
        </div>


      </nav>

      {/* Mobile Overlay Backdrop */}
      {sidebarOpen && (
        <div className={styles.sidebarOverlay} onClick={() => setSidebarOpen(false)} />
      )}

      {/* ── MAIN ── */}
      <main className={styles.main}>
        {/* Topbar */}
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button className={styles.menuBtn} onClick={() => setSidebarOpen(o => !o)} aria-label="Toggle sidebar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="20" height="20">
                <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
              </svg>
            </button>
            {data && (
              <div className={styles.breadcrumb}>
                <span className={styles.breadLesson}>{bookName(data.lesson.book)} · Bài {lessonNumber(lessonId)}</span>
                <span className={styles.breadSep}>›</span>
                <span className={styles.breadTab}>
                  {tab === 'vocab' ? 'Từ Vựng' : tab === 'grammar' ? 'Ngữ Pháp' : tab === 'dialogue' ? 'Hội Thoại' : 'Bài Tập'}
                </span>
              </div>
            )}
          </div>
          <div className={styles.topbarRight}>
            <div className={styles.tabs}>
              {(['vocab', 'grammar', 'dialogue', 'exercise'] as Tab[]).map(t => (
                <button
                  key={t}
                  className={`${styles.tab} ${tab === t ? styles.tabActive : ''}`}
                  onClick={() => setTab(t)}
                >
                  {t === 'vocab' ? '📖 Từ Vựng' : t === 'grammar' ? '📝 Ngữ Pháp' : t === 'dialogue' ? '💬 Hội Thoại' : '✍️ Bài Tập'}
                </button>
              ))}
              <Link href="/flashcard" className={`${styles.tab} ${styles.tabFlash}`}>
                🏃️ Flashcard
              </Link>
              <Link href="/game" className={`${styles.tab} ${styles.tabFlash}`}>
                🎮 Chữ Rơi
              </Link>
            </div>
            <button
              className="themeToggleBtn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Bật chế độ sáng' : 'Bật chế độ tối'}
            >
              {theme === 'dark' ? '☀️' : '🌙'}
              {theme === 'dark' ? 'Sáng' : 'Tối'}
            </button>
          </div>
        </header>

        {/* Mobile tab strip — visible only on small screens */}
        <div className={styles.mobileTabStrip}>
          {(['vocab', 'grammar', 'dialogue', 'exercise'] as Tab[]).map(t => (
            <button
              key={t}
              className={`${styles.tab} ${tab === t ? styles.tabActive : ''}`}
              onClick={() => setTab(t)}
            >
              {t === 'vocab' ? '📖 Từ Vựng' : t === 'grammar' ? '📝 Ngữ Pháp' : t === 'dialogue' ? '💬 Hội Thoại' : '✍️ Bài Tập'}
            </button>
          ))}
          <Link href="/flashcard" className={`${styles.tab} ${styles.tabFlash}`}>
            🃏 Flashcard
          </Link>
          <Link href="/game" className={`${styles.tab} ${styles.tabFlash}`}>
            🎮 Chữ Rơi
          </Link>
        </div>

        {/* Content */}
        <div className={styles.content}>
          {loading ? (
            <div className={styles.loading}>
              <div className={styles.spinner}/>
              <p>Đang tải...</p>
            </div>
          ) : data ? (
            <>
              {/* Lesson hero */}
              <div className={styles.lessonHero}>
                <div className={styles.heroTag}>{bookName(data.lesson.book)} · Bài {lessonNumber(lessonId)}</div>
                <h1 className={styles.heroZh}>{data.lesson.title_zh}</h1>
                <p className={styles.heroVn}>{data.lesson.title_vn}</p>
                <p className={styles.heroSub}>{data.lesson.subtitle}</p>
              </div>

              {/* VOCAB TAB */}
              {tab === 'vocab' && (
                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2>Từ Vựng</h2>
                    <span className={styles.badge}>{data.vocabulary.length} từ</span>
                  </div>
                  <div className={styles.dialogueStickyBar}>
                    <div className={styles.toggleGroup}>
                      <button
                        className={`${styles.toggleBtn} ${showVocabPinyin ? styles.toggleBtnOn : ''}`}
                        onClick={() => setShowVocabPinyin(p => !p)}
                        aria-pressed={showVocabPinyin}
                      >
                        <span className={styles.toggleDot}/>
                        Pinyin
                      </button>
                    </div>
                  </div>
                  <div className={styles.vocabList}>
                    {/* Header row */}
                    <div className={styles.vocabListHeader}>
                      <span className={styles.colNum}>#</span>
                      <span className={styles.colZh}>Chữ Hán</span>
                      <span className={styles.colPinyin}>Pinyin</span>
                      <span className={styles.colHv}>Hán Việt</span>
                      <span className={styles.colType}>Loại</span>
                      <span className={styles.colMeaning}>Nghĩa (VN)</span>
                      <span className={styles.colMeaningEn}>Nghĩa (EN)</span>
                      <span className={styles.colExpand}></span>
                    </div>
                    {data.vocabulary.map(v => (
                      <div key={v.id} className={styles.vocabListWrap}>
                        <div
                          className={`${styles.vocabRow} ${expandedVocab.has(v.id) ? styles.vocabRowOpen : ''}`}
                          onClick={() => toggleVocab(v.id)}
                        >
                          <span className={styles.colNum}>{v.order_num}</span>
                          <span className={styles.colZh}>
                            <span className={styles.vocabZh}>{v.word_zh}</span>
                            <button
                              className={styles.speakBtn}
                              onClick={e => speakText(v.word_zh, e)}
                              title="Phát âm"
                              aria-label={`Phát âm ${v.word_zh}`}
                            >
                              🔊
                            </button>
                          </span>
                          <span className={styles.colPinyin}>{showVocabPinyin && v.pinyin}</span>
                          <span className={styles.colHv}>{v.meaning_hv}</span>
                          <span className={styles.colType}>
                            {v.word_type && <span className={styles.vocabType}>{v.word_type}</span>}
                          </span>
                          <span className={styles.colMeaning}>{v.meaning_vn}</span>
                          <span className={styles.colMeaningEn}>{v.meaning_en}</span>
                          <span className={styles.colExpand}>
                            <svg
                              className={`${styles.vocabChevron} ${expandedVocab.has(v.id) ? styles.chevronOpen : ''}`}
                              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                              width="15" height="15"
                            >
                              <polyline points="6 9 12 15 18 9"/>
                            </svg>
                          </span>
                        </div>
                        {expandedVocab.has(v.id) && v.example_zh && (
                          <div className={styles.vocabExample}>
                            <div className={styles.exampleRow}>
                              <p className={styles.exZh}>{v.example_zh}</p>
                              <button
                                className={styles.speakBtnSm}
                                onClick={e => speakText(v.example_zh, e)}
                                title="Phát âm câu ví dụ"
                                aria-label="Phát âm câu ví dụ"
                              >🔊</button>
                            </div>
                            {showVocabPinyin && <p className={styles.exPinyin}>{v.example_pinyin}</p>}
                            <p className={styles.exVn}>{v.example_vn}</p>
                            {v.example_en && <p className={styles.exEn}>{v.example_en}</p>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* GRAMMAR TAB */}
              {tab === 'grammar' && (
                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2>Ngữ Pháp</h2>
                    <span className={styles.badge}>{data.grammar.length} điểm ngữ pháp</span>
                  </div>
                  <div className={styles.grammarList}>
                    {data.grammar.map((g, i) => {
                      const examples = JSON.parse(g.examples) as { zh: string; pinyin: string; vn: string }[];
                      const isOpen = expandedGrammar.has(g.id);
                      return (
                        <div key={g.id} className={`${styles.grammarCard} ${isOpen ? styles.grammarOpen : ''}`}>
                          <button className={styles.grammarHeader} onClick={() => toggleGrammar(g.id)}>
                            <div className={styles.grammarHeaderLeft}>
                              <span className={styles.grammarNum}>{i + 1}</span>
                              <span className={styles.grammarTitle}>{g.title}</span>
                            </div>
                            <svg
                              className={`${styles.grammarChevron} ${isOpen ? styles.chevronOpen : ''}`}
                              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                              width="18" height="18"
                            >
                              <polyline points="6 9 12 15 18 9"/>
                            </svg>
                          </button>
                          {isOpen && (
                            <div className={styles.grammarBody}>
                              <p className={styles.grammarExplanation}>{g.explanation}</p>
                              {examples.length > 0 && (
                                <div className={styles.grammarExamples}>
                                  <div className={styles.examplesLabel}>Ví dụ:</div>
                                  {examples.map((ex, j) => (
                                    <div key={j} className={styles.exampleItem}>
                                      <div className={styles.exampleRow}>
                                        <p className={styles.exZh}>{ex.zh}</p>
                                        <button
                                          className={styles.speakBtnSm}
                                          onClick={e => speakText(ex.zh, e)}
                                          title="Phát âm"
                                          aria-label="Phát âm"
                                        >🔊</button>
                                      </div>
                                      <p className={styles.exPinyin}>{ex.pinyin}</p>
                                      <p className={styles.exVn}>{ex.vn}</p>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* DIALOGUE TAB */}
              {tab === 'dialogue' && (
                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <div className={styles.sectionHeaderLeft}>
                      <h2>Hội Thoại</h2>
                      <span className={styles.badge}>{Object.keys(groupedDialogues).length} đoạn hội thoại</span>
                    </div>
                  </div>
                  <div className={styles.dialogueStickyBar}>
                    <div className={styles.toggleGroup}>
                      <button
                        className={`${styles.toggleBtn} ${showPinyin ? styles.toggleBtnOn : ''}`}
                        onClick={() => setShowPinyin(p => !p)}
                      >
                        <span className={styles.toggleDot}/>
                        Pinyin
                      </button>
                      <button
                        className={`${styles.toggleBtn} ${showVn ? styles.toggleBtnOn : ''}`}
                        onClick={() => setShowVn(v => !v)}
                      >
                        <span className={styles.toggleDot}/>
                        Tiếng Việt
                      </button>
                      <button
                        className={`${styles.toggleBtn} ${showEn ? styles.toggleBtnOn : ''}`}
                        onClick={() => setShowEn(e => !e)}
                      >
                        <span className={styles.toggleDot}/>
                        Tiếng Anh
                      </button>
                    </div>
                  </div>
                  <SelectionSpeaker>
                  {Object.entries(groupedDialogues).map(([num, lines]) => {
                    const uniqueSpeakers = Array.from(new Set(lines.map((l: any) => l.speaker)));
                    // Nhóm chỉ có một người nói (đoạn kể chuyện) -> hiển thị như đoạn văn
                    if (uniqueSpeakers.length === 1 && lines.length > 1) {
                      const fullText = lines.map(l => l.text_zh).join('');
                      return (
                        <div key={num} className={styles.dialogueBlock}>
                          <div className={styles.dialogueBlockTitle}>Đoạn văn {num}</div>
                          <div className={styles.passage}>
                            <div className={styles.dialogueZhRow}>
                              <p className={styles.passageZh}>
                                {lines.map(line => (
                                  <span
                                    key={line.id}
                                    className={styles.passageSentence}
                                    onClick={() => {
                                      // Đang bôi đen để nghe từ → không đọc cả câu
                                      if (!window.getSelection()?.isCollapsed) return;
                                      speak(line.text_zh);
                                    }}
                                    title="Bấm để nghe câu này"
                                  >{line.text_zh}</span>
                                ))}
                              </p>
                              <button
                                className={styles.speakBtnSm}
                                onClick={() => speak(fullText)}
                                title="Nghe cả đoạn"
                                aria-label="Nghe cả đoạn văn"
                              >🔊</button>
                            </div>
                            {showPinyin && <p className={styles.passagePinyin}>{lines.map(l => l.pinyin).join(' ')}</p>}
                            {showVn && <p className={styles.passageVn}>{lines.map(l => l.translation_vn).join(' ')}</p>}
                            {showEn && <p className={styles.passageEn}>{lines.map(l => l.translation_en).join(' ')}</p>}
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div key={num} className={styles.dialogueBlock}>
                        <div className={styles.dialogueBlockTitle}>Hội thoại {num}</div>
                        <div className={styles.dialogueLines}>
                          {lines.map(line => {
                            const speakerIdx = uniqueSpeakers.indexOf(line.speaker);
                            const alignment = speakerIdx % 2 === 0 ? 'Left' : 'Right';
                            return (
                              <div key={line.id} className={`${styles.dialogueLine} ${styles['dialogueLine' + alignment]}`}>
                                <div className={styles.dialogueSpeaker}>{line.speaker}</div>
                                <div className={styles.dialogueContent}>
                                  <div className={styles.dialogueZhRow}>
                                    <p className={styles.dialogueZh}>{line.text_zh}</p>
                                    <button
                                      className={styles.speakBtnSm}
                                      onClick={() => speak(line.text_zh)}
                                      title="Phát âm"
                                      aria-label={`Phát âm dòng thoại của ${line.speaker}`}
                                    >🔊</button>
                                  </div>
                                  {showPinyin && <p className={styles.dialoguePinyin}>{line.pinyin}</p>}
                                  {showVn && <p className={styles.dialogueVn}>{line.translation_vn}</p>}
                                  {showEn && <p className={styles.dialogueEn}>{line.translation_en}</p>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                  </SelectionSpeaker>
                </section>
              )}

              {/* EXERCISE TAB */}
              {tab === 'exercise' && (
                <section className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2>Bài Tập</h2>
                    <span className={styles.badge}>{data.exercises?.length || 0} bài tập</span>
                  </div>
                  <div className={styles.exerciseList}>
                    {exerciseItems.map(({ ex, i: idx }, k) => {
                      const rank = exerciseRank(ex);
                      const heading = k === 0 || exerciseRank(exerciseItems[k - 1].ex) !== rank ? exerciseHeading(rank) : null;
                      const headingEl = heading ? <h3 className={styles.exerciseGroupTitle}>{heading}</h3> : null;
                      if (ex.kind && ex.kind !== 'fill') {
                        const isActivity = ex.kind === 'activity';
                        return (
                          <Fragment key={ex.id}>
                            {headingEl}
                            <div className={styles.exerciseCard}>
                              <h3 className={styles.exerciseTitle}>
                                <span className={styles.exerciseNum}>{isActivity ? 'Hoạt động' : `Bài ${idx + 1}:`}</span> {ex.title}
                              </h3>
                              {ex.instruction && <p className={styles.exerciseInstruction}>{ex.instruction}</p>}
                              {ex.image && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img className={styles.exerciseImage} src={ex.image} alt={ex.title} loading="lazy" />
                              )}
                              <div className={styles.exerciseQuestions}>
                                {ex.questions.map((q, qIdx) => {
                                  const isShowAns = showExerciseAnswers[q.id];
                                  const samples = q.answer ? parseSample(q.answer) : [];
                                  return (
                                    <div key={q.id} className={styles.exerciseQuestionItem}>
                                      <div className={styles.questionText} style={{ whiteSpace: 'pre-line' }}>
                                        <span className={styles.qNum}>{qIdx + 1}.</span> {q.question}
                                      </div>
                                      {q.image && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img className={styles.exerciseImage} src={q.image} alt="" loading="lazy" />
                                      )}
                                      {q.hint && <div className={styles.questionHint}>Gợi ý: {q.hint}</div>}
                                      <div className={styles.questionAction}>
                                        {!isActivity && (
                                          <input
                                            type="text"
                                            className={styles.exerciseInput}
                                            value={exerciseAnswers[q.id] || ''}
                                            onChange={(e) => setExerciseAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                                            placeholder="Viết câu trả lời của bạn..."
                                          />
                                        )}
                                        {samples.length > 0 && (
                                          <button
                                            className={styles.showAnsBtn}
                                            onClick={() => setShowExerciseAnswers(prev => ({ ...prev, [q.id]: !prev[q.id] }))}
                                          >
                                            {isShowAns ? 'Ẩn' : isActivity ? 'Xem gợi ý mẫu' : 'Xem đáp án mẫu'}
                                          </button>
                                        )}
                                      </div>
                                      {isShowAns && (
                                        <div className={styles.answerText} style={{ whiteSpace: 'pre-line' }}>
                                          {isActivity ? 'Gợi ý mẫu' : 'Đáp án mẫu'}: <strong>{samples.join('\n')}</strong>
                                          <span className={styles.answerPinyin}>
                                            {samples.map(a => toPinyin(a)).join('\n')}
                                          </span>
                                          <button
                                            className={styles.speakBtnSm}
                                            onClick={() => speak(samples[0])}
                                            title="Phát âm"
                                            aria-label="Phát âm đáp án mẫu"
                                          >🔊</button>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </Fragment>
                        );
                      }
                      const isGraded = exerciseGraded[ex.id];
                      
                      let correctCount = 0;
                      if (isGraded) {
                         ex.questions.forEach((q) => {
                            let answerArr: string[] = [];
                            try { answerArr = JSON.parse(q.answer); } catch(e) { answerArr = [q.answer]; }
                            const userAns = exerciseAnswers[q.id] || '';
                            if (userAns) {
                                const cleanUserAns = userAns.replace(/\s+/g, '');
                                const cleanExpectedAns = answerArr.map(a => a.replace(/\s+/g, ''));
                                if (cleanExpectedAns.includes(cleanUserAns)) correctCount++;
                                else if (answerArr.length > 1) {
                                   const combined = answerArr.join('');
                                   if (cleanUserAns === combined || cleanUserAns === answerArr.join(',')) correctCount++;
                                }
                            }
                         });
                      }

                      return (
                      <Fragment key={ex.id}>
                      {headingEl}
                      <div className={styles.exerciseCard}>
                        <h3 className={styles.exerciseTitle}>
                          <span className={styles.exerciseNum}>Bài {idx + 1}:</span> {ex.title}
                        </h3>
                        {ex.instruction && <p className={styles.exerciseInstruction}>{ex.instruction}</p>}
                        <div className={styles.exerciseQuestions}>
                          {ex.questions.map((q, qIdx) => {
                            let answerArr: string[] = [];
                            try {
                              answerArr = JSON.parse(q.answer);
                            } catch(e) { answerArr = [q.answer]; }
                            
                            const isShowAns = showExerciseAnswers[q.id];
                            const userAns = exerciseAnswers[q.id] || '';
                            
                            let isCorrect = false;
                            if (userAns) {
                                const cleanUserAns = userAns.replace(/\s+/g, '');
                                const cleanExpectedAns = answerArr.map(a => a.replace(/\s+/g, ''));
                                isCorrect = cleanExpectedAns.includes(cleanUserAns);
                                if (!isCorrect && answerArr.length > 1) {
                                   const combined = answerArr.join('');
                                   if (cleanUserAns === combined || cleanUserAns === answerArr.join(',')) isCorrect = true;
                                }
                            }

                            return (
                              <div key={q.id} className={styles.exerciseQuestionItem}>
                                <div className={styles.questionText}>
                                  <span className={styles.qNum}>{qIdx + 1}.</span> {q.question}
                                </div>
                                {q.hint && <div className={styles.questionHint}>Gợi ý: {q.hint}</div>}
                                
                                <div className={styles.questionAction}>
                                  <input
                                    type="text"
                                    className={`${styles.exerciseInput} ${isGraded && userAns && isCorrect ? styles.inputCorrect : (isGraded && userAns && !isCorrect ? styles.inputWrong : '')}`}
                                    value={userAns}
                                    onChange={(e) => {
                                      setExerciseAnswers(prev => ({...prev, [q.id]: e.target.value}));
                                      if (isGraded) setExerciseGraded(prev => ({...prev, [ex.id]: false}));
                                    }}
                                    placeholder="Nhập đáp án..."
                                  />
                                  <button
                                    className={styles.showAnsBtn}
                                    onClick={() => setShowExerciseAnswers(prev => ({...prev, [q.id]: !prev[q.id]}))}
                                  >
                                    {isShowAns ? 'Ẩn' : 'Xem đáp án'}
                                  </button>
                                </div>
                                {isShowAns && (
                                  <div className={styles.answerText}>
                                    Đáp án: <strong>{answerArr.join(', ')}</strong>
                                    <span className={styles.answerPinyin}>
                                      {answerArr.map(a => toPinyin(a)).join(' / ')}
                                    </span>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        <div className={styles.exerciseFooter}>
                           <button
                             className={styles.gradeBtn}
                             onClick={() => setExerciseGraded(prev => ({...prev, [ex.id]: true}))}
                           >
                             Chấm điểm
                           </button>
                           {isGraded && (
                             <span className={`${styles.scoreText} ${correctCount === ex.questions.length ? styles.scorePerfect : ''}`}>
                               Đúng {correctCount} / {ex.questions.length} câu
                             </span>
                           )}
                        </div>
                      </div>
                      </Fragment>
                    )})}
                  </div>
                </section>
              )}
            </>
          ) : (
            <div className={styles.error}>Không tìm thấy bài học.</div>
          )}
        </div>
      </main>
    </div>
  );
}
