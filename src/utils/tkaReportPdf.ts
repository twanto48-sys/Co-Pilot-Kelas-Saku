import type {
  TkaDomainInsight,
  TkaItemErrorInsight,
  TkaSubjectInsight,
} from '../services/simulasiTkaService';
import type { TkaPackage, TkaQuestionType, TkaSubmission } from '../types/kelasSaku';
import { formatDurationCompact } from './tkaAccess';

function getQuestionTypeLabelPdf(tipe: TkaQuestionType): string {
  switch (tipe) {
    case 'pg_kompleks':
      return 'PG Kompleks';
    case 'benar_salah':
      return 'Benar/Salah';
    case 'isian_singkat':
      return 'Isian Singkat';
    default:
      return 'PG';
  }
}

function cleanPdfText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
}

function slugifyFilePart(raw: string): string {
  return (
    cleanPdfText(raw)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'laporan'
  );
}

function formatDateTimeId(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return '-';
  }
}

function applyPageFooters(
  doc: import('jspdf').jsPDF,
  footerLabel: string
): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(14, pageHeight - 11, pageWidth - 14, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(cleanPdfText(footerLabel), 14, pageHeight - 6.5);
    doc.text(
      `Halaman ${i} dari ${pageCount}`,
      pageWidth - 14,
      pageHeight - 6.5,
      { align: 'right' }
    );
  }
}

export interface TkaRecapPdfParams {
  submissions: TkaSubmission[];
  domainInsights: TkaDomainInsight[];
  subjectInsights?: TkaSubjectInsight[];
  misconceptionInsights: TkaItemErrorInsight[];
  packages?: TkaPackage[];
  trackMode?: 'all' | 'simulasi_ujian' | 'tka';
  schoolName?: string;
  teacherName?: string;
  filterLabel?: string;
}

