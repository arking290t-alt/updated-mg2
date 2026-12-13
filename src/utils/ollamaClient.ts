import { CorrugationJob, InventoryItem } from '../types/job';
import { Quotation } from '../types/quotation';

export interface OllamaModelInfo {
  name: string;
  model?: string;
  size?: number;
  modified_at?: string;
  details?: {
    family?: string;
    parameter_size?: string;
    quantization_level?: string;
  };
}

export interface DaybookAccountSummary {
  id: string;
  name: string;
  balance: number;
}

export interface DaybookEntrySummary {
  id: string;
  name?: string;
  purpose?: string;
  description?: string;
  amount: number;
  accountName: string;
  type: 'Dr' | 'Cr';
  date: string;
  note?: string;
  transferGroup?: string | null;
}

export interface AppMasterSettingsSummary {
  jobTypes?: string[];
  stockTypes?: string[];
  suppliers?: string[];
  presses?: string[];
  printTypes?: string[];
  dieMakers?: string[];
  punchTypes?: string[];
  jobProcesses?: string[];
  daybookPurposes?: string[];
}

export interface FullAppDataContext {
  jobs: CorrugationJob[];
  inventory: InventoryItem[];
  quotations?: Quotation[];
  daybookAccounts?: DaybookAccountSummary[];
  daybookEntries?: DaybookEntrySummary[];
  settings?: AppMasterSettingsSummary;
}

export type OllamaFailureReason =
  | 'ok'
  | 'iframe_blocked'
  | 'cors_or_offline'
  | 'http_forbidden'
  | 'no_models';

export interface OllamaProbeDiagnostic {
  target: string;
  status: 'ok' | 'empty' | 'forbidden' | 'blocked' | 'skipped' | 'error';
  detail: string;
}

export interface OllamaDiscoveryResult {
  connected: boolean;
  mode: 'direct' | 'proxy' | 'offline';
  baseUrl: string;
  models: OllamaModelInfo[];
  error?: string;
  reasonCode: OllamaFailureReason;
  isInIframe?: boolean;
  isHttpsOrigin?: boolean;
  probes: OllamaProbeDiagnostic[];
}

const DEFAULT_OLLAMA_URLS = [
  'http://localhost:11434',
  'http://127.0.0.1:11434',
  'http://localhost:11435',
  'http://127.0.0.1:11435',
];

export const ONE_LINE_NODE_BRIDGE_CMD =
  `node -e "const h=require('http');const C={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'*','Access-Control-Allow-Private-Network':'true'};h.createServer((q,s)=>{if(q.method==='OPTIONS'){s.writeHead(204,C);return s.end()}const p=h.request({host:'127.0.0.1',port:11434,path:q.url,method:q.method,headers:{...q.headers,host:'localhost:11434'}},r=>{s.writeHead(r.statusCode||200,{...r.headers,...C});r.pipe(s)}).on('error',e=>{s.writeHead(502,C);s.end(e.message)});q.pipe(p)}).listen(11435,'127.0.0.1',()=>console.log('Ollama Bridge running on http://localhost:11435'))"`;

const PYTHON_BRIDGE_SOURCE = [
  'import http.server, urllib.request',
  'class P(http.server.BaseHTTPRequestHandler):',
  '    def _cors(self):',
  '        self.send_header("Access-Control-Allow-Origin", "*")',
  '        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")',
  '        self.send_header("Access-Control-Allow-Headers", "*")',
  '        self.send_header("Access-Control-Allow-Private-Network", "true")',
  '    def do_OPTIONS(self):',
  '        self.send_response(204)',
  '        self._cors()',
  '        self.end_headers()',
  '    def _forward(self, method):',
  '        length = int(self.headers.get("Content-Length", 0))',
  '        body = self.rfile.read(length) if length else None',
  '        req = urllib.request.Request("http://127.0.0.1:11434" + self.path, data=body, method=method, headers={"Content-Type": self.headers.get("Content-Type", "application/json"), "Host": "localhost:11434"})',
  '        try:',
  '            with urllib.request.urlopen(req) as upstream:',
  '                self.send_response(upstream.status)',
  '                self._cors()',
  '                self.send_header("Content-Type", upstream.headers.get("Content-Type", "application/json"))',
  '                self.end_headers()',
  '                while True:',
  '                    chunk = upstream.read(1024)',
  '                    if not chunk:',
  '                        break',
  '                    self.wfile.write(chunk)',
  '                    self.wfile.flush()',
  '        except Exception as err:',
  '            self.send_response(502)',
  '            self._cors()',
  '            self.end_headers()',
  '            self.wfile.write(str(err).encode())',
  '    def do_GET(self):',
  '        self._forward("GET")',
  '    def do_POST(self):',
  '        self._forward("POST")',
  'print("Ollama Bridge running on http://localhost:11435")',
  'http.server.ThreadingHTTPServer(("127.0.0.1", 11435), P).serve_forever()',
].join('\n');

