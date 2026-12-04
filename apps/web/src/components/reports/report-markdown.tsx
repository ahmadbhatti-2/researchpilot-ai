"use client";

// Renders stored report Markdown safely and turns [n] markers into
// links to the matching source entry.

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { linkCitations, slugify } from "@/lib/utils/markdown";

/**
 * Renders the stored Markdown. Raw HTML is not enabled, so a source page cannot inject markup
 * through the model's text; links are the only interactive element.
 */
export function ReportMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="prose-report">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => (
            <h2 id={slugify(String(children))} className="scroll-mt-6">
              {children}
            </h2>
          ),
          h3: ({ children }) => <h3 className="scroll-mt-6">{children}</h3>,
          a: ({ href, children }) =>
            href?.startsWith("#citation-") ? (
              <a
                href={href}
                className="ml-0.5 rounded bg-accent-soft px-1 align-super text-[0.7rem] font-medium text-accent no-underline hover:bg-accent/15"
              >
                {children}
              </a>
            ) : (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
            ),
        }}
      >
        {linkCitations(markdown)}
      </ReactMarkdown>
    </div>
  );
}