export async function downloadTkaRecapPdf({
  submissions,
  domainInsights,
  subjectInsights = [],
  misconceptionInsights,
  packages = [],
  trackMode = 'all',
  schoolName = '',
  teacherName = '',
  filterLabel = 'Semua Paket & Jalur',
}: TkaRecapPdfParams): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const getLastTableY = (fallback: number): number => {
    const withAutoTable = doc as unknown as {
      lastAutoTable?: { finalY?: number };
    };
    return withAutoTable.lastAutoTable?.finalY ?? fallback;
  };

  // Header Banner
  const isSimulasiOnly = trackMode === 'simulasi_ujian';
  const isTkaOnly = trackMode === 'tka';
  if (isSimulasiOnly) {
    doc.setFillColor(3, 105, 161);
  } else {
    doc.setFillColor(55, 48, 163);
  }
  doc.roundedRect(marginX, 12, contentWidth, 24, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    isSimulasiOnly
      ? 'REKAP & PAKET SOAL SIMULASI UJIAN SEKOLAH (KELAS 6)'
      : isTkaOnly
      ? 'REKAP & PAKET SOAL TKA KELAS 6'
      : 'REKAP & PAKET SOAL SIMULASI UJIAN & TKA (KELAS 6)',
    marginX + 5,
    21
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const metaLine = [
    schoolName ? `Sekolah: ${schoolName}` : '',
    teacherName ? `Guru: ${teacherName}` : '',
    `Filter: ${filterLabel}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(cleanPdfText(metaLine), marginX + 5, 27.5);
  doc.text(
    cleanPdfText(`Dicetak: ${formatDateTimeId(Date.now())}`),
    marginX + 5,
    32.5
  );

  let cursorY = 42;

  // Ringkasan KPI
  const totalCount = submissions.length;
  const avgScore =
    totalCount > 0
      ? Math.round(
          (submissions.reduce((acc, s) => acc + (s.percentage || 0), 0) /
            totalCount) *
            10
        ) / 10
      : 0;
  const scores = submissions.map((s) => s.percentage || 0);
  const maxScoreVal = totalCount > 0 ? Math.max(...scores) : 0;
  const minScoreVal = totalCount > 0 ? Math.min(...scores) : 0;
  const selesaiCount = submissions.filter((s) => s.status === 'selesai').length;
  const habisCount = totalCount - selesaiCount;

  const boxGap = 3;
  const boxW = (contentWidth - boxGap * 3) / 4;
  const kpis = [
    { label: 'Total Pengerjaan', value: `${totalCount} siswa` },
    { label: 'Rata-rata Nilai', value: `${avgScore}` },
    { label: 'Tertinggi / Terendah', value: `${maxScoreVal} / ${minScoreVal}` },
    { label: 'Selesai / Habis Waktu', value: `${selesaiCount} / ${habisCount}` },
  ];

  kpis.forEach((item, idx) => {
    const x = marginX + idx * (boxW + boxGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, cursorY, boxW, 15, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(cleanPdfText(item.label), x + 3, cursorY + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 41, 66);
    doc.text(cleanPdfText(item.value), x + 3, cursorY + 11.5);
  });

  cursorY += 21;

  // Section 1: Pemetaan sesuai jalur (TKA vs Simulasi Ujian Sekolah)
  if (isSimulasiOnly) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(3, 105, 161);
    doc.text(
      '1. Pemetaan Penguasaan Mata Pelajaran (Simulasi Ujian Sekolah)',
      marginX,
      cursorY
    );
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Mata Pelajaran', 'Benar / Total', 'Akurasi', 'Kompetensi Perlu Penguatan']],
      body:
        subjectInsights.length === 0
          ? [['-', '0/0', '-', 'Belum ada data pengerjaan Simulasi Ujian Sekolah.']]
          : subjectInsights.map((s) => [
              cleanPdfText(s.subject),
              `${s.correctCount}/${s.totalQuestions}`,
              s.totalQuestions === 0 ? '-' : `${s.accuracyPercent}%`,
              cleanPdfText(s.weakTopics.length > 0 ? s.weakTopics.join('; ') : '-'),
            ]),
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        cellPadding: 2.6,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [3, 105, 161],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [240, 249, 255],
      },
      columnStyles: {
        0: { cellWidth: 40, fontStyle: 'bold' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 'auto' },
      },
    });
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(55, 48, 163);
    doc.text(
      '1. Pemetaan Kemampuan TKA (Literasi Membaca, Numerasi & Penalaran)',
      marginX,
      cursorY
    );
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Domain', 'Benar / Total', 'Akurasi', 'Topik Lemah']],
      body: domainInsights.map((d) => [
        cleanPdfText(d.domain),
        `${d.correctCount}/${d.totalQuestions}`,
        d.totalQuestions === 0 ? '-' : `${d.accuracyPercent}%`,
        cleanPdfText(d.weakTopics.length > 0 ? d.weakTopics.join('; ') : '-'),
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        cellPadding: 2.6,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [79, 70, 229],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 40, fontStyle: 'bold' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 'auto' },
      },
    });
  }

  cursorY = getLastTableY(cursorY) + 8;

  // Section 2: Tabel Hasil Siswa
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(55, 48, 163);
  doc.text('2. Rekap Hasil Pengerjaan Siswa', marginX, cursorY);
  cursorY += 2.5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['No', 'Nama Siswa', 'Paket Soal', 'Jalur', 'Benar', 'Skor', 'Durasi', 'Status']],
    body:
      submissions.length === 0
        ? [['-', 'Belum ada data pengerjaan siswa.', '-', '-', '-', '-', '-', '-']]
        : submissions.map((s, idx) => [
            String(idx + 1),
            cleanPdfText(s.studentName),
            cleanPdfText(s.packageTitle),
            s.packageType === 'tka' ? 'TKA' : 'Simulasi',
            `${s.correctCount}/${s.totalQuestions}`,
            String(s.percentage),
            cleanPdfText(formatDurationCompact(s.durationSeconds)),
            s.status === 'waktu_habis' ? 'Waktu Habis' : 'Selesai',
          ]),
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.3,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 34, fontStyle: 'bold' },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 16, halign: 'center' },
      4: { cellWidth: 14, halign: 'center' },
      5: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 16, halign: 'center' },
      7: { cellWidth: 22, halign: 'center' },
    },
  });

  cursorY = getLastTableY(cursorY) + 8;

  // Section 3: Soal Tersulit & Miskonsepsi
  if (misconceptionInsights.length > 0) {
    if (cursorY > 245) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(146, 64, 14);
    doc.text(
      '3. Ringkasan Soal Tersulit & Catatan Miskonsepsi (Bahan Remedial)',
      marginX,
      cursorY
    );
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['No', 'Mapel / Kompetensi', 'Pertanyaan', 'Salah', 'Kunci', 'Catatan Remedial']],
      body: misconceptionInsights.map((item, idx) => [
        String(idx + 1),
        cleanPdfText(`${item.mapel}${item.kompetensi ? ` - ${item.kompetensi}` : ''}`),
        cleanPdfText(item.pertanyaan),
        `${item.errorRatePercent}% (${item.wrongCount}/${item.attemptCount})`,
        cleanPdfText(item.correctAnswer),
        cleanPdfText(item.remedialNote),
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: 2.2,
        textColor: [30, 41, 59],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [180, 83, 9],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [255, 251, 235],
      },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 32 },
        2: { cellWidth: 44 },
        3: { cellWidth: 19, halign: 'center' },
        4: { cellWidth: 16, halign: 'center' },
        5: { cellWidth: 'auto' },
      },
    });
    cursorY = getLastTableY(cursorY) + 8;
  }

  // Section 4: Lampiran Paket Soal / Bank Soal Lengkap
  const packagesWithQuestions = packages.filter(
    (pkg) => pkg && Array.isArray(pkg.questions)
  );
  if (packagesWithQuestions.length > 0) {
    doc.addPage();
    cursorY = 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 41, 66);
    doc.text('4. Lampiran Paket Soal / Bank Soal', marginX, cursorY);
    cursorY += 6;

    for (const pkg of packagesWithQuestions) {
      if (cursorY > 245) {
        doc.addPage();
        cursorY = 16;
      }

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(marginX, cursorY, contentWidth, 13, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(15, 41, 66);
      doc.text(
        cleanPdfText(
          `${pkg.judul}  (${pkg.jenis === 'tka' ? 'TKA' : 'Simulasi Ujian Sekolah'})`
        ),
        marginX + 3,
        cursorY + 5.2
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(71, 85, 105);
      doc.text(
        cleanPdfText(
          `${pkg.questions.length} soal | Durasi: ${pkg.durasiMenit} menit | Tanggal: ${
            pkg.tanggalAktif || '-'
          } | Status: ${pkg.status.toUpperCase()}`
        ),
        marginX + 3,
        cursorY + 10.2
      );
      cursorY += 16;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        head: [['No', 'Mapel & Tipe', 'Stimulus, Pertanyaan & Opsi', 'Kunci / Bobot', 'Pembahasan']],
        body:
          pkg.questions.length === 0
            ? [['-', '-', 'Belum ada butir soal di paket ini.', '-', '-']]
            : pkg.questions.map((q, idx) => {
                const detailParts = [
                  q.stimulus ? `Stimulus: ${q.stimulus}` : '',
                  q.pertanyaan,
                  q.opsi && q.opsi.length > 0 ? q.opsi.join('\n') : '',
                ]
                  .filter(Boolean)
                  .join('\n');
                const metaText = [
                  q.mapel || '-',
                  q.kompetensi ? `(${q.kompetensi})` : '',
                  getQuestionTypeLabelPdf(q.tipe),
                ]
                  .filter(Boolean)
                  .join('\n');
                return [
                  String(idx + 1),
                  cleanPdfText(metaText),
                  cleanPdfText(detailParts),
                  cleanPdfText(`${q.kunci || '-'}\n(${q.bobot || 10} poin)`),
                  cleanPdfText(q.pembahasan || '-'),
                ];
              }),
        styles: {
          font: 'helvetica',
          fontSize: 7.3,
          cellPadding: 2.2,
          textColor: [30, 41, 59],
          overflow: 'linebreak',
          valign: 'top',
        },
        headStyles: {
          fillColor: isSimulasiOnly ? [3, 105, 161] : [55, 48, 163],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles: {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 28 },
          2: { cellWidth: 'auto' },
          3: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
          4: { cellWidth: 38 },
        },
      });

      cursorY = getLastTableY(cursorY) + 8;
    }
  }

  applyPageFooters(
    doc,
    isSimulasiOnly
      ? 'Co-Pilot Kelas Saku - Rekap & Bank Soal Simulasi Ujian Sekolah Kelas 6'
      : 'Co-Pilot Kelas Saku - Laporan & Bank Soal UN-TKA Kelas 6'
  );
  const datePart = new Date().toISOString().slice(0, 10);
  doc.save(`rekap-un-tka-${slugifyFilePart(filterLabel)}-${datePart}.pdf`);
}

export async function downloadTkaStudentReportPdf(
  submission: TkaSubmission,
  options?: { schoolName?: string; teacherName?: string; pkg?: TkaPackage | null }
): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const getLastTableY = (fallback: number): number => {
    const withAutoTable = doc as unknown as {
      lastAutoTable?: { finalY?: number };
    };
    return withAutoTable.lastAutoTable?.finalY ?? fallback;
  };

  // Header Banner
  doc.setFillColor(15, 118, 110);
  doc.roundedRect(marginX, 12, contentWidth, 24, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('LEMBAR HASIL PENGERJAAN SISWA (UN-TKA)', marginX + 5, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const line1 = [
    submission.packageTitle,
    submission.packageType === 'tka' ? 'TKA Kelas 6' : 'Simulasi Ujian Kelas 6',
  ]
    .filter(Boolean)
    .join('  |  ');
  const line2 = [
    options?.schoolName || submission.schoolName
      ? `Sekolah: ${options?.schoolName || submission.schoolName}`
      : '',
    options?.teacherName ? `Guru: ${options.teacherName}` : '',
    `Dikumpulkan: ${formatDateTimeId(submission.submittedAtMs)}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(cleanPdfText(line1), marginX + 5, 27.5);
  doc.text(cleanPdfText(line2), marginX + 5, 32.5);

  let cursorY = 42;

  // Identitas & Ringkasan Nilai
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(153, 246, 228);
  doc.roundedRect(marginX, cursorY, contentWidth, 20, 2, 2, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Nama Peserta', marginX + 4, cursorY + 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 41, 66);
  doc.text(cleanPdfText(submission.studentName), marginX + 4, cursorY + 12.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    cleanPdfText(
      `Durasi: ${formatDurationCompact(submission.durationSeconds)}  |  Status: ${
        submission.status === 'waktu_habis' ? 'Waktu Habis' : 'Selesai'
      }`
    ),
    marginX + 4,
    cursorY + 17
  );

  // Kotak Nilai Akhir
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX + contentWidth - 78, cursorY + 2.5, 74, 15, 1.5, 1.5, 'FD');
  const metrics = [
    { label: 'NILAI', value: String(submission.percentage), x: marginX + contentWidth - 74 },
    {
      label: 'BENAR',
      value: `${submission.correctCount}/${submission.totalQuestions}`,
      x: marginX + contentWidth - 50,
    },
    {
      label: 'POIN',
      value: `${submission.totalScore}/${submission.maxScore}`,
      x: marginX + contentWidth - 26,
    },
  ];
  metrics.forEach((m) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(m.label, m.x, cursorY + 7);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 41, 66);
    doc.text(m.value, m.x, cursorY + 13.5);
  });

  cursorY += 27;

  // Ringkasan per Mapel
  if (submission.subjectBreakdown && submission.subjectBreakdown.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 41, 66);
    doc.text('1. Ringkasan Nilai per Mata Pelajaran', marginX, cursorY);
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Mata Pelajaran', 'Benar / Soal', 'Poin', 'Persentase']],
      body: submission.subjectBreakdown.map((sb) => [
        cleanPdfText(sb.label),
        `${sb.correctCount}/${sb.totalQuestions}`,
        `${sb.earnedScore}/${sb.maxScore}`,
        `${sb.percentage}%`,
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        cellPadding: 2.3,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 'auto', fontStyle: 'bold' },
        1: { cellWidth: 26, halign: 'center' },
        2: { cellWidth: 24, halign: 'center' },
        3: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
      },
    });

    cursorY = getLastTableY(cursorY) + 8;
  }

  // Rincian Jawaban per Butir Soal
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 41, 66);
  doc.text('2. Rincian Jawaban & Evaluasi per Butir Soal', marginX, cursorY);
  cursorY += 2.5;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['No', 'Mapel', 'Pertanyaan & Pembahasan', 'Jawaban Siswa', 'Kunci', 'Hasil', 'Poin']],
    body: (submission.questionResults || []).map((q, idx) => {
      const sourceQ = options?.pkg?.questions?.find((item) => item.id === q.questionId);
      const questionLines = [
        sourceQ?.stimulus ? `Stimulus: ${sourceQ.stimulus}` : '',
        q.pertanyaan,
        sourceQ?.opsi && sourceQ.opsi.length > 0 ? sourceQ.opsi.join('\n') : '',
        q.pembahasan ? `Pembahasan: ${q.pembahasan}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return [
        String(idx + 1),
        cleanPdfText(q.mapel || '-'),
        cleanPdfText(questionLines),
        cleanPdfText(q.userAnswer || '(Kosong)'),
        cleanPdfText(q.correctAnswer || '-'),
        q.isCorrect ? 'Benar' : 'Salah',
        `${q.earnedScore}/${q.maxScore}`,
      ];
    }),
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      overflow: 'linebreak',
      valign: 'top',
    },
    headStyles: {
      fillColor: [15, 41, 66],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 5) {
        const val = String(data.cell.raw || '');
        if (val === 'Benar') {
          data.cell.styles.textColor = [21, 128, 61];
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 23 },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 22 },
      4: { cellWidth: 18 },
      5: { cellWidth: 14, halign: 'center' },
      6: { cellWidth: 14, halign: 'center' },
    },
  });

  applyPageFooters(
    doc,
    `Co-Pilot Kelas Saku - Hasil UN-TKA: ${submission.studentName}`
  );
  const datePart = new Date(submission.submittedAtMs || Date.now())
    .toISOString()
    .slice(0, 10);
  doc.save(
    `hasil-un-tka-${slugifyFilePart(submission.studentName)}-${datePart}.pdf`
  );
}
