import { cookies } from "next/headers";
import crypto from "crypto";
import { createSession, deleteSession, getSessionUser, User } from "./db";

const COOKIE_NAME = "session";
const TTL_MS = 1000 * 60 * 60 * 24 * 7;

export async function loginUser(user: User): Promise<void> {
  const token = crypto.randomBytes(32).toString("hex");
  createSession(user.id, token, TTL_MS);
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: TTL_MS / 1000,
  });
}

export async function logoutCurrent(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) deleteSession(token);
  store.delete(COOKIE_NAME);
}

export async function getCurrentUser(): Promise<User | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return getSessionUser(token);
}
