import { NextResponse } from "next/server";
import { logoutCurrent } from "@/lib/auth";

export async function POST() {
  await logoutCurrent();
  return NextResponse.json({ ok: true });
}
