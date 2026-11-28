import { Fragment } from "react";

/** **bold** inside a line. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
          <strong key={i} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

type Block = { kind: "p"; lines: string[] } | { kind: "ul" | "ol"; items: string[] };

const bullet = /^\s*[-*•]\s+/;
const numbered = /^\s*[0-9٠-٩]+[.)]\s+/;

function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/^#{1,6}\s+/, "");
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      blocks.push({ kind: "p", lines: [] });
      continue;
    }
    const kind = bullet.test(line) ? "ul" : numbered.test(line) ? "ol" : "p";
    const content = kind === "ul" ? line.replace(bullet, "") : kind === "ol" ? line.replace(numbered, "") : line;
    if (last && last.kind === kind) {
      if (kind === "p") (last as { lines: string[] }).lines.push(content);
      else (last as { items: string[] }).items.push(content);
    } else {
      blocks.push(kind === "p" ? { kind, lines: [content] } : { kind, items: [content] });
    }
  }
  return blocks.filter((b) => (b.kind === "p" ? b.lines.length > 0 : b.items.length > 0));
}

/**
 * The model's replies: paragraphs, "-" and "1." lists and **bold**.
 * Anything else stays plain text, so nothing the model writes can inject HTML.
 */
export default function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      {toBlocks(text).map((b, i) =>
        b.kind === "p" ? (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Inline text={l} />
              </Fragment>
            ))}
          </p>
        ) : (
          <ul key={i} className={`space-y-1 ps-5 ${b.kind === "ol" ? "list-decimal" : "list-disc"} marker:text-[var(--muted)]`}>
            {b.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
