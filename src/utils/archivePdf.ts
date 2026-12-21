import {
  formatArchiveTimestamp,
  type ArchiveExportPayload,
} from './archiveExport';
import type { ExamAssignmentRecord } from '../types/kelasSaku';

/**
 * Membersihkan karakter non-Latin/emoji agar font bawaan PDF (Helvetica)
 * selalu merender teks Bahasa Indonesia dengan rapi tanpa simbol rusak.
 */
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

export async function downloadArchivePdf(
  payload: ArchiveExportPayload,
  filename: string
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
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;

  let cursorY = 14;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > bottomLimit) {
      doc.addPage();
      cursorY = 14;
    }
  };

  const getLastTableY = (): number => {
    const withAutoTable = doc as unknown as {
      lastAutoTable?: { finalY?: number };
    };
    return withAutoTable.lastAutoTable?.finalY ?? cursorY;
  };

  const drawSectionBanner = (
    title: string,
    rgb: [number, number, number],
    forceNewPage = false
  ) => {
    if (forceNewPage) {
      doc.addPage();
      cursorY = 14;
    } else {
      ensureSpace(16);
    }
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.roundedRect(marginX, cursorY, contentWidth, 9, 1.8, 1.8, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(cleanPdfText(title), marginX + 4, cursorY + 6);
    cursorY += 13;
    doc.setTextColor(15, 41, 66);
  };

  const drawWrappedText = (
    text: string,
    options: {
      x?: number;
      width?: number;
      fontSize?: number;
      bold?: boolean;
      color?: [number, number, number];
      lineHeight?: number;
    } = {}
  ) => {
    const x = options.x ?? marginX;
    const width = options.width ?? contentWidth;
    const fontSize = options.fontSize ?? 9;
    const lineHeight = options.lineHeight ?? fontSize * 0.48;
    const color = options.color ?? [30, 41, 59];

    doc.setFont('helvetica', options.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);

    const safe = cleanPdfText(text);
    if (!safe) return;

    const lines = doc.splitTextToSize(safe, width) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      doc.text(line, x, cursorY);
      cursorY += lineHeight;
    }
  };

  // Header Dokumen
  doc.setFillColor(240, 247, 252);
  doc.setDrawColor(27, 77, 142);
  doc.setLineWidth(0.5);
  doc.roundedRect(marginX, cursorY, contentWidth, 21, 2, 2, 'FD');

  doc.setTextColor(27, 77, 142);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('Arsip Lengkap Co-Pilot Kelas Saku SD', marginX + 5, cursorY + 8);

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const metaLine = `Cakupan: ${cleanPdfText(payload.schoolScopeLabel)}   |   Guru: ${cleanPdfText(payload.teacherName || 'Guru SD')}   |   Diunduh: ${cleanPdfText(payload.generatedAtLabel)}`;
  const metaLines = doc.splitTextToSize(metaLine, contentWidth - 10) as string[];
  doc.text(metaLines.slice(0, 2), marginX + 5, cursorY + 14);
  cursorY += 25;

  // Ringkasan KPI
  const totalStudents = payload.rombels.reduce(
    (sum, r) => sum + (r.students?.length || 0),
    0
  );
  const studentQuestions = payload.studentQuestions || [];
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    head: [['Materi', 'Kelas', 'Siswa', 'Kuis', 'Nilai', 'Miskonsepsi']],
    body: [
      [
        String(payload.materials.length),
        String(payload.rombels.length),
        String(totalStudents),
        String(payload.assignments.length),
        String(payload.submissions.length),
        String(studentQuestions.length),
      ],
    ],
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [71, 85, 105],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    bodyStyles: {
      textColor: [15, 41, 66],
      fontStyle: 'bold',
      fontSize: 11,
      halign: 'center',
      cellPadding: 3,
    },
    styles: {
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
  });
  cursorY = getLastTableY() + 7;

  // BAGIAN 1: Materi yang Diterbitkan
  drawSectionBanner(
    `1. Materi yang Diterbitkan (${payload.materials.length})`,
    [27, 77, 142]
  );

  if (payload.materials.length === 0) {
    drawWrappedText('Belum ada materi yang diterbitkan pada cakupan ini.', {
      color: [100, 116, 139],
      fontSize: 9,
    });
    cursorY += 3;
  } else {
    payload.materials.forEach((mat, idx) => {
      ensureSpace(20);
      drawWrappedText(`${idx + 1}. ${mat.title}`, {
        fontSize: 10,
        bold: true,
        color: [15, 41, 66],
        lineHeight: 4.8,
      });
      drawWrappedText(
        `${mat.subject} | ${mat.gradeLevel} | Sumber: ${mat.sourceLabel} | ${mat.updatedAtLabel}`,
        {
          fontSize: 7.8,
          color: [71, 85, 105],
          lineHeight: 3.9,
        }
      );
      cursorY += 1.2;
      drawWrappedText(mat.content, {
        fontSize: 8.6,
        color: [30, 41, 59],
        lineHeight: 4.2,
      });
      cursorY += 2;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      ensureSpace(3);
      doc.line(marginX, cursorY, marginX + contentWidth, cursorY);
      cursorY += 4;
    });
  }

  // BAGIAN 2: Kelas yang Diterbitkan & Daftar Siswa
  drawSectionBanner(
    `2. Kelas yang Diterbitkan & Daftar Siswa (${payload.rombels.length})`,
    [15, 118, 110],
    true
  );

  if (payload.rombels.length === 0) {
    drawWrappedText('Belum ada kelas yang diterbitkan pada cakupan ini.', {
      color: [100, 116, 139],
      fontSize: 9,
    });
  } else {
    payload.rombels.forEach((rombel, idx) => {
      ensureSpace(26);
      const schoolPart = rombel.schoolName ? ` - ${rombel.schoolName}` : '';
      drawWrappedText(`${idx + 1}. ${rombel.name}${schoolPart}`, {
        fontSize: 10,
        bold: true,
        color: [15, 41, 66],
        lineHeight: 4.8,
      });
      drawWrappedText(
        `${rombel.subject} | ${rombel.gradeLevel} | Guru: ${rombel.teacherName || '-'} | ${rombel.students.length} siswa`,
        {
          fontSize: 8,
          color: [71, 85, 105],
          lineHeight: 3.8,
        }
      );
      const matTitles =
        rombel.materials && rombel.materials.length > 0
          ? rombel.materials.map((m) => m.title).join(', ')
          : rombel.materialTitle || '-';
      drawWrappedText(`Materi terbit di kelas: ${matTitles}`, {
        fontSize: 8,
        color: [15, 118, 110],
        lineHeight: 3.8,
      });
      cursorY += 1.5;

      const studentBody =
        rombel.students.length === 0
          ? [['-', 'Belum ada daftar siswa terdaftar.']]
          : rombel.students.map((stu, sIdx) => [
              String(sIdx + 1),
              cleanPdfText(stu.studentName),
            ]);

      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['No', 'Nama Lengkap Siswa Resmi']],
        body: studentBody,
        columnStyles: {
          0: { cellWidth: 14, halign: 'center' },
        },
        headStyles: {
          fillColor: [204, 251, 241],
          textColor: [15, 118, 110],
          fontStyle: 'bold',
          fontSize: 8.2,
        },
        bodyStyles: {
          textColor: [15, 41, 66],
          fontSize: 8.5,
          cellPadding: 2,
        },
        styles: {
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
      });
      cursorY = getLastTableY() + 6;
    });
  }

  // BAGIAN 3: Kuis yang Diterbitkan & Kunci Jawaban
  drawSectionBanner(
    `3. Kuis yang Diterbitkan & Kunci Jawaban (${payload.assignments.length})`,
    [67, 56, 202],
    true
  );

  if (payload.assignments.length === 0 && payload.quizzes.length === 0) {
    drawWrappedText('Belum ada kuis yang diterbitkan pada cakupan ini.', {
      color: [100, 116, 139],
      fontSize: 9,
    });
  } else {
    if (payload.assignments.length > 0) {
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX },
        theme: 'grid',
        head: [['No', 'Judul Kuis', 'Kelas', 'Soal', 'Maks', 'Status', 'Mode']],
        body: payload.assignments.map((a, idx) => [
          String(idx + 1),
          cleanPdfText(a.quizTitle),
          cleanPdfText(a.rombelName),
          String(a.questionCount),
          String(a.totalMaxScore),
          a.active ? 'Aktif' : 'Nonaktif',
          a.singleAttempt ? '1x' : 'Multi',
        ]),
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          3: { cellWidth: 14, halign: 'center' },
          4: { cellWidth: 14, halign: 'center' },
          5: { cellWidth: 18, halign: 'center' },
          6: { cellWidth: 14, halign: 'center' },
        },
        headStyles: {
          fillColor: [224, 231, 255],
          textColor: [49, 46, 129],
          fontStyle: 'bold',
          fontSize: 8,
        },
        bodyStyles: {
          textColor: [15, 41, 66],
          fontSize: 8.2,
          cellPadding: 2,
        },
        styles: {
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
      });
      cursorY = getLastTableY() + 6;
    }

    const assignmentsByQuizId = new Map<string, ExamAssignmentRecord[]>();
    for (const a of payload.assignments) {
      const list = assignmentsByQuizId.get(a.quizId) || [];
      list.push(a);
      assignmentsByQuizId.set(a.quizId, list);
    }

    payload.quizzes.forEach((quiz, qIdx) => {
      ensureSpace(18);
      const targetClasses = (assignmentsByQuizId.get(quiz.id) || [])
        .map((a) => a.rombelName)
        .join(', ');
      drawWrappedText(`Paket Kuis ${qIdx + 1}: ${quiz.title}`, {
        fontSize: 9.8,
        bold: true,
        color: [49, 46, 129],
        lineHeight: 4.7,
      });
      drawWrappedText(
        `${quiz.subject} | ${quiz.gradeLevel} | ${quiz.questions.length} soal | Skor Maks ${quiz.totalMaxScore}${targetClasses ? ` | Kelas: ${targetClasses}` : ''}`,
        {
          fontSize: 7.8,
          color: [71, 85, 105],
          lineHeight: 3.8,
        }
      );
      cursorY += 1.5;

      quiz.questions.forEach((q) => {
        ensureSpace(14);
        drawWrappedText(
          `${q.number}. [${q.difficulty} | ${q.type} | Bobot ${q.scoreWeight}] ${q.question}`,
          {
            fontSize: 8.5,
            bold: true,
            color: [15, 41, 66],
            lineHeight: 4.0,
          }
        );
        if (q.type === 'Pilihan Ganda' && q.options && q.options.length > 0) {
          q.options.forEach((opt) => {
            drawWrappedText(opt, {
              x: marginX + 5,
              width: contentWidth - 5,
              fontSize: 8.2,
              color: [51, 65, 85],
              lineHeight: 3.8,
            });
          });
        }
        const keyLine = `Kunci: ${q.answerKey}${q.explanation ? ` | Pembahasan: ${q.explanation}` : ''}`;
        drawWrappedText(keyLine, {
          x: marginX + 5,
          width: contentWidth - 5,
          fontSize: 7.9,
          color: [15, 118, 110],
          lineHeight: 3.8,
        });
        cursorY += 2;
      });

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      ensureSpace(3);
      doc.line(marginX, cursorY, marginX + contentWidth, cursorY);
      cursorY += 4;
    });
  }

  // BAGIAN 4: Rekap Hasil Nilai Siswa (Nama & Nilai)
  drawSectionBanner(
    `4. Rekap Hasil Nilai Siswa - Nama & Nilai (${payload.submissions.length})`,
    [51, 65, 85],
    true
  );

  if (payload.submissions.length > 0) {
    const scoreValues = payload.submissions.map((s) => s.percentage);
    const avgScore = Math.round(
      scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length
    );
    const maxScore = Math.max(...scoreValues);
    const minScore = Math.min(...scoreValues);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      head: [['Siswa Selesai', 'Rata-rata Nilai', 'Nilai Tertinggi', 'Nilai Terendah']],
      body: [[String(payload.submissions.length), String(avgScore), String(maxScore), String(minScore)]],
      headStyles: {
        fillColor: [240, 253, 250],
        textColor: [15, 118, 110],
        fontStyle: 'bold',
        fontSize: 8,
        halign: 'center',
      },
      bodyStyles: {
        textColor: [15, 41, 66],
        fontStyle: 'bold',
        fontSize: 10,
        halign: 'center',
        cellPadding: 2.5,
      },
      styles: {
        lineColor: [153, 246, 228],
        lineWidth: 0.2,
      },
    });
    cursorY = getLastTableY() + 4;
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    head: [['No', 'Nama Siswa', 'Kelas', 'Judul Kuis', 'Benar', 'Skor', 'Nilai', 'Waktu']],
    body:
      payload.submissions.length === 0
        ? [['-', 'Belum ada siswa yang mengumpulkan jawaban kuis.', '', '', '', '', '', '']]
        : payload.submissions.map((sub, idx) => {
            const exitNote =
              typeof sub.exitAttemptCount === 'number'
                ? sub.exitAttemptCount > 0
                  ? `\n(Mencoba keluar: ${sub.exitAttemptCount}x)`
                  : '\n(Tetap fokus: 0x keluar)'
                : '';
            return [
              String(idx + 1),
              cleanPdfText(`${sub.studentName}${exitNote}`),
              cleanPdfText(sub.rombelName),
              cleanPdfText(sub.quizTitle),
              `${sub.correctCount}/${sub.totalQuestions}`,
              `${sub.totalScore}/${sub.maxScore}`,
              String(sub.percentage),
              cleanPdfText(formatArchiveTimestamp(sub.submittedAt)),
            ];
          }),
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      2: { cellWidth: 20 },
      4: { cellWidth: 14, halign: 'center' },
      5: { cellWidth: 16, halign: 'center' },
      6: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      7: { cellWidth: 29, halign: 'center', fontSize: 7.2 },
    },
    headStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 41, 66],
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: {
      textColor: [15, 41, 66],
      fontSize: 8,
      cellPadding: 2,
    },
    styles: {
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    didParseCell(data) {
      if (
        data.section === 'body' &&
        data.column.index === 6 &&
        payload.submissions.length > 0
      ) {
        const val = Number(data.cell.raw);
        if (Number.isFinite(val)) {
          if (val >= 75) {
            data.cell.styles.fillColor = [204, 251, 241];
            data.cell.styles.textColor = [15, 118, 110];
          } else {
            data.cell.styles.fillColor = [254, 243, 199];
            data.cell.styles.textColor = [146, 64, 14];
          }
        }
      }
    },
  });

  // BAGIAN 5: Miskonsepsi Pertanyaan Siswa
  cursorY = getLastTableY() + 8;
  drawSectionBanner(
    `5. Miskonsepsi Pertanyaan Siswa (${studentQuestions.length})`,
    [180, 83, 9],
    true
  );

  if (studentQuestions.length === 0) {
    drawWrappedText(
      'Belum ada pertanyaan siswa dari materi terbit pada cakupan ini.',
      {
        color: [100, 116, 139],
        fontSize: 9,
      }
    );
  } else {
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      head: [['No', 'Nama Siswa & Kelas', 'Materi Terkait', 'Pertanyaan Siswa', 'Waktu']],
      body: studentQuestions.map((q, idx) => [
        String(idx + 1),
        cleanPdfText(`${q.studentName}\n(${q.rombelName})`),
        cleanPdfText(q.materialLabel),
        cleanPdfText(q.question),
        cleanPdfText(q.recordedAt),
      ]),
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 34 },
        2: { cellWidth: 34 },
        4: { cellWidth: 26, halign: 'center', fontSize: 7.2 },
      },
      headStyles: {
        fillColor: [254, 243, 199],
        textColor: [146, 64, 14],
        fontStyle: 'bold',
        fontSize: 8,
      },
      bodyStyles: {
        textColor: [15, 41, 66],
        fontSize: 8,
        cellPadding: 2,
        valign: 'top',
      },
      styles: {
        lineColor: [253, 230, 138],
        lineWidth: 0.2,
      },
    });
  }

  // Nomor halaman & footer resmi pada setiap halaman
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 12, marginX + contentWidth, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Co-Pilot Kelas Saku SD | Versi 2.0 | Inisiator: TRISWANTO, S.I.P.',
      marginX,
      pageHeight - 8
    );
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      marginX + contentWidth,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  doc.save(filename);
}

