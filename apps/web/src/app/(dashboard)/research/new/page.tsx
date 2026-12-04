"use client";

// Reads the optional question/project from the URL and hands them to the form,
// so the dashboard can prefill a research question.

import { useEffect, useState } from "react";

import { NewResearchForm } from "@/components/forms/new-research-form";
import { PageHeader } from "@/components/ui/page-header";

export default function NewResearchPage() {
  const [question, setQuestion] = useState("");
  const [projectId, setProjectId] = useState("");

  // Read the prefilled question on the client: no Suspense boundary needed for a static page.
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    setQuestion(search.get("question") ?? "");
    setProjectId(search.get("project") ?? "");
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="New research"
        title="Set up the question"
        description="The job runs in the background. You can leave this page and come back — progress is stored."
      />
      <NewResearchForm initialQuestion={question} initialProjectId={projectId} />
    </div>
  );
}
