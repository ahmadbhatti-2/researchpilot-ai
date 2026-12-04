"use client";

// Copy the Markdown or download it through the export endpoint.
// Clipboard failures are ignored because browser permissions vary.

import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { exportMarkdown } from "@/lib/api/client";
import { reportFileName } from "@/lib/utils/markdown";

export function ReportActions({
  reportId,
  content,
  title,
}: {
  reportId: string;
  content: string;
  title: string;
}) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard permissions are browser policy, not an app error; the download path still works.
      setCopied(false);
    }
  };

  const download = async () => {
    setDownloading(true);
    try {
      const markdown = await exportMarkdown(reportId);
      const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = reportFileName(title);
      link.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Button variant="secondary" size="sm" onClick={copy}>
        {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <Button variant="secondary" size="sm" onClick={download} loading={downloading}>
        <Download className="size-3.5" aria-hidden />
        Markdown
      </Button>
    </div>
  );
}
