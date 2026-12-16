import type { MateriGuru, StudentErrorLog } from '../types/kelasSaku';

export interface KurikulumMerdekaSubjectOption {
  name: string;
  faseInfo: string;
}

export type KurikulumMerdekaPhaseId = 'A' | 'B' | 'C';

export interface KurikulumMerdekaPhaseOption {
  id: KurikulumMerdekaPhaseId;
  label: string;
  description: string;
}

export interface PhaseGradeOption {
  gradeLevel: string;
  label: string;
}

export interface PhaseSubjectMateriPreset extends MateriGuru {
  phase: KurikulumMerdekaPhaseId;
}

export const KURIKULUM_MERDEKA_SD_PHASES: KurikulumMerdekaPhaseOption[] = [
  {
    id: 'A',
    label: 'Fase A (Kelas 1 – 2)',
    description: 'Fondasi literasi, numerasi dasar, dan pengenalan diri',
  },
  {
    id: 'B',
    label: 'Fase B (Kelas 3 – 4)',
    description: 'Pengembangan konsep dasar, IPAS awal, dan penalaran',
  },
  {
    id: 'C',
    label: 'Fase C (Kelas 5 – 6)',
    description: 'Pemecahan masalah, analisis bacaan, dan penerapan konsep',
  },
];

export const PHASE_GRADES_MAP: Record<KurikulumMerdekaPhaseId, PhaseGradeOption[]> = {
  A: [
    { gradeLevel: 'Kelas I SD (Fase A)', label: 'Kelas 1 (I SD)' },
    { gradeLevel: 'Kelas II SD (Fase A)', label: 'Kelas 2 (II SD)' },
  ],
  B: [
    { gradeLevel: 'Kelas III SD (Fase B)', label: 'Kelas 3 (III SD)' },
    { gradeLevel: 'Kelas IV SD (Fase B)', label: 'Kelas 4 (IV SD)' },
  ],
  C: [
    { gradeLevel: 'Kelas V SD (Fase C)', label: 'Kelas 5 (V SD)' },
    { gradeLevel: 'Kelas VI SD (Fase C)', label: 'Kelas 6 (VI SD)' },
  ],
};

export function inferPhaseFromGradeLevel(gradeLevel: string): KurikulumMerdekaPhaseId {
  const upper = (gradeLevel || '').toUpperCase();
  if (
    upper.includes('FASE A') ||
    /\b(I|II)\b/.test(upper) ||
    /\b[12]\b/.test(upper)
  ) {
    return 'A';
  }
  if (
    upper.includes('FASE B') ||
    /\b(III|IV)\b/.test(upper) ||
    /\b[34]\b/.test(upper)
  ) {
    return 'B';
  }
  return 'C';
}

