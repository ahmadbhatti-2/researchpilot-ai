"use client";

// Reads the optional question/project from the URL and hands them to the form,
// so the dashboard can prefill a research question.

import { useEffect, useState } from "react";

import { NewResearchForm } from "@/components/forms/new-research-form";
import { PageHeader } from "@/components/ui/page-header";

const DEPTHS = ["quick", "standard", "deep"] as const;
type Depth = (typeof DEPTHS)[number];

export default function NewResearchPage() {
  const [question, setQuestion] = useState("");
  const [projectId, setProjectId] = useState("");
  const [depth, setDepth] = useState<Depth>("standard");

  // Read the prefilled question on the client: no Suspense boundary needed for a static page.
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    setQuestion(search.get("question") ?? "");
    setProjectId(search.get("project") ?? "");
    const requested = search.get("depth");
    if (requested && (DEPTHS as readonly string[]).includes(requested)) {
      setDepth(requested as Depth);
    }
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="New research"
        title="Set up the question"
        description="The job runs in the background. You can leave this page and come back. Progress is stored."
      />
      <NewResearchForm initialQuestion={question} initialProjectId={projectId} initialDepth={depth} />
    </div>
  );
}
