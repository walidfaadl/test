import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ALL_VIEWS, createUser, listUsers, ViewKey } from "@/lib/db";

async function requireAdmin() {
  const u = await getCurrentUser();
  if (!u) return { error: NextResponse.json({ error: "غير مصرح" }, { status: 401 }) };
  if (u.role !== "admin")
    return { error: NextResponse.json({ error: "صلاحية مسؤول مطلوبة" }, { status: 403 }) };
  return { user: u };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  return NextResponse.json({ users: listUsers() });
}

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const body = await req.json();
  const username = String(body.username || "").trim();
  const password = String(body.password || "");
  const role = body.role === "admin" ? "admin" : "user";
  const allowedViews: ViewKey[] = Array.isArray(body.allowedViews)
    ? body.allowedViews.filter((v: string): v is ViewKey =>
        ALL_VIEWS.includes(v as ViewKey)
      )
    : [];

  if (!username || password.length < 4) {
    return NextResponse.json(
      { error: "اسم مستخدم مطلوب وكلمة مرور لا تقل عن ٤ أحرف" },
      { status: 400 }
    );
  }

  try {
    const user = createUser(username, password, role, allowedViews);
    return NextResponse.json({ user });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "خطأ";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
