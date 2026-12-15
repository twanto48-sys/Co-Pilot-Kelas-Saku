import type { MateriGuru, StudentErrorLog } from '../types/kelasSaku';

export interface KurikulumMerdekaSubjectOption {
  name: string;
  faseInfo: string;
}

export const KURIKULUM_MERDEKA_SD_SUBJECTS: KurikulumMerdekaSubjectOption[] = [
  {
    name: 'Pendidikan Agama dan Budi Pekerti',
    faseInfo: 'Fase A–C (Kelas I–VI SD)',
  },
  {
    name: 'Pendidikan Pancasila',
    faseInfo: 'Fase A–C (Kelas I–VI SD)',
  },
  {
    name: 'Bahasa Indonesia',
    faseInfo: 'Fase A–C (Kelas I–VI SD)',
  },
  {
    name: 'Matematika',
    faseInfo: 'Fase A–C (Kelas I–VI SD)',
  },
  {
    name: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    faseInfo: 'Fase B–C (Kelas III–VI SD)',
  },
  {
    name: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    faseInfo: 'Fase A–C (Kelas I–VI SD)',
  },
  {
    name: 'Seni Musik',
    faseInfo: 'Seni & Budaya · Fase A–C',
  },
  {
    name: 'Seni Rupa',
    faseInfo: 'Seni & Budaya · Fase A–C',
  },
  {
    name: 'Seni Tari',
    faseInfo: 'Seni & Budaya · Fase A–C',
  },
  {
    name: 'Seni Teater',
    faseInfo: 'Seni & Budaya · Fase A–C',
  },
  {
    name: 'Bahasa Inggris',
    faseInfo: 'Fase B–C (Kelas III–VI SD)',
  },
  {
    name: 'Muatan Lokal',
    faseInfo: 'Bahasa Daerah / Kearifan Lokal',
  },
];

export const KURIKULUM_MERDEKA_SD_GRADES: string[] = [
  'Kelas I SD (Fase A)',
  'Kelas II SD (Fase A)',
  'Kelas III SD (Fase B)',
  'Kelas IV SD (Fase B)',
  'Kelas V SD (Fase C)',
  'Kelas VI SD (Fase C)',
];

export const PRESET_MATERI_GURU: MateriGuru[] = [
  {
    id: 'sd-pecahan',
    title: 'Operasi Hitung Pecahan & Pecahan Senilai',
    subject: 'Matematika',
    gradeLevel: 'Kelas V SD',
    content: `Topik: Pecahan Senilai, Penjumlahan, dan Pengurangan Pecahan (Kelas V SD)
1. Mengenal Pecahan: Pecahan ditulis a/b, dengan 'a' disebut pembilang (bagian yang diambil) dan 'b' disebut penyebut (jumlah seluruh bagian sama besar).
2. Pecahan Senilai: Pecahan bernilai sama jika pembilang DAN penyebut sama-sama dikalikan atau dibagi dengan bilangan yang sama (bukan nol). Contoh: 1/2 = 2/4 = 3/6.
3. Penjumlahan & Pengurangan Pecahan Berpenyebut Sama: Jumlahkan atau kurangkan pembilangnya saja, sedangkan penyebutnya TETAP. Contoh: 2/5 + 1/5 = 3/5.
4. Penjumlahan & Pengurangan Pecahan Berbeda Penyebut:
   - Langkah 1: Samakan penyebut terlebih dahulu menggunakan KPK (Kelipatan Persekutuan Terkecil) dari kedua penyebut.
   - Langkah 2: Ubah masing-masing pecahan menjadi pecahan senilai dengan penyebut KPK tersebut (kalikan pembilang dan penyebut dengan angka pengali yang sama).
   - Langkah 3: Setelah penyebut sama, barulah jumlahkan atau kurangkan pembilangnya. Jangan pernah langsung menjumlahkan penyebut dengan penyebut!
5. Menyederhanakan Pecahan: Bagi pembilang dan penyebut dengan FPB-nya hingga menjadi bentuk paling sederhana.`,
  },
  {
    id: 'sd-ipas-tumbuhan',
    title: 'Tumbuhan Sumber Kehidupan: Fotosintesis',
    subject: 'IPAS',
    gradeLevel: 'Kelas IV SD',
    content: `Topik: Bagian Tubuh Tumbuhan dan Proses Fotosintesis (Kelas IV SD)
1. Fungsi Bagian Tumbuhan:
   - Akar: Menyerap air dan zat hara (mineral) dari dalam tanah serta memperkokoh berdirinya tumbuhan.
   - Batang: Mengangkut air dari akar ke daun serta mengedarkan hasil makanan ke seluruh bagian tumbuhan.
   - Daun: Tempat utama berlangsungnya fotosintesis (memasak makanan) karena memiliki klorofil (zat hijau daun).
2. Proses Fotosintesis:
   - Bahan yang dibutuhkan: Air (diserap akar), Gas Karbon Dioksida / CO2 (masuk lewat mulut daun atau stomata), dan Energi Cahaya Matahari (ditangkap klorofil).
   - Hasil fotosintesis: Karbohidrat/Glukosa (makanan dan energi tumbuh bagi tumbuhan) dan Gas Oksigen / O2 (dilepaskan ke udara untuk pernapasan manusia dan hewan).
3. Waktu Fotosintesis: Terjadi pada siang hari saat ada cahaya matahari atau sumber cahaya yang cukup.`,
  },
  {
    id: 'sd-bindo-idepokok',
    title: 'Menentukan Ide Pokok & Kalimat Utama Paragraf',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas V SD',
    content: `Topik: Ide Pokok dan Kalimat Utama dalam Bacaan (Kelas V SD)
1. Kalimat Utama: Kalimat yang memuat inti permasalahan atau gagasan utama dalam suatu paragraf. Sifatnya lebih umum dibandingkan kalimat lain.
2. Letak Kalimat Utama:
   - Paragraf Deduktif: Kalimat utama terletak di awal paragraf.
   - Paragraf Induktif: Kalimat utama terletak di akhir paragraf (sering ditandai kata penyimpul seperti "jadi", "oleh karena itu", "dengan demikian").
3. Kalimat Penjelas: Kalimat-kalimat lain yang berisi contoh, rincian, atau alasan untuk mendukung kalimat utama.
4. Ide Pokok (Gagasan Pokok): Inti sari singkat dari kalimat utama yang mewakili isi keseluruhan paragraf. Cara mencarinya: baca seluruh paragraf dengan cermat, temukan kalimat utama, lalu ambil inti maknanya dalam frasa atau kalimat singkat.`,
  },
];