export function buildWindowsBridgeBat(): string {
  const b64Py =
    typeof btoa === 'function' ? btoa(PYTHON_BRIDGE_SOURCE) : '';
  return [
    '@echo off',
    'title Local Ollama Browser Bridge (Port 11435 -> 11434)',
    'echo =======================================================',
    'echo   MG Manager - Local Ollama Browser Bridge',
    'echo =======================================================',
    'echo.',
    'set OLLAMA_ORIGINS=*',
    'where node >nul 2>nul',
    'if %errorlevel%==0 goto USE_NODE',
    'where python >nul 2>nul',
    'if %errorlevel%==0 goto USE_PYTHON',
    'goto FALLBACK_ENV',
    '',
    ':USE_NODE',
    'echo Starting Node.js CORS + Private Network Bridge on http://localhost:11435 ...',
    'echo Keep this window open while using the AI chat.',
    ONE_LINE_NODE_BRIDGE_CMD,
    'pause',
    'exit /b',
    '',
    ':USE_PYTHON',
    'echo Starting Python CORS + Private Network Bridge on http://localhost:11435 ...',
    'echo Keep this window open while using the AI chat.',
    `python -c "import base64;exec(base64.b64decode('${b64Py}').decode())"`,
    'pause',
    'exit /b',
    '',
    ':FALLBACK_ENV',
    'echo Node.js or Python not found. Setting permanent OLLAMA_ORIGINS="*" and restarting Ollama...',
    'setx OLLAMA_ORIGINS "*"',
    'taskkill /IM "ollama app.exe" /F >nul 2>nul',
    'taskkill /IM "ollama.exe" /F >nul 2>nul',
    'start "" ollama serve',
    'echo Done! Return to the browser tab and click Fetch Models.',
    'pause',
  ].join('\r\n');
}

export function buildUnixBridgeSh(): string {
  return [
    '#!/usr/bin/env bash',
    'echo "======================================================="',
    'echo "  MG Manager - Local Ollama Browser Bridge"',
    'echo "======================================================="',
    'if command -v node >/dev/null 2>&1; then',
    '  echo "Starting Node.js CORS + Private Network Bridge on http://localhost:11435 ..."',
    `  ${ONE_LINE_NODE_BRIDGE_CMD}`,
    'elif command -v python3 >/dev/null 2>&1; then',
    '  echo "Starting Python3 CORS + Private Network Bridge on http://localhost:11435 ..."',
    "  python3 - << 'EOF'",
    PYTHON_BRIDGE_SOURCE,
    'EOF',
    'else',
    '  echo "Neither node nor python3 found. Starting ollama serve with OLLAMA_ORIGINS=*"',
    '  OLLAMA_ORIGINS="*" ollama serve',
    'fi',
  ].join('\n');
}

export function formatBytesToGb(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} MB`;
}

export function normalizeOllamaUrl(rawUrl?: string): string {
  let clean = (rawUrl || '').trim();
  if (!clean) return 'http://localhost:11434';
  clean = clean.replace(/\/api\/(tags|chat|generate)\/?$/i, '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    const isLocal = /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.|10\.|172\.)/i.test(clean);
    clean = `${isLocal ? 'http' : 'https'}://${clean}`;
  }
  return clean;
}

export function isLoopbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return /localhost|127\.0\.0\.1/i.test(url);
  }
}

