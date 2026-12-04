// Public landing page: value proposition, a truthful product preview, workflow,
// trust section and FAQ. It invents no customers or accuracy numbers.

import Link from "next/link";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  FileText,
  Layers,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Logo } from "@/components/layout/logo";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";

const STEPS = [
  { title: "Plan", text: "The question is broken into subquestions worth researching." },
  { title: "Search", text: "Each subquestion searches the live web, not a static index." },
  { title: "Extract", text: "Quotes are pulled from the pages and stored as evidence." },
  { title: "Verify", text: "Every quote is checked against its source page." },
  { title: "Cross-check", text: "Duplicate claims are merged; disagreements are kept." },
  { title: "Write", text: "The report is drafted from evidence only, then validated." },
];

const FEATURES = [
  {
    icon: Search,
    title: "Real web research",
    text: "Searches run against live results, so the report is not limited to what a model already memorised.",
  },
  {
    icon: BookOpenCheck,
    title: "Numbered citations",
    text: "Every claim points to a source you can open. The bibliography is generated from the same records.",
  },
  {
    icon: ShieldCheck,
    title: "Verification trail",
    text: "Each quote is marked supported, partially supported, contradicted or unsupported before it is used.",
  },
  {
    icon: Layers,
    title: "Visible progress",
    text: "Follow the plan, searches, sources and verification live. A failed stage says so instead of hiding it.",
  },
  {
    icon: FileText,
    title: "Readable reports",
    text: "Structured sections, conflicting evidence called out, and limitations stated in the report itself.",
  },
  {
    icon: Sparkles,
    title: "Projects",
    text: "Group research by topic, revisit old reports, and keep a workspace that stays private to you.",
  },
];

