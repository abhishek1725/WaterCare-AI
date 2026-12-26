import { useTheme } from "../contexts/ThemeContext";

export function useChartTheme() {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  return {
    isDark,
    gridStroke: isDark ? "#1e293b" : "#e2e8f0",
    axisTick: { fill: isDark ? "#94a3b8" : "#64748b", fontSize: 11 },
    tooltipStyle: {
      backgroundColor: isDark ? "#0f172a" : "#ffffff",
      borderColor: isDark ? "#334155" : "#e2e8f0",
      borderRadius: "12px",
      color: isDark ? "#f8fafc" : "#0f172a",
      fontSize: "12px",
      boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.25)",
    },
    legendStyle: { fontSize: "12px", color: isDark ? "#cbd5e1" : "#334155" },
  };
}
