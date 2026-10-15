import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error } = await searchParams;

  return (
    <Card className="p-6">
      <h1 className="text-lg font-semibold">Log in</h1>
      <p className="mb-5 mt-1 text-sm text-muted">Welcome back to your team&apos;s projects.</p>
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          That link didn&apos;t work. Try logging in, or sign up again.
        </p>
      )}
      <LoginForm next={typeof next === "string" ? next : ""} />
      <p className="mt-5 text-center text-sm text-muted">
        New here?{" "}
        <Link href="/signup" className="font-medium text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </Card>
  );
}
