/**
 * A reply's Markdown as elements (sprint 7.7, P3; T7-11): headings, paragraphs, lists, code, quotes, tables and rules,
 * each built by React from `markdownBlocks`, and inline `code`, **bold** and *em* from `inlinePieces`. Never HTML: no
 * text here is parsed by the browser, and a link keeps its text only, as *Plans*' cells do. No dependency (one would
 * need an ADR).
 */
import type { ReactNode } from 'react';

import { markdownBlocks } from './fly-view';
import { inlinePieces } from './plans-view';

/** A line's inline Markdown as elements: *Plans*' cells (sprint 5.1) and a reply's blocks. */
export function Inline({ text }: { readonly text: string }): ReactNode {
  return (
    <>
      {inlinePieces(text).map((piece, i) => {
        switch (piece.kind) {
          case 'code':
            return <code key={i}>{piece.text}</code>;
          case 'strong':
            return <strong key={i}>{piece.text}</strong>;
          case 'em':
            return <em key={i}>{piece.text}</em>;
          default:
            return <span key={i}>{piece.text}</span>;
        }
      })}
    </>
  );
}

/** A paragraph's lines, each its own line, as the reply wrote them. */
function Lines({ text }: { readonly text: string }): ReactNode {
  return text.split('\n').map((line, i) => (
    <span key={i}>
      {i > 0 && <br />}
      <Inline text={line} />
    </span>
  ));
}

/** A whole reply as elements, in a `.md` box the page styles. */
export function Markdown({
  text,
  className,
}: {
  readonly text: string;
  readonly className?: string;
}): ReactNode {
  return (
    <div className={className === undefined ? 'md' : `md ${className}`}>
      {markdownBlocks(text).map((block, i) => {
        switch (block.kind) {
          case 'heading': {
            // The reply's own top levels sit under the detail's heading: `#` and `##` are h3, `###` h4, the rest h5.
            const Tag = (['h3', 'h3', 'h4', 'h5', 'h5', 'h5'] as const)[block.level - 1] ?? 'h5';
            return (
              <Tag key={i}>
                <Inline text={block.text} />
              </Tag>
            );
          }
          case 'paragraph':
            return (
              <p key={i}>
                <Lines text={block.text} />
              </p>
            );
          case 'list': {
            const items = block.items.map((item, n) => (
              <li key={n}>
                <Inline text={item} />
              </li>
            ));
            return block.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
          }
          case 'code':
            return (
              <pre key={i}>
                <code>{block.text}</code>
              </pre>
            );
          case 'quote':
            return (
              <blockquote key={i}>
                <Lines text={block.text} />
              </blockquote>
            );
          case 'table':
            return (
              <table key={i}>
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) =>
                        r === 0 ? (
                          <th key={c}>
                            <Inline text={cell} />
                          </th>
                        ) : (
                          <td key={c}>
                            <Inline text={cell} />
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          case 'rule':
            return <hr key={i} />;
        }
      })}
    </div>
  );
}
