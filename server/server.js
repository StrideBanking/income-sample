import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.join(__dirname, "user_data.json");
const TEMPLATE_PATH = path.join(__dirname, "user_data.json.template");

const PORT = Number(process.env.SERVER_PORT || 5006);
const BASE_URL = (process.env.STRIDEBANKING_BASE_URL || "http://localhost:5080").replace(/\/+$/, "");
const CLIENT_ID = process.env.STRIDEBANKING_CLIENT_ID || "ob_sbx_demo";
const CLIENT_SECRET = process.env.STRIDEBANKING_CLIENT_SECRET || "sbx_secret_01";
let webhookUrl = process.env.WEBHOOK_URL || `http://localhost:${PORT}/api/webhook`;
let cachedToken = null;

function loadData() {
  if (!fs.existsSync(DATA_PATH)) {
    const tmpl = fs.readFileSync(TEMPLATE_PATH, "utf8");
    fs.writeFileSync(DATA_PATH, tmpl);
  }
  return JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
}

function saveData(data) {
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
}

async function obRequest(apiPath, { method = "GET", body, token } = {}) {
  const res = await fetch(`${BASE_URL}${apiPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-fapi-interaction-id": randomUUID(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(json?.detail || json?.title || json?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

async function ensureToken() {
  if (cachedToken) return cachedToken;
  const res = await obRequest("/v1/oauth/token", {
    method: "POST",
    body: { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, grantType: "client_credentials" },
  });
  cachedToken = res.accessToken;
  return cachedToken;
}

function computeFinancing(data) {
  const bankMonthly = Number(data.bankIncome?.estimatedMonthlyIncomeEgp ?? data.bankIncome?.monthlyIncome ?? 0);
  const docMonthly = (data.documentIncomes || []).reduce(
    (sum, d) => sum + Number(d.declaredMonthlySalaryEgp || d.verifiedMonthlySalaryEgp || 0),
    0
  );
  const totalMonthlyIncome = bankMonthly + docMonthly;

  const cards = data.liabilities?.creditCards || [];
  const loans = data.liabilities?.loans || [];
  const totalLiabilitiesBalance =
    cards.reduce((s, c) => s + Number(c.lastStatementBalance || c.balance || 0), 0) +
    loans.reduce((s, l) => s + Number(l.outstandingBalance || l.originationPrincipalAmount || 0), 0);

  const estimatedMonthlyDebt = totalLiabilitiesBalance * 0.05;
  const dtiRatio = totalMonthlyIncome > 0 ? Math.round((estimatedMonthlyDebt / totalMonthlyIncome) * 100) : 0;

  return {
    totalMonthlyIncome,
    totalLiabilitiesBalance,
    dtiRatio,
    eligibleForFinancing: totalMonthlyIncome >= 10000 && dtiRatio <= 45,
  };
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
  });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

http
  .createServer(async (req, res) => {
    if (req.method === "OPTIONS") return sendJson(res, 204, {});
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const route = url.pathname;
    const data = loadData();

    try {
      if (req.method === "GET" && route === "/api/state") {
        return sendJson(res, 200, {
          ...data,
          financing: computeFinancing(data),
          webhookUrl,
          baseUrl: BASE_URL,
        });
      }

      if (req.method === "POST" && route === "/api/tokens/create") {
        const { product = "income" } = await readJson(req);
        const token = await ensureToken();
        const link = await obRequest("/v1/link/tokens", {
          method: "POST",
          token,
          body: {
            clientName: "StrideBanking Income Sample",
            products: [product],
            language: "en",
            countryCode: "EG",
            webhookUrl,
          },
        });
        return sendJson(res, 200, { link_token: link.linkToken, base_url: BASE_URL });
      }

      if (req.method === "POST" && route === "/api/liabilities/connect") {
        const body = await readJson(req);
        const token = await ensureToken();
        let consentId = body.consentId;
        if (!consentId) {
          const qs = await obRequest("/v1/sandbox/quickstart/run", {
            method: "POST",
            token,
            body: { username: "user_good", password: "pass_good", bankCode: "NBE", profileKey: "starter_salaried_egp" },
          });
          consentId = qs.consentId;
        }
        const liabilities = await obRequest(`/v1/liabilities?consentId=${consentId}`, { token });
        data.liabilitiesConsentId = consentId;
        data.liabilities = liabilities;
        saveData(data);
        return sendJson(res, 200, { liabilities, financing: computeFinancing(data) });
      }

      if (req.method === "POST" && route === "/api/income/bank") {
        const body = await readJson(req);
        const token = await ensureToken();
        let consentId = body.consentId;
        if (!consentId) {
          const qs = await obRequest("/v1/sandbox/quickstart/run", {
            method: "POST",
            token,
            body: { username: "user_bank_income", password: "pass_good", bankCode: "NBE", profileKey: "starter_salaried_egp" },
          });
          consentId = qs.consentId;
        }
        const bankIncome = await obRequest(`/v1/income/bank?consentId=${consentId}`, { token });
        data.incomeConsentId = consentId;
        data.bankIncome = bankIncome;
        saveData(data);
        return sendJson(res, 200, { bankIncome, financing: computeFinancing(data) });
      }

      if (req.method === "POST" && route === "/api/income/document") {
        const body = await readJson(req);
        const token = await ensureToken();
        const doc = await obRequest("/v1/income/documents", {
          method: "POST",
          token,
          body: {
            consentId: data.incomeConsentId || data.liabilitiesConsentId || randomUUID(),
            documentType: body.documentType || "PAYSLIP",
            declaredMonthlySalaryEgp: Number(body.declaredMonthlySalaryEgp || 22000),
          },
        });
        data.documentIncomes.unshift({
          ...doc,
          documentType: body.documentType || "PAYSLIP",
          declaredMonthlySalaryEgp: Number(body.declaredMonthlySalaryEgp || 22000),
          submittedAt: new Date().toISOString(),
        });
        saveData(data);
        return sendJson(res, 200, { document: doc, financing: computeFinancing(data) });
      }

      if (req.method === "POST" && route === "/api/debug/webhook-url") {
        const body = await readJson(req);
        if (body.webhookUrl) webhookUrl = body.webhookUrl;
        return sendJson(res, 200, { webhookUrl });
      }

      if (req.method === "POST" && route === "/api/webhook") {
        const body = await readJson(req);
        data.webhookEvents.unshift({ id: randomUUID(), receivedAt: new Date().toISOString(), payload: body });
        saveData(data);
        return sendJson(res, 200, { received: true });
      }

      if (req.method === "POST" && route === "/api/reset") {
        fs.writeFileSync(DATA_PATH, fs.readFileSync(TEMPLATE_PATH, "utf8"));
        return sendJson(res, 200, { reset: true });
      }

      sendJson(res, 404, { error: `Unknown route: ${route}` });
    } catch (err) {
      sendJson(res, err.status || 500, { error: err.message || "Server error" });
    }
  })
  .listen(PORT, () => {
    console.log(`StrideBanking Income Sample server listening on http://localhost:${PORT}`);
    console.log(`Target StrideBanking API: ${BASE_URL}`);
  });