export interface StudentQuestionPdfItem {
  studentName: string;
  rombelName: string;
  materialLabel: string;
  question: string;
  recordedAt: string;
}

export interface StudentQuestionsPdfPayload {
  rombelName: string;
  teacherName: string;
  schoolName?: string;
  selectedMaterialLabel: string;
  questions: StudentQuestionPdfItem[];
}

export async function downloadStudentQuestionsPdf(
  payload: StudentQuestionsPdfPayload,
  filename: string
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
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // Header Banner
  doc.setFillColor(180, 83, 9); // Amber 700
  doc.roundedRect(marginX, 14, contentWidth, 24, 3, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('MISKONSEPSI PERTANYAAN SISWA', marginX + 6, 24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(254, 243, 199);
  doc.text(
    cleanPdfText('Daftar pertanyaan siswa dari materi terbit untuk dibahas di kelas'),
    marginX + 6,
    31
  );

  // Info Kelas & Materi
  const nowStr = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  autoTable(doc, {
    startY: 43,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [15, 41, 66],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { cellWidth: 40, fontStyle: 'bold', fillColor: [255, 251, 235] },
      1: { cellWidth: contentWidth - 40 },
    },
    body: [
      ['Kelas / Rombel', cleanPdfText(payload.rombelName)],
      ['Guru', cleanPdfText(payload.teacherName || '-')],
      ...(payload.schoolName ? [['Sekolah', cleanPdfText(payload.schoolName)]] : []),
      ['Filter Materi', cleanPdfText(payload.selectedMaterialLabel)],
      ['Jumlah Pertanyaan', `${payload.questions.length} pertanyaan`],
      ['Waktu Unduh', `${cleanPdfText(nowStr)} WIB`],
    ],
  });

  const withAutoTable = doc as unknown as {
    lastAutoTable?: { finalY?: number };
  };
  const nextStartY = (withAutoTable.lastAutoTable?.finalY ?? 80) + 8;

  // Tabel Pertanyaan Siswa
  autoTable(doc, {
    startY: nextStartY,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [['No', 'Nama Siswa', 'Materi', 'Pertanyaan Siswa', 'Waktu']],
    body: payload.questions.map((item, idx) => [
      String(idx + 1),
      cleanPdfText(item.studentName),
      cleanPdfText(item.materialLabel),
      cleanPdfText(item.question),
      cleanPdfText(item.recordedAt),
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 3,
      valign: 'top',
      textColor: [15, 41, 66],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [27, 77, 142],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 251, 254],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 32 },
      2: { cellWidth: 42 },
      3: { cellWidth: contentWidth - 108 },
      4: { cellWidth: 24, halign: 'center' },
    },
  });

  // Footer resmi & nomor halaman
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 12, marginX + contentWidth, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Co-Pilot Kelas Saku SD | Versi 2.0 | Inisiator: TRISWANTO, S.I.P.',
      marginX,
      pageHeight - 8
    );
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      marginX + contentWidth,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  doc.save(filename);
}

