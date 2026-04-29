import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  return NextResponse.json({ sheet_url: getSetting("sheet_url") });
}

export async function PUT(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  if (user.role !== "admin")
    return NextResponse.json({ error: "صلاحية مسؤول مطلوبة" }, { status: 403 });
  const { sheet_url } = await req.json();
  setSetting("sheet_url", String(sheet_url || ""));
  return NextResponse.json({ ok: true });
}
