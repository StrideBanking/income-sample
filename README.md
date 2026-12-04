# StrideBanking — Income Verification Sample

Full-stack **Income Verification & Financing Eligibility** sample app inspired by `plaid/income-sample` and powered by StrideBanking (`/v1/income/*` & `/v1/liabilities`).

## Architecture
- **`client/`**: React + TypeScript + Vite + Tailwind CSS v4 + `@stridebanking/react` (port `3005`)
- **`server/`**: Zero-dependency Node.js HTTP server (port `5006`) with `user_data.json` persistence and `/api/webhook` receiver

## Key Capabilities
1. **Liabilities**: Fetch Credit Cards & Loans via `GET /v1/liabilities`.
2. **Bank Income Streams**: Extract salary streams via `GET /v1/income/bank`.
3. **Document Income Verification**: Verify Payslips & HR Letters via `POST /v1/income/documents`.
4. **Financing Eligibility**: Computes total verified monthly income, DTI ratio, and eligibility status, plus a collapsible **Debug Panel**.

## Run
```bash
cd StrideBanking/income-sample
cp .env.example .env
npm run server          # Terminal 1 (http://localhost:5006)
npm --prefix client install
npm run client          # Terminal 2 (http://localhost:3005)
```

### CLI Smoke Test (Optional)
```bash
npm start
```
