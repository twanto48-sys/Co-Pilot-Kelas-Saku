import type { ReactNode } from 'react';

interface SafeFormattedTextProps {
  text: string;
}

function renderInlineBold(line: string): ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0F292E]">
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
          <li key={idx} className="text-sm leading-relaxed text-[#1E3A3F]">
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
      <p key={`p-${index}`} className="text-sm leading-relaxed text-[#1E3A3F] [&:not(:first-child)]:mt-2">
        {renderInlineBold(trimmed)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="space-y-1">{blocks}</div>;
}
