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
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#CFE2F3] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#D8E6F3] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E0F2FE] text-[#1B4D8E]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="rules-modal-title"
                className="font-display text-lg font-bold text-[#0F2942]"
              >
                Aturan &amp; Konfigurasi AI Kelas Saku
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Menyesuaikan aturan aktif Portal Guru &amp; Ruang Belajar Siswa
              </p>
            </div>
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

        <div className="mt-4 space-y-3.5 text-xs sm:text-sm leading-relaxed text-[#4B647D]">
          <div className="rounded-xl border border-[#E5EFF8] bg-[#F8FBFE] p-4">
            <h3 className="font-display font-bold text-[#1B4D8E]">
              1. Model AI, Keamanan &amp; Privasi Data Guru
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                <strong className="text-[#0F2942]">Model &amp; Structured Output:</strong>{' '}
                Gemini AI digunakan untuk menyusun soal kuis bertahap (Mudah, Sedang,
                Tantangan) lengkap dengan kunci jawaban dan pembahasan dalam format JSON
                terstruktur, serta membaca materi/dokumen guru.
              </li>
              <li>
                <strong className="text-[#0F2942]">Keamanan Kunci &amp; Filter Konten:</strong>{' '}
                Kunci jawaban disimpan aman di server dan tidak pernah dikirim ke browser
                siswa sebelum kuis dikumpulkan. Filter keamanan konten ramah anak aktif di
                seluruh interaksi.
              </li>
              <li>
                <strong className="text-[#0F2942]">Input Siswa Wajib &amp; Privat per Akun:</strong>{' '}
                Setiap akun guru wajib mengisi minimal 1 nama siswa di menu{' '}
                <strong>Input Siswa</strong> (input langsung atau import template CSV)
                sebelum lanjut ke menu <strong>1. Sumber Materi</strong> hingga{' '}
                <strong>5. Arsip</strong>. Daftar tersebut hanya tampil pada akun guru
                masing-masing.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#BCE3E0] bg-[#F0FDFA]/70 p-4">
            <h3 className="font-display font-bold text-[#0D9488]">
              2. Aturan Waktu Pengerjaan Kuis Siswa
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                <strong className="text-[#0F2942]">Kelas 1, 2, dan 3 (beserta rombelnya):</strong>{' '}
                <strong className="text-[#0F766E]">Tanpa batas waktu pengerjaan</strong>,
                kecuali masa aktif materi &amp; kuis 3 hari sudah berakhir.
              </li>
              <li>
                <strong className="text-[#0F2942]">Kelas 4, 5, dan 6 — Pilihan Ganda:</strong>{' '}
                3 soal = 2 menit · 5 soal = 3 menit · 10 soal = 6 menit · 15 soal = 8 menit.
              </li>
              <li>
                <strong className="text-[#0F2942]">
                  Kelas 4, 5, dan 6 — Isian Singkat &amp; Campuran (PG &amp; Isian):
                </strong>{' '}
                3 soal = 4 menit · 5 soal = 5 menit · 10 soal = 8 menit · 15 soal = 10 menit.
              </li>
              <li>
                <strong className="text-[#0F2942]">Jeda Layar Nilai (20 Detik):</strong>{' '}
                Setelah mengumpulkan kuis, siswa diberi waktu 20 detik untuk melihat skor,
                pembahasan, dan jawabannya sebelum kembali otomatis (dengan opsi jeda).
              </li>
              <li>
                Aturan waktu ini berlaku otomatis untuk kuis baru maupun kuis yang sudah
                diterbitkan sebelumnya.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-[#C7D2FE] bg-[#EEF2FF]/65 p-4">
            <h3 className="font-display font-bold text-[#3730A3]">
              3. Alur Portal Guru, Mode Fokus &amp; Siklus 3 Hari
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                <strong className="text-[#0F2942]">Urutan Menu Portal Guru:</strong>{' '}
                <strong>Input Siswa</strong> → <strong>1. Sumber Materi</strong> →{' '}
                <strong>2. Buat Kelas</strong> → <strong>3. Buat Kuis</strong> →{' '}
                <strong>4. Miskonsepsi</strong> → <strong>5. Arsip</strong>.
              </li>
              <li>
                <strong className="text-[#0F2942]">Mode Fokus &amp; Whitelist:</strong>{' '}
                Siswa masuk berdasarkan daftar nama resmi (whitelist) rombel tanpa token,
                serta dijaga tetap fokus sampai membaca materi dan menyelesaikan kuis aktif
                (mendukung opsi batas 1x pengerjaan &amp; simpan draf offline).
              </li>
              <li>
                <strong className="text-[#0F2942]">Pertanyaan Siswa → 4. Miskonsepsi:</strong>{' '}
                Pertanyaan langsung siswa dari materi terbit masuk ke{' '}
                <strong>4. Miskonsepsi</strong> untuk dibahas guru bersama kelas.
              </li>
              <li>
                <strong className="text-[#0F2942]">Penghapusan Otomatis 3 Hari:</strong>{' '}
                Materi tampil 2 hari di <strong>Materi Hari Ini</strong>, lalu 1 hari di{' '}
                <strong>Materi Terdahulu</strong>, kemudian terhapus otomatis beserta kuis
                &amp; nilainya. Unduh PDF arsip terlebih dahulu melalui menu{' '}
                <strong>5. Arsip</strong>.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