async function fetchWithOptionalLocalAddressSpace(
  input: string,
  init: RequestInit,
  isLocalTarget: boolean
): Promise<Response> {
  if (isLocalTarget && typeof window !== 'undefined' && window.isSecureContext) {
    try {
      const localInit = { ...init, targetAddressSpace: 'local' } as RequestInit;
      return await fetch(input, localInit);
    } catch (err: any) {
      // Only fall back if the browser explicitly rejected the targetAddressSpace property
      if (err instanceof TypeError && /targetAddressSpace/i.test(err.message || '')) {
        return fetch(input, init);
      }
      throw err;
    }
  }
  return fetch(input, init);
}

async function tryDirectTagsFetch(url: string, timeoutMs = 4500): Promise<OllamaModelInfo[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchWithOptionalLocalAddressSpace(
      `${url}/api/tags`,
      {
        method: 'GET',
        mode: 'cors',
        signal: controller.signal,
      },
      isLoopbackUrl(url)
    );
    if (res.status === 403) {
      throw new Error('HTTP_403_FORBIDDEN');
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error('HTML_INTERSTITIAL');
    }
    const data = await res.json();
    return Array.isArray(data?.models) ? data.models : [];
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Automatically probes local Ollama endpoints (11434 + 11435 bridge + backend proxy)
 * and fetches installed local Ollama models from /api/tags.
 */
export async function discoverOllamaModels(customUrl?: string): Promise<OllamaDiscoveryResult> {
  const normalizedCustom = customUrl ? normalizeOllamaUrl(customUrl) : '';
  const isDefaultLocal = !normalizedCustom || isLoopbackUrl(normalizedCustom);

  const isInIframe =
    typeof window !== 'undefined' ? window.self !== window.top : false;
  const isHttpsOrigin =
    typeof window !== 'undefined' ? window.location.protocol === 'https:' : false;
  const isLocalHostSite =
    typeof window !== 'undefined'
      ? ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)
      : false;

  const candidateUrls = normalizedCustom
    ? Array.from(new Set([normalizedCustom, ...(isDefaultLocal ? DEFAULT_OLLAMA_URLS : [])]))
    : DEFAULT_OLLAMA_URLS;

  const probes: OllamaProbeDiagnostic[] = [];
  let sawForbidden = false;
  let directError = '';

  // 1. Try browser-direct connection in parallel across localhost/127.0.0.1 (ports 11434 & 11435)
  const directResults = await Promise.allSettled(
    candidateUrls.map(async (url) => {
      const models = await tryDirectTagsFetch(url, 4000);
      return { url, models };
    })
  );

  for (let i = 0; i < directResults.length; i++) {
    const url = candidateUrls[i];
    const r = directResults[i];
    if (r.status === 'fulfilled') {
      const { models } = r.value;
      probes.push({
        target: url,
        status: models.length > 0 ? 'ok' : 'empty',
        detail: models.length > 0 ? `Connected (${models.length} models)` : 'Connected, 0 models installed',
      });
    } else {
      const msg = r.reason?.name === 'AbortError' ? 'Timed out' : (r.reason?.message || 'Blocked or offline');
      if (msg === 'HTTP_403_FORBIDDEN') sawForbidden = true;
      if (!directError) directError = msg;
      probes.push({
        target: url,
        status: msg === 'HTTP_403_FORBIDDEN' ? 'forbidden' : 'blocked',
        detail:
          msg === 'HTTP_403_FORBIDDEN'
            ? 'HTTP 403 (Set OLLAMA_ORIGINS="*")'
            : msg === 'Failed to fetch'
            ? isInIframe
              ? 'Blocked inside iframe or Ollama offline'
              : 'Blocked by browser CORS/PNA or service not running'
            : msg,
      });
    }
  }

  // Prefer the first fulfilled direct endpoint that actually has models, else first fulfilled empty endpoint
  const fulfilled = directResults
    .filter((r): r is PromiseFulfilledResult<{ url: string; models: OllamaModelInfo[] }> => r.status === 'fulfilled')
    .map((r) => r.value);

  const withModels = fulfilled.find((f) => f.models.length > 0);
  if (withModels) {
    return {
      connected: true,
      mode: 'direct',
      baseUrl: withModels.url,
      models: withModels.models,
      reasonCode: 'ok',
      isInIframe,
      isHttpsOrigin,
      probes,
    };
  }

  if (fulfilled.length > 0) {
    return {
      connected: true,
      mode: 'direct',
      baseUrl: fulfilled[0].url,
      models: [],
      reasonCode: 'no_models',
      isInIframe,
      isHttpsOrigin,
      probes,
      error: 'Ollama is connected, but no models are installed yet. Run "ollama pull gemma4" or "ollama pull llama3.2".',
    };
  }

  // 2. Try backend proxy (/api/ollama/tags) ONLY when:
  //    (a) app server itself is running locally on user's machine (isLocalHostSite), OR
  //    (b) user supplied a public/tunnel URL (not localhost/127.0.0.1), so server bypasses CORS!
  const shouldTryServerProxy = isLocalHostSite || !isDefaultLocal;
  if (shouldTryServerProxy) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5500);
      const proxyUrl = normalizedCustom
        ? `/api/ollama/tags?url=${encodeURIComponent(normalizedCustom)}`
        : '/api/ollama/tags';
      const res = await fetch(proxyUrl, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data?.ok && Array.isArray(data.models)) {
          const models: OllamaModelInfo[] = data.models;
          probes.push({
            target: proxyUrl,
            status: models.length > 0 ? 'ok' : 'empty',
            detail: `Server proxy connected (${models.length} models)`,
          });
          if (models.length === 0) {
            return {
              connected: true,
              mode: 'proxy',
              baseUrl: data.baseUrl || normalizedCustom || 'http://127.0.0.1:11434',
              models: [],
              reasonCode: 'no_models',
              isInIframe,
              isHttpsOrigin,
              probes,
              error: 'Ollama is connected via proxy, but no models are installed.',
            };
          }
          return {
            connected: true,
            mode: 'proxy',
            baseUrl: data.baseUrl || normalizedCustom || 'http://127.0.0.1:11434',
            models,
            reasonCode: 'ok',
            isInIframe,
            isHttpsOrigin,
            probes,
          };
        }
        if (data?.error) {
          directError = data.error;
          probes.push({ target: proxyUrl, status: 'error', detail: data.error });
        }
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Proxy error';
      directError = errMsg;
      probes.push({ target: '/api/ollama/tags', status: 'error', detail: errMsg });
    }
  } else {
    probes.push({
      target: '/api/ollama/tags (cloud server)',
      status: 'skipped',
      detail: 'Skipped: cloud server cannot access localhost on your PC',
    });
  }

  // Build accurate, helpful failure reason for the UI
  const targetDisplay = normalizedCustom || 'http://localhost:11434';
  if (sawForbidden) {
    return {
      connected: false,
      mode: 'offline',
      baseUrl: targetDisplay,
      models: [],
      reasonCode: 'http_forbidden',
      isInIframe,
      isHttpsOrigin,
      probes,
      error: 'Ollama returned HTTP 403 Forbidden. Start the 1-Click Local Bridge (port 11435) or set OLLAMA_ORIGINS="*" and restart Ollama.',
    };
  }

  if (isInIframe && isDefaultLocal) {
    return {
      connected: false,
      mode: 'offline',
      baseUrl: targetDisplay,
      models: [],
      reasonCode: 'iframe_blocked',
      isInIframe: true,
      isHttpsOrigin,
      probes,
      error: 'Chrome blocks localhost inside this embedded preview frame. Click "Open in New Tab" below (or paste an HTTPS tunnel URL).',
    };
  }

  return {
    connected: false,
    mode: 'offline',
    baseUrl: targetDisplay,
    models: [],
    reasonCode: 'cors_or_offline',
    isInIframe,
    isHttpsOrigin,
    probes,
    error: isHttpsOrigin && isDefaultLocal
      ? 'Could not reach local Ollama from HTTPS browser tab. Run the 1-Click Local Bridge below (or set OLLAMA_ORIGINS="*" and allow Local Network Access).'
      : `Could not reach ${targetDisplay} (${directError || 'Ollama not running or blocked by CORS'}).`,
  };
}

