import type { TFunction } from "i18next";

export function formatLocaleDate(value: string | number | Date | null | undefined, lang: string): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(lang === "ml" ? "ml-IN" : "en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatLocaleDateTime(value: string | number | Date | null | undefined, lang: string): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(lang === "ml" ? "ml-IN" : "en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function translateScreeningStatus(status: string, t: TFunction): string {
  if (status === "Within acceptable limits") return t("common:screeningStatus.acceptable");
  if (status === "Requires attention") return t("common:screeningStatus.attention");
  if (status === "Outside reference limits") return t("common:screeningStatus.outside");
  return status;
}

export function translateWaterSource(source: string, t: TFunction): string {
  const key = `common:waterSources.${source}`;
  const translated = t(key);
  return translated === key ? source : translated;
}

export function translateParameterName(param: string, t: TFunction): string {
  const key = `common:parameters.${param}`;
  const translated = t(key);
  return translated === key ? param : translated;
}

export function translateRole(role: string, t: TFunction): string {
  const key = `common:roles.${role.toLowerCase()}`;
  const translated = t(key);
  return translated === key ? role : translated;
}

export function translateTreatmentMethod(method: string, t: TFunction): string {
  const key = `treatment:methods.${method}`;
  const translated = t(key);
  return translated === key ? method : translated;
}

export function translateTreatmentStatus(status: string, t: TFunction): string {
  const key = `treatment:statuses.${status}`;
  const translated = t(key);
  return translated === key ? status.replace(/_/g, " ") : translated;
}

export function translateVerificationStatus(status: string | undefined, t: TFunction): string {
  const s = status || "UNVERIFIED";
  const key = `treatment:verificationStatuses.${s}`;
  const translated = t(key);
  return translated === key ? s.replace(/_/g, " ") : translated;
}

export function translateOutcome(outcome: string, t: TFunction): string {
  const key = `treatment:comparison.outcomes.${outcome}`;
  const translated = t(key);
  return translated === key ? outcome : translated;
}

export function translateDirection(direction: string, t: TFunction): string {
  const key = `treatment:comparison.directions.${direction}`;
  const translated = t(key);
  return translated === key ? direction : translated;
}

/**
 * Translates known system-generated BIS explanations, verification summaries,
 * recommendation notes, anomaly descriptions, and notification bodies into Malayalam
 * when `lang === "ml"`, while preserving numbers, units, and raw identifiers intact.
 */
export function translateSystemText(text: string | null | undefined, lang: string): string {
  if (!text) return "";
  if (lang !== "ml") return text;

  const trimmed = text.trim();

  // Exact common phrases
  const exactMap: Record<string, string> = {
    "Assessment is based on pH, turbidity and TDS only. Microbiological and other chemical contaminants have not been tested. This report does not establish complete drinking-water safety.":
      "ഈ വിലയിരുത്തൽ pH, കലക്കം (Turbidity), TDS എന്നിവയെ മാത്രം അടിസ്ഥാനക്കിയുള്ളതാണ്. സൂക്ഷ്മജീവികളോ മറ്റ് രാസമാലിന്യങ്ങളോ പരിശോധിച്ചിട്ടില്ല. ഈ റിപ്പോർട്ട് കുടിവെള്ളത്തിന്റെ പൂർണ്ണമായ സുരക്ഷ ഉറപ്പാക്കുന്നില്ല.",
    "Assessment is based on pH, turbidity and TDS only. Microbiological and other chemical contaminants have not been tested. This screening does not establish complete drinking-water safety.":
      "ഈ വിലയിരുത്തൽ pH, കലക്കം (Turbidity), TDS എന്നിവയെ മാത്രം അടിസ്ഥാനക്കിയുള്ളതാണ്. സൂക്ഷ്മജീവികളോ മറ്റ് രാസമാലിന്യങ്ങളോ പരിശോധിച്ചിട്ടില്ല. ഈ പരിശോധന കുടിവെള്ളത്തിന്റെ പൂർണ്ണമായ സുരക്ഷ ഉറപ്പാക്കുന്നില്ല.",
    "No relaxation": "ഇളവില്ല",
    "ML model integration pending": "ML മോഡൽ സംയോജനം കാത്തിരിക്കുന്നു",
    "Random Forest development model active (not independently validated)":
      "Random Forest വികസന മോഡൽ സജീവമാണ് (സ്വതന്ത്രമായി സാക്ഷ്യപ്പെടുത്തിയിട്ടില്ല)",
    "No treatment record available.": "ശുദ്ധീകരണ രേഖകൾ ലഭ്യമല്ല.",
    "Post-treatment water-quality verification is pending.": "ശുദ്ധീകരണ ശേഷമുള്ള ജലപരിശോധനാ സ്ഥിരീകരണം ബാക്കിയാണ്.",
    "Not specified in recommendation.": "നിർദ്ദേശത്തിൽ വ്യക്തമാക്കിയിട്ടില്ല.",
    "Not specified": "വ്യക്തമാക്കിയിട്ടില്ല",
    "Pass": "അനുയോജ്യം",
    "Match": "പൊരുത്തപ്പെടുന്നു",
    "Mismatch": "പൊരുത്തക്കേട്",
    "Warning": "മുന്നറിയിപ്പ്",
    "Complete": "പൂർണ്ണം",
    "Incomplete": "അപൂർണ്ണം",
    "Not validated": "സാധൂകരിച്ചിട്ടില്ല",
    "Critical Error": "ഗുരുതര പിശക്",
    "No water-quality warning triggered.": "ജലഗുണനിലവാര മുന്നറിയിപ്പുകളൊന്നുമില്ല.",
    "No action needed beyond routine monitoring": "പതിവ് നിരീക്ഷണത്തിനപ്പുറം പ്രത്യേക നടപടി ആവശ്യമില്ല",
    "Safe": "സുരക്ഷിത പരിധിക്കുള്ളിൽ",
    "Unsafe": "അനുവദനീയ പരിധിക്ക് പുറത്താണ്",
    "Pending": "ബാക്കിയാണ്",
    "Within acceptable limits": "സുരക്ഷിത പരിധിക്കുള്ളിൽ",
    "Requires attention": "ശ്രദ്ധ ആവശ്യമാണ്",
    "Outside reference limits": "അനുവദനീയ പരിധിക്ക് പുറത്താണ്",
  };

  if (exactMap[trimmed]) return exactMap[trimmed];

  // Dynamic patterns from BIS rule engine
  if (/pH .* is within BIS IS 10500:2012 acceptable range/i.test(trimmed)) {
    return "അളന്ന pH നില BIS IS 10500:2012 സ്വീകാര്യ പരിധിയായ 6.5–8.5 ഉള്ളിലാണ്.";
  }
  if (/pH .* is outside BIS acceptable limits/i.test(trimmed)) {
    return "pH നില BIS സ്വീകാര്യ പരിധിയായ 6.5–8.5-ന് പുറത്താണ് (ഇളവില്ല). അമ്ലത്വം/ക്ഷാരത്വം പരിശോധിക്കാൻ വിദഗ്ധ ലാബ് പരിശോധന നിർദ്ദേശിക്കുന്നു.";
  }
  if (/Turbidity .* is within BIS acceptable limit/i.test(trimmed)) {
    return "കലക്കം (Turbidity) BIS സ്വീകാര്യ പരിധിയായ 1 NTU ഉള്ളിലാണ്.";
  }
  if (/Turbidity .* exceeds the acceptable limit \(1 NTU\) but remains within the permissible limit \(5 NTU\)/i.test(trimmed)) {
    return "ജലത്തിലെ കലക്കം സ്വീകാര്യ പരിധിയായ 1 NTU-ൽ കൂടുതലാണെങ്കിലും അനുവദനീയ പരിധിയായ 5 NTU ഉള്ളിലാണ്. ഫിൽട്രേഷൻ ശ്രദ്ധ ആവശ്യമാണ്.";
  }
  if (/Turbidity .* exceeds the BIS permissible limit of 5 NTU/i.test(trimmed)) {
    return "ജലത്തിലെ കലക്കം BIS അനുവദനീയ പരിധിയായ 5 NTU കടന്നിരിക്കുന്നു. സെഡിമെന്റ് ഫിൽട്രേഷനും തുടർപരിശോധനയും അടിയന്തരമായി ശുപാർശ ചെയ്യുന്നു.";
  }
  if (/TDS .* is within BIS acceptable limit/i.test(trimmed)) {
    return "TDS നില BIS സ്വീകാര്യ പരിധിയായ 500 mg/L ഉള്ളിലാണ്.";
  }
  if (/TDS .* exceeds the acceptable limit \(500 mg\/L\) but is within the permissible limit \(2,000 mg\/L\)/i.test(trimmed)) {
    return "TDS അളവ് 500 mg/L സ്വീകാര്യ പരിധിയിലധികമാണെങ്കിലും 2,000 mg/L അനുവദനീയ പരിധിക്കുള്ളിലാണ്; ഇത് രുചിയെയും സ്കെയിലിംഗിനെയും ബാധിക്കാം, പക്ഷേ നേരിട്ടുള്ള ആരോഗ്യ അപകടം തെളിയിക്കുന്നില്ല.";
  }
  if (/TDS .* exceeds the BIS permissible limit of 2,000 mg\/L/i.test(trimmed)) {
    return "TDS അളവ് BIS അനുവദനീയ പരിധിയായ 2,000 mg/L കടന്നിരിക്കുന്നു. അംഗീകൃത ലബോറട്ടറി പരിശോധനയും അനുയോജ്യമായ RO/ലവണ നിയന്ത്രണ മാർഗ്ഗങ്ങളും ശുപാർശ ചെയ്യുന്നു.";
  }

  // Treatment verification mismatch message
  if (trimmed.includes("do not match the treatment recommendation")) {
    return "നിങ്ങൾ നൽകിയ ശുദ്ധീകരണ രീതിയും വസ്തുവും ഈ ജലപരിശോധനയ്ക്കായി സിസ്റ്റം നൽകിയ നിർദ്ദേശങ്ങളുമായി പൊരുത്തപ്പെടുന്നില്ല.";
  }

  // Known anomaly / smart alert explanations
  if (/significantly higher than the previous readings for this water source/i.test(trimmed)) {
    return "ഈ ജലസ്രോതസ്സിലെ മുൻ പരിശോധനകളേക്കാൾ കലക്കം (Turbidity) ഗണ്യമായി വർദ്ധിച്ചിട്ടുണ്ട്.";
  }
  if (/TDS reading .* jumped sharply compared to prior readings/i.test(trimmed)) {
    return "മുൻ റീഡിംഗുകളുമായി താരതമ്യപ്പെടുത്തുമ്പോൾ TDS പെട്ടെന്ന് വർദ്ധിച്ചിട്ടുണ്ട്.";
  }
  if (/Sudden pH shift detected/i.test(trimmed)) {
    return "മുൻ പരിശോധനയുമായി താരതമ്യം ചെയ്യുമ്പോൾ pH നിലയിൽ അപ്രതീക്ഷിത വ്യതിയാനം കണ്ടെത്തി.";
  }
  if (/Implausible or extreme sensor jump detected/i.test(trimmed)) {
    return "അസാധാരണമായ പെട്ടെന്നുള്ള മാറ്റം കണ്ടെത്തി — സെൻസർ കാലിബ്രേഷൻ അല്ലെങ്കിൽ കണക്ഷൻ തകരാറാകാൻ സാധ്യതയുണ്ട്.";
  }
  if (/Repeated abnormal readings observed/i.test(trimmed)) {
    return "ഈ ജലസ്രോതസ്സിൽ തുടർച്ചയായി പരിധിക്ക് പുറത്തുള്ള റീഡിംഗുകൾ രേഖപ്പെടുത്തിയിട്ടുണ്ട്.";
  }
  if (/Post-treatment verification test is overdue/i.test(trimmed)) {
    return "ജലശുദ്ധീകരണം പൂർത്തിയായിട്ടും തുടർ ജലപരിശോധന ഇതുവരെ നടത്തിയിട്ടില്ല.";
  }

  return text;
}
