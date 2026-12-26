import React from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

interface GoogleSignInButtonProps {
  onClick: () => void;
  loading?: boolean;
  disabled?: boolean;
  showDivider?: boolean;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  onClick,
  loading = false,
  disabled = false,
  showDivider = true,
}) => {
  const { t } = useTranslation("auth");

  return (
    <>
      {showDivider && (
        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-slate-200 dark:border-slate-700/80" />
          </div>
          <div className="relative flex justify-center text-xs uppercase tracking-wider">
            <span className="bg-white dark:bg-slate-900 px-3 font-semibold text-slate-400 dark:text-slate-500">
              {t("login.orDivider")}
            </span>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onClick}
        disabled={disabled || loading}
        className="w-full inline-flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-xs transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-water-500/40 disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin text-water-600 dark:text-cyan-400" />
        ) : (
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.45 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.05v3.14C3.06 21.15 7.21 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.03 14.02c-.25-.72-.39-1.49-.39-2.29 0-.8.14-1.57.39-2.29V6.3H1.05A11.97 11.97 0 0 0 0 11.73c0 1.94.46 3.77 1.05 5.43l3.98-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.06 2.85 1.05 7.01l3.98 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
            />
          </svg>
        )}
        <span>{loading ? t("login.redirectingGoogle") : t("login.continueWithGoogle")}</span>
      </button>
    </>
  );
};