const FAQ = [
  {
    q: "Where do the sources come from?",
    a: "From a live web search provider. Each page is fetched, extracted, and stored with its URL, domain and retrieval time so citations resolve to real pages.",
  },
  {
    q: "Does it make things up when sources are thin?",
    a: "The prompt forbids it and the validator removes citation markers that point at sources which were never retrieved. Gaps are reported as gaps.",
  },
  {
    q: "What happens if a job fails?",
    a: "The job keeps its error summary and finished artifacts, and you can resume it from the plan stage. Partial evidence is cleared before a retry, not mixed into a new report.",
  },
  {
    q: "Can I export a report?",
    a: "Yes — reports download as Markdown with the citation list intact. PDF export is not available yet and the API says so plainly.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm text-body md:flex" aria-label="Sections">
            <a href="#workflow" className="hover:text-ink">How it works</a>
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#transparency" className="hover:text-ink">Citations</a>
            <a href="#faq" className="hover:text-ink">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <ButtonLink href="/login" variant="ghost" size="sm">Sign in</ButtonLink>
            <ButtonLink href="/signup" size="sm">Start researching</ButtonLink>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pt-16 pb-14 md:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <Badge tone="accent">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden />
              Evidence-first research
            </Badge>
            <h1 className="mt-5 text-4xl leading-[1.1] font-semibold tracking-[-0.03em] text-ink sm:text-5xl">
              Research questions, answered with sources you can check.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-[1.05rem] leading-relaxed text-muted">
              ResearchPilot plans the work, searches the web, extracts evidence from each page,
              verifies it, and writes a cited report. You see every stage as it happens.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <ButtonLink href="/signup" size="lg">
                Start researching
                <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/login" size="lg" variant="secondary">
                Explore the workspace
              </ButtonLink>
            </div>
            <p className="mt-3 text-xs text-faint">
              No credit card. Your reports stay inside your own workspace.
            </p>
          </div>

          {/* A truthful preview of the real workspace: plan steps, sources, verification counts. */}
          <div className="mx-auto mt-14 max-w-4xl overflow-hidden rounded-xl border border-line bg-surface shadow-[0_18px_50px_-24px_rgba(16,24,40,0.25)]">
            <div className="flex items-center gap-2 border-b border-line bg-canvas/70 px-4 py-2.5">
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="size-2.5 rounded-full bg-line-strong" />
              <span className="ml-3 truncate text-xs text-muted">
                researchpilot / research / market opportunity for online education in Pakistan
              </span>
            </div>
            <div className="grid gap-0 md:grid-cols-[1.45fr_1fr]">
              <div className="border-b border-line p-5 md:border-r md:border-b-0">
                <p className="text-[0.7rem] font-semibold tracking-[0.08em] text-faint uppercase">
                  Current phase
                </p>
                <p className="mt-1.5 text-[0.95rem] font-medium text-ink">
                  Verifying claims against source pages
                </p>
                <div className="mt-4 space-y-2.5">
                  {[
                    ["Plan research questions", true],
                    ["Search 6 subquestions", true],
                    ["Fetch and extract 18 sources", true],
                    ["Extract evidence", true],
                    ["Verify claims", false],
                    ["Write and validate report", false],
                  ].map(([label, done]) => (
                    <div key={String(label)} className="flex items-center gap-2.5 text-sm">
                      <CheckCircle2
                        className={`size-4 ${done ? "text-success" : "text-line-strong"}`}
                        aria-hidden
                      />
                      <span className={done ? "text-body" : "text-faint"}>{label}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-4 p-5">
                <div>
                  <p className="text-[0.7rem] font-semibold tracking-[0.08em] text-faint uppercase">
                    Collected
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                    {[
                      ["18", "sources"],
                      ["34", "quotes"],
                      ["12", "supported"],
                    ].map(([value, label]) => (
                      <div key={label} className="rounded-lg border border-line bg-canvas/60 py-2">
                        <p className="text-lg font-semibold text-ink">{value}</p>
                        <p className="text-[0.7rem] text-muted">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-line p-3">
                  <p className="text-xs font-medium text-ink">Recent source</p>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">
                    Higher education enrolment trends and online learning adoption, 2024
                  </p>
                  <p className="mt-1.5 text-[0.7rem] text-faint">worldbank.org · retrieved today</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="workflow" className="border-y border-line bg-surface py-16">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">Six stages, no shortcuts</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              The research graph runs the same steps every time, so a finished report always has
              evidence behind it.
            </p>
            <ol className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="rounded-card border border-line bg-canvas/40 p-4">
                  <span className="text-xs font-semibold text-faint">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <p className="mt-1 font-medium text-ink">{step.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="features" className="py-16">
          <div className="mx-auto max-w-6xl px-5">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">
              Built for work you have to defend
            </h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <div key={title} className="rounded-card border border-line bg-surface p-5">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <p className="mt-3.5 font-medium text-ink">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="transparency" className="border-y border-line bg-surface py-16">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 md:grid-cols-[1fr_1.1fr] md:items-center">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-ink">
                Every claim keeps its receipt
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Reports cite sources by number, and the citation list resolves each number to a real
                URL, domain and retrieval date. Sources that were only seen as a search snippet are
                marked as such, and quotes that failed verification never become findings.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                When the sources disagree, the report shows both sides. When a question is not
                answered by the retrieved sources, the report says so instead of filling the gap.
              </p>
            </div>
            <div className="rounded-card border border-line bg-canvas/50 p-5">
              <p className="text-sm text-body">
                Access to online education in Pakistan is uneven across provinces
                <span className="ml-1 rounded bg-accent-soft px-1 text-xs font-medium text-accent">
                  3
                </span>
                . While urban enrolment has grown, rural connectivity remains a documented barrier
                <span className="ml-1 rounded bg-accent-soft px-1 text-xs font-medium text-accent">
                  7
                </span>
                .
              </p>
              <div className="mt-5 space-y-2 border-t border-line pt-4 text-xs">
                <p className="text-muted">
                  <span className="font-medium text-body">[3]</span> worldbank.org — Education
                  statistics (2024)
                </p>
                <p className="text-muted">
                  <span className="font-medium text-body">[7]</span> unesco.org — Connectivity and
                  learning access
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className="py-16">
          <div className="mx-auto max-w-3xl px-5">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">Questions, answered plainly</h2>
            <dl className="mt-7 divide-y divide-line rounded-card border border-line bg-surface">
              {FAQ.map((item) => (
                <div key={item.q} className="px-5 py-4">
                  <dt className="text-sm font-medium text-ink">{item.q}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted">{item.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="border-t border-line bg-surface py-14">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-5 text-center">
            <h2 className="text-2xl font-semibold tracking-tight text-ink">
              Start with one question
            </h2>
            <p className="max-w-xl text-sm text-muted">
              Create an account, ask something you actually need to know, and watch the evidence
              arrive.
            </p>
            <ButtonLink href="/signup" size="lg">
              Create your workspace
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-xs text-muted sm:flex-row">
          <div className="flex items-center gap-3">
            <Logo />
            <span>© {new Date().getFullYear()}</span>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-ink">Sign in</Link>
            <Link href="/signup" className="hover:text-ink">Create account</Link>
            <a href="mailto:hello@researchpilot.ai" className="hover:text-ink">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
