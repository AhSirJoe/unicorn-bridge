import { Fragment, useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
// The same file the team reads in the repo, so the page and the docs can't drift apart.
import source from "../../docs/METRICS.md?raw";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** **bold** and `code` inside a line. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part.startsWith("`") ? <code key={i}>{part.slice(1, -1)}</code> : <Fragment key={i}>{part}</Fragment>
  );
}

/** A small renderer for this one file: headings, paragraphs, bullet and numbered lists. */
function render(md: string): ReactNode[] {
  const out: ReactNode[] = [];
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const text = h[2];
      out.push(level === 1 ? <h1 key={i}>{text}</h1> : level === 2 ? <h2 key={i} id={slug(text)}>{text}</h2> : <h3 key={i} id={slug(text)}>{inline(text)}</h3>);
      i++;
      continue;
    }
    const ordered = /^\d+\. /.test(line);
    if (ordered || line.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\d+\. /.test(lines[i]) : lines[i].startsWith("- "))) items.push(lines[i++].replace(/^(\d+\. |- )/, ""));
      const lis = items.map((t, k) => <li key={k}>{inline(t)}</li>);
      out.push(ordered ? <ol key={i}>{lis}</ol> : <ul key={i}>{lis}</ul>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#|- |\d+\. )/.test(lines[i])) para.push(lines[i++]);
    out.push(<p key={i}>{inline(para.join(" "))}</p>);
  }
  return out;
}

/** "How Bridge counts": every metric in the app, defined exactly as the code computes it. */
export default function HowWeCount() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  const sections = [...source.matchAll(/^## (.*)$/gm)].map((m) => m[1]);
  return (
    <div className="howcount">
      <nav className="howcount-toc" aria-label="Sections">
        {sections.map((s) => (
          <a key={s} href={`#${slug(s)}`}>
            {s}
          </a>
        ))}
      </nav>
      <article className="howcount-body">{render(source)}</article>
    </div>
  );
}
