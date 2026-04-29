import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ALL_VIEWS, deleteUser, updateUser, ViewKey } from "@/lib/db";

async function requireAdmin() {
  const u = await getCurrentUser();
  if (!u) return { error: NextResponse.json({ error: "غير مصرح" }, { status: 401 }) };
  if (u.role !== "admin")
    return { error: NextResponse.json({ error: "صلاحية مسؤول مطلوبة" }, { status: 403 }) };
  return { user: u };
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await ctx.params;
  const body = await req.json();
  const data: Parameters<typeof updateUser>[1] = {};
  if (typeof body.password === "string" && body.password.length >= 4) data.password = body.password;
  if (body.role === "admin" || body.role === "user") data.role = body.role;
  if (Array.isArray(body.allowedViews)) {
    data.allowedViews = body.allowedViews.filter((v: string): v is ViewKey =>
      ALL_VIEWS.includes(v as ViewKey)
    );
  }
  const user = updateUser(Number(id), data);
  return NextResponse.json({ user });
}

export async function DELETE(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await ctx.params;
  if (auth.user!.id === Number(id)) {
    return NextResponse.json({ error: "لا يمكنك حذف نفسك" }, { status: 400 });
  }
  deleteUser(Number(id));
  return NextResponse.json({ ok: true });
}
