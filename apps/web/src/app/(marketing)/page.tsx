// Public landing page. Editorial split hero with a real product preview,
// then the pipeline stages, features, verification, FAQ and one closing action.
// It invents no customers and no accuracy numbers; every figure comes from the project's evals.

import Link from "next/link";
import { ArrowRight, BookOpenCheck, Check, Layers, Search } from "lucide-react";

import { Logo } from "@/components/layout/logo";
import { BlurText, RevealText } from "@/components/motion/text-motion";
import {
  CitationVisual,
  Counter,
  FaqAccordion,
  PipelineVisual,
  ProductPreview,
  Reveal,
  StageFlow,
} from "@/components/marketing/landing-motion";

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
    icon: Layers,
    title: "Visible progress",
    text: "Follow the plan, searches, sources and verification live. A failed stage says so instead of hiding it.",
  },
  {
    icon: BookOpenCheck,
    title: "Projects",
    text: "Group research by topic, revisit old reports, and keep a workspace that stays private to you.",
  },
];

const TECH = ["LangGraph", "FastAPI", "PostgreSQL", "Redis", "Next.js", "Groq", "Tavily", "Docker"];

const STATS = [
  { value: 115, suffix: "", label: "Automated tests", note: "unit, integration, security, end to end" },
  { value: 1, decimals: 3, suffix: "", label: "Citation resolution", note: "every [n] maps to a stored source" },
  { value: 0.783, decimals: 3, suffix: "", label: "Evidence coverage", note: "up from 0.375 before the fixes" },
  { value: 10, suffix: "", label: "Pipeline stages", note: "one LangGraph graph per job" },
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
    a: "Yes. Reports download as Markdown with the citation list intact. PDF export is not available yet and the API says so plainly.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-canvas text-ink">
      {/* ---------------------------------- nav ---------------------------------- */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-6">
          <Logo />
          <nav className="hidden items-center gap-6 text-sm text-muted md:flex" aria-label="Sections">
            <a href="#workflow" className="transition-colors duration-150 hover:text-ink">
              How it works
            </a>
            <a href="#features" className="transition-colors duration-150 hover:text-ink">
              Features
            </a>
            <a href="#transparency" className="transition-colors duration-150 hover:text-ink">
              Citations
            </a>
            <a href="#faq" className="transition-colors duration-150 hover:text-ink">
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="hidden h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap text-muted transition-colors duration-150 hover:text-ink sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-sm font-medium whitespace-nowrap text-canvas transition-colors duration-150 hover:bg-[#e3dcd0]"
            >
              Start researching
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* --------------------------------- hero --------------------------------- */}
        <section className="border-b border-line">
          <div className="mx-auto grid max-w-[1120px] items-center gap-12 px-6 py-16 lg:grid-cols-[1fr_1.05fr] lg:py-24">
            <div>
              <Reveal>
                <p className="font-mono text-xs text-muted">Cited deep research</p>
              </Reveal>
              <h1 className="mt-4 font-serif text-[2.75rem] leading-[1.04] tracking-[-0.02em] text-ink sm:text-[3.5rem] lg:text-[4rem]">
                <BlurText text="Research reports you can check, line by line." delay={0.08} />
              </h1>
              <Reveal delay={0.1}>
                <p className="mt-5 max-w-[34rem] text-[1.05rem] leading-relaxed text-muted">
                  ResearchPilot plans the question, searches the live web, extracts quotes from each
                  page, verifies them, and writes a cited report. Every stage stays visible while it
                  runs.
                </p>
              </Reveal>
              <Reveal delay={0.15}>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    href="/signup"
                    className="inline-flex h-11 items-center gap-2 rounded-lg bg-ink px-5 text-sm font-medium text-canvas transition-colors duration-150 hover:bg-[#e3dcd0] active:scale-[0.98]"
                  >
                    Start researching
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                  <a
                    href="#workflow"
                    className="inline-flex h-11 items-center rounded-lg border border-line bg-surface-2 px-5 text-sm font-medium text-ink transition-colors duration-150 hover:border-line-strong hover:bg-raised active:scale-[0.98]"
                  >
                    See how it works
                  </a>
                </div>
              </Reveal>
              <Reveal delay={0.2}>
                <p className="mt-4 text-xs text-faint">
                  Free to start. Your reports stay inside your own workspace.
                </p>
              </Reveal>
            </div>

            <Reveal delay={0.12} className="min-w-0">
              <ProductPreview />
            </Reveal>
          </div>
        </section>

        {/* ------------------------------ tech strip ------------------------------ */}
        <section className="border-b border-line">
          <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-7 gap-y-2 px-6 py-4">
            <span className="text-xs text-faint">Built with</span>
            {TECH.map((item) => (
              <span key={item} className="font-mono text-xs text-muted">
                {item}
              </span>
            ))}
          </div>
        </section>

        {/* -------------------------------- stats -------------------------------- */}
        <section className="border-b border-line py-16">
          <div className="mx-auto max-w-[1120px] px-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STATS.map((stat, index) => (
                <Reveal key={stat.label} delay={Math.min(index, 4) * 0.05}>
                  <div className="h-full rounded-card border border-line bg-surface p-5">
                    <p className="font-mono text-[1.75rem] leading-none font-medium text-ink tabular-nums">
                      <Counter to={stat.value} decimals={stat.decimals ?? 0} suffix={stat.suffix} />
                    </p>
                    <p className="mt-3 text-sm font-medium text-body">{stat.label}</p>
                    <p className="mt-0.5 text-xs text-muted">{stat.note}</p>
                  </div>
                </Reveal>
              ))}
            </div>
            <p className="mt-4 text-xs text-faint">
              Eval numbers come from three finished jobs on the free LLM tier, so read them as a
              regression guard, not a benchmark.
            </p>
          </div>
        </section>

        {/* ------------------------------- workflow ------------------------------ */}
        <section id="workflow" className="border-b border-line py-20">
          <div className="mx-auto max-w-[1120px] px-6">
            <Reveal>
              <p className="font-mono text-xs text-muted">How a job runs</p>
              <h2 className="mt-3 max-w-2xl font-serif text-[2.25rem] leading-[1.1] tracking-[-0.015em] text-ink sm:text-[2.75rem]">
                <RevealText text="Six stages, in order" />
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
                The research graph runs the same steps every time, so a finished report always has
                evidence behind it.
              </p>
            </Reveal>
            <StageFlow steps={STEPS} />
          </div>
        </section>

        {/* -------------------------------- features ------------------------------ */}
        <section id="features" className="border-b border-line py-20">
          <div className="mx-auto max-w-[1120px] px-6">
            <Reveal>
              <p className="font-mono text-xs text-muted">What you get</p>
              <h2 className="mt-3 max-w-2xl font-serif text-[2.25rem] leading-[1.1] tracking-[-0.015em] text-ink sm:text-[2.75rem]">
                <RevealText text="Evidence you can inspect at every step" />
              </h2>
            </Reveal>

            <div className="mt-10 grid gap-4 lg:grid-cols-6">
              {FEATURES.map(({ icon: Icon, title, text }, index) => (
                <Reveal key={title} delay={Math.min(index, 4) * 0.05} className="lg:col-span-2">
                  <div className="h-full rounded-card border border-line bg-surface p-6">
                    <Icon className="size-4 text-muted" aria-hidden />
                    <p className="mt-4 text-sm font-medium text-ink">{title}</p>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p>
                  </div>
                </Reveal>
              ))}

              <Reveal delay={0.1} className="lg:col-span-4">
                <div className="flex h-full flex-col rounded-card border border-line bg-surface p-6">
                  <BookOpenCheck className="size-4 text-muted" aria-hidden />
                  <p className="mt-4 text-sm font-medium text-ink">Numbered citations</p>
                  <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-muted">
                    Every claim points to a source you can open. Numbers in the report resolve to a
                    stored source with its URL, domain and retrieval date.
                  </p>
                  <CitationVisual />
                </div>
              </Reveal>

              <Reveal delay={0.15} className="lg:col-span-2">
                <div className="flex h-full flex-col rounded-card border border-line bg-surface p-6">
                  <p className="text-sm font-medium text-ink">Verification trail</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">
                    Each quote is marked supported, partially supported, contradicted or unsupported
                    before it is used.
                  </p>
                  <PipelineVisual />
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* ------------------------------ transparency ---------------------------- */}
        <section id="transparency" className="border-b border-line py-20">
          <div className="mx-auto grid max-w-[1120px] gap-10 px-6 md:grid-cols-2 md:items-center">
            <div>
              <Reveal>
                <p className="font-mono text-xs text-muted">Citations</p>
                <h2 className="mt-3 max-w-xl font-serif text-[2.25rem] leading-[1.1] tracking-[-0.015em] text-ink sm:text-[2.5rem]">
                  <RevealText text="Sources that disagree stay in the report" />
                </h2>
              </Reveal>
              <Reveal delay={0.05}>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  Reports cite sources by number, and the citation list resolves each number to a
                  real URL, domain and retrieval date. Sources that were only seen as a search
                  snippet are marked as such, and quotes that failed verification never become
                  findings.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-muted">
                  When the sources disagree, the report shows both sides. When a question is not
                  answered by the retrieved sources, the report says so instead of filling the gap.
                </p>
                <ul className="mt-6 space-y-2.5 border-t border-line pt-5 text-sm text-body">
                  {[
                    "Verbatim quote stored next to every claim",
                    "Dangling [n] markers fail validation",
                    "Unsupported claims are dropped, not softened",
                  ].map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      {line}
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>

            <Reveal delay={0.08}>
              <div className="rounded-card border border-line bg-surface p-6">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-ink">Verification summary</p>
                  <span className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
                    <span className="size-1.5 rounded-full bg-success" aria-hidden />
                    Validated
                  </span>
                </div>
                <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-canvas px-4">
                  {[
                    { label: "Supported", value: 12, dot: "bg-success" },
                    { label: "Partially supported", value: 3, dot: "bg-warning" },
                    { label: "Contradicted", value: 1, dot: "bg-danger" },
                    { label: "Unsupported, dropped", value: 4, dot: "bg-faint" },
                  ].map((row) => (
                    <li key={row.label} className="flex items-center justify-between py-3 text-sm">
                      <span className="flex items-center gap-2.5 text-body">
                        <span className={`size-1.5 rounded-full ${row.dot}`} aria-hidden />
                        {row.label}
                      </span>
                      <span className="font-mono text-ink tabular-nums">{row.value}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 border-t border-line pt-4 text-xs leading-relaxed text-muted">
                  A statement may appear in the report only if a fetched page supports it with a
                  verbatim quote. Everything else is dropped at the synthesis step.
                </p>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ---------------------------------- faq --------------------------------- */}
        <section id="faq" className="border-b border-line py-20">
          <div className="mx-auto max-w-[760px] px-6">
            <Reveal>
              <p className="font-mono text-xs text-muted">FAQ</p>
              <h2 className="mt-3 font-serif text-[2.25rem] leading-[1.1] tracking-[-0.015em] text-ink sm:text-[2.5rem]">
                <RevealText text="Questions, answered plainly" />
              </h2>
            </Reveal>
            <Reveal delay={0.05} className="mt-8">
              <FaqAccordion items={FAQ} />
            </Reveal>
          </div>
        </section>

        {/* ---------------------------------- cta --------------------------------- */}
        <section className="py-20">
          <div className="mx-auto max-w-[1120px] px-6">
            <Reveal>
              <div className="rounded-card border border-line bg-surface px-6 py-14 text-center">
                <h2 className="font-serif text-[2.25rem] leading-[1.1] tracking-[-0.015em] text-ink sm:text-[2.5rem]">
                  <RevealText text="Start with one question" />
                </h2>
                <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted">
                  Create an account, ask something you actually need to know, and watch the evidence
                  arrive.
                </p>
                <Link
                  href="/signup"
                  className="mt-8 inline-flex h-11 items-center gap-2 rounded-lg bg-ink px-5 text-sm font-medium text-canvas transition-colors duration-150 hover:bg-[#e3dcd0] active:scale-[0.98]"
                >
                  Create your workspace
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-[1120px] flex-col items-center justify-between gap-4 px-6 text-xs text-muted sm:flex-row">
          <div className="flex items-center gap-4">
            <Logo />
            <span>© {new Date().getFullYear()}</span>
          </div>
          <div className="flex items-center gap-6">
            <Link href="/login" className="transition-colors duration-150 hover:text-ink">
              Sign in
            </Link>
            <Link href="/signup" className="transition-colors duration-150 hover:text-ink">
              Create account
            </Link>
            <a href="mailto:hello@researchpilot.ai" className="transition-colors duration-150 hover:text-ink">
              Contact
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
