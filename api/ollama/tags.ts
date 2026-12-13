import type { IncomingMessage, ServerResponse } from 'http';

interface VercelRequest extends IncomingMessage {
  query: { [key: string]: string | string[] };
  cookies: { [key: string]: string };
  body: any;
}

interface VercelResponse extends ServerResponse {
  send?: (body: any) => VercelResponse;
  json?: (jsonBody: any) => VercelResponse;
  status?: (statusCode: number) => VercelResponse;
}

function normalizeUrl(rawUrl?: string): string {
  const base = (rawUrl || process.env.OLLAMA_URL || 'http://127.0.0.1:11434').trim();
  return base.replace(/\/api\/(tags|chat|generate)\/?$/i, '').replace(/\/+$/, '');
}

function sendJson(res: VercelResponse, statusCode: number, data: any) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode);
    res.json(data);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 200;
    res.end();
    return;
  }

  const rawParam = Array.isArray(req.query?.url) ? req.query.url[0] : req.query?.url;
  const targetUrl = normalizeUrl(rawParam);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const upstream = await fetch(`${targetUrl}/api/tags`, {
      signal: controller.signal,
      headers: {
        'ngrok-skip-browser-warning': 'true',
        'bypass-tunnel-reminder': 'true',
      },
    });
    clearTimeout(timeout);

    if (upstream.status === 403) {
      sendJson(res, 200, {
        ok: false,
        baseUrl: targetUrl,
        models: [],
        error: 'Ollama returned HTTP 403 Forbidden. Use --http-host-header="localhost:11434" on your tunnel or set OLLAMA_ORIGINS="*".',
      });
      return;
    }

    if (!upstream.ok) {
      sendJson(res, 200, {
        ok: false,
        baseUrl: targetUrl,
        models: [],
        error: `Ollama /api/tags HTTP ${upstream.status}`,
      });
      return;
    }

    const data = await upstream.json();
    sendJson(res, 200, {
      ok: true,
      baseUrl: targetUrl,
      models: Array.isArray(data?.models) ? data.models : [],
    });
  } catch (err: any) {
    sendJson(res, 200, {
      ok: false,
      baseUrl: targetUrl,
      models: [],
      error: err?.message || 'Unable to reach Ollama server',
    });
  }
}
