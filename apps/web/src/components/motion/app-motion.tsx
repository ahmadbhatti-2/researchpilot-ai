"use client";

// Shared motion primitives for the signed-in app.
// One easing curve, short fade and rise entrances, small stagger.
// No looping motion, no bouncy springs, no animated layout properties.

import { animate, motion, useInView, useScroll, useSpring } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

/* --------------------------- page enter transition -------------------------- */

export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/* ---------------------------------- fade in --------------------------------- */

export function FadeIn({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/* ------------------------------ scroll reveal ------------------------------- */

// Rises and fades in the first time it scrolls into view. One shot, no replay.
export function ScrollReveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={{ duration: 0.5, delay, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  );
}

/* ----------------------------- stagger container ---------------------------- */

export function Stagger({
  children,
  className,
  delay = 0,
  stagger = 0.05,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  stagger?: number;
}) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="show"
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: stagger, delayChildren: delay } },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 8 },
        show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE_OUT } },
      }}
    >
      {children}
    </motion.div>
  );
}

/* -------------------------------- quiet panel ------------------------------- */

// Kept under the old name so page imports stay stable, but it is now a plain
// raised surface with a hairline hover. No mouse spotlight, no colored glow.
export function SpotlightCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
  spotlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-card border border-line bg-surface transition-colors duration-150 hover:border-line-strong",
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ----------------------------- animated counter ----------------------------- */

export function AnimatedNumber({
  value,
  className,
  decimals = 0,
  duration = 0.8,
}: {
  value: number;
  className?: string;
  decimals?: number;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, {
      duration,
      ease: EASE_OUT,
      onUpdate: (v) => setShown(v),
    });
    return () => controls.stop();
  }, [inView, value, duration]);

  return (
    <span ref={ref} className={className}>
      {shown.toFixed(decimals)}
    </span>
  );
}

/* ----------------------------- reading progress ----------------------------- */

export function ReadingProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 160, damping: 30, restDelta: 0.001 });
  return (
    <motion.div
      className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-accent"
      style={{ scaleX }}
      aria-hidden
    />
  );
}

/* ------------------------------ live status dot ----------------------------- */

// Only used for a job that is genuinely live. A quiet dot, no ping ring.
export function LiveDot({ className }: { className?: string; tone?: "accent" | "success" }) {
  return (
    <span
      className={cn("inline-block size-1.5 shrink-0 rounded-full bg-accent", className)}
      aria-hidden
    />
  );
}
