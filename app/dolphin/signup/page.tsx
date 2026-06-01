import type { Metadata } from "next";
import { SignupPanel } from "@/components/dolphin/signup-panel";

export const metadata: Metadata = {
  title: "Tạo tài khoản Preply — Ken Workspace",
  description: "Signup Preply via Farm profile + ref link pool, tự động wishlist tutors.",
};

export default function DolphinSignupPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:py-10">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
        Tạo tài khoản Preply
      </h1>
      <SignupPanel />
    </div>
  );
}
