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

export interface PhaseSubjectMateriPreset extends MateriGuru {
  phase: KurikulumMerdekaPhaseId;
}

export const KURIKULUM_MERDEKA_SD_PHASES: KurikulumMerdekaPhaseOption[] = [
  {
    id: 'A',
    label: 'Fase A (Kelas I – II SD)',
    description: 'Fondasi literasi, numerasi dasar, dan pengenalan diri',
  },
  {
    id: 'B',
    label: 'Fase B (Kelas III – IV SD)',
    description: 'Pengembangan konsep dasar, IPAS awal, dan penalaran',
  },
  {
    id: 'C',
    label: 'Fase C (Kelas V – VI SD)',
    description: 'Pemecahan masalah, analisis bacaan, dan penerapan konsep',
  },
];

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
    faseInfo: 'Fase A–C (Pengenalan Alam – IPAS)',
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

export const ALL_PHASE_SUBJECT_PRESETS: PhaseSubjectMateriPreset[] = [
  // ===================== FASE A (Kelas I - II SD) =====================
  {
    id: 'fase-a-agama',
    phase: 'A',
    title: 'Kasih Sayang, Jujur, dan Sopan Santun di Rumah',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Akhlak Terpuji dan Kasih Sayang di Rumah & Sekolah (Fase A)
1. Berkata Jujur: Selalu mengatakan hal yang sebenarnya kepada orang tua, guru, dan teman. Jika melakukan kesalahan, berani mengakui dan meminta maaf.
2. Hormat kepada Orang Tua dan Guru: Mengucapkan salam saat masuk rumah atau kelas, berbicara dengan suara lembut, serta mendengarkan nasihat dengan baik.
3. Berbuat Baik kepada Sesama: Suka menolong teman yang kesulitan, berbagi mainan atau alat tulis, dan tidak mengejek teman.
4. Kebiasaan Bersyukur: Berdoa sebelum dan sesudah makan, tidur, maupun belajar sebagai rasa terima kasih kepada Tuhan Yang Maha Esa.`,
  },
  {
    id: 'fase-a-pancasila',
    phase: 'A',
    title: 'Mengenal Simbol Sila Pancasila & Aturan di Rumah',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Simbol Sila Pancasila dan Aturan Sehari-hari (Fase A)
1. Lima Simbol Pancasila pada Perisai Garuda:
   - Sila ke-1 (Bintang): Ketuhanan Yang Maha Esa — contohnya rajin berdoa.
   - Sila ke-2 (Rantai Emas): Kemanusiaan yang Adil dan Beradab — contohnya membantu teman yang jatuh.
   - Sila ke-3 (Pohon Beringin): Persatuan Indonesia — contohnya bermain rukun tanpa membeda-bedakan teman.
   - Sila ke-4 (Kepala Banteng): Kerakyatan yang Dipimpin oleh Hikmat Kebijaksanaan — contohnya bermusyawarah memilih ketua kelas.
   - Sila ke-5 (Padi dan Kapas): Keadilan Sosial — contohnya berbagi tugas piket kelas secara adil.
2. Aturan di Rumah dan Sekolah: Merapikan tempat tidur, mencuci tangan sebelum makan, dan membuang sampah pada tempatnya agar lingkungan nyaman.`,
  },
  {
    id: 'fase-a-bindo',
    phase: 'A',
    title: 'Membaca Suku Kata, Kalimat Sederhana, & Tanda Baca',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Membaca Nyaring, Suku Kata, dan Penggunaan Tanda Baca (Fase A)
1. Mengenal Suku Kata: Kata terdiri dari gabungan suku kata. Contoh: "bu-ku", "se-ko-lah", "ber-ma-in".
2. Penggunaan Huruf Kapital: Dipakai pada huruf pertama awal kalimat dan huruf pertama nama orang atau nama hari. Contoh: "Hari Senin Ani membaca buku."
3. Tanda Titik (.) dan Tanda Tanya (?):
   - Tanda titik (.) digunakan di akhir kalimat berita atau pernyataan.
   - Tanda tanya (?) digunakan di akhir kalimat pertanyaan (sering diawali kata tanya: Apa, Siapa, Di mana, Kapan).
4. Memahami Isi Bacaan Pendek: Setelah membaca cerita 3–5 kalimat, siswa dapat menjawab siapa tokohnya dan di mana kejadian berlangsung.`,
  },
  {
    id: 'fase-a-mtk',
    phase: 'A',
    title: 'Penjumlahan, Pengurangan 1–100, & Nilai Tempat',
    subject: 'Matematika',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Nilai Tempat Puluhan–Satuan serta Penjumlahan & Pengurangan (Fase A)
1. Nilai Tempat Bilangan Dua Angka:
   - Pada bilangan 35, angka 3 menempati nilai puluhan (nilainya 30) dan angka 5 menempati nilai satuan (nilainya 5).
2. Membandingkan Bilangan: Bandingkan puluhannya terlebih dahulu; jika puluhannya sama, baru bandingkan satuannya. Contoh: 47 lebih besar dari 42.
3. Penjumlahan Bersusun: Jumlahkan angka satuan dengan satuan terlebih dahulu, lalu jumlahkan puluhan dengan puluhan. Jika hasil satuan mencapai 10 atau lebih, simpan 1 puluhan ke kolom puluhan.
4. Pengurangan Bersusun: Kurangkan satuan dengan satuan dulu. Jika satuan atas lebih kecil dari satuan bawah, pinjam 1 puluhan (= 10 satuan) dari kolom puluhan.`,
  },
  {
    id: 'fase-a-ipas',
    phase: 'A',
    title: 'Mengenal Anggota Tubuh, Panca Indra, & Benda Sekitar',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Panca Indra Manusia dan Lingkungan Sekitar (Persiapan IPAS Fase A)
1. Lima Panca Indra dan Kegunaannya:
   - Mata untuk melihat bentuk dan warna benda.
   - Telinga untuk mendengar berbagai suara.
   - Hidung untuk mencium bau wangi atau tidak sedap.
   - Lidah untuk mengecap rasa manis, asin, asam, dan pahit.
   - Kulit untuk meraba permukaan halus, kasar, panas, atau dingin.
2. Menjaga Kebersihan Lingkungan Sekitar: Tumbuhan dan hewan di sekitar rumah perlu disiram dan dirawat agar tumbuh sehat.`,
  },
  {
    id: 'fase-a-pjok',
    phase: 'A',
    title: 'Gerak Dasar Lokomotor & Kebersihan Tubuh',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Gerak Lokomotor, Non-Lokomotor, dan Hidup Bersih (Fase A)
1. Gerak Lokomotor (Berpindah Tempat): Berjalan lurus ke depan, berlari pelan, dan melompat ke depan dengan mendarat menggunakan kedua kaki sambil menekuk lutut.
2. Gerak Non-Lokomotor (Di Tempat): Mengayun lengan, membungkuk, memutar badan, dan peregangan otot sebelum berolahraga agar tidak cedera.
3. Gerak Manipulatif (Dengan Benda): Melempar dan menangkap bola besar dengan dua tangan.
4. Kebiasaan Sehat: Menggosok gigi minimal 2 kali sehari (pagi sesudah sarapan dan malam sebelum tidur) serta memakai pakaian olahraga yang menyerap keringat.`,
  },
  {
    id: 'fase-a-seni-musik',
    phase: 'A',
    title: 'Mengenal Bunyi Alam, Bunyi Buatan, & Ketukan Lagu',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Unsur Bunyi, Irama Sederhana, dan Bernyanyi Bersama (Fase A)
1. Bunyi Alam dan Bunyi Buatan:
   - Bunyi alam berasal dari alam sekitar, seperti suara angin bertiup, air mengalir, dan kicau burung.
   - Bunyi buatan dihasilkan oleh benda atau manusia, seperti tepuk tangan, peluit, dan ketukan meja.
2. Mengenal Tempo (Cepat dan Lambat): Lagu riang biasanya dinyanyikan dengan tempo agak cepat, sedangkan lagu pengantar tidur dinyanyikan lebih lambat.
3. Mengikuti Irama dengan Tepukan: Menepuk tangan secara teratur mengikuti ketukan 1-2-3-4 saat menyanyikan lagu anak-anak.`,
  },
  {
    id: 'fase-a-seni-rupa',
    phase: 'A',
    title: 'Mengenal Garis, Bentuk Geometris, & Warna Primer',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas I SD (Fase A)',
    content: `Topik: Garis, Bentuk Dasar, dan Warna Primer (Fase A)
1. Macam-Macam Garis: Garis lurus, garis lengkung, garis zig-zag, dan garis bergelombang dapat digabungkan untuk menggambar rumah, gunung, atau laut.
2. Bentuk Dasar: Lingkaran (seperti matahari/roda), persegi (seperti jendela), dan segitiga (seperti atap rumah).
3. Tiga Warna Primer (Warna Dasar): Merah, Kuning, dan Biru.
   - Pencampuran warna dasar menghasilkan warna baru: Merah + Kuning menjadi Oranye, Biru + Kuning menjadi Hijau, Merah + Biru menjadi Ungu.`,
  },
  {
    id: 'fase-a-seni-tari',
    phase: 'A',
    title: 'Meniru Gerak Hewan & Tumbuhan Sesuai Hitungan',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Eksplorasi Gerak Tari Sederhana Meniru Alam (Fase A)
1. Gerak Tari Meniru Tumbuhan: Mengayunkan kedua tangan ke kiri dan kanan seperti dahan pohon tertiup angin, serta menguncup dan mekar seperti bunga.
2. Gerak Tari Meniru Hewan: Melompat kecil seperti kelinci atau mengepakkan kedua lengan seperti sayap burung terbang.
3. Keselarasan Gerak dan Hitungan: Setiap gerakan dilakukan secara kompak mengikuti hitungan 1 sampai 8 agar tarian terlihat rapi dan indah.`,
  },
  {
    id: 'fase-a-seni-teater',
    phase: 'A',
    title: 'Ekspresi Wajah & Bermain Peran Cerita Pendek',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Mengenal Ekspresi Emosi dan Gerak Tubuh dalam Teater (Fase A)
1. Ekspresi Wajah (Mimik): Menunjukkan perasaan senang (tersenyum lebar), sedih (bibir melengkung ke bawah), terkejut (mata membulat), dan marah (alis mengerut).
2. Olah Suara Sederhana: Berbicara dengan suara jelas agar terdengar sampai ke barisan belakang saat memerankan tokoh cerita anak.
3. Bermain Peran: Memeragakan situasi sehari-hari, seperti menyapa guru di pagi hari atau meminjam pensil dengan sopan.`,
  },
  {
    id: 'fase-a-bing',
    phase: 'A',
    title: 'Greetings, Numbers 1–10, and Colors in English',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topic: Daily Greetings, Numbers, and Basic Colors (Fase A)
1. Greetings (Sapaan Sederhana):
   - "Good morning!" (Selamat pagi)
   - "How are you?" -> "I am fine, thank you." (Apa kabar? Saya baik, terima kasih)
   - "Goodbye!" (Sampai jumpa)
2. Numbers 1–10: One (1), Two (2), Three (3), Four (4), Five (5), Six (6), Seven (7), Eight (8), Nine (9), Ten (10).
3. Basic Colors: Red (Merah), Blue (Biru), Yellow (Kuning), Green (Hijau), Black (Hitam), White (Putih). Contoh kalimat: "The apple is red."`,
  },
  {
    id: 'fase-a-mulok',
    phase: 'A',
    title: 'Kata Sapaan Sopan & Mengenal Permainan Tradisional',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas II SD (Fase A)',
    content: `Topik: Budaya Santun Daerah dan Permainan Tradisional Anak (Fase A)
1. Kata Sapaan dan Ungkapan Sopan Daerah: Membiasakan mengucapkan salam, terima kasih, dan permisi saat melewati orang yang lebih tua sesuai tata krama daerah setempat.
2. Mengenal Permainan Tradisional: Seperti congklak, petak umpet, atau engklek yang melatih ketangkasan, kejujuran, dan kebersamaan dengan teman.
3. Menjaga Warisan Budaya: Bangga mengenakan pakaian adat daerah saat hari peringatan nasional di sekolah.`,
  },

  // ===================== FASE B (Kelas III - IV SD) =====================
  {
    id: 'fase-b-agama',
    phase: 'B',
    title: 'Keteladanan Sikap Amanah, Sabar, & Peduli Sesama',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Meneladani Sifat Amanah, Sabar, dan Toleransi (Fase B)
1. Sikap Amanah (Dapat Dipercaya): Menjaga barang titipan teman, menyelesaikan tugas piket atau PR tepat waktu tanpa berbohong.
2. Sikap Sabar dan Rendah Hati: Tidak mudah marah ketika diganggu, mau mengantre dengan tertib, dan tidak sombong saat mendapat nilai bagus.
3. Toleransi Antarumat Beragama: Menghormati teman yang sedang beribadah sesuai keyakinannya dan tidak mengganggu ketenangan tempat ibadah.`,
  },
  {
    id: 'fase-b-pancasila',
    phase: 'B',
    title: 'Hak & Kewajiban Anak serta Makna Gotong Royong',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Keseimbangan Hak, Kewajiban, dan Gotong Royong (Fase B)
1. Pengertian Hak dan Kewajiban:
   - Kewajiban adalah segala sesuatu yang harus kita lakukan dengan tanggung jawab (contoh: belajar, menaati tata tertib sekolah, membantu orang tua).
   - Hak adalah sesuatu yang layak kita terima setelah menjalankan kewajiban (contoh: mendapat pelajaran, kasih sayang, dan lingkungan kelas yang bersih).
2. Gotong Royong dan Musyawarah:
   - Gotong royong membuat pekerjaan berat menjadi ringan dan cepat selesai (contoh: kerja bakti membersihkan kelas).
   - Dalam musyawarah, setiap orang boleh berpendapat dan menerima keputusan bersama dengan lapang dada.`,
  },
  {
    id: 'fase-b-bindo',
    phase: 'B',
    title: 'Kalimat Transitif–Intransitif & Paragraf Deskripsi',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Struktur Kalimat SPOK, Transitif–Intransitif, dan Teks Deskripsi (Fase B)
1. Unsur Kalimat (S-P-O-K):
   - Subjek (pelaku), Predikat (pekerjaan/aktivitas), Objek (sasaran tindakan), dan Keterangan (waktu/tempat).
2. Kalimat Transitif vs Intransitif:
   - Kalimat Transitif memerlukan objek agar maknanya lengkap. Contoh: "Rani menyiram bunga." (bunga = objek).
   - Kalimat Intransitif tidak memerlukan objek. Contoh: "Adik tertidur pulas di kamar."
3. Paragraf Deskripsi: Menggambarkan suatu benda, hewan, atau tempat secara rinci seolah-olah pembaca dapat melihat dan merasakannya langsung.`,
  },
  {
    id: 'fase-b-mtk',
    phase: 'B',
    title: 'Perkalian, Pembagian Bersusun, & Keliling–Luas Bangun Datar',
    subject: 'Matematika',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Operasi Perkalian–Pembagian serta Keliling & Luas Persegi–Persegi Panjang (Fase B)
1. Hubungan Perkalian dan Pembagian: Pembagian adalah kebalikan dari perkalian. Contoh: 6 × 4 = 24, maka 24 : 4 = 6.
2. Keliling Bangun Datar (Jumlah panjang seluruh sisi terluar):
   - Keliling Persegi = 4 × sisi.
   - Keliling Persegi Panjang = 2 × (panjang + lebar).
3. Luas Bangun Datar (Besarnya daerah di dalam bangun):
   - Luas Persegi = sisi × sisi (satuan persegi, misalnya cm²).
   - Luas Persegi Panjang = panjang × lebar.
4. Kesalahan yang sering terjadi: tertukar antara rumus keliling (menjumlahkan sisi) dengan luas (mengalikan panjang dan lebar).`,
  },
  {
    id: 'fase-b-ipas',
    phase: 'B',
    title: 'Tumbuhan Sumber Kehidupan: Fotosintesis',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Bagian Tubuh Tumbuhan dan Proses Fotosintesis (Fase B)
1. Fungsi Bagian Tumbuhan:
   - Akar: Menyerap air dan zat hara (mineral) dari dalam tanah serta memperkokoh berdirinya tumbuhan.
   - Batang: Mengangkut air dari akar ke daun serta mengedarkan hasil makanan ke seluruh bagian tumbuhan.
   - Daun: Tempat utama berlangsungnya fotosintesis (memasak makanan) karena memiliki klorofil (zat hijau daun).
2. Proses Fotosintesis:
   - Bahan yang dibutuhkan: Air (diserap akar), Gas Karbon Dioksida / CO2 (masuk lewat stomata/mulut daun), dan Energi Cahaya Matahari (ditangkap klorofil).
   - Hasil fotosintesis: Karbohidrat/Glukosa (makanan tumbuhan) dan Gas Oksigen / O2 (untuk pernapasan makhluk hidup).
3. Waktu Fotosintesis: Terjadi pada siang hari saat ada cahaya matahari atau sumber cahaya yang cukup.`,
  },
  {
    id: 'fase-b-pjok',
    phase: 'B',
    title: 'Kebugaran Jasmani, Pemanasan, & Pencegahan Cedera',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Aktivitas Kebugaran Jasmani dan Keselamatan Berolahraga (Fase B)
1. Komponen Kebugaran Jasmani:
   - Daya tahan jantung dan paru (dilatih lewat lari santai atau bersepeda).
   - Kekuatan otot (dilatih lewat push-up ringan atau sit-up sesuai kemampuan).
   - Kelenturan dan keseimbangan (dilatih lewat berdiri satu kaki sikap kapal terbang).
2. Pentingnya Pemanasan dan Pendinginan:
   - Pemanasan menyiapkan otot dan sendi sebelum latihan inti agar terhindar dari kram atau terkilir.
   - Pendinginan mengembalikan detak jantung dan napas menjadi tenang setelah berolahraga.`,
  },
  {
    id: 'fase-b-seni-musik',
    phase: 'B',
    title: 'Pola Irama, Notasi Angka, & Alat Musik Ritmis–Melodis',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas III SD (Fase B)',
    content: `Topik: Pengenalan Notasi Angka dan Pengelompokan Alat Musik (Fase B)
1. Notasi Angka Dasar: 1 (do), 2 (re), 3 (mi), 4 (fa), 5 (sol), 6 (la), 7 (si), 1̇ (do tinggi). Semakin besar angkanya dalam satu oktaf, nadanya semakin tinggi.
2. Alat Musik Ritmis (Tidak bernada, pengatur irama): Kendang, marakas, tamborin, triangle, dan drum.
3. Alat Musik Melodis (Menghasilkan nada): Pianika, rekorder, angklung, dan gitar.
4. Birama 4/4: Dalam setiap ruas birama terdapat 4 ketukan yang teratur.`,
  },
  {
    id: 'fase-b-seni-rupa',
    phase: 'B',
    title: 'Tekstur Nyata–Semu & Karya Seni Dekoratif Nusantara',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Eksplorasi Tekstur dan Motif Dekoratif (Fase B)
1. Pengertian Tekstur: Sifat permukaan suatu benda.
   - Tekstur Nyata: Terasa saat disentuh dan dilihat sama (misal: kulit kayu kasar, kaca halus, amplas).
   - Tekstur Semu: Terlihat bertekstur pada gambar, tetapi rata saat diraba (misal: lukisan batu atau sisik ikan di kertas).
2. Gambar Dekoratif: Karya seni yang menonjolkan keindahan susunan garis, bentuk berulang, dan warna harmonis, seperti motif batik awan atau bunga tradisional.`,
  },
  {
    id: 'fase-b-seni-tari',
    phase: 'B',
    title: 'Pola Lantai Tari Daerah & Gerak Berkelompok',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Unsur Ruang, Tenaga, dan Pola Lantai dalam Tari Kelompok (Fase B)
1. Pengertian Pola Lantai: Garis imajiner di lantai yang dilalui penari atau membentuk formasi penari di panggung.
2. Macam Pola Lantai Dasar:
   - Pola Lurus (Vertikal, Horizontal, Diagonal): Memberi kesan tegas, rapi, dan kompak.
   - Pola Lengkung (Lingkaran, Angka Delapan): Memberi kesan luwes, lembut, dan akrab.
3. Kekompakan Tari Kelompok: Memperhatikan ruang gerak antarpenari dan menyamakan tempo gerakan sesuai iringan musik daerah.`,
  },
  {
    id: 'fase-b-seni-teater',
    phase: 'B',
    title: 'Membaca Dialog Ekspresif & Pantomim Sederhana',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Artikulasi, Intonasi Dialog, dan Gerak Pantomim (Fase B)
1. Teknik Vokal Dasar Aktor:
   - Artikulasi: Kejelasan pengucapan huruf vokal (a, i, u, e, o) dan konsonan agar dialog mudah dipahami penonton.
   - Intonasi: Tinggi rendah serta penekanan nada suara sesuai perasaan tokoh (gembira, cemas, atau bersemangat).
2. Pantomim: Seni pertunjukan tanpa suara yang mengandalkan gerakan tubuh dan ekspresi wajah secara meyakinkan, misalnya menirukan gerakan mendorong tembok atau menarik tali.`,
  },
  {
    id: 'fase-b-bing',
    phase: 'B',
    title: 'Daily Activities, Telling Time, & Simple Present Tense',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topic: Daily Activities and Telling Time (Fase B)
1. Daily Activities (Kegiatan Sehari-hari):
   - Wake up (bangun tidur), Take a bath (mandi), Have breakfast (sarapan), Go to school (berangkat ke sekolah), Study (belajar), Sleep (tidur).
2. Telling Time (Menyebutkan Jam):
   - "It is seven o'clock." (Pukul 07.00 tepat).
   - "It is half past six." (Pukul 06.30 / setengah tujuh).
3. Simple Sentences: "I wake up at five o'clock every morning." / "She studies English in the classroom."`,
  },
  {
    id: 'fase-b-mulok',
    phase: 'B',
    title: 'Cerita Rakyat Daerah & Pelestarian Makanan Tradisional',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas IV SD (Fase B)',
    content: `Topik: Nilai Moral Cerita Rakyat dan Kuliner Daerah (Fase B)
1. Pesan Moral dalam Cerita Rakyat Nusantara: Setiap kisah daerah mengajarkan nilai budi pekerti seperti kerja keras, bakti kepada orang tua, dan bahaya sifat serakah.
2. Mengenal Makanan Tradisional Daerah: Memahami bahan pangan lokal (seperti singkong, beras ketan, gula aren, atau sagu) serta cara pengolahannya yang sehat dan higienis.
3. Sikap Melestarikan Budaya Lokal: Memperkenalkan produk dan cerita daerah dengan bangga di lingkungan sekolah.`,
  },

  // ===================== FASE C (Kelas V - VI SD) =====================
  {
    id: 'fase-c-agama',
    phase: 'C',
    title: 'Tanggung Jawab Sosial, Empati, & Hidup Rukun di Masyarakat',
    subject: 'Pendidikan Agama dan Budi Pekerti',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Kepedulian Sosial, Kejujuran Akademik, dan Kerukunan (Fase C)
1. Kejujuran dalam Belajar dan Ujian: Mengerjakan tugas dan ujian dengan kemampuan sendiri sebagai wujud sikap amanah dan tanggung jawab terhadap Tuhan dan diri sendiri.
2. Empati dan Kepedulian Sosial: Menyisihkan sebagian rezeki untuk membantu korban bencana, menjenguk teman sakit, serta menjaga lisan agar tidak menyakiti perasaan orang lain (termasuk saat menggunakan media digital).
3. Menjaga Persaudaraan dalam Keberagaman: Menghargai perbedaan suku, bahasa, dan keyakinan sebagai kekayaan bangsa.`,
  },
  {
    id: 'fase-c-pancasila',
    phase: 'C',
    title: 'Nilai-Nilai Pancasila & Persatuan dalam Keberagaman (Bhinneka Tunggal Ika)',
    subject: 'Pendidikan Pancasila',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Penerapan Nilai Pancasila dan Bhinneka Tunggal Ika (Fase C)
1. Keterkaitan Antarsila Pancasila: Kelima sila merupakan satu kesatuan utuh yang saling menjiwai dalam kehidupan bermasyarakat, berbangsa, dan bernegara.
2. Norma dalam Kehidupan Bermasyarakat:
   - Norma Agama, Norma Kesusilaan, Norma Kesopanan, dan Norma Hukum (aturan tertulis dengan sanksi tegas).
3. Bhinneka Tunggal Ika: Berbeda-beda tetapi tetap satu jua — diwujudkan dengan sikap toleransi budaya, musyawarah mufakat, serta mengutamakan kepentingan umum di atas kepentingan pribadi.`,
  },
  {
    id: 'fase-c-bindo',
    phase: 'C',
    title: 'Menentukan Ide Pokok, Kalimat Utama, & Simpulan Paragraf',
    subject: 'Bahasa Indonesia',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Ide Pokok, Kalimat Utama, dan Menyimpulkan Teks (Fase C)
1. Kalimat Utama: Kalimat yang memuat inti permasalahan atau gagasan utama dalam suatu paragraf. Sifatnya lebih umum dibandingkan kalimat lain.
2. Letak Kalimat Utama:
   - Paragraf Deduktif: Kalimat utama terletak di awal paragraf.
   - Paragraf Induktif: Kalimat utama terletak di akhir paragraf (sering ditandai kata penyimpul seperti "jadi", "oleh karena itu", "dengan demikian").
3. Kalimat Penjelas: Kalimat-kalimat lain yang berisi rincian, contoh, atau alasan untuk mendukung kalimat utama.
4. Ide Pokok & Simpulan: Ide pokok adalah inti sari kalimat utama; simpulan adalah ikhtisar keseluruhan isi paragraf dalam satu pernyataan padat.`,
  },
  {
    id: 'fase-c-mtk',
    phase: 'C',
    title: 'Operasi Hitung Pecahan & Pecahan Senilai',
    subject: 'Matematika',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Pecahan Senilai, Penjumlahan, dan Pengurangan Pecahan (Fase C)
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
    id: 'fase-c-ipas',
    phase: 'C',
    title: 'Rantai Makanan, Ekosistem, & Siklus Air di Bumi',
    subject: 'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Hubungan Makhluk Hidup dalam Rantai Makanan dan Ekosistem (Fase C)
1. Komponen Ekosistem:
   - Biotik (makhluk hidup: tumbuhan, hewan, bakteri) dan Abiotik (benda tak hidup: air, tanah, cahaya matahari, udara).
2. Peran dalam Rantai Makanan:
   - Produsen: Tumbuhan hijau yang membuat makanan sendiri lewat fotosintesis.
   - Konsumen Tingkat I: Hewan herbivora/pemakan tumbuhan (contoh: belalang, tikus).
   - Konsumen Tingkat II & Puncak: Hewan karnivora/omnivora pemakan konsumen sebelumnya (contoh: katak, ular, elang).
   - Pengurai (Dekomposer): Jamur dan bakteri yang menguraikan sisa makhluk hidup menjadi zat hara penyubur tanah.
3. Dampak Ketidakseimbangan: Jika salah satu populasi hilang atau punah, populasi lain dapat melonjak atau ikut berkurang drastis.`,
  },
  {
    id: 'fase-c-pjok',
    phase: 'C',
    title: 'Kombinasi Gerak Permainan Bola & Pencegahan Bahaya Rokok',
    subject: 'Pendidikan Jasmani, Olahraga, dan Kesehatan (PJOK)',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Variasi Gerak Permainan Bola dan Gaya Hidup Sehat Remaja Awal (Fase C)
1. Kombinasi Gerak dalam Bola Besar/Kecil: Menggiring bola sambil berlari, mengoper (passing) dengan akurasi tepat ke teman satu tim, serta menjunjung tinggi sportivitas.
2. Daya Tahan dan Kecepatan: Latihan lari interval ringan serta menjaga posisi tubuh (postur) yang tegak saat duduk dan berjalan.
3. Menjaga Kesehatan Organ Pernapasan & Diri: Menghindari asap rokok, minuman beralkohol, serta zat berbahaya, dan memilih makanan bergizi seimbang (4 sehat 5 sempurna / Isi Piringku).`,
  },
  {
    id: 'fase-c-seni-musik',
    phase: 'C',
    title: 'Tangga Nada Diatonis Mayor–Minor & Ansambel Musik',
    subject: 'Seni Musik',
    gradeLevel: 'Kelas V SD (Fase C)',
    content: `Topik: Tangga Nada Diatonis dan Bermain Musik Ansambel (Fase C)
1. Tangga Nada Diatonis Mayor: Memiliki interval jarak nada 1 - 1 - 1/2 - 1 - 1 - 1 - 1/2, bersifat riang gembira, bersemangat, dan biasanya diawali serta diakhiri nada do (1).
2. Tangga Nada Diatonis Minor: Memiliki interval 1 - 1/2 - 1 - 1 - 1/2 - 1 - 1, bersifat syahdu, khidmat, atau sedih, dan umumnya diawali nada la (6).
3. Musik Ansambel: Bermain musik secara bersama-sama dengan memadukan alat musik ritmis, melodis, dan harmonis secara serasi.`,
  },
  {
    id: 'fase-c-seni-rupa',
    phase: 'C',
    title: 'Prinsip Keseimbangan, Perspektif Gambar, & Kriya Anyaman',
    subject: 'Seni Rupa',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Prinsip Seni Rupa dan Karya Kriya Nusantara (Fase C)
1. Prinsip Dasar Seni Rupa:
   - Keseimbangan (simetris maupun asimetris), Proporsi (perbandingan ukuran antarbagian yang wajar), dan Komposisi (tata letak objek agar enak dipandang).
2. Menggambar Perspektif Sederhana: Benda yang dekat dengan pengamat digambar lebih besar dan jelas, sedangkan benda yang jauh tampak lebih kecil ke arah titik hilang.
3. Seni Kriya Anyaman & Makrame: Menganyam bahan alam/daur ulang (bambu, pandan, kertas bekas) dengan pola anyaman tunggal atau ganda untuk menghasilkan karya fungsional.`,
  },
  {
    id: 'fase-c-seni-tari',
    phase: 'C',
    title: 'Properti Tari Tradisional, Tata Rias, & Koreografi Kelompok',
    subject: 'Seni Tari',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Properti Tari Nusantara dan Penyajian Karya Tari (Fase C)
1. Fungsi Properti Tari: Benda pelengkap yang digunakan penari untuk memperkuat makna tarian, contohnya kipas (Tari Pakarena), piring (Tari Piring), selendang (Tari Gambyong), atau topeng.
2. Tata Busana dan Tata Rias: Membantu menggambarkan karakter tokoh dan asal daerah tarian.
3. Menyusun Gerak Tari Sederhana: Memadukan gerak pembuka, inti, perpindahan pola lantai yang dinamis, dan gerak penutup secara selaras dengan musik pengiring.`,
  },
  {
    id: 'fase-c-seni-teater',
    phase: 'C',
    title: 'Menyusun Naskah Drama Pendek & Pementasan Tokoh',
    subject: 'Seni Teater',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Unsur Pementasan Teater dan Penokohan Drama Anak (Fase C)
1. Unsur Naskah Drama:
   - Tokoh dan Watak (protagonis yang baik, antagonis yang menentang, tritagonis yang menengahi).
   - Latar tempat dan waktu, alur cerita (awal masalah, puncak konflik, penyelesaian), serta dialog dan petunjuk laku (kramagung).
2. Blocking Panggung: Pengaturan posisi dan perpindahan aktor di atas panggung agar tidak membelakangi penonton dan tetap terlihat jelas.`,
  },
  {
    id: 'fase-c-bing',
    phase: 'C',
    title: 'Simple Past Tense, Describing People, & Short Paragraphs',
    subject: 'Bahasa Inggris',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topic: Talking About Past Activities (Simple Past Tense) (Fase C)
1. Simple Past Tense (Kejadian di Masa Lampau):
   - Menggunakan kata kerja bentuk kedua (Verb 2), misalnya: went (pergi), visited (mengunjungi), studied (belajar), played (bermain).
   - Keterangan waktu lampau: yesterday (kemarin), last week (minggu lalu), last Sunday (Minggu lalu).
2. Example Sentences:
   - Positif: "Budi visited his grandmother yesterday."
   - Negatif: "Budi did not (didn't) play football yesterday."
   - Tanya: "Did you study science last night?" -> "Yes, I did." / "No, I didn't."`,
  },
  {
    id: 'fase-c-mulok',
    phase: 'C',
    title: 'Aksara/Bahasa Daerah & Kearifan Lokal Pelestarian Alam',
    subject: 'Muatan Lokal',
    gradeLevel: 'Kelas VI SD (Fase C)',
    content: `Topik: Bahasa Daerah, Unggah-Ungguh, dan Kearifan Lokal Lingkungan (Fase C)
1. Ragam Bahasa Daerah & Unggah-Ungguh: Membedakan kosakata yang digunakan saat berbicara dengan teman sebaya dan ragam bahasa halus saat berbicara dengan guru atau orang tua.
2. Kearifan Lokal Menjaga Alam: Tradisi masyarakat Nusantara dalam menjaga sumber mata air, hutan lindung desa, dan pertanian berkelanjutan tanpa merusak ekosistem.
3. Inovasi Budaya Daerah: Mengemas cerita, lagu, atau kerajinan daerah agar tetap dikenal generasi muda.`,
  },
];

// Preset cepat default untuk backward compatibility (App.tsx & referensi awal)
export const PRESET_MATERI_GURU: MateriGuru[] = ALL_PHASE_SUBJECT_PRESETS.filter(
  (item) =>
    item.id === 'fase-c-mtk' ||
    item.id === 'fase-b-ipas' ||
    item.id === 'fase-c-bindo'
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
