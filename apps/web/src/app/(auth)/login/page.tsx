"use client";

// Sign-in form. After success the user lands on the page they originally asked for,
// or the dashboard when there is no next target.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Eye, EyeOff } from "lucide-react";

import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";

const schema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

type FormValues = z.infer<typeof schema>;

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.04 } },
};
const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const } },
};

export default function LoginPage() {
  const { login } = useSession();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setFormError(null);
    try {
      await login(values.email, values.password);
      // `next` is read from the URL rather than useSearchParams, so this page needs no Suspense.
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(next?.startsWith("/") ? next : "/dashboard");
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : "Could not sign in. Try again.");
    }
  };

  return (
    <motion.div variants={container} initial="hidden" animate="show">
      <motion.div variants={item}>
        <p className="font-serif text-[2.25rem] leading-none text-ink">Sign in</p>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Pick up your running jobs, read saved reports and start a new question.
        </p>
      </motion.div>

      {formError ? (
        <motion.div variants={item}>
          <Alert tone="error" className="mt-5">
            {formError}
          </Alert>
        </motion.div>
      ) : null}

      <motion.form
        variants={item}
        onSubmit={handleSubmit(onSubmit)}
        className="mt-7 space-y-4"
        noValidate
      >
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(errors.email)}
            className="h-11"
            {...register("email")}
          />
          <FieldError message={errors.email?.message} />
        </div>

        <div>
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              aria-invalid={Boolean(errors.password)}
              className="h-11 pr-10"
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <FieldError message={errors.password?.message} />
        </div>

        <Button type="submit" className="mt-1 w-full" size="lg" loading={isSubmitting}>
          Sign in
          {!isSubmitting ? <ArrowRight className="size-4" aria-hidden /> : null}
        </Button>
      </motion.form>

      <motion.div variants={item} className="mt-6 border-t border-line pt-5 text-sm text-muted">
        New to ResearchPilot?{" "}
        <Link
          href="/signup"
          className="font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-accent"
        >
          Create an account
        </Link>
      </motion.div>
    </motion.div>
  );
}