export const INITIAL_STUDENT_LOGS: StudentErrorLog[] = [
  {
    id: 'log-sd-01',
    studentName: 'Raka Pratama (Kelas 5A)',
    question: 'Hitung hasil dari 1/2 + 1/3!',
    studentAttempt: '1/2 + 1/3 = 2/5',
    errorNote: 'Langsung menjumlahkan pembilang dengan pembilang dan penyebut dengan penyebut tanpa mencari KPK.',
    recordedAt: '08:15 WIB',
    source: 'Catatan Kelas',
  },
  {
    id: 'log-sd-02',
    studentName: 'Sinta Wulandari (Kelas 5A)',
    question: 'Hitung hasil pengurangan 3/4 - 1/2!',
    studentAttempt: '3/4 - 1/2 = 2/2 = 1',
    errorNote: 'Mengurangkan pembilang dan penyebut secara langsung pada pecahan berbeda penyebut.',
    recordedAt: '08:28 WIB',
    source: 'Catatan Kelas',
  },
  {
    id: 'log-sd-03',
    studentName: 'Doni Saputra (Kelas 5B)',
    question: 'Carilah satu pecahan yang senilai dengan 2/3!',
    studentAttempt: 'Pecahan senilainya 4/3.',
    errorNote: 'Hanya mengalikan pembilang dengan 2, tetapi lupa mengalikan penyebutnya dengan angka yang sama.',
    recordedAt: '08:40 WIB',
    source: 'Catatan Kelas',
  },
  {
    id: 'log-sd-04',
    studentName: 'Larasati (Kelas 5A)',
    question: 'Ubah 1/2 menjadi pecahan berpenyebut 6 untuk menjumlahkan 1/2 + 1/6.',
    studentAttempt: '1/2 menjadi 1/6, jadi hasilnya 2/6.',
    errorNote: 'Sudah mengubah penyebut ke KPK (6), tetapi lupa mengalikan pembilangnya dengan 3.',
    recordedAt: '08:53 WIB',
    source: 'Catatan Kelas',
  },
];

export const STUDENT_STARTER_PROMPTS = [
  {
    label: 'Cek langkah pecahan',
    text: 'Kak, hasil dari 1/2 + 1/3 apakah 2/5 karena atas tambah atas dan bawah tambah bawah?',
  },
  {
    label: 'Tanya pecahan senilai',
    text: 'Saya mau mencari pecahan senilai dari 2/3, kalau pembilangnya dikali 2 jadi 4/3 benar nggak Kak?',
  },
  {
    label: 'Bantu pahami KPK',
    text: 'Kak, bagaimana cara menentukan KPK supaya penyebut pecahan bisa disamakan?',
  },
];

