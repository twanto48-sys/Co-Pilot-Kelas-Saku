import type { ReactNode } from 'react';

interface SafeFormattedTextProps {
  text: string;
}

function normalizeStudentMathText(raw: string): string {
  return raw
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\cdot/g, '×')
    .replace(/\$([^$]+)\$/g, '$1');
}

function renderInlineBold(line: string): ReactNode[] {
  const cleanedLine = normalizeStudentMathText(line);
  const parts = cleanedLine.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1B4D8E]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

/**
 * Merender teks jawaban AI yang ramah layar ponsel (paragraf pendek,
 * poin-poin ringkas, dan cetak tebal kata kunci) secara aman tanpa HTML mentah.
 */
export function SafeFormattedText({ text }: SafeFormattedTextProps) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="my-2 space-y-1.5 pl-4 list-disc marker:text-[#0D9488]">
        {listItems.map((item, idx) => (
          <li key={idx} className="text-sm leading-relaxed text-[#1E3A5F]">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(index);
      return;
    }

    const bulletMatch = trimmed.match(/^([-*•]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[2]);
      return;
    }

    flushList(index);
    blocks.push(
      <p key={`p-${index}`} className="text-sm leading-relaxed text-[#1E3A5F] [&:not(:first-child)]:mt-2">
        {renderInlineBold(trimmed)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="space-y-1">{blocks}</div>;
}
