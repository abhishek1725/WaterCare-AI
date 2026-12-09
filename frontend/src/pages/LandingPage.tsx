import React from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  Cpu,
  Droplets,
  FileCheck2,
  FlaskConical,
  Mail,
  QrCode,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { useAuth, getDefaultDashboardPath } from "../contexts/AuthContext";
import { LimitationBanner } from "../components/LimitationBanner";

export const LandingPage: React.FC = () => {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Navbar */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/">
            <BrandLogo />
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-water-600 transition-colors">
              How It Works
            </a>
            <a href="#parameters" className="hover:text-water-600 transition-colors">
              Parameters
            </a>
            <a href="#iot-ai" className="hover:text-water-600 transition-colors">
              IoT & AI Architecture
            </a>
            <a href="#features" className="hover:text-water-600 transition-colors">
              Features
            </a>
            <a href="#contact" className="hover:text-water-600 transition-colors">
              Contact
            </a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to={getDefaultDashboardPath(user.role)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95 transition-opacity"
              >
                Open Dashboard
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95 transition-opacity"
                >
                  Get Started
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="water-hero-bg border-b border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-water-100/80 border border-water-200 text-water-800 text-xs font-semibold">
              <Droplets className="w-4 h-4 text-water-600" />
              BIS IS 10500:2012 Screening • IoT-Ready • Modular ML Architecture
            </div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
              Smart Residential Water Quality{" "}
              <span className="text-transparent bg-clip-text water-gradient">
                Monitoring & Screening
              </span>
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
              WaterCare AI helps house owners, tenants, and administrators record manual or
              sensor-based pH, turbidity, and TDS measurements, evaluate them against BIS IS
              10500:2012 reference values, track property history, and generate QR-verifiable PDF
              screening reports.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to={user ? getDefaultDashboardPath(user.role) : "/register"}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white water-gradient shadow-sm hover:opacity-95 transition-opacity"
              >
                {user ? "Go to Workspace" : "Register Property Account"}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors"
              >
                Sign In to Portal
              </Link>
            </div>
            <div className="pt-2">
              <LimitationBanner />
            </div>
          </div>

          {/* Custom Water Telemetry Visual Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-white border border-slate-200/90 shadow-lg p-6 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-water-600">
                    Sample Screening Snapshot
                  </div>
                  <div className="text-lg font-bold text-slate-900 mt-0.5">
                    Residential Well Screening
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                  Requires attention
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl bg-water-50/70 border border-water-100 p-3.5">
                  <div className="text-xs text-slate-500 font-medium">pH Level</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">7.2</div>
                  <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                    BIS: 6.5–8.5
                  </div>
                </div>
                <div className="rounded-2xl bg-amber-50/70 border border-amber-100 p-3.5">
                  <div className="text-xs text-slate-500 font-medium">Turbidity</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">2.0</div>
                  <div className="text-[11px] text-amber-700 font-semibold mt-1">
                    NTU (Acc: ≤ 1)
                  </div>
                </div>
                <div className="rounded-2xl bg-tealcare-50/70 border border-tealcare-100 p-3.5">
                  <div className="text-xs text-slate-500 font-medium">TDS</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">350</div>
                  <div className="text-[11px] text-emerald-700 font-semibold mt-1">
                    ppm (Acc: ≤ 500)
                  </div>
                </div>
              </div>

              {/* Clean SVG Waveform */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                  <span>Multi-parameter screening flow</span>
                  <span className="font-semibold text-water-700">Rule Engine Active</span>
                </div>
                <svg viewBox="0 0 360 72" className="w-full h-16" fill="none">
                  <path
                    d="M0 44 C 45 18, 90 60, 135 36 C 180 12, 225 56, 270 30 C 315 10, 340 36, 360 28"
                    stroke="#0284C7"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M0 54 C 50 40, 95 66, 150 48 C 205 30, 245 62, 300 42 C 330 32, 348 44, 360 40"
                    stroke="#14B8A6"
                    strokeWidth="2.2"
                    strokeDasharray="4 4"
                  />
                </svg>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1 border-t border-slate-100">
                <span>ML Status: Integration pending</span>
                <span className="font-medium text-slate-700">QR Report Ready</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Project Introduction & How It Works */}
      <section id="how-it-works" className="py-16 lg:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <h2 className="text-3xl font-bold tracking-tight text-slate-900">
            How WaterCare AI Works
          </h2>
          <p className="text-slate-600 mt-3 leading-relaxed">
            Designed as an end-to-end residential water monitoring and screening workflow, the
            platform supports manual testing immediately and is architected for seamless ESP32 IoT
            and Random Forest ML integration.
          </p>
        </div>

        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              step: "01",
              icon: Building2,
              title: "Register Properties",
              desc: "Owners register houses with unique Property IDs, water sources (well, borewell, municipal, tank), and assign tenant access.",
            },
            {
              step: "02",
              icon: FlaskConical,
              title: "Capture Readings",
              desc: "Submit manual test inputs (pH, turbidity, TDS, sample & treatment quantities) or ingest telemetry from ESP32 nodes.",
            },
            {
              step: "03",
              icon: ShieldCheck,
              title: "BIS Rule Screening",
              desc: "Each parameter is independently screened against BIS IS 10500:2012 limits alongside quantity-aware guidance.",
            },
            {
              step: "04",
              icon: QrCode,
              title: "PDF & QR Verification",
              desc: "Generate structured screening PDFs with embedded QR codes linking to a rate-limited public verification page.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200 bg-white p-6 hover:border-water-300 transition-colors"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-water-50 text-water-600 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-bold text-slate-400">{item.step}</span>
                </div>
                <h3 className="font-bold text-slate-900 text-lg">{item.title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Water Quality Parameters */}
      <section id="parameters" className="py-16 bg-slate-50 border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Screened Water-Quality Parameters
            </h2>
            <p className="text-slate-600 mt-3">
              Evaluated individually using BIS IS 10500:2012 acceptable and permissible limits.
            </p>
          </div>
          <div className="mt-10 grid md:grid-cols-3 gap-6">
            <div className="rounded-2xl bg-white border border-slate-200 p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-water-600">
                Acidity / Alkalinity
              </div>
              <h3 className="text-xl font-bold mt-1">pH Level</h3>
              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span>Acceptable Limit</span>
                  <span className="font-semibold text-slate-900">6.5 – 8.5</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>Permissible Limit</span>
                  <span className="font-semibold text-rose-700">No relaxation</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-4 leading-relaxed">
                Tracks corrosive acidity or alkaline scaling tendencies that also affect chlorine
                disinfection efficiency.
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-water-600">
                Optical Clarity
              </div>
              <h3 className="text-xl font-bold mt-1">Turbidity (NTU)</h3>
              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span>Acceptable Limit</span>
                  <span className="font-semibold text-slate-900">1 NTU</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>Permissible Limit</span>
                  <span className="font-semibold text-amber-700">5 NTU</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-4 leading-relaxed">
                Indicates suspended clay, silt, or organic particulates that reduce clarity and
                shield microbes during disinfection.
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-tealcare-600">
                Dissolved Minerals
              </div>
              <h3 className="text-xl font-bold mt-1">Total Dissolved Solids (TDS)</h3>
              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span>Acceptable Limit</span>
                  <span className="font-semibold text-slate-900">500 mg/L</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>Permissible Limit</span>
                  <span className="font-semibold text-amber-700">2,000 mg/L</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-4 leading-relaxed">
                Measures dissolved salts in ppm/mg/L. Elevated TDS above 500 ppm affects taste and
                scaling without automatically proving a direct health hazard.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* IoT & AI Explanation + Reporting */}
      <section id="iot-ai" className="py-16 lg:py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-3 gap-8">
          <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-3">
            <div className="w-11 h-11 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center">
              <Cpu className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold">ESP32 IoT Telemetry Ready</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Prepared for ESP32 nodes wired to pH, turbidity, and TDS probes over Wi-Fi REST APIs
              with device API-key authentication, timestamp validation, duplicate filtering, and a
              built-in pre-hardware simulator clearly marked <strong>SIMULATED</strong>.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-3">
            <div className="w-11 h-11 rounded-xl bg-tealcare-50 text-tealcare-700 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold">Transparent AI-Assisted Architecture</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              A dedicated modular ML adapter validates strictly 3 features (<code>pH</code>,{" "}
              <code>Turbidity_NTU</code>, <code>TDS_ppm</code>) and keeps water quantities separate.
              Until the Colab Random Forest model is attached, the system reports{" "}
              <em>ML model integration pending</em> and relies transparently on BIS rules.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 space-y-3">
            <div className="w-11 h-11 rounded-xl bg-water-50 text-water-700 flex items-center justify-center">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold">House Water-Quality Reporting</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every completed test produces an immutable historical entry and can generate an{" "}
              <strong>AI-Assisted Water Quality Screening Report</strong> PDF with BIS tables,
              quantity-aware recommendations, and a public QR verification token.
            </p>
          </div>
        </div>
      </section>

      {/* Main Features */}
      <section id="features" className="py-16 bg-slate-50 border-t border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold tracking-tight text-slate-900">Platform Capabilities</h2>
          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              "Role-based access for Admin, House Owner, and Tenant",
              "Unique Property IDs & multi-source tracking per house",
              "Immutable manual & IoT water-testing history",
              "Daily, weekly, and monthly Recharts trend analytics",
              "ReportLab PDF screening reports with QR codes",
              "Rate-limited public QR verification without PII leaks",
              "In-app alerts for attention, limits & disconnected sensors",
              "Supabase PostgreSQL + Row Level Security schema",
              "Audit logs and administrative user access controls",
            ].map((feat) => (
              <div
                key={feat}
                className="flex items-start gap-3 rounded-xl bg-white border border-slate-200 p-4"
              >
                <CheckCircle2 className="w-5 h-5 text-tealcare-600 shrink-0 mt-0.5" />
                <span className="text-sm font-medium text-slate-700">{feat}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contact & Footer */}
      <footer id="contact" className="bg-slate-900 text-slate-300 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-3 gap-8">
          <div>
            <BrandLogo lightText />
            <p className="text-sm text-slate-400 mt-4 leading-relaxed">
              Academic & engineering platform for smart residential water-quality screening,
              historical analytics, and IoT readiness.
            </p>
          </div>
          <div>
            <h4 className="font-semibold text-white mb-3">Quick Links</h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/login" className="hover:text-white">
                  Portal Login
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-white">
                  Create Account
                </Link>
              </li>
              <li>
                <Link to="/forgot-password" className="hover:text-white">
                  Password Recovery
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-white mb-3">Project Contact</h4>
            <p className="text-sm text-slate-400 flex items-center gap-2">
              <Mail className="w-4 h-4 text-cyan-400" />
              contact@watercare.org
            </p>
            <p className="text-xs text-slate-500 mt-4">
              Disclaimer: WaterCare AI provides preliminary physical-chemical screening only and
              does not replace accredited laboratory certification.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
