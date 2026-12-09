import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, CheckCheck } from "lucide-react";
import { apiRequest } from "../services/api";
import type { NotificationItem } from "../types";

export const NotificationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const { data: notifications = [], isLoading } = useQuery({
    queryKey: ["notifications", unreadOnly],
    queryFn: () =>
      apiRequest<NotificationItem[]>(`/api/notifications?unread_only=${unreadOnly}`),
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/notifications/${id}/read`, { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiRequest("/api/notifications/read-all", { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications & Alerts</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Alerts for water tests, attention/limit flags, generated PDFs, and sensor telemetry
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setUnreadOnly(!unreadOnly)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border ${
              unreadOnly
                ? "bg-water-50 border-water-300 text-water-700"
                : "bg-white border-slate-300 text-slate-700"
            }`}
          >
            {unreadOnly ? "Showing Unread" : "Show Unread Only"}
          </button>
          <button
            onClick={() => markAllMutation.mutate()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white water-gradient"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark All Read
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-slate-500">Loading notifications...</div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-12 text-center">
          <Bell className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500 mt-3">No notifications to display.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                n.is_read ? "bg-white border-slate-200" : "bg-water-50/40 border-water-200"
              }`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      n.severity === "critical"
                        ? "bg-rose-100 text-rose-700"
                        : n.severity === "warning"
                          ? "bg-amber-100 text-amber-700"
                          : n.severity === "success"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-water-100 text-water-700"
                    }`}
                  >
                    {n.severity}
                  </span>
                  <span className="text-sm font-bold text-slate-900">{n.title}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                <div className="text-[11px] text-slate-400 mt-1">
                  {new Date(n.created_at).toLocaleString()}
                </div>
              </div>
              {!n.is_read && (
                <button
                  onClick={() => markOneMutation.mutate(n.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 self-start sm:self-center"
                >
                  <Check className="w-3.5 h-3.5" />
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
