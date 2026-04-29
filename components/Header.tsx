"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { User } from "@/lib/db";

export default function Header({ user }: { user: User }) {
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }
  return (
    <header className="header">
      <h1>لوحة بيانات RSS</h1>
      <nav>
        <Link href="/">الرئيسية</Link>
        {user.role === "admin" && <Link href="/admin">لوحة التحكم</Link>}
        <span className="muted">مرحباً {user.username}</span>
        <button className="btn secondary" onClick={logout}>
          خروج
        </button>
      </nav>
    </header>
  );
}
