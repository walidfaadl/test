import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getSetting } from "@/lib/db";
import { fetchSheet } from "@/lib/sheet";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });

  const url = getSetting("sheet_url");
  if (!url) {
    return NextResponse.json(
      { error: "لم يتم إعداد رابط الشيت بعد. اطلب من المسؤول ضبطه." },
      { status: 400 }
    );
  }

  try {
    const rows = await fetchSheet(url);
    return NextResponse.json({ rows, fetchedAt: new Date().toISOString() });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "خطأ غير معروف";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