/**
 * Picks the best default model from fetched Ollama models list.
 */
export function selectBestDefaultModel(models: OllamaModelInfo[], savedModel?: string | null): string {
  if (!models || models.length === 0) return '';
  if (savedModel && models.some((m) => m.name === savedModel)) {
    return savedModel;
  }
  const preferredOrder = ['gemma4', 'gemma3', 'qwen3', 'qwen2.5', 'llama3.3', 'llama3.2', 'llama3.1', 'deepseek', 'mistral'];
  for (const prefix of preferredOrder) {
    const found = models.find((m) => m.name.toLowerCase().includes(prefix));
    if (found) return found.name;
  }
  return models[0].name;
}

/**
 * Serializes ALL application data (Jobs, Inventory/Stock/Dies, Quotations, Daybook Accounts & Entries, Master Settings)
 * into a clean, compact text context without base64 image bloat so local Ollama models can read everything accurately.
 */
export function buildFullAppContextPrompt(data: FullAppDataContext): string {
  const jobs = Array.isArray(data.jobs) ? data.jobs : [];
  const inventory = Array.isArray(data.inventory) ? data.inventory : [];
  const quotations = Array.isArray(data.quotations) ? data.quotations : [];
  const accounts = Array.isArray(data.daybookAccounts) ? data.daybookAccounts : [];
  const entries = Array.isArray(data.daybookEntries) ? data.daybookEntries : [];
  const settings = data.settings || {};

  // 1. Jobs summary & details
  const pendingJobs = jobs.filter((j) => j.status === 'Pending');
  const notCompletedJobs = jobs.filter((j) => j.status === 'Not Completed');
  const completedJobs = jobs.filter((j) => j.status === 'Completed');
  const urgentJobs = jobs.filter((j) => j.isUrgent && j.status !== 'Completed');

  const jobsLines = jobs.slice(0, 120).map((j, idx) => {
    const steps = (j.processes || [])
      .map((s) => `${s.name}:${s.completed ? `Done(${s.completedDate || 'Yes'})` : 'Pending'}`)
      .join(', ');
    return `${idx + 1}. [ID:${j.id}] "${j.jobName}" | Type:${j.jobType} | Placement:${j.jobPlacement} | Status:${j.status}${j.isUrgent ? ' | URGENT' : ''} | InvLots:${j.inventoryCount ?? 0} | BoardSize:${j.boardSize || '-'} | JobSize:${j.jobSize || '-'} | HasInventory:${j.hasInventory ? 'YES' : 'NO'} | Press:${j.pressName || '-'} (${j.pressStatus || 'Pending'}) | Created:${j.createdAt}${j.completedAt ? ` | Completed:${j.completedAt}` : ''}${steps ? ` | Processes:[${steps}]` : ''}${j.notes ? ` | Notes:"${j.notes}"` : ''}`;
  });

  // 2. Inventory (Stock, Reels, Dies) - omit base64 photos, include counts
  const availableInv = inventory.filter((i) => !i.isUsed && !i.isNotUsed);
  const usedInv = inventory.filter((i) => i.isUsed);
  const notUsedInv = inventory.filter((i) => !i.isUsed && i.isNotUsed);
  const notReceivedInv = inventory.filter((i) => i.status !== 'Received' && !i.receivedAt);

  const inventoryLines = inventory.slice(0, 150).map((it, idx) => {
    const challanCount = it.deliveryChallanUrls?.length || (it.deliveryChallanUrl ? 1 : 0);
    const pressPhotoCount = it.pressPhotoUrls?.length || (it.pressPhotoUrl ? 1 : 0);
    const usageState = it.isUsed ? `USED (Job:${it.usedJobName || it.jobName || '-'} at ${it.usedAt || '-'})` : it.isNotUsed ? `NOT_USED (Remark:${it.remark || '-'})` : 'AVAILABLE';
    return `${idx + 1}. [${it.category || 'Stock'} ID:${it.id}] "${it.stockType}" | Size/Punch:${it.jobSize || it.punchType || '-'} | Qty:${it.quantity} ${it.unit || 'units'} | From:${it.receivingFrom || it.dieMaker || '-'} | LinkedJob:${it.jobName || 'Unassigned'} | ReceiptStatus:${it.status}${it.receivedAt ? ` (${it.receivedAt})` : ''} | Usage:${usageState}${it.isPrinted ? ` | Printed(${it.printType || 'Standard'}, Press:${it.pressName || '-'}, Photos:${pressPhotoCount})` : ' | Plain'}${it.isUrgent ? ' | URGENT' : ''}${challanCount > 0 ? ` | ChallanPhotos:${challanCount}` : ''}${it.isExistingStock ? ' | ExistingStock' : ''} | Ordered:${it.orderedAt}${it.notes ? ` | Notes:"${it.notes}"` : ''}`;
  });

  // 3. Quotations
  const quotationLines = quotations.slice(0, 80).map((q, idx) => {
    const itemsStr = (q.items || [])
      .map((item) => `${item.particular} [Qty:${item.quantity}, Rate:${item.rate}]`)
      .join('; ');
    return `${idx + 1}. [Ref:${q.refNo || q.id}] Date:${q.date} | Customer:"${q.customerName}" (${q.cityState}) | Items:[${itemsStr}]`;
  });

  // 4. Daybook Accounts & Entries
  const totalBalance = accounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0);
  const accountsLines = accounts.map(
    (a) => `- ${a.name}: Rs. ${(Number(a.balance) || 0).toLocaleString('en-IN')}`
  );

  const sortedEntries = [...entries].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const totalDr = entries.filter((e) => e.type === 'Dr' && !e.transferGroup).reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const totalCr = entries.filter((e) => e.type === 'Cr' && !e.transferGroup).reduce((s, e) => s + (Number(e.amount) || 0), 0);

  // Group by purpose for quick financial overview
  const purposeTotals = new Map<string, { dr: number; cr: number; count: number }>();
  entries.forEach((e) => {
    if (e.transferGroup) return;
    const p = (e.purpose || 'General').trim() || 'General';
    const curr = purposeTotals.get(p) || { dr: 0, cr: 0, count: 0 };
    if (e.type === 'Dr') curr.dr += Number(e.amount) || 0;
    else curr.cr += Number(e.amount) || 0;
    curr.count += 1;
    purposeTotals.set(p, curr);
  });

  const purposeSummaryLines = Array.from(purposeTotals.entries())
    .sort((a, b) => (b[1].dr + b[1].cr) - (a[1].dr + a[1].cr))
    .slice(0, 25)
    .map(([p, v]) => `- ${p}: Dr Rs.${v.dr.toLocaleString('en-IN')} | Cr Rs.${v.cr.toLocaleString('en-IN')} (${v.count} txns)`);

  const recentEntryLines = sortedEntries.slice(0, 100).map((e, idx) => {
    return `${idx + 1}. ${e.date} | ${e.type} Rs.${Number(e.amount || 0).toLocaleString('en-IN')} | Acct:${e.accountName} | Party:"${e.name || '-'}" | Purpose:"${e.purpose || '-'}"${e.description ? ` | Desc:"${e.description}"` : ''}${e.note ? ` | Note:"${e.note}"` : ''}${e.transferGroup ? ' [Transfer]' : ''}`;
  });

  return `=== COMPLETE LIVE APPLICATION DATABASE (CORRUGATION FACTORY OPERATIONS - mg-manager-3ab66) ===
Current Local Date/Time: ${new Date().toLocaleString()}

[OVERVIEW COUNTS]
- Jobs: ${jobs.length} total (Pending: ${pendingJobs.length}, Not Completed: ${notCompletedJobs.length}, Completed: ${completedJobs.length}, Urgent Active: ${urgentJobs.length})
- Inventory & Dies: ${inventory.length} lots (Available: ${availableInv.length}, Used: ${usedInv.length}, Not Used: ${notUsedInv.length}, Not Received: ${notReceivedInv.length})
- Quotations: ${quotations.length} saved quotations
- Daybook: ${accounts.length} accounts (Combined Balance: Rs. ${totalBalance.toLocaleString('en-IN')}), ${entries.length} total transactions (Total Debit/Expense: Rs. ${totalDr.toLocaleString('en-IN')}, Total Credit/Income: Rs. ${totalCr.toLocaleString('en-IN')})

[1. FACTORY JOBS QUEUE (${jobsLines.length} of ${jobs.length})]
${jobsLines.length > 0 ? jobsLines.join('\n') : 'No jobs recorded.'}

[2. INVENTORY, BOARD STOCK, REELS & DIE TOOLING (${inventoryLines.length} of ${inventory.length})]
${inventoryLines.length > 0 ? inventoryLines.join('\n') : 'No inventory lots recorded.'}

[3. CUSTOMER QUOTATIONS (${quotationLines.length} of ${quotations.length})]
${quotationLines.length > 0 ? quotationLines.join('\n') : 'No quotations saved.'}

[4. DAYBOOK ACCOUNTS & FINANCIAL LEDGER]
Accounts (${accounts.length}):
${accountsLines.length > 0 ? accountsLines.join('\n') : 'No accounts.'}

Purpose Breakdown (Top ${purposeSummaryLines.length}):
${purposeSummaryLines.length > 0 ? purposeSummaryLines.join('\n') : 'No purpose summary.'}

Recent Daybook Transactions (Latest ${recentEntryLines.length} of ${entries.length}):
${recentEntryLines.length > 0 ? recentEntryLines.join('\n') : 'No transactions recorded.'}

[5. PLANT MASTER SETTINGS]
- Job Types: ${(settings.jobTypes || []).join(', ') || 'None'}
- Stock Types: ${(settings.stockTypes || []).join(', ') || 'None'}
- Suppliers: ${(settings.suppliers || []).join(', ') || 'None'}
- Presses: ${(settings.presses || []).join(', ') || 'None'}
- Print Types: ${(settings.printTypes || []).join(', ') || 'None'}
- Die Makers: ${(settings.dieMakers || []).join(', ') || 'None'}
- Punch Types: ${(settings.punchTypes || []).join(', ') || 'None'}
- Standard Job Processes: ${(settings.jobProcesses || []).join(', ') || 'None'}
- Daybook Purposes: ${(settings.daybookPurposes || []).join(', ') || 'None'}
=== END LIVE APPLICATION DATABASE ===`;
}

