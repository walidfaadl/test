import { NextResponse } from "next/server";
import { verifyPassword } from "@/lib/db";
import { loginUser } from "@/lib/auth";

export async function POST(req: Request) {
  const { username, password } = await req.json();
  if (!username || !password) {
    return NextResponse.json({ error: "بيانات ناقصة" }, { status: 400 });
  }
  const user = verifyPassword(username, password);
  if (!user) {
    return NextResponse.json({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, { status: 401 });
  }
  await loginUser(user);
  return NextResponse.json({ user });
}
