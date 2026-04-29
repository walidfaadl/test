"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  LineChart,
  Line,
} from "recharts";
import Header from "./Header";
import type { User, ViewKey } from "@/lib/db";

interface RssRow {
  [key: string]: string;
}

const COLORS = ["#2563eb", "#16a34a", "#dc2626", "#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#65a30d"];

function findColumn(rows: RssRow[], candidates: string[]): string | null {
  if (rows.length === 0) return null;
  const keys = Object.keys(rows[0]).map((k) => k.trim());
  for (const c of candidates) {
    const found = keys.find((k) => k.toLowerCase() === c.toLowerCase());
    if (found) return found;
  }
  for (const c of candidates) {
    const found = keys.find((k) => k.toLowerCase().includes(c.toLowerCase()));
    if (found) return found;
  }
  return null;
}

function countBy(rows: RssRow[], col: string): { name: string; value: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) {
    const v = (r[col] || "—").trim() || "—";
    map.set(v, (map.get(v) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

function groupByDay(rows: RssRow[], col: string): { date: string; count: number }[] {
  const map = new Map<string, number>();
  for (const r of rows) {
    const raw = (r[col] || "").trim();
    if (!raw) continue;
    const d = new Date(raw);
    if (isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    map.set(key, (map.get(key) || 0) + 1);
  }
  return Array.from(map.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export default function Dashboard({ user }: { user: User }) {
  const [rows, setRows] = useState<RssRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<string>("");

  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/sheet");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "خطأ");
        setRows([]);
      } else {
        setRows(data.rows);
        setFetchedAt(data.fetchedAt);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  const allowed = new Set<ViewKey>(user.allowed_views);

  const sourceCol = useMemo(() => findColumn(rows, ["source", "المصدر", "feed", "channel"]), [rows]);
  const categoryCol = useMemo(
    () => findColumn(rows, ["category", "الفئة", "tag", "topic"]),
    [rows]
  );
  const dateCol = useMemo(
    () => findColumn(rows, ["date", "pubDate", "published", "التاريخ"]),
    [rows]
  );
  const titleCol = useMemo(() => findColumn(rows, ["title", "العنوان"]), [rows]);
  const linkCol = useMemo(() => findColumn(rows, ["link", "url", "الرابط"]), [rows]);

  const bySource = useMemo(() => (sourceCol ? countBy(rows, sourceCol) : []), [rows, sourceCol]);
  const byCategory = useMemo(
    () => (categoryCol ? countBy(rows, categoryCol) : []),
    [rows, categoryCol]
  );
  const timeline = useMemo(() => (dateCol ? groupByDay(rows, dateCol) : []), [rows, dateCol]);

  return (
    <>
      <Header user={user} />
      <div className="container">
        <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong>عدد السجلات:</strong> {rows.length}
            {fetchedAt && (
              <span className="muted" style={{ marginInlineStart: 12 }}>
                آخر تحديث: {new Date(fetchedAt).toLocaleString("ar")}
              </span>
            )}
          </div>
          <button className="btn" onClick={refresh} disabled={loading}>
            {loading ? "جارٍ التحديث..." : "تحديث البيانات"}
          </button>
        </div>

        {error && <div className="card error">{error}</div>}

        {!error && rows.length === 0 && !loading && (
          <div className="card muted">لا توجد بيانات. اضغط على زر التحديث.</div>
        )}

        {rows.length > 0 && (
          <div className="grid-2">
            {allowed.has("by_source") && bySource.length > 0 && (
              <div className="card">
                <h2>عدد المقالات حسب المصدر</h2>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={bySource.slice(0, 10)}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="value" fill="#2563eb" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {allowed.has("by_category") && byCategory.length > 0 && (
              <div className="card">
                <h2>التوزيع حسب الفئة</h2>
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={byCategory.slice(0, 8)}
                      dataKey="value"
                      nameKey="name"
                      outerRadius={100}
                      label
                    >
                      {byCategory.slice(0, 8).map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            {allowed.has("timeline") && timeline.length > 0 && (
              <div className="card" style={{ gridColumn: "1 / -1" }}>
                <h2>التوزيع الزمني</h2>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={timeline}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip />
                    <Line type="monotone" dataKey="count" stroke="#16a34a" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {allowed.has("table") && (
              <div className="card" style={{ gridColumn: "1 / -1" }}>
                <h2>البيانات</h2>
                <div style={{ overflowX: "auto" }}>
                  <table className="table">
                    <thead>
                      <tr>
                        {Object.keys(rows[0]).map((k) => (
                          <th key={k}>{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, 100).map((r, i) => (
                        <tr key={i}>
                          {Object.keys(rows[0]).map((k) => (
                            <td key={k}>
                              {linkCol && k === titleCol && r[linkCol] ? (
                                <a href={r[linkCol]} target="_blank" rel="noreferrer">
                                  {r[k]}
                                </a>
                              ) : (
                                r[k]
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rows.length > 100 && (
                    <p className="muted">عرض أول ١٠٠ من أصل {rows.length}.</p>
                  )}
                </div>
              </div>
            )}

            {allowed.size === 0 && (
              <div className="card muted">
                لا توجد لوحات مفعّلة لحسابك. تواصل مع المسؤول.
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