export interface OllamaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface StreamOllamaChatParams {
  mode: 'direct' | 'proxy';
  baseUrl: string;
  model: string;
  messages: OllamaChatMessage[];
  signal?: AbortSignal;
  onToken: (partialFullText: string) => void;
  numCtx?: number;
}

/**
 * Streams a chat completion directly from local Ollama (/api/chat) or via backend proxy (/api/ollama/chat).
 */
export async function streamOllamaChat({
  mode,
  baseUrl,
  model,
  messages,
  signal,
  onToken,
  numCtx = 16384,
}: StreamOllamaChatParams): Promise<string> {
  const endpoint = mode === 'proxy' ? '/api/ollama/chat' : `${baseUrl.replace(/\/+$/, '')}/api/chat`;
  const payload = {
    ...(mode === 'proxy' ? { baseUrl } : {}),
    model,
    messages,
    stream: true,
    options: {
      num_ctx: numCtx,
      temperature: 0.3,
    },
  };

  const res = await fetchWithOptionalLocalAddressSpace(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    mode === 'direct' && isLoopbackUrl(baseUrl)
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Ollama returned HTTP ${res.status}`);
  }

  // Handle non-streaming JSON fallback if server returned application/json
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    const content = data?.message?.content || data?.reply || '';
    onToken(content);
    return content;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response body unavailable from Ollama.');
  }

  const decoder = new TextDecoder();
  let accumulated = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed?.error) {
          throw new Error(parsed.error);
        }
        const chunk = parsed?.message?.content || '';
        if (chunk) {
          accumulated += chunk;
          onToken(accumulated);
        }
      } catch (e: any) {
        if (e?.message && !e.message.includes('JSON')) {
          throw e;
        }
      }
    }
  }

  if (buffer.trim()) {
    try {
      const parsed = JSON.parse(buffer.trim());
      const chunk = parsed?.message?.content || '';
      if (chunk) {
        accumulated += chunk;
        onToken(accumulated);
      }
    } catch {
      // ignore trailing incomplete JSON
    }
  }

  return accumulated;
}
