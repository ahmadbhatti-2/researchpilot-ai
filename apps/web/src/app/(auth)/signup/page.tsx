"use client";

// Account creation with client-side validation. The server hashes the password
// and creates the user's private workspace in the same transaction.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";

import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/field";
import { ApiError } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";

const schema = z
  .object({
    display_name: z.string().min(1, "Tell us what to call you").max(120),
    email: z.string().email("Enter a valid email address"),
    password: z.string().min(8, "Use at least 8 characters").max(128),
    confirm: z.string(),
  })
  .refine((values) => values.password === values.confirm, {
    path: ["confirm"],
    message: "Passwords do not match",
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

const PERKS = ["Private workspace", "Cited reports", "Live progress"];

export default function SignupPage() {
  const { register: createAccount } = useSession();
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
      await createAccount({
        email: values.email,
        password: values.password,
        display_name: values.display_name,
      });
      router.replace("/dashboard");
    } catch (error) {
      setFormError(
        error instanceof ApiError ? error.message : "Could not create the account. Try again.",
      );
    }
  };

  return (
    <motion.div variants={container} initial="hidden" animate="show">
      <motion.div variants={item}>
        <p className="font-serif text-[2.25rem] leading-none text-ink">Create an account</p>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          A private workspace is created with your account, so your research is never mixed with
          anyone else&apos;s.
        </p>
      </motion.div>

      <motion.ul variants={item} className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
        {PERKS.map((perk) => (
          <li key={perk} className="flex items-center gap-1.5">
            <Check className="size-3.5 text-faint" aria-hidden />
            {perk}
          </li>
        ))}
      </motion.ul>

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
        className="mt-6 space-y-4"
        noValidate
      >
        <div>
          <Label htmlFor="display_name">Name</Label>
          <Input
            id="display_name"
            autoComplete="name"
            placeholder="Your name"
            aria-invalid={Boolean(errors.display_name)}
            className="h-11"
            {...register("display_name")}
          />
          <FieldError message={errors.display_name?.message} />
        </div>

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

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="password" hint="8+ chars">
              Password
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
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

          <div>
            <Label htmlFor="confirm">Confirm</Label>
            <Input
              id="confirm"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirm)}
              className="h-11"
              {...register("confirm")}
            />
            <FieldError message={errors.confirm?.message} />
          </div>
        </div>
        <FieldHint>Passwords are hashed with argon2 on the server and never stored in plain text.</FieldHint>

        <Button type="submit" className="mt-1 w-full" size="lg" loading={isSubmitting}>
          Create workspace
          {!isSubmitting ? <ArrowRight className="size-4" aria-hidden /> : null}
        </Button>
      </motion.form>

      <motion.div variants={item} className="mt-6 border-t border-line pt-5 text-sm text-muted">
        Already registered?{" "}
        <Link
          href="/login"
          className="font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-accent"
        >
          Sign in
        </Link>
      </motion.div>
    </motion.div>
  );
}
