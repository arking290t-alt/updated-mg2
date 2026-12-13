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

function parseBody(req: IncomingMessage): Promise<any> {
  const reqWithBody = req as any;
  if (reqWithBody.body && typeof reqWithBody.body === 'object') {
    return Promise.resolve(reqWithBody.body);
  }
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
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
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 200;
    res.end();
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = await parseBody(req);
    const { baseUrl, model, messages, stream = false, options } = body || {};
    const targetBase = normalizeUrl(baseUrl);

    let activeModel = model;
    if (!activeModel) {
      const tagsRes = await fetch(`${targetBase}/api/tags`, {
        headers: {
          'ngrok-skip-browser-warning': 'true',
          'bypass-tunnel-reminder': 'true',
        },
      });
      if (tagsRes.ok) {
        const tagsData = await tagsRes.json();
        activeModel = tagsData?.models?.[0]?.name;
      }
    }

    if (!activeModel) {
      sendJson(res, 404, { error: 'No Ollama model found at target endpoint.' });
      return;
    }

    const upstream = await fetch(`${targetBase}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'ngrok-skip-browser-warning': 'true',
        'bypass-tunnel-reminder': 'true',
      },
      body: JSON.stringify({
        model: activeModel,
        messages,
        stream: Boolean(stream),
        options: options || { num_ctx: 16384, temperature: 0.3 },
      }),
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      sendJson(res, upstream.status, { error: errText || `Ollama HTTP ${upstream.status}` });
      return;
    }

    if (stream && upstream.body) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) res.write(Buffer.from(value));
        }
      } finally {
        res.end();
      }
      return;
    }

    const data = await upstream.json();
    sendJson(res, 200, data);
  } catch (err: any) {
    sendJson(res, 502, { error: err?.message || 'Failed to connect to Ollama endpoint' });
  }
}
