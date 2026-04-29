"use client";

import { useEffect, useState } from "react";
import Header from "./Header";
import type { User, ViewKey } from "@/lib/db";

const VIEW_LABELS: Record<ViewKey, string> = {
  table: "جدول البيانات",
  by_source: "حسب المصدر",
  by_category: "حسب الفئة",
  timeline: "التوزيع الزمني",
};

const ALL_VIEWS: ViewKey[] = ["table", "by_source", "by_category", "timeline"];

export default function AdminPanel({ currentUser }: { currentUser: User }) {
  const [users, setUsers] = useState<User[]>([]);
  const [sheetUrl, setSheetUrl] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [error, setError] = useState("");

  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"user" | "admin">("user");
  const [newViews, setNewViews] = useState<Set<ViewKey>>(new Set(ALL_VIEWS));

  async function loadUsers() {
    const res = await fetch("/api/users");
    const data = await res.json();
    if (res.ok) setUsers(data.users);
  }
  async function loadSettings() {
    const res = await fetch("/api/settings");
    const data = await res.json();
    if (res.ok) setSheetUrl(data.sheet_url || "");
  }

  useEffect(() => {
    loadUsers();
    loadSettings();
  }, []);

  async function saveSheetUrl() {
    setError("");
    setSavedMsg("");
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sheet_url: sheetUrl }),
    });
    if (res.ok) setSavedMsg("تم الحفظ");
    else {
      const d = await res.json();
      setError(d.error || "خطأ");
    }
  }

  async function addUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: newUsername,
        password: newPassword,
        role: newRole,
        allowedViews: Array.from(newViews),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "خطأ");
      return;
    }
    setNewUsername("");
    setNewPassword("");
    setNewRole("user");
    setNewViews(new Set(ALL_VIEWS));
    loadUsers();
  }

  async function updateUser(id: number, patch: Partial<{ role: "admin" | "user"; allowedViews: ViewKey[]; password: string }>) {
    const res = await fetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) loadUsers();
  }

  async function deleteUser(id: number) {
    if (!confirm("حذف المستخدم؟")) return;
    const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
    if (res.ok) loadUsers();
    else {
      const d = await res.json();
      setError(d.error || "خطأ");
    }
  }

  function toggleView(set: Set<ViewKey>, v: ViewKey, setter: (s: Set<ViewKey>) => void) {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    setter(next);
  }

  return (
    <>
      <Header user={currentUser} />
      <div className="container">
        <div className="card">
          <h2>إعدادات مصدر البيانات</h2>
          <div className="field">
            <label className="label">رابط Google Sheet (يجب أن يكون عاماً)</label>
            <input
              className="input"
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
            />
            <p className="muted">
              يقبل الرابط العادي للشيت أو رابط التصدير CSV. تأكد أن الشيت متاح للعرض العام.
            </p>
          </div>
          {savedMsg && <div className="success">{savedMsg}</div>}
          {error && <div className="error">{error}</div>}
          <button className="btn" onClick={saveSheetUrl}>
            حفظ
          </button>
        </div>

        <div className="card">
          <h2>إضافة مستخدم</h2>
          <form onSubmit={addUser}>
            <div className="grid-2">
              <div className="field">
                <label className="label">اسم المستخدم</label>
                <input
                  className="input"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label">كلمة المرور</label>
                <input
                  className="input"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label">الصلاحية</label>
                <select
                  className="select"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as "user" | "admin")}
                >
                  <option value="user">مستخدم</option>
                  <option value="admin">مسؤول</option>
                </select>
              </div>
              <div className="field">
                <label className="label">اللوحات المسموح بها</label>
                <div className="checkbox-row">
                  {ALL_VIEWS.map((v) => (
                    <label key={v}>
                      <input
                        type="checkbox"
                        checked={newViews.has(v)}
                        onChange={() => toggleView(newViews, v, setNewViews)}
                      />
                      {VIEW_LABELS[v]}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <button className="btn" type="submit">
              إضافة
            </button>
          </form>
        </div>

        <div className="card">
          <h2>المستخدمون</h2>
          <table className="table">
            <thead>
              <tr>
                <th>المعرف</th>
                <th>اسم المستخدم</th>
                <th>الصلاحية</th>
                <th>اللوحات</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <UserRow
                  key={u.id}
                  user={u}
                  isSelf={u.id === currentUser.id}
                  onUpdate={(patch) => updateUser(u.id, patch)}
                  onDelete={() => deleteUser(u.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function UserRow({
  user,
  isSelf,
  onUpdate,
  onDelete,
}: {
  user: User;
  isSelf: boolean;
  onUpdate: (p: { role?: "admin" | "user"; allowedViews?: ViewKey[]; password?: string }) => void;
  onDelete: () => void;
}) {
  const [views, setViews] = useState<Set<ViewKey>>(new Set(user.allowed_views));
  const [pwd, setPwd] = useState("");

  function toggle(v: ViewKey) {
    const next = new Set(views);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    setViews(next);
    onUpdate({ allowedViews: Array.from(next) });
  }

  return (
    <tr>
      <td>{user.id}</td>
      <td>{user.username}</td>
      <td>
        <select
          className="select"
          value={user.role}
          disabled={isSelf}
          onChange={(e) => onUpdate({ role: e.target.value as "admin" | "user" })}
        >
          <option value="user">مستخدم</option>
          <option value="admin">مسؤول</option>
        </select>
      </td>
      <td>
        <div className="checkbox-row">
          {ALL_VIEWS.map((v) => (
            <label key={v}>
              <input type="checkbox" checked={views.has(v)} onChange={() => toggle(v)} />
              {VIEW_LABELS[v]}
            </label>
          ))}
        </div>
      </td>
      <td>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input
            className="input"
            type="password"
            placeholder="كلمة مرور جديدة"
            value={pwd}
            onChange={(e) => setPwd(e.target.value)}
            style={{ width: 140 }}
          />
          <button
            className="btn secondary"
            disabled={pwd.length < 4}
            onClick={() => {
              onUpdate({ password: pwd });
              setPwd("");
            }}
          >
            تغيير
          </button>
          <button className="btn danger" disabled={isSelf} onClick={onDelete}>
            حذف
          </button>
        </div>
      </td>
    </tr>
  );
}