export const KURIKULUM_MERDEKA_SD_SUBJECTS: KurikulumMerdekaSubjectOption[] = [
  {
    name: 'Pendidikan Agama dan Budi Pekerti',
    faseInfo: 'Fase A–C (Kelas 1–6 SD)',
  },
  {
    name: 'Pendidikan Pancasila',
    faseInfo: 'Fase A–C (Kelas 1–6 SD)',
  },
  {
    name: 'Bahasa Indonesia',
    faseInfo: 'Fase A–C (Kelas 1–6 SD)',
  },
  {
    name: 'Matematika',
    faseInfo: 'Fase A–C (Kelas 1–6 SD)',
  },
  {
    name: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    faseInfo: 'Fase A–C (Pengenalan Alam – IPAS)',
  },
  {
    name: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    faseInfo: 'Fase A–C (Kelas 1–6 SD)',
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
    faseInfo: 'Fase A–C (Kosakata – Teks Sederhana)',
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

const ALL_GRADE_SUBJECT_PRESETS: PhaseSubjectMateriPreset[] = [
  // ===================== FASE A — KELAS 1 (I SD) =====================
  {
    id: 'k1-agama',
    phase: 'A',
    title: 'Kasih Sayang, Jujur, dan Doa Sehari-hari',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Akhlak Terpuji dan Kasih Sayang di Rumah (Kelas 1 SD)
1. Berkata Jujur: Selalu mengatakan hal yang sebenarnya kepada orang tua, guru, dan teman. Jika berbuat salah, segera meminta maaf.
2. Hormat kepada Orang Tua dan Guru: Mengucapkan salam saat masuk rumah atau kelas serta berbicara dengan suara lembut.
3. Kebiasaan Bersyukur: Berdoa sebelum dan sesudah makan, tidur, dan belajar sebagai tanda syukur kepada Tuhan Yang Maha Esa.`,
  },
  {
    id: 'k1-pancasila',
    phase: 'A',
    title: 'Mengenal Simbol Sila Pancasila & Aturan di Rumah',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Lima Simbol Pancasila dan Aturan Dasar (Kelas 1 SD)
1. Simbol Sila Pancasila:
   - Sila 1 (Bintang): Rajin berdoa.
   - Sila 2 (Rantai Emas): Menyayangi dan menolong teman.
   - Sila 3 (Pohon Beringin): Hidup rukun bersama teman.
   - Sila 4 (Kepala Banteng): Bermusyawarah memilih kegiatan bersama.
   - Sila 5 (Padi dan Kapas): Berbagi dan bersikap adil.
2. Aturan di Rumah: Merapikan mainan setelah bermain, mencuci tangan sebelum makan, dan tidur tepat waktu.`,
  },
  {
    id: 'k1-bindo',
    phase: 'A',
    title: 'Mengenal Huruf Vokal–Konsonan & Membaca Suku Kata',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Huruf Vokal, Konsonan, dan Membaca Suku Kata (Kelas 1 SD)
1. Huruf Vokal (Huruf Hidup): a, i, u, e, o.
2. Huruf Konsonan: Huruf selain vokal, misalnya b, c, d, k, l, m, p, s, t.
3. Menggabungkan Suku Kata Menjadi Kata: ba-ju (baju), bu-ku (buku), bo-la (bola), ma-ta (mata).
4. Memperkenalkan Diri dengan Santun: Menyebutkan nama panggilan, umur, dan nama sekolah dengan suara yang jelas.`,
  },
  {
    id: 'k1-mtk',
    phase: 'A',
    title: 'Membilang 1–20, Penjumlahan, & Pengurangan Awal',
    subject: 'Matematika',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Bilangan 1–20 dan Penjumlahan–Pengurangan Sederhana (Kelas 1 SD)
1. Membilang Banyak Benda: Menghitung benda satu per satu dari 1 sampai 20 dengan teliti.
2. Membandingkan Banyak Benda: Menggunakan kata "lebih banyak", "lebih sedikit", atau "sama banyak".
3. Penjumlahan (Menggabung): Contoh 4 kelereng + 3 kelereng = 7 kelereng. Dihitung maju mulai dari bilangan yang lebih besar.
4. Pengurangan (Mengambil/Sisa): Contoh 9 pensil - 4 pensil = 5 pensil.`,
  },
  {
    id: 'k1-ipas',
    phase: 'A',
    title: 'Mengenal Bagian Tubuhku & Cara Merawatnya',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Anggota Tubuh Manusia dan Kebersihan Diri (Kelas 1 SD)
1. Bagian Tubuh Utama: Kepala (mata, hidung, telinga, mulut), badan, tangan, dan kaki.
2. Kegunaan Anggota Tubuh: Tangan untuk memegang dan menulis, kaki untuk berjalan dan melompat, mata untuk melihat, telinga untuk mendengar.
3. Merawat Tubuh: Mandi dua kali sehari, mencuci tangan dengan sabun, dan memotong kuku secara teratur.`,
  },
  {
    id: 'k1-pjok',
    phase: 'A',
    title: 'Gerak Jalan, Lari Pelan, & Melompat Aman',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Gerak Dasar Berpindah Tempat / Lokomotor (Kelas 1 SD)
1. Berjalan Lurus ke Depan: Pandangan lurus ke depan, ayunkan lengan secara bergantian dengan langkah kaki.
2. Berlari Pelan: Tubuh agak condong ke depan dan hindari bertabrakan dengan teman.
3. Melompat dan Mendarat: Tolak dengan kedua kaki dan mendarat sambil menekuk kedua lutut agar tidak cedera.`,
  },
  {
    id: 'k1-seni-musik',
    phase: 'A',
    title: 'Bunyi Alam vs Bunyi Buatan & Tepuk Irama',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Mengenal Bunyi di Sekitar Kita (Kelas 1 SD)
1. Bunyi Alam: Suara angin bertiup, hujan turun, ombak laut, dan kicau burung.
2. Bunyi Buatan: Suara tepuk tangan, peluit, bel sekolah, dan ketukan alat musik.
3. Mengikuti Irama Lagu: Bertepuk tangan sesuai ketukan teratur 1-2-3-4 saat bernyanyi bersama.`,
  },
  {
    id: 'k1-seni-rupa',
    phase: 'A',
    title: 'Mengenal Garis, Bentuk Dasar, & Warna Primer',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Garis, Bentuk Geometris, dan Warna Dasar (Kelas 1 SD)
1. Macam Garis: Garis lurus, garis lengkung, dan garis zig-zag.
2. Bentuk Dasar: Lingkaran (roda/matahari), persegi (jendela), dan segitiga (atap rumah).
3. Tiga Warna Primer: Merah, Kuning, dan Biru. Campuran warna primer menghasilkan warna sekunder (oranye, hijau, ungu).`,
  },
  {
    id: 'k1-seni-tari',
    phase: 'A',
    title: 'Gerak Kepala, Tangan, & Kaki dalam Tarian Sederhana',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Mengenal Gerak Anggota Tubuh dalam Tari (Kelas 1 SD)
1. Gerak Kepala: Menengok ke kanan dan ke kiri serta mengangguk pelan mengikuti hitungan.
2. Gerak Tangan: Melambai ke atas dan merentang seperti sayap kupu-kupu.
3. Gerak Kaki: Melangkah maju, mundur, dan berjinjit ringan sambil tersenyum ceria.`,
  },
  {
    id: 'k1-seni-teater',
    phase: 'A',
    title: 'Ekspresi Senang, Sedih, & Terkejut dalam Bermain Peran',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Mimik Wajah dan Suara Jelas (Kelas 1 SD)
1. Ekspresi Wajah: Tersenyum saat gembira, cemberut saat sedih, dan membuka mata lebar saat terkejut.
2. Berbicara Jelas: Mengucapkan kata dengan lantang dan sopan saat memerankan tokoh dalam cerita pendek.`,
  },
  {
    id: 'k1-bing',
    phase: 'A',
    title: 'Greetings & Numbers 1–10 in English',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topic: Daily Greetings and Numbers 1–10 (Kelas 1 SD)
1. Greetings: "Good morning!" (Selamat pagi), "Hello!" (Halo), "Goodbye!" (Sampai jumpa).
2. Introducing Name: "My name is ..." (Nama saya ...).
3. Numbers 1–10: One (1), Two (2), Three (3), Four (4), Five (5), Six (6), Seven (7), Eight (8), Nine (9), Ten (10).`,
  },
  {
    id: 'k1-mulok',
    phase: 'A',
    title: 'Sapaan Sopan Daerah & Mengenal Lingkungan Rumah',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Tata Krama dan Kata Sapaan Daerah (Kelas 1 SD)
1. Kata Sapaan Sopan: Mengucapkan permisi, terima kasih, dan salam dengan bahasa daerah setempat kepada orang tua dan guru.
2. Sikap Rukun di Rumah: Membantu merapikan sandal dan menyapa tetangga dengan ramah.`,
  },

  // ===================== FASE A — KELAS 2 (II SD) =====================
  {
    id: 'k2-agama',
    phase: 'A',
    title: 'Saling Menolong, Berbagi, & Adab di Sekolah',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Hidup Rukun, Tolong-Menolong, dan Adab Belajar (Kelas 2 SD)
1. Tolong-Menolong dalam Kebaikan: Meminjamkan pensil kepada teman yang lupa membawa dan membantu membersihkan papan tulis.
2. Menjaga Kebersihan Sebagai Wujud Syukur: Membuang sampah di tempatnya karena kebersihan adalah sebagian dari iman dan perintah Tuhan.
3. Tidak Memilih-Milih Teman: Bermain bersama semua teman tanpa mengejek perbedaan.`,
  },
  {
    id: 'k2-pancasila',
    phase: 'A',
    title: 'Penerapan Nilai Pancasila di Sekolah & Musyawarah Kelas',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Sikap Sesuai Pancasila dan Tata Tertib Sekolah (Kelas 2 SD)
1. Contoh Perilaku di Sekolah:
   - Sila 1: Berdoa sebelum memulai pelajaran.
   - Sila 2: Menjenguk atau mendoakan teman yang sakit.
   - Sila 3: Mengikuti upacara bendera dengan tertib.
   - Sila 4: Memilih jadwal piket atau permainan lewat diskusi bersama.
   - Sila 5: Melaksanakan tugas piket kelas secara bergantian dan adil.
2. Menaati Aturan Sekolah: Datang tepat waktu, memakai seragam rapi, dan antre dengan tertib.`,
  },
  {
    id: 'k2-bindo',
    phase: 'A',
    title: 'Huruf Kapital, Tanda Titik (.), & Tanda Tanya (?)',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Penggunaan Huruf Kapital, Tanda Baca, dan Kalimat Tanya (Kelas 2 SD)
1. Huruf Kapital: Digunakan pada awal kalimat, nama orang, dan nama hari (Contoh: "Hari Senin Budi pergi ke perpustakaan.").
2. Tanda Titik (.): Dipakai di akhir kalimat pernyataan atau berita.
3. Tanda Tanya (?): Dipakai di akhir kalimat tanya yang menggunakan kata Apa, Siapa, Di mana, Kapan, Mengapa, atau Bagaimana.
4. Memahami Bacaan Pendek: Menemukan tokoh dan peristiwa utama dari cerita pendek 4–6 kalimat.`,
  },
  {
    id: 'k2-mtk',
    phase: 'A',
    title: 'Nilai Tempat Puluhan–Satuan & Penjumlahan Bersusun 1–100',
    subject: 'Matematika',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Nilai Tempat dan Operasi Hitung Bilangan 1–100 (Kelas 2 SD)
1. Nilai Tempat Bilangan Dua Angka: Pada bilangan 46, angka 4 bernilai puluhan (40) dan angka 6 bernilai satuan (6).
2. Penjumlahan Bersusun: Jumlahkan satuan dengan satuan lebih dulu, baru puluhan dengan puluhan. Jika satuan mencapai 10 atau lebih, simpan 1 puluhan ke kolom puluhan.
3. Pengurangan Bersusun: Kurangkan satuan dulu. Jika satuan atas lebih kecil, pinjam 1 puluhan (= 10 satuan) dari kolom puluhan.
4. Pengenalan Perkalian Dasar: Perkalian adalah penjumlahan berulang (contoh: 3 × 4 = 4 + 4 + 4 = 12).`,
  },
  {
    id: 'k2-ipas',
    phase: 'A',
    title: 'Lima Panca Indra Manusia & Merawat Hewan–Tumbuhan',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Panca Indra dan Lingkungan Sekitar (Kelas 2 SD)
1. Lima Panca Indra:
   - Mata (melihat bentuk dan warna).
   - Telinga (mendengar suara).
   - Hidung (mencium bau).
   - Lidah (mengecap rasa manis, asin, asam, pahit).
   - Kulit (meraba halus, kasar, panas, dingin).
2. Merawat Makhluk Hidup: Menyiram tanaman secara teratur dan memberi makan hewan peliharaan agar tumbuh sehat.`,
  },
  {
    id: 'k2-pjok',
    phase: 'A',
    title: 'Gerak Non-Lokomotor, Keseimbangan, & Menjaga Kebersihan',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Gerak di Tempat, Keseimbangan, dan Pola Hidup Bersih (Kelas 2 SD)
1. Gerak Non-Lokomotor (Di Tempat): Mengayunkan lengan, memutar pinggang, dan menekuk lutut sebelum berolahraga.
2. Latihan Keseimbangan: Berdiri dengan satu kaki selama 5–10 hitungan dan berjalan di atas garis lurus.
3. Kesehatan Diri: Menggosok gigi minimal 2 kali sehari (sesudah sarapan dan sebelum tidur) serta minum air putih yang cukup.`,
  },
  {
    id: 'k2-seni-musik',
    phase: 'A',
    title: 'Tempo Cepat–Lambat & Tinggi–Rendah Nada Lagu Anak',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Tempo dan Dinamika Lagu Anak (Kelas 2 SD)
1. Tempo Lagu: Kecepatan ketukan dalam lagu. Lagu gembira dinyanyikan agak cepat, sedangkan lagu tenang dinyanyikan lebih lambat.
2. Dinamika (Keras dan Lembut): Bernyanyi dengan suara lembut atau kuat sesuai suasana lirik lagu.
3. Menyanyikan Lagu Wajib/Anak: Menyanyi bersama kelompok secara kompak tanpa berteriak.`,
  },
  {
    id: 'k2-seni-rupa',
    phase: 'A',
    title: 'Campuran Warna Sekunder & Kolase Bahan Alam',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Pencampuran Warna dan Karya Kolase Sederhana (Kelas 2 SD)
1. Warna Sekunder (Campuran Dua Warna Primer):
   - Merah + Kuning = Oranye
   - Biru + Kuning = Hijau
   - Merah + Biru = Ungu
2. Kolase Bahan Alam: Menempelkan daun kering, biji-bijian, atau potongan kertas warna pada pola gambar hingga rapi.`,
  },
  {
    id: 'k2-seni-tari',
    phase: 'A',
    title: 'Meniru Gerak Hewan & Tumbuhan Sesuai Hitungan 1–8',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Gerak Imitatif Alam dalam Tarian (Kelas 2 SD)
1. Gerak Tumbuhan: Mengayunkan tangan seperti dahan tertiup angin dan gerakan bunga menguncup lalu mekar.
2. Gerak Hewan: Melompat kecil seperti kelinci atau mengepakkan lengan seperti burung terbang.
3. Ketukan Hitungan: Menyelaraskan setiap gerakan secara bersama-sama sesuai hitungan 1 sampai 8.`,
  },
  {
    id: 'k2-seni-teater',
    phase: 'A',
    title: 'Bermain Peran Percakapan Sederhana dengan Sopan',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Dialog Singkat dan Gestur Tubuh (Kelas 2 SD)
1. Gestur Tubuh: Menunjukkan sikap tokoh lewat gerakan tangan dan cara berdiri (misalnya membungkuk seperti kakek atau berjalan tegap).
2. Bermain Peran Berpasangan: Memeragakan percakapan pendek saat meminjam buku atau menolong teman dengan suara jelas dan intonasi ramah.`,
  },
  {
    id: 'k2-bing',
    phase: 'A',
    title: 'Colors, Fruits, and My Family in English',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topic: Colors, Fruits, and Family Members (Kelas 2 SD)
1. Colors: Red (Merah), Blue (Biru), Yellow (Kuning), Green (Hijau), Orange (Jingga).
2. Fruits: Apple (Apel), Banana (Pisang), Mango (Mangga), Orange (Jeruk). Contoh: "I like banana."
3. Family: Father (Ayah), Mother (Ibu), Brother (Saudara laki-laki), Sister (Saudara perempuan).`,
  },
  {
    id: 'k2-mulok',
    phase: 'A',
    title: 'Permainan Tradisional Anak & Nilai Kejujuran',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Permainan Tradisional Daerah (Kelas 2 SD)
1. Contoh Permainan Tradisional: Congklak, engklek, egrang batok, dan petak umpet.
2. Manfaat Bermain Permainan Tradisional: Melatih ketangkasan tubuh, kerja sama, kesabaran menunggu giliran, dan sikap jujur tidak curang.`,
  },

  // ===================== FASE B — KELAS 3 (III SD) =====================
  {
    id: 'k3-agama',
    phase: 'B',
    title: 'Sifat Mandiri, Bersyukur, & Berbakti kepada Orang Tua',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Kemandirian, Rasa Syukur, dan Bakti kepada Orang Tua (Kelas 3 SD)
1. Sikap Mandiri: Menyiapkan buku pelajaran sendiri, membereskan tempat tidur, dan menyelesaikan tugas sekolah tepat waktu.
2. Bersyukur atas Nikmat Tuhan: Tidak menyia-nyiakan makanan, menjaga kesehatan tubuh, dan rajin beribadah.
3. Menghormati Orang Tua dan Guru: Mendengarkan nasihat dengan sopan dan membantu pekerjaan ringan di rumah.`,
  },
  {
    id: 'k3-pancasila',
    phase: 'B',
    title: 'Identitas Diri, Keragaman Budaya, & Aturan Lingkungan',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Menghargai Keragaman dan Aturan di Lingkungan Sekitar (Kelas 3 SD)
1. Mengenal Identitas & Keragaman: Indonesia memiliki beragam suku bangsa, bahasa daerah, rumah adat, dan makanan khas.
2. Sikap Menghargai Perbedaan: Tidak mengejek logat bahasa teman dan mau mempelajari kebudayaan daerah lain.
3. Aturan Tertulis dan Tidak Tertulis: Menaati tata tertib sekolah maupun aturan sopan santun di masyarakat.`,
  },
  {
    id: 'k3-bindo',
    phase: 'B',
    title: 'Membuat Kalimat Efektif, Sinonim–Antonim, & Tanda Kutip',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Kalimat Efektif, Kosakata Baru, dan Tanda Baca (Kelas 3 SD)
1. Unsur Kalimat Lengkap (S-P-O-K): Subjek (pelaku), Predikat (kata kerja), Objek (sasaran), dan Keterangan (tempat/waktu).
2. Sinonim dan Antonim:
   - Sinonim (persamaan kata): pintar = pandai, melihat = memandang.
   - Antonim (lawan kata): besar >< kecil, rajin >< malas.
3. Menemukan Informasi Teks: Membaca cerita atau teks informasi singkat lalu menjawab pertanyaan menggunakan kata tanya Adiksimba (Apa, Di mana, Kapan, Siapa, Mengapa, Bagaimana).`,
  },
  {
    id: 'k3-mtk',
    phase: 'B',
    title: 'Bilangan Ribuan, Perkalian Dasar, & Satuan Panjang–Berat',
    subject: 'Matematika',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Bilangan Cacah sampai 1.000 dan Pengukuran Panjang–Berat (Kelas 3 SD)
1. Nilai Tempat Ribuan: Pada bilangan 2.458 -> 2 ribuan (2.000), 4 ratusan (400), 5 puluhan (50), 8 satuan (8).
2. Perkalian dan Pembagian Dasar: Pembagian merupakan kebalikan dari perkalian (contoh: 7 × 5 = 35, maka 35 : 5 = 7).
3. Satuan Baku Panjang dan Berat:
   - Panjang: 1 meter (m) = 100 sentimeter (cm).
   - Berat: 1 kilogram (kg) = 1.000 gram (g).`,
  },
  {
    id: 'k3-ipas',
    phase: 'B',
    title: 'Ciri Makhluk Hidup, Daur Hidup Hewan, & Energi Sekitar',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Ciri Makhluk Hidup dan Perubahan Wujud Benda Sederhana (Kelas 3 SD)
1. Ciri-Ciri Makhluk Hidup: Bernapas, membutuhkan makanan dan air, bergerak, tumbuh berkembang, berkembang biak, dan peka terhadap rangsangan.
2. Daur Hidup Hewan (Metamorfosis):
   - Metamorfosis Sempurna (4 tahap): Telur -> Larva/Ulat -> Pupa/Kepompong -> Dewasa (contoh: kupu-kupu, nyamuk).
   - Metamorfosis Tidak Sempurna (3 tahap): Telur -> Nimfa -> Dewasa (contoh: belalang, kecoa).
3. Sumber Energi Utama di Bumi: Matahari menghasilkan energi panas dan cahaya.`,
  },
  {
    id: 'k3-pjok',
    phase: 'B',
    title: 'Kombinasi Jalan–Lari–Lompat & Istirahat yang Cukup',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Kombinasi Gerak Dasar dan Pola Istirahat Sehat (Kelas 3 SD)
1. Kombinasi Gerak Lokomotor: Berjalan lalu berlari pelan melewati rintangan kun (cone) dan melompati simpai dengan aman.
2. Permainan Melempar dan Menangkap Bola: Fokus pada arah bola dan gunakan kedua tangan saat menangkap bola.
3. Pentingnya Istirahat & Tidur: Anak SD membutuhkan tidur malam sekitar 9–10 jam agar tubuh bugar dan siap belajar keesokan harinya.`,
  },
  {
    id: 'k3-seni-musik',
    phase: 'B',
    title: 'Notasi Angka Dasar & Alat Musik Ritmis–Melodis',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Pengenalan Notasi Angka dan Alat Musik (Kelas 3 SD)
1. Notasi Angka: 1 (do), 2 (re), 3 (mi), 4 (fa), 5 (sol), 6 (la), 7 (si), 1̇ (do tinggi).
2. Alat Musik Ritmis (pengatur irama, tidak bernada): Kendang, marakas, tamborin, dan triangle.
3. Alat Musik Melodis (bernadanya jelas): Pianika, rekorder, dan angklung.`,
  },
  {
    id: 'k3-seni-rupa',
    phase: 'B',
    title: 'Gambar Dekoratif Motif Tumbuhan & Simetri Lipat',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Karya Seni Dekoratif dan Unsur Simetri (Kelas 3 SD)
1. Gambar Dekoratif: Gambar hiasan yang memadukan susunan garis, bentuk bidang, dan warna agar tampak indah (contoh: hiasan motif daun, bunga, atau matahari).
2. Keseimbangan Simetris: Bagian kiri dan bagian kanan gambar memiliki bentuk serta ukuran yang seimbang seperti lipatan kertas.`,
  },
  {
    id: 'k3-seni-tari',
    phase: 'B',
    title: 'Unsur Ruang, Waktu, & Tenaga dalam Gerak Tari',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Mengenal Ruang, Waktu, dan Tenaga Tari (Kelas 3 SD)
1. Ruang Gerak: Gerak lebar (merentangkan tangan jauh) dan gerak sempit (merapatkan tangan ke tubuh).
2. Waktu/Tempo: Gerak cepat yang lincah dan gerak lambat yang lembut sesuai iringan musik.
3. Tenaga: Gerak bertenaga kuat (menghentak kaki tegas) dan gerak bertenaga ringan (melambai lembut).`,
  },
  {
    id: 'k3-seni-teater',
    phase: 'B',
    title: 'Bercerita dengan Boneka Tangan & Perubahan Suara Tokoh',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Teknik Olah Suara dan Memainkan Peran Tokoh (Kelas 3 SD)
1. Karakter Suara Tokoh: Membedakan suara tokoh yang ramah, suara tokoh pemalu, dan suara tokoh yang bersemangat.
2. Artikulasi Jelas: Mengucapkan setiap kata dengan mulut terbuka cukup agar dialog mudah dimengerti penonton.`,
  },
  {
    id: 'k3-bing',
    phase: 'B',
    title: 'Food, Drinks, and Things in the Classroom in English',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topic: Food, Drinks, and Classroom Objects (Kelas 3 SD)
1. Classroom Objects: Book (Buku), Pencil (Pensil), Bag (Tas), Table (Meja), Chair (Kursi), Whiteboard (Papan tulis).
2. Food & Drinks: Rice (Nasi), Bread (Roti), Milk (Susu), Water (Air putih).
3. Simple Expressions: "I have two books." / "I like fried rice and milk."`,
  },
  {
    id: 'k3-mulok',
    phase: 'B',
    title: 'Mengenal Kesenian & Pakaian Adat Daerah Setempat',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Kekayaan Pakaian Adat dan Kesenian Daerah (Kelas 3 SD)
1. Mengenal Pakaian Adat: Memahami bagian pakaian adat daerah dan makna kebersamaan di dalamnya.
2. Menghormati Warisan Daerah: Menjaga kebersihan alat kesenian tradisional sekolah serta bangga mengikuti kegiatan budaya daerah.`,
  },

  // ===================== FASE B — KELAS 4 (IV SD) =====================
  {
    id: 'k4-agama',
    phase: 'B',
    title: 'Keteladanan Sikap Amanah, Sabar, & Toleransi',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Meneladani Sifat Amanah, Sabar, dan Toleransi (Kelas 4 SD)
1. Sikap Amanah (Dapat Dipercaya): Menjaga barang titipan teman, menyampaikan pesan orang tua dengan benar, dan mengerjakan tugas secara jujur.
2. Sikap Sabar: Tidak mudah marah ketika diganggu, mau mengantre dengan tertib, dan tetap tekun berlatih saat menemui soal sulit.
3. Toleransi: Menghormati teman yang sedang menjalankan ibadah sesuai keyakinannya.`,
  },
  {
    id: 'k4-pancasila',
    phase: 'B',
    title: 'Hak & Kewajiban Anak serta Makna Gotong Royong',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Keseimbangan Hak, Kewajiban, dan Gotong Royong (Kelas 4 SD)
1. Kewajiban dan Hak:
   - Kewajiban: Tugas yang harus kita laksanakan dengan tanggung jawab (belajar, menjaga kebersihan, menaati aturan).
   - Hak: Sesuatu yang layak diterima setelah melaksanakan kewajiban (mendapat bimbingan belajar, lingkungan aman dan bersih).
2. Gotong Royong & Musyawarah: Kerja sama meringankan pekerjaan berat dan mencapai kesepakatan bersama secara adil.`,
  },
  {
    id: 'k4-bindo',
    phase: 'B',
    title: 'Kalimat Transitif–Intransitif & Paragraf Deskripsi',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Kalimat Transitif–Intransitif dan Paragraf Deskripsi (Kelas 4 SD)
1. Kalimat Transitif: Kalimat yang memerlukan objek agar maknanya lengkap (Contoh: "Siti menyiram tanaman melati.").
2. Kalimat Intransitif: Kalimat yang tidak memerlukan objek (Contoh: "Adik tertidur pulas di kamar.").
3. Paragraf Deskripsi: Melukiskan benda, hewan, atau tempat secara rinci sehingga pembaca seakan dapat melihat dan merasakannya langsung.`,
  },
  {
    id: 'k4-mtk',
    phase: 'B',
    title: 'Perkalian–Pembagian Bersusun & Keliling–Luas Bangun Datar',
    subject: 'Matematika',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Operasi Hitung serta Keliling & Luas Persegi–Persegi Panjang (Kelas 4 SD)
1. Keliling Bangun Datar (Jumlah panjang seluruh sisi terluar):
   - Keliling Persegi = 4 × sisi.
   - Keliling Persegi Panjang = 2 × (panjang + lebar).
2. Luas Bangun Datar (Besarnya daerah di dalam bangun):
   - Luas Persegi = sisi × sisi (satuan persegi, misalnya cm²).
   - Luas Persegi Panjang = panjang × lebar.
3. Kesalahan yang sering muncul: tertukar antara menjumlahkan sisi (keliling) dan mengalikan sisi (luas).`,
  },
  {
    id: 'k4-ipas',
    phase: 'B',
    title: 'Tumbuhan Sumber Kehidupan: Fotosintesis & Gaya Sekitar',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Bagian Tubuh Tumbuhan dan Proses Fotosintesis (Kelas 4 SD)
1. Fungsi Bagian Tumbuhan:
   - Akar: Menyerap air dan zat hara dari tanah serta memperkokoh tumbuhan.
   - Batang: Mengangkut air dari akar ke daun dan mengedarkan makanan.
   - Daun: Tempat fotosintesis karena memiliki klorofil (zat hijau daun).
2. Proses Fotosintesis: Membutuhkan air, karbon dioksida (CO2 lewat stomata), dan cahaya matahari -> menghasilkan glukosa/karbohidrat dan oksigen (O2).`,
  },
  {
    id: 'k4-pjok',
    phase: 'B',
    title: 'Kebugaran Jasmani, Pemanasan, & Pencegahan Cedera',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Kebugaran Jasmani dan Keselamatan Olahraga (Kelas 4 SD)
1. Komponen Kebugaran: Daya tahan jantung–paru (lari santai/bersepeda), kekuatan otot, kelenturan, dan keseimbangan.
2. Fungsi Pemanasan: Menaikkan suhu tubuh secara bertahap dan melemaskan otot serta sendi agar tidak kram atau terkilir saat berolahraga.
3. Fungsi Pendinginan: Menenangkan detak jantung dan napas setelah aktivitas fisik.`,
  },
  {
    id: 'k4-seni-musik',
    phase: 'B',
    title: 'Birama 4/4, Pola Irama, & Memainkan Pianika Sederhana',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Birama dan Praktik Bermain Melodi Sederhana (Kelas 4 SD)
1. Birama 4/4: Setiap ruas birama terdiri atas 4 ketukan teratur (ketukan pertama terasa lebih kuat).
2. Membaca Notasi Angka: Memperhatikan tanda titik di atas nada (nada tinggi) dan titik di bawah nada (nada rendah).
3. Menjaga Tempo Bersama: Bermain pianika atau rekorder secara serempak mengikuti aba-aba dirigen.`,
  },
  {
    id: 'k4-seni-rupa',
    phase: 'B',
    title: 'Tekstur Nyata–Semu & Motif Batik Dekoratif Nusantara',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Eksplorasi Tekstur dan Motif Dekoratif (Kelas 4 SD)
1. Tekstur Nyata vs Semu:
   - Tekstur Nyata: Terasa kasar atau halus saat diraba (kulit kayu, amplas, kaca).
   - Tekstur Semu: Terlihat bertekstur pada lukisan, padahal kertas tetap rata saat diraba.
2. Gambar Dekoratif Nusantara: Menggambar pola batik sederhana dengan perulangan bentuk lengkung dan warna harmonis.`,
  },
  {
    id: 'k4-seni-tari',
    phase: 'B',
    title: 'Pola Lantai Lurus–Lengkung & Tari Daerah Berkelompok',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Pola Lantai dalam Tari Berkelompok (Kelas 4 SD)
1. Pengertian Pola Lantai: Garis imajiner di lantai yang membentuk formasi penari.
2. Macam Pola Lantai:
   - Pola Garis Lurus (vertikal, horizontal, diagonal): Memberi kesan tegas dan kompak.
   - Pola Garis Lengkung (lingkaran, lengkung depan): Memberi kesan lembut dan akrab.`,
  },
  {
    id: 'k4-seni-teater',
    phase: 'B',
    title: 'Membaca Dialog Ekspresif & Pantomim Sederhana',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Intonasi Dialog dan Pantomim (Kelas 4 SD)
1. Artikulasi dan Intonasi: Mengucapkan dialog dengan jelas serta mengatur tinggi-rendah nada suara sesuai suasana hati tokoh.
2. Pantomim: Pertunjukan tanpa kata yang menceritakan kejadian lewat ekspresi wajah dan gerak tubuh yang meyakinkan.`,
  },
  {
    id: 'k4-bing',
    phase: 'B',
    title: 'Daily Activities, Telling Time, & Simple Present Tense',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topic: Daily Activities and Telling Time (Kelas 4 SD)
1. Daily Activities: Wake up (bangun), Take a bath (mandi), Have breakfast (sarapan), Go to school (berangkat sekolah), Study (belajar).
2. Telling Time: "It is seven o'clock." (07.00), "It is half past six." (06.30).
3. Simple Sentences: "I wake up at five o'clock every morning."`,
  },
  {
    id: 'k4-mulok',
    phase: 'B',
    title: 'Cerita Rakyat Daerah & Pelestarian Makanan Tradisional',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Nilai Moral Cerita Rakyat dan Kuliner Daerah (Kelas 4 SD)
1. Pesan Moral Cerita Rakyat: Mengambil teladan kerja keras, kejujuran, dan bakti kepada orang tua dari legenda Nusantara.
2. Makanan Tradisional: Mengenal bahan pangan lokal sehat dan bangga menjaga warisan kuliner daerah.`,
  },

  // ===================== FASE C — KELAS 5 (V SD) =====================
  {
    id: 'k5-agama',
    phase: 'C',
    title: 'Indahnya Saling Menghargai, Amanah, & Hidup Sederhana',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Menghargai Perbedaan dan Sikap Hidup Sederhana (Kelas 5 SD)
1. Saling Menghargai Pendapat: Mendengarkan teman saat berdiskusi kelompok dan tidak memaksakan kehendak.
2. Sikap Hidup Sederhana dan Tidak Boros: Menggunakan uang jajan secukupnya, menabung, dan menyisihkan sebagian untuk membantu sesama.
3. Kejujuran Akademik: Mengerjakan tugas dan latihan dengan usaha sendiri tanpa menyontek.`,
  },
  {
    id: 'k5-pancasila',
    phase: 'C',
    title: 'Sejarah Lahirnya Pancasila & Norma dalam Masyarakat',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Pancasila sebagai Dasar Negara dan Norma Masyarakat (Kelas 5 SD)
1. Pancasila Pemersatu Bangsa: Kelima sila menjadi pedoman sikap gotong royong dan toleransi antarwarga.
2. Empat Macam Norma:
   - Norma Agama (bersumber dari ajaran Tuhan).
   - Norma Kesusilaan (bersumber dari hati nurani).
   - Norma Kesopanan (tata krama pergaulan masyarakat).
   - Norma Hukum (aturan resmi tertulis dengan sanksi tegas).`,
  },
  {
    id: 'k5-bindo',
    phase: 'C',
    title: 'Menentukan Ide Pokok, Kalimat Utama, & Kalimat Penjelas',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Ide Pokok dan Kalimat Utama dalam Bacaan (Kelas 5 SD)
1. Kalimat Utama: Kalimat yang memuat inti permasalahan paragraf dan bersifat paling umum.
2. Letak Kalimat Utama:
   - Paragraf Deduktif: Di awal paragraf.
   - Paragraf Induktif: Di akhir paragraf (sering ditandai kata "jadi", "oleh karena itu", "dengan demikian").
3. Ide Pokok: Inti sari singkat dari kalimat utama yang mewakili isi keseluruhan paragraf.`,
  },
  {
    id: 'k5-mtk',
    phase: 'C',
    title: 'Operasi Hitung Pecahan & Pecahan Senilai',
    subject: 'Matematika',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Pecahan Senilai, Penjumlahan, dan Pengurangan Pecahan (Kelas 5 SD)
1. Mengenal Pecahan: Pecahan ditulis a/b, dengan 'a' pembilang dan 'b' penyebut.
2. Pecahan Senilai: Pembilang dan penyebut dikali atau dibagi bilangan yang sama (bukan nol). Contoh: 1/2 = 2/4 = 3/6.
3. Penjumlahan & Pengurangan Berpenyebut Sama: Jumlahkan/kurangkan pembilang saja, penyebut TETAP.
4. Berbeda Penyebut: Samakan penyebut dengan KPK terlebih dahulu, ubah pembilang dengan pengali yang sama, lalu hitung pembilangnya. Jangan menjumlahkan penyebut dengan penyebut!`,
  },
  {
    id: 'k5-ipas',
    phase: 'C',
    title: 'Rantai Makanan, Ekosistem, & Siklus Air di Bumi',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Hubungan Makhluk Hidup dalam Ekosistem dan Rantai Makanan (Kelas 5 SD)
1. Komponen Ekosistem: Biotik (makhluk hidup) dan Abiotik (air, tanah, cahaya matahari, udara).
2. Peran dalam Rantai Makanan:
   - Produsen: Tumbuhan hijau (fotosintesis).
   - Konsumen I (herbivora): Pemakan tumbuhan (belalang, tikus).
   - Konsumen II & Puncak: Pemakan konsumen sebelumnya (katak, ular, elang).
   - Pengurai (Dekomposer): Jamur dan bakteri penyubur tanah.`,
  },
  {
    id: 'k5-pjok',
    phase: 'C',
    title: 'Variasi Gerak Permainan Bola Besar & Kebugaran Tubuh',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Variasi Gerak Passing–Dribbling dan Sportivitas (Kelas 5 SD)
1. Permainan Bola Besar: Mengoper bola (passing) akurat kepada rekan tim dan menggiring bola sambil mengontrol kecepatan lari.
2. Kerja Sama Tim & Sportivitas: Mematuhi aturan wasit, menerima kekalahan dengan lapang dada, dan menghormati lawan bermain.`,
  },
  {
    id: 'k5-seni-musik',
    phase: 'C',
    title: 'Tangga Nada Diatonis Mayor–Minor & Ansambel Musik',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Tangga Nada Diatonis dan Musik Ansambel (Kelas 5 SD)
1. Tangga Nada Mayor: Interval 1 - 1 - 1/2 - 1 - 1 - 1 - 1/2, bernuansa riang bersemangat, biasanya berawal dan berakhir nada do (1).
2. Tangga Nada Minor: Interval 1 - 1/2 - 1 - 1 - 1/2 - 1 - 1, bernuansa syahdu atau khidmat, umumnya berawal nada la (6).
3. Ansambel: Memadukan alat musik ritmis dan melodis secara harmonis.`,
  },
  {
    id: 'k5-seni-rupa',
    phase: 'C',
    title: 'Prinsip Ritme, Keseimbangan, & Makrame Sederhana',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Prinsip Ritme Gambar dan Seni Simpul Makrame (Kelas 5 SD)
1. Ritme (Irama Visual): Pengulangan unsur bentuk, garis, atau warna secara teratur sehingga karya tampak hidup dan harmonis.
2. Seni Makrame: Membuat kerajinan tangan seperti gantungan kunci atau gelang menggunakan teknik simpul tali yang rapi.`,
  },
  {
    id: 'k5-seni-tari',
    phase: 'C',
    title: 'Unsur Pendukung Tari: Tata Busana, Rias, & Musik Iringan',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Unsur Pendukung Penyajian Tari Daerah (Kelas 5 SD)
1. Tata Busana dan Rias: Membantu memperkuat karakter penari dan menunjukkan ciri khas daerah asal tarian.
2. Musik Iringan Tari: Bisa berupa iringan internal (tepuk tangan, hentakan kaki, nyanyian penari) maupun eksternal (gamelan, gendang, rekaman musik).`,
  },
  {
    id: 'k5-seni-teater',
    phase: 'C',
    title: 'Mengenal Unsur Tokoh, Latar, & Alur dalam Drama Anak',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Unsur Cerita dan Penokohan dalam Drama (Kelas 5 SD)
1. Watak Tokoh: Protagonis (tokoh baik pembawa pesan moral), Antagonis (tokoh penentang konflik), dan Tritagonis (tokoh penengah).
2. Latar dan Alur: Tempat terjadinya adegan serta urutan kejadian dari awal masalah hingga penyelesaian.`,
  },
  {
    id: 'k5-bing',
    phase: 'C',
    title: 'Quantifiers, Prices, & Describing People in English',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topic: Describing People and Shopping Expressions (Kelas 5 SD)
1. Adjectives for Describing People: Tall (tinggi), Short (pendek), Kind (baik hati), Diligent (rajin), Smart (cerdas).
2. Asking Price & Quantity: "How much is a bottle of water?" / "It is five thousand rupiahs."
3. Example Sentence: "My teacher is kind and helpful."`,
  },
  {
    id: 'k5-mulok',
    phase: 'C',
    title: 'Unggah-Ungguh Bahasa Daerah & Melestarikan Lingkungan',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Ragam Bahasa Sopan Daerah dan Peduli Lingkungan (Kelas 5 SD)
1. Tingkatan Bahasa Daerah: Menggunakan ragam bahasa halus saat berbicara dengan guru atau orang tua, dan ragam akrab dengan teman sebaya.
2. Pelestarian Lingkungan Sekitar: Gotong royong menanam pohon penghijauan dan memilah sampah plastik.`,
  },

  // ===================== FASE C — KELAS 6 (VI SD) =====================
  {
    id: 'k6-agama',
    phase: 'C',
    title: 'Tanggung Jawab Sosial, Empati, & Hidup Rukun di Masyarakat',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Kepedulian Sosial, Kejujuran Akademik, dan Kerukunan (Kelas 6 SD)
1. Kejujuran dalam Belajar dan Ujian: Mengerjakan tugas dan kuis secara mandiri sebagai wujud tanggung jawab moral.
2. Empati Sosial: Membantu korban bencana, menjenguk teman sakit, dan menjaga ucapan baik secara langsung maupun di media digital.
3. Kerukunan dalam Keberagaman: Menghargai perbedaan suku, bahasa, dan keyakinan di masyarakat.`,
  },
  {
    id: 'k6-pancasila',
    phase: 'C',
    title: 'Nilai Pancasila & Persatuan Bhinneka Tunggal Ika',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Pengamalan Pancasila dan Bhinneka Tunggal Ika (Kelas 6 SD)
1. Kesatuan Sila Pancasila: Kelima sila saling menjiwai dalam keputusan musyawarah dan kehidupan berbangsa.
2. Bhinneka Tunggal Ika: Berbeda-beda tetapi tetap satu jua — diwujudkan dengan toleransi budaya, kerja sama lintas suku, serta mengutamakan kepentingan umum di atas kepentingan pribadi.`,
  },
  {
    id: 'k6-bindo',
    phase: 'C',
    title: 'Simpulan Teks Eksplanasi, Fakta–Opini, & Teks Pidato',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Fakta–Opini, Teks Eksplanasi, dan Menyusun Simpulan (Kelas 6 SD)
1. Fakta vs Opini:
   - Fakta: Pernyataan nyata yang dapat dibuktikan kebenarannya (berisi data, angka, atau peristiwa asli).
   - Opini: Pendapat atau penilaian pribadi seseorang (sering ditandai kata "menurut saya", "sebaiknya", "paling indah").
2. Teks Eksplanasi: Teks yang menjelaskan proses terjadinya suatu fenomena alam atau sosial secara runtut (pernyataan umum -> deretan penjelas sebab-akibat -> simpulan).`,
  },
  {
    id: 'k6-mtk',
    phase: 'C',
    title: 'Pecahan–Desimal–Persen, Rasio, & Volume Bangun Ruang',
    subject: 'Matematika',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Hubungan Pecahan–Desimal–Persen, Rasio, dan Bangun Ruang (Kelas 6 SD)
1. Mengubah Bentuk Bilangan:
   - 1/2 = 0,5 = 50% | 1/4 = 0,25 = 25% | 3/4 = 0,75 = 75%.
   - Mengubah pecahan ke persen: kalikan pecahan dengan 100%.
2. Rasio (Perbandingan): Menyederhanakan perbandingan dua besaran dengan membagi keduanya menggunakan FPB (contoh: 12 : 18 = 2 : 3).
3. Volume Kubus & Balok: Volume Kubus = s × s × s; Volume Balok = p × l × t.`,
  },
  {
    id: 'k6-ipas',
    phase: 'C',
    title: 'Sistem Tata Surya, Energi Terbarukan, & Pelestarian Bumi',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Tata Surya, Rotasi–Revolusi Bumi, dan Energi Terbarukan (Kelas 6 SD)
1. Rotasi dan Revolusi Bumi:
   - Rotasi Bumi (berputar pada porosnya 24 jam): Menyebabkan terjadinya siang dan malam serta gerak semu harian matahari.
   - Revolusi Bumi (mengelilingi matahari 365¼ hari): Menyebabkan pergantian musim dan perbedaan lama siang–malam.
2. Energi Terbarukan: Sumber energi ramah lingkungan yang tidak cepat habis, seperti energi surya, angin, air, dan panas bumi.`,
  },
  {
    id: 'k6-pjok',
    phase: 'C',
    title: 'Kombinasi Permainan Bola & Pencegahan Bahaya Rokok',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Variasi Gerak Permainan dan Gaya Hidup Sehat (Kelas 6 SD)
1. Keterampilan Gerak Terpadu: Menggiring, mengoper, dan menembak/memukul bola dengan koordinasi mata–tangan atau mata–kaki yang baik.
2. Menjaga Kesehatan Diri: Menghindari paparan asap rokok dan zat adiktif, menjaga kebersihan organ reproduksi awal, serta membiasakan pola makan bergizi seimbang.`,
  },
  {
    id: 'k6-seni-musik',
    phase: 'C',
    title: 'Interval Nada, Lagu Daerah Nusantara, & Apresiasi Musik',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Interval Nada dan Kekayaan Lagu Daerah (Kelas 6 SD)
1. Pengertian Interval Nada: Jarak antara satu nada dengan nada lainnya (seperti jarak 1 laras atau 1/2 laras).
2. Lagu Daerah Nusantara: Memahami makna lirik lagu daerah (misalnya Gundul-Gundul Pacul, Apuse, Ampar-Ampar Pisang) dan menyanyikannya dengan ekspresi yang tepat.`,
  },
  {
    id: 'k6-seni-rupa',
    phase: 'C',
    title: 'Prinsip Proporsi, Perspektif Gambar, & Kriya Anyaman',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Proporsi, Perspektif Sederhana, dan Kriya Anyaman (Kelas 6 SD)
1. Proporsi dan Perspektif: Benda yang dekat digambar lebih besar dan rinci, sedangkan benda yang jauh tampak lebih kecil ke arah titik hilang.
2. Kriya Anyaman: Menganyam bahan alam/kertas dengan pola anyaman tunggal (1-1) atau ganda (2-2) secara teliti dan rapi.`,
  },
  {
    id: 'k6-seni-tari',
    phase: 'C',
    title: 'Properti Tari Tradisional & Koreografi Kelompok',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Properti Tari Nusantara dan Penyusunan Gerak (Kelas 6 SD)
1. Properti Tari: Benda pelengkap yang mendukung makna tari, misalnya kipas (Tari Pakarena), piring (Tari Piring), dan selendang (Tari Gambyong).
2. Penyajian Koreografi: Memadukan gerak pembuka, inti, peralihan pola lantai dinamis, dan penutup secara kompak.`,
  },
  {
    id: 'k6-seni-teater',
    phase: 'C',
    title: 'Menyusun Naskah Drama Pendek & Blocking Panggung',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Naskah Drama Pendek dan Tata Panggung (Kelas 6 SD)
1. Bagian Naskah Drama: Daftar tokoh, latar tempat–waktu, dialog percakapan, serta petunjuk gerak tokoh (kramagung).
2. Blocking Panggung: Mengatur posisi aktor di panggung agar seimbang dan tidak membelakangi penonton.`,
  },
  {
    id: 'k6-bing',
    phase: 'C',
    title: 'Simple Past Tense & Talking About Past Experiences',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topic: Simple Past Tense (Kelas 6 SD)
1. Verb 2 (Past Action): Went (pergi), Visited (mengunjungi), Studied (belajar), Played (bermain), Read (membaca).
2. Time Signals: Yesterday (kemarin), Last week (minggu lalu), Last Sunday (Minggu lalu).
3. Sentence Patterns:
   - (+) "Budi visited his grandmother yesterday."
   - (-) "Budi did not play football yesterday."
   - (?) "Did you study English last night?" -> "Yes, I did."`,
  },
  {
    id: 'k6-mulok',
    phase: 'C',
    title: 'Aksara/Bahasa Daerah & Kearifan Lokal Pelestarian Alam',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Kearifan Lokal Pelestarian Alam dan Budaya Daerah (Kelas 6 SD)
1. Kearifan Lokal Menjaga Alam: Tradisi masyarakat Nusantara dalam menjaga sumber mata air, hutan desa, dan kebersihan sungai.
2. Inovasi Budaya Daerah: Mengemas cerita, aksara, dan kerajinan daerah agar tetap lestari dan membanggakan generasi muda.`,
  },
];

export function getPhaseClassSubjectPreset(
  gradeLevel: string,
  subject: string
): PhaseSubjectMateriPreset {
  const exact = ALL_GRADE_SUBJECT_PRESETS.find(
    (p) => p.gradeLevel === gradeLevel && p.subject === subject
  );
  if (exact) return exact;

  const sameGrade = ALL_GRADE_SUBJECT_PRESETS.find(
    (p) => p.gradeLevel === gradeLevel
  );
  if (sameGrade) return sameGrade;

  return ALL_GRADE_SUBJECT_PRESETS[0];
}

// Preset cepat default untuk backward compatibility (App.tsx)
export const PRESET_MATERI_GURU: MateriGuru[] = ALL_GRADE_SUBJECT_PRESETS.filter(
  (item) =>
    item.id === 'k5-mtk' ||
    item.id === 'k4-ipas' ||
    item.id === 'k5-bindo'
);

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
