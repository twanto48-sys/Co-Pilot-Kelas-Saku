import { ShieldCheck, X } from 'lucide-react';

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RulesModal({ isOpen, onClose }: RulesModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2942]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#CFE2F3] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#D8E6F3] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#1B4D8E]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 id="rules-modal-title" className="font-display text-lg font-bold text-[#0F2942]">
              Aturan &amp; Konfigurasi AI Kelas Saku
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-xl p-1.5 text-[#4B647D] hover:bg-[#E0F2FE]/60 hover:text-[#0F2942] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs sm:text-sm leading-relaxed text-[#4B647D]">
          <div className="rounded-xl border border-[#E5EFF8] bg-[#F8FBFE] p-4">
            <h3 className="font-display font-bold text-[#1B4D8E]">
              Pengaturan Model &amp; Keamanan
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                <strong className="text-[#0F2942]">Model:</strong> Gemini AI untuk respons cepat serta
                pembacaan foto tulisan tangan dan dokumen PDF.
              </li>
              <li>
                <strong className="text-[#0F2942]">Structured Outputs (JSON Schema):</strong> Aktif pada
                endpoint Mode Guru (Analisis Miskonsepsi &amp; Pembuat Kuis) agar
                kartu hasil ter-render rapi tanpa error parsing.
              </li>
              <li>
                <strong className="text-[#0F2942]">Safety Settings:</strong> Filter keamanan ketat (Block low
                and above untuk konten berbahaya) aktif di semua interaksi.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA]/60 p-4">
            <h3 className="font-display font-bold text-[#0D9488]">
              Mode Siswa (Socratic Anti-Contek)
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>Menjawab hanya berdasarkan [MATERI_GURU] yang sedang aktif.</li>
              <li>
                Tidak langsung memberi jawaban akhir, melainkan apresiasi, 1
                identifikasi kesalahan konsep, 1 petunjuk langkah berikutnya, dan 1
                pertanyaan pancingan.
              </li>
              <li>Format ringkas ramah layar ponsel (maksimal 3 kalimat per paragraf).</li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/65 p-4">
            <h3 className="font-display font-bold text-[#B45309]">
              Mode Guru (Pedagogi &amp; Kuis)
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                Merangkum maksimal 3 pola miskonsepsi umum dari log siswa beserta 1
                analogi sederhana untuk dibahas di kelas.
              </li>
              <li>
                Membuat kuis bertahap (Mudah, Sedang, Tantangan) dengan kunci dan
                pembahasan 1 kalimat dalam JSON terstruktur.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
