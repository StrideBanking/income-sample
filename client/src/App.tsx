import React, { useCallback, useEffect, useState } from "react";
import {
  OpenBankingConnectModal,
  useOpenBankingConnect,
  type OpenBankingSuccessEvent,
} from "@stridebanking/react";

const fmtEgp = (val: number) =>
  `${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EGP`;

export default function App() {
  const [state, setState] = useState<any>(null);
  const [baseUrl, setBaseUrl] = useState("http://localhost:5080");
  const [linkToken, setLinkToken] = useState("");
  const [linkMode, setLinkMode] = useState<"liabilities" | "income">("income");
  const [docType, setDocType] = useState("PAYSLIP");
  const [salaryEgp, setSalaryEgp] = useState("22000");
  const [webhookInput, setWebhookInput] = useState("");
  const [showDebug, setShowDebug] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    const res = await fetch("/api/state");
    const data = await res.json();
    setState(data);
    if (data.baseUrl) setBaseUrl(data.baseUrl);
    if (data.webhookUrl) setWebhookInput(data.webhookUrl);
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const onSuccess = useCallback(
    async (evt: OpenBankingSuccessEvent) => {
      setLoading(true);
      try {
        const endpoint =
          linkMode === "liabilities" ? "/api/liabilities/connect" : "/api/income/bank";
        await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ consentId: evt.consentId }),
        });
        await loadState();
      } finally {
        setLoading(false);
      }
    },
    [linkMode, loadState]
  );

  const { isOpen, widgetUrl, open, close } = useOpenBankingConnect({
    consentId: linkToken,
    origin: baseUrl,
    locale: "en",
    onSuccess,
  });

  const launchWidget = async (mode: "liabilities" | "income") => {
    setLinkMode(mode);
    const res = await fetch("/api/tokens/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product: mode }),
    });
    const data = await res.json();
    setLinkToken(data.link_token);
    setTimeout(() => open(), 50);
  };

  const connectSandbox = async (endpoint: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const data = await res.json();
      if (!res.ok) setErrorMsg(data.error || "Connection failed");
      else await loadState();
    } finally {
      setLoading(false);
    }
  };

  const submitDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/income/document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentType: docType,
          declaredMonthlySalaryEgp: Number(salaryEgp),
        }),
      });
      const data = await res.json();
      if (!res.ok) setErrorMsg(data.error || "Document verification failed");
      else await loadState();
    } finally {
      setLoading(false);
    }
  };

  const updateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetch("/api/debug/webhook-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ webhookUrl: webhookInput }),
    });
    await loadState();
  };

  const resetAll = async () => {
    await fetch("/api/reset", { method: "POST" });
    await loadState();
  };

  const fin = state?.financing || {
    totalMonthlyIncome: 0,
    totalLiabilitiesBalance: 0,
    dtiRatio: 0,
    eligibleForFinancing: false,
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="mx-auto max-w-5xl space-y-6 px-4">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              StrideBanking · Income &amp; Financing
            </span>
            <h1 className="mt-1 text-xl font-bold text-slate-900">
              Income Verification &amp; Financing Eligibility
            </h1>
          </div>
          <button
            type="button"
            onClick={resetAll}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Reset Session
          </button>
        </header>

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {errorMsg}
          </div>
        )}

        {/* Financing Summary */}
        <section className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-500">Verified Monthly Income</p>
            <p className="mt-1 text-xl font-bold text-emerald-700">{fmtEgp(fin.totalMonthlyIncome)}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-500">Total Liabilities</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{fmtEgp(fin.totalLiabilitiesBalance)}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-500">Est. DTI Ratio</p>
            <p className="mt-1 text-xl font-bold text-slate-900">{fin.dtiRatio}%</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-500">Financing Status</p>
            <p
              className={`mt-1 text-xl font-bold ${
                fin.eligibleForFinancing ? "text-emerald-700" : "text-amber-600"
              }`}
            >
              {fin.eligibleForFinancing ? "ELIGIBLE" : "NEEDS DATA"}
            </p>
          </div>
        </section>

        {/* Liabilities & Bank Income */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">1. Liabilities (Credit Cards &amp; Loans)</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => launchWidget("liabilities")}
                className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
              >
                Connect via Widget
              </button>
              <button
                type="button"
                onClick={() => connectSandbox("/api/liabilities/connect")}
                disabled={loading}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
              >
                Instant Sandbox Liabilities
              </button>
            </div>
            {state?.liabilities && (
              <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-emerald-300">
                {JSON.stringify(state.liabilities, null, 2)}
              </pre>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">2. Bank Income Streams</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => launchWidget("income")}
                className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"
              >
                Connect via Widget
              </button>
              <button
                type="button"
                onClick={() => connectSandbox("/api/income/bank")}
                disabled={loading}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
              >
                Instant Sandbox Bank Income
              </button>
            </div>
            {state?.bankIncome && (
              <pre className="max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-emerald-300">
                {JSON.stringify(state.bankIncome, null, 2)}
              </pre>
            )}
          </div>
        </section>

        {/* Document Income */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">3. Payslip / HR Letter Verification</h2>
          <form onSubmit={submitDocument} className="flex flex-wrap gap-2">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="PAYSLIP">Payslip</option>
              <option value="HR_LETTER">HR Salary Letter</option>
            </select>
            <input
              type="number"
              min="1"
              value={salaryEgp}
              onChange={(e) => setSalaryEgp(e.target.value)}
              placeholder="Declared Monthly Salary (EGP)"
              className="w-56 rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Verify Document Income
            </button>
          </form>

          {(state?.documentIncomes || []).length > 0 && (
            <div className="space-y-2">
              {state.documentIncomes.map((d: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <span>
                    <strong>{d.documentType}</strong> — {fmtEgp(Number(d.declaredMonthlySalaryEgp || 0))}
                  </span>
                  <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                    {d.status || "VERIFIED"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Collapsible Debug Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <button
            type="button"
            onClick={() => setShowDebug((v) => !v)}
            className="text-xs font-bold text-slate-700"
          >
            {showDebug ? "▼ Hide Debug Panel" : "▶ Show Debug Panel"}
          </button>
          {showDebug && (
            <div className="mt-3 space-y-3">
              <form onSubmit={updateWebhook} className="flex gap-2">
                <input
                  type="url"
                  value={webhookInput}
                  onChange={(e) => setWebhookInput(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Update Webhook URL
                </button>
              </form>
              <pre className="max-h-52 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-300">
                {JSON.stringify(state, null, 2)}
              </pre>
            </div>
          )}
        </section>

        <OpenBankingConnectModal isOpen={isOpen} widgetUrl={widgetUrl} onClose={close} />
      </div>
    </div>
  );
}
