import type { ReactNode } from "react";

const LATEX_SYMBOLS: Record<string, string> = {
  "\\alpha": "α",
  "\\beta": "β",
  "\\gamma": "γ",
  "\\delta": "δ",
  "\\epsilon": "ε",
  "\\lambda": "λ",
  "\\mu": "μ",
  "\\sigma": "σ",
  "\\theta": "θ",
  "\\pi": "π",
  "\\pm": "±",
  "\\times": "×",
  "\\cdot": "·",
  "\\approx": "≈",
  "\\sim": "~",
  "\\le": "≤",
  "\\leq": "≤",
  "\\ge": "≥",
  "\\geq": "≥",
  "\\neq": "≠",
  "\\rightarrow": "→",
  "\\leftarrow": "←",
  "\\leftrightarrow": "↔",
  "\\infty": "∞",
  "\\deg": "°",
  "\\circ": "°",
};

function renderMathFormula(raw: string, baseKey: number): ReactNode[] {
  // Clean \text{...}, \mathrm{...}, \ce{...} wrappers & common LaTeX symbols
  let s = raw
    .replace(/\\(?:text|mathrm|ce|mathit)\{([^{}]*)\}/g, "$1")
    .replace(/\\,/g, " ")
    .replace(/\\;/g, " ")
    .replace(/\\!/g, "")
    .replace(/\\quad/g, " ");

  for (const [cmd, uni] of Object.entries(LATEX_SYMBOLS)) {
    s = s.split(cmd).join(uni);
  }
  // Convert hyphen between formulas like O_2-O_2 cleanly to en-dash
  s = s.replace(/-/g, "–");

  // Render _{...}, _x, ^{...}, ^x as native HTML <sub>/<sup>
  const nodes: ReactNode[] = [];
  const subSupRe = /([_^])(\{[^{}]+\}|[A-Za-z0-9+\-–])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = subSupRe.exec(s)) !== null) {
    if (m.index > last) nodes.push(s.slice(last, m.index));
    const val = m[2].startsWith("{") && m[2].endsWith("}") ? m[2].slice(1, -1) : m[2];
    nodes.push(
      m[1] === "_" ? (
        <sub key={`m-${baseKey}-${i++}`} className="text-[0.78em]">
          {val}
        </sub>
      ) : (
        <sup key={`m-${baseKey}-${i++}`} className="text-[0.78em]">
          {val}
        </sup>
      )
    );
    last = subSupRe.lastIndex;
  }
  if (last < s.length) nodes.push(s.slice(last));
  return nodes;
}

function renderInline(
  text: string,
  onCitationClick?: (label: string) => void
): ReactNode[] {
  const parts: ReactNode[] = [];
  // Match **bold**, *italic*, `code`, $inline math$, or [S1] citation tags
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\$[^$\n]+\$|\[S\d+\])/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-ink">
          {renderInline(token.slice(2, -2), onCitationClick)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key++} className="italic">
          {renderInline(token.slice(1, -1), onCitationClick)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code key={key++} className="rounded bg-paper px-1 py-0.5 font-mono text-[12px]">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("$") && token.endsWith("$")) {
      parts.push(
        <span key={key++} className="whitespace-nowrap font-normal">
          {renderMathFormula(token.slice(1, -1), key)}
        </span>
      );
    } else if (/^\[S\d+\]$/.test(token)) {
      const label = token.slice(1, -1);
      if (onCitationClick) {
        parts.push(
          <button
            key={key++}
            type="button"
            onClick={() => onCitationClick(label)}
            className="mx-0.5 inline-flex items-center rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold leading-none text-accent transition-colors hover:bg-accent hover:text-white"
            title={`Jump to source ${label}`}
          >
            {label}
          </button>
        );
      } else {
        parts.push(
          <span
            key={key++}
            className="mx-0.5 inline-flex items-center rounded bg-accent-soft px-1 py-0.5 font-mono text-[10.5px] font-semibold leading-none text-accent"
          >
            {label}
          </span>
        );
      }
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export function MarkdownText({
  content,
  className = "",
  onCitationClick,
}: {
  content: string;
  className?: string;
  onCitationClick?: (label: string) => void;
}) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={key++} className="list-disc space-y-1.5 pl-5">
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInline(item, onCitationClick)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      listItems.push(line.slice(2));
      continue;
    }
    flushList();
    if (line.startsWith("### ")) {
      blocks.push(
        <h4 key={key++} className="font-semibold text-ink">
          {renderInline(line.slice(4), onCitationClick)}
        </h4>
      );
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h3 key={key++} className="font-serif text-base font-semibold text-ink">
          {renderInline(line.slice(3), onCitationClick)}
        </h3>
      );
    } else {
      blocks.push(
        <p key={key++} className="leading-relaxed">
          {renderInline(line, onCitationClick)}
        </p>
      );
    }
  }
  flushList();

  return <div className={`space-y-2.5 ${className}`}>{blocks}</div>;
}
