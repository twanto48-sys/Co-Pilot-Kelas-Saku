import { ShieldCheck, X } from 'lucide-react';

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RulesModal({ isOpen, onClose }: RulesModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#132A2E]/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#E4E4DF] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#EFEFE9] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
            <h2 id="rules-modal-title" className="font-display text-lg font-semibold text-[#132A2E]">
              Aturan &amp; Konfigurasi AI Kelas Saku
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-xl p-1.5 text-[#64748B] hover:bg-[#FAF9F6] hover:text-[#132A2E] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs sm:text-sm leading-relaxed text-[#475569]">
          <div>
            <h3 className="font-display font-semibold text-[#132A2E]">
              Pengaturan Model &amp; Keamanan
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                <strong>Model:</strong> Gemini 2.5 Flash untuk respons cepat serta
                pembacaan foto tulisan tangan dan dokumen PDF.
              </li>
              <li>
                <strong>Structured Outputs (JSON Schema):</strong> Aktif pada
                endpoint Mode Guru (Analisis Miskonsepsi &amp; Pembuat Kuis) agar
                kartu hasil ter-render rapi tanpa error parsing.
              </li>
              <li>
                <strong>Safety Settings:</strong> Filter keamanan ketat (Block low
                and above untuk konten berbahaya) aktif di semua interaksi.
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display font-semibold text-[#132A2E]">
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

          <div>
            <h3 className="font-display font-semibold text-[#132A2E]">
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
