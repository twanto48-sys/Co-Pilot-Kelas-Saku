import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookOpen,
  Camera,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { STUDENT_STARTER_PROMPTS } from '../data/kelasSakuPresets';
import {
  KelasSakuApiError,
  readFileAsAttachment,
  sendStudentSocraticMessage,
} from '../services/kelasSakuApi';
import type {
  MateriGuru,
  MediaAttachment,
  StudentChatMessage,
} from '../types/kelasSaku';
import { SafeFormattedText } from './SafeFormattedText';

interface StudentModeViewProps {
  materi: MateriGuru;
  messages: StudentChatMessage[];
  onAppendMessages: (newMsgs: StudentChatMessage[], logText?: { question: string; hasPhoto: boolean }) => void;
  onResetChat: () => void;
}

export function StudentModeView({
  materi,
  messages,
  onAppendMessages,
  onResetChat,
}: StudentModeViewProps) {
  const [inputText, setInputText] = useState('');
  const [studentPhoto, setStudentPhoto] = useState<MediaAttachment | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showFullMateri, setShowFullMateri] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const handlePhotoSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const att = await readFileAsAttachment(file);
      setStudentPhoto(att);
    } catch (err) {
      setErrorMsg(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal memuat foto coretan.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const submitStudentTurn = async (textOverride?: string) => {
    const cleanText = (textOverride ?? inputText).trim();
    if (!cleanText && !studentPhoto) {
      setErrorMsg('Tulis pertanyaanmu atau unggah foto coretan langkah kerja terlebih dahulu.');
      return;
    }

    const nowTime = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());

    const userMsg: StudentChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: cleanText || 'Tolong periksa foto coretan langkah kerja saya ini ya.',
      photoPreviewUrl: studentPhoto?.previewUrl,
      timestamp: `${nowTime} WIB`,
    };

    const attachedForApi = studentPhoto;
    setInputText('');
    setStudentPhoto(null);
    setErrorMsg(null);
    setIsSending(true);

    onAppendMessages([userMsg]);

    setTimeout(() => {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);

    try {
      const result = await sendStudentSocraticMessage({
        message: userMsg.text,
        materiGuru: materi.content,
        materiTitle: materi.title,
        materiAttachment: materi.attachment,
        studentPhoto: attachedForApi,
        history: messages,
      });

      const replyTime = new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());

      const aiMsg: StudentChatMessage = {
        id: `msg-ai-${Date.now()}`,
        role: 'model',
        text: result.reply,
        timestamp: `${replyTime} WIB`,
        blockedBySafety: result.blockedBySafety,
      };

      onAppendMessages([aiMsg], {
        question: userMsg.text,
        hasPhoto: Boolean(attachedForApi),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof KelasSakuApiError
          ? err.message
          : 'Gagal terhubung ke Co-Pilot Kelas Saku.'
      );
    } finally {
      setIsSending(false);
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitStudentTurn();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: Active [MATERI_GURU] Context + Starter Prompts */}
      <aside id="materi-siswa" className="space-y-4 lg:col-span-4">
        <section className="rounded-2xl border border-[#E4E4DF] bg-white p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0FDFA] text-[#0F766E]">
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-[#132A2E]">
                  Materi Guru Hari Ini
                </h2>
                <p className="text-xs text-[#64748B]">
                  {materi.subject} · {materi.gradeLevel}
                </p>
              </div>
            </div>
          </div>

          <h3 className="mt-4 font-display text-sm font-semibold text-[#0F766E]">
            {materi.title}
          </h3>

          <div className="mt-2 rounded-xl bg-[#FAF9F6] p-3.5 text-xs leading-relaxed text-[#475569]">
            <p className={showFullMateri ? 'whitespace-pre-line' : 'line-clamp-5 whitespace-pre-line'}>
              {materi.content}
            </p>
            <button
              type="button"
              onClick={() => setShowFullMateri((prev) => !prev)}
              className="mt-2 font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              {showFullMateri ? 'Tutup ringkasan' : 'Baca selengkapnya'}
            </button>
          </div>

          {materi.attachment && (
            <p className="mt-2.5 text-xs text-[#475569]">
              Lampiran guru: <span className="font-medium text-[#132A2E]">{materi.attachment.name}</span>
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-[#E4E4DF] bg-white p-5">
          <h3 className="font-display text-sm font-semibold text-[#132A2E]">
            Contoh Pertanyaan Siswa
          </h3>
          <p className="mt-1 text-xs text-[#64748B]">
            Uji pendekatan Socratic (anti-contek) atau batas topik materi:
          </p>
          <div className="mt-3 space-y-2">
            {STUDENT_STARTER_PROMPTS.map((starter) => (
              <button
                key={starter.label}
                type="button"
                disabled={isSending}
                onClick={() => {
                  setInputText(starter.text);
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#E4E4DF] bg-[#FAF9F6] px-3.5 py-2.5 text-left transition-colors hover:border-[#0F766E]/40 hover:bg-[#F0FDFA] disabled:opacity-50 cursor-pointer"
              >
                <span className="block text-xs font-semibold text-[#0F766E]">
                  {starter.label}
                </span>
                <span className="mt-0.5 block text-xs text-[#475569] line-clamp-2">
                  {starter.text}
                </span>
              </button>
            ))}
          </div>
        </section>
      </aside>

      {/* Right Column: Mobile-Friendly Socratic Chat Stream */}
      <section
        aria-label="Ruang tanya jawab Socratic siswa"
        className="flex flex-col overflow-hidden rounded-2xl border border-[#E4E4DF] bg-white lg:col-span-8 min-h-[540px] max-h-[760px]"
      >
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEFE9] bg-[#FAF9F6] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F766E] text-white">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-[#132A2E]">
                Co-Pilot Kelas Saku
              </h2>
              <p className="flex items-center gap-1.5 text-xs text-[#64748B]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                <span>Teman belajar · Sesuai materi pelajaran hari ini</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetChat}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E4E4DF] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#132A2E] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sesi Baru</span>
          </button>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#FCFBF8]">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[78%] rounded-2xl px-4 py-3 ${
                    isUser
                      ? 'bg-[#0F766E] text-white'
                      : msg.blockedBySafety
                      ? 'border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                      : 'border border-[#E4E4DF] bg-white text-[#132A2E]'
                  }`}
                >
                  {msg.photoPreviewUrl && (
                    <div className="mb-2.5 overflow-hidden rounded-xl border border-white/20">
                      <img
                        src={msg.photoPreviewUrl}
                        alt="Foto coretan langkah kerja siswa"
                        referrerPolicy="no-referrer"
                        className="max-h-56 w-auto object-contain bg-black/5"
                      />
                    </div>
                  )}

                  {isUser ? (
                    <p className="text-sm leading-relaxed whitespace-pre-line">
                      {msg.text}
                    </p>
                  ) : (
                    <SafeFormattedText text={msg.text} />
                  )}
                </div>
                <span className="mt-1 px-1 text-[11px] text-[#64748B] tabular-nums">
                  {isUser ? 'Kamu' : 'Co-Pilot Kelas Saku'} · {msg.timestamp}
                </span>
              </div>
            );
          })}

          {isSending && (
            <div className="flex flex-col items-start">
              <div className="flex items-center gap-2 rounded-2xl border border-[#E4E4DF] bg-white px-4 py-3 text-xs text-[#475569]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0F766E]" aria-hidden="true" />
                <span>Sedang memeriksa langkahmu berdasarkan materi guru...</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div
            role="alert"
            className="border-t border-[#FDE68A] bg-[#FFFBEB] px-5 py-2.5 text-xs text-[#92400E]"
          >
            {errorMsg}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-[#EFEFE9] bg-white p-3.5 sm:p-4 space-y-3"
        >
          {studentPhoto && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE7E5] bg-[#F0FDFA] p-2.5">
              <div className="flex items-center gap-3 min-w-0">
                {studentPhoto.previewUrl && (
                  <img
                    src={studentPhoto.previewUrl}
                    alt="Pratinjau foto coretan"
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 shrink-0 rounded-lg object-cover border border-[#CCFBF1]"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#0F766E]">
                    Foto coretan siap diperiksa
                  </p>
                  <p className="truncate text-[11px] text-[#475569]">
                    {studentPhoto.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStudentPhoto(null)}
                aria-label="Hapus foto"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#475569] hover:bg-white hover:text-[#132A2E] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelect}
              className="hidden"
              id="student-photo-upload"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSending}
              title="Unggah foto coretan PR / langkah kerja"
              aria-label="Unggah foto coretan PR"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] text-[#334155] hover:border-[#0F766E]/50 hover:bg-[#F0FDFA] hover:text-[#0F766E] transition-colors cursor-pointer"
            >
              <Camera className="h-5 w-5" aria-hidden="true" />
            </button>

            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void submitStudentTurn();
                }
              }}
              placeholder="Tulis pertanyaan atau langkah kerjamu di sini..."
              className="flex-1 resize-none rounded-xl border border-[#DCE7E5] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#132A2E] placeholder:text-[#94A3B8] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />

            <button
              type="submit"
              disabled={isSending || (!inputText.trim() && !studentPhoto)}
              aria-label="Kirim pesan"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
