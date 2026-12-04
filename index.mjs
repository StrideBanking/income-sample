import { randomUUID } from "node:crypto";

const baseUrl = (process.env.STRIDEBANKING_BASE_URL ?? "http://localhost:5080").replace(/\/+$/, "");

async function api(path, options = {}, token = undefined) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "x-fapi-interaction-id": randomUUID(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const { accessToken } = await api("/v1/oauth/token", {
  method: "POST",
  body: JSON.stringify({
    clientId: process.env.STRIDEBANKING_CLIENT_ID ?? "ob_sbx_demo",
    clientSecret: process.env.STRIDEBANKING_CLIENT_SECRET ?? "sbx_secret_01",
    grantType: "client_credentials",
  }),
});

const quickstart = await api("/v1/sandbox/quickstart/run", {
  method: "POST",
  body: JSON.stringify({ username: "user_bank_income", password: "pass_good", bankCode: "NBE", profileKey: "starter_salaried_egp" }),
}, accessToken);

const [bankIncome, docVerify] = await Promise.all([
  api(`/v1/income/bank?consentId=${quickstart.consentId}`, {}, accessToken),
  api("/v1/income/documents", {
    method: "POST",
    body: JSON.stringify({ consentId: quickstart.consentId, documentType: "PAYSLIP", declaredMonthlySalaryEgp: 22000 }),
  }, accessToken),
]);

console.log(JSON.stringify({ consentId: quickstart.consentId, bankIncome, docVerify }, null, 2));
