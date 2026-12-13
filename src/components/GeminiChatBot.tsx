import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Send,
  Bot,
  User,
  RefreshCw,
  Copy,
  Check,
  Database,
  Brain,
  ArrowRight,
  Cpu,
  Settings2,
  Square,
  AlertTriangle,
  Wifi,
  WifiOff,
  ChevronDown,
  Terminal,
  ExternalLink,
  Download,
  Activity,
} from 'lucide-react';
import { CorrugationJob, InventoryItem } from '../types/job';
import { Quotation } from '../types/quotation';
import {
  OllamaModelInfo,
  OllamaFailureReason,
  OllamaProbeDiagnostic,
  DaybookAccountSummary,
  DaybookEntrySummary,
  AppMasterSettingsSummary,
  discoverOllamaModels,
  selectBestDefaultModel,
  buildFullAppContextPrompt,
  streamOllamaChat,
  formatBytesToGb,
  normalizeOllamaUrl,
  ONE_LINE_NODE_BRIDGE_CMD,
  buildWindowsBridgeBat,
  buildUnixBridgeSh,
} from '../utils/ollamaClient';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  modelUsed?: string;
  isStreaming?: boolean;
}

interface GeminiChatBotProps {
  jobs?: CorrugationJob[];
  inventory?: InventoryItem[];
  quotations?: Quotation[];
  daybookAccounts?: DaybookAccountSummary[];
  daybookEntries?: DaybookEntrySummary[];
  settings?: AppMasterSettingsSummary;
}

const STORAGE_OLLAMA_URL_KEY = 'mg_ollama_base_url';
const STORAGE_OLLAMA_MODEL_KEY = 'mg_ollama_selected_model';
const STORAGE_OLLAMA_CTX_KEY = 'mg_ollama_num_ctx';

const QUICK_APP_PROMPTS = [
  '🧠 Full factory audit: pending jobs, urgent items & missing stock',
  '📦 Which inventory lots are Not Received or waiting for challans?',
  '💰 Summarize Daybook account balances & recent expenses',
  '📄 List latest customer quotations & quoted rates',
  '⚠️ Check halted / Not Completed jobs and root causes',
  '🏭 Suggest optimal production order for active jobs',
];

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

export const GeminiChatBot: React.FC<GeminiChatBotProps> = ({
  jobs = [],
  inventory = [],
  quotations = [],
  daybookAccounts = [],
  daybookEntries = [],
  settings,
}) => {
  // Ollama Connection & Auto-fetched Model State
  const [ollamaUrl, setOllamaUrl] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(STORAGE_OLLAMA_URL_KEY) || 'http://localhost:11434';
    }
    return 'http://localhost:11434';
  });
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(STORAGE_OLLAMA_MODEL_KEY) || '';
    }
    return '';
  });
  const [connectionMode, setConnectionMode] = useState<'direct' | 'proxy' | 'offline'>('offline');
  const [activeBaseUrl, setActiveBaseUrl] = useState<string>('http://localhost:11434');
  const [isScanningOllama, setIsScanningOllama] = useState<boolean>(true);
  const [ollamaError, setOllamaError] = useState<string | null>(null);
  const [failureReason, setFailureReason] = useState<OllamaFailureReason>('ok');
  const [isInIframe, setIsInIframe] = useState<boolean>(false);
  const [probes, setProbes] = useState<OllamaProbeDiagnostic[]>([]);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [showSettingsPanel, setShowSettingsPanel] = useState<boolean>(false);
  const [setupDismissed, setSetupDismissed] = useState<boolean>(false);
  const [setupTab, setSetupTab] = useState<'local' | 'tunnel'>('local');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const lastAutoScanRef = useRef<number>(0);
  const [numCtx, setNumCtx] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const saved = Number(localStorage.getItem(STORAGE_OLLAMA_CTX_KEY));
      if (saved && !isNaN(saved)) return saved;
    }
    return 16384;
  });

  // Chat State
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: `⚡ **Local Ollama Plant AI Ready**

Automatically scanning your machine for installed **Ollama** models and connected live to **all app data**:
• 🏭 **Jobs & Processes**: Pending queue, urgent runs, press status, and process dates.
• 📦 **Stock, Reels & Dies**: Available, used, not-received lots, and challan status.
• 📄 **Quotations & Daybook**: Customer quotes, account balances, and ledger entries.

Ask anything about your factory data, accounts, stock, or production schedule!`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Build full live app context memoized whenever data updates
  const fullAppPrompt = useMemo(
    () =>
      buildFullAppContextPrompt({
        jobs,
        inventory,
        quotations,
        daybookAccounts,
        daybookEntries,
        settings,
      }),
    [jobs, inventory, quotations, daybookAccounts, daybookEntries, settings]
  );

  // Auto-discover local Ollama models on mount & on demand
  const refreshOllamaModels = async (customEndpoint?: string, silent = false) => {
    setIsScanningOllama(true);
    setOllamaError(null);
    if (!silent) {
      setSetupDismissed(false);
    }
    const normalized = normalizeOllamaUrl(customEndpoint ?? ollamaUrl);
    if (customEndpoint !== undefined) {
      handleSaveOllamaUrl(normalized);
    }

    const result = await discoverOllamaModels(normalized);
    setConnectionMode(result.mode);
    setActiveBaseUrl(result.baseUrl);
    setOllamaModels(result.models);
    setFailureReason(result.reasonCode);
    setIsInIframe(Boolean(result.isInIframe));
    setProbes(result.probes || []);

    if (result.connected && result.models.length > 0) {
      const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_OLLAMA_MODEL_KEY) : '';
      const best = selectBestDefaultModel(result.models, selectedModel || saved);
      setSelectedModel(best);
      if (typeof window !== 'undefined' && best) {
        localStorage.setItem(STORAGE_OLLAMA_MODEL_KEY, best);
      }
      setOllamaError(null);
    } else if (result.connected && result.models.length === 0) {
      setSelectedModel('');
      setOllamaError(result.error || 'Ollama is running, but no models are installed. Run "ollama pull gemma4" or "ollama pull llama3.2".');
    } else {
      setOllamaError(result.error || 'Local Ollama not detected.');
    }

    setIsScanningOllama(false);
  };

  const handleCopyCommand = (key: string, cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(key);
    setTimeout(() => setCopiedCmd(null), 2000);
  };

  const handleDownloadBridgeScript = (platform: 'win' | 'unix') => {
    const content = platform === 'win' ? buildWindowsBridgeBat() : buildUnixBridgeSh();
    const filename = platform === 'win' ? 'connect-ollama.bat' : 'connect-ollama.sh';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    lastAutoScanRef.current = Date.now();
    refreshOllamaModels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically re-scan when returning to the browser tab while offline
  useEffect(() => {
    const handleFocusScan = () => {
      if (document.visibilityState === 'hidden') return;
      if (connectionMode !== 'offline' || isScanningOllama) return;
      const now = Date.now();
      if (now - lastAutoScanRef.current < 3500) return;
      lastAutoScanRef.current = now;
      refreshOllamaModels(undefined, true);
    };

    window.addEventListener('focus', handleFocusScan);
    document.addEventListener('visibilitychange', handleFocusScan);
    return () => {
      window.removeEventListener('focus', handleFocusScan);
      document.removeEventListener('visibilitychange', handleFocusScan);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionMode, isScanningOllama, ollamaUrl]);

  const handleSelectModel = (modelName: string) => {
    setSelectedModel(modelName);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_OLLAMA_MODEL_KEY, modelName);
    }
  };

  const handleSaveOllamaUrl = (newUrl: string) => {
    setOllamaUrl(newUrl);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_OLLAMA_URL_KEY, newUrl);
    }
  };

  const handleSelectNumCtx = (ctx: number) => {
    setNumCtx(ctx);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_OLLAMA_CTX_KEY, String(ctx));
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const messageText = (textToSend || inputText).trim();
    if (!messageText || isLoading) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: messageText,
      timestamp: nowTime,
    };

    const assistantMsgId = `model-${Date.now() + 1}`;
    const placeholderAssistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'model',
      text: '',
      timestamp: nowTime,
      modelUsed: connectionMode !== 'offline' && selectedModel ? `Ollama (${selectedModel})` : 'Plant Engine',
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, placeholderAssistantMsg]);
    setInputText('');
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const historyMessages = messages
        .filter((m) => m.id !== 'welcome' && m.text.trim().length > 0)
        .slice(-10)
        .map((m) => ({
          role: m.role === 'model' ? ('assistant' as const) : ('user' as const),
          content: m.text,
        }));

      const systemPrompt = `You are the AI Operations & Financial Assistant for a Corrugation Packaging Factory.
You have complete, live read access to ALL data in the user's application below: Jobs Queue, Board/Reel/Die Inventory, Customer Quotations, Daybook Financial Accounts & Transactions, and Plant Settings.
Instructions:
- Answer directly using exact names, quantities, sizes, dates, statuses, and Rs. amounts from the live database below.
- Do not invent or guess records that are not in the data. If something isn't found, state it clearly.
- Format responses cleanly with short headings and bullet points.

${fullAppPrompt}`;

      // Try local Ollama directly or via local proxy if connected & model selected
      if (connectionMode !== 'offline' && selectedModel) {
        try {
          const finalText = await streamOllamaChat({
            mode: connectionMode,
            baseUrl: activeBaseUrl,
            model: selectedModel,
            messages: [
              { role: 'system', content: systemPrompt },
              ...historyMessages,
              { role: 'user', content: messageText },
            ],
            signal: controller.signal,
            numCtx,
            onToken: (partial) => {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, text: partial } : m))
              );
            },
          });

          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    text: finalText || 'Model returned an empty response.',
                    isStreaming: false,
                    modelUsed: `Ollama (${selectedModel})`,
                  }
                : m
            )
          );
          setIsLoading(false);
          abortControllerRef.current = null;
          return;
        } catch (ollamaErr: any) {
          if (ollamaErr?.name === 'AbortError') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      text: m.text ? `${m.text}\n\n*(Generation stopped)*` : '*(Generation stopped)*',
                      isStreaming: false,
                    }
                  : m
              )
            );
            setIsLoading(false);
            abortControllerRef.current = null;
            return;
          }
          console.warn('Local Ollama stream failed, checking backend fallback:', ollamaErr);
          setOllamaError(ollamaErr?.message || 'Lost connection to local Ollama.');
        }
      }

      // Fallback to /api/ai/chat (backend server Ollama or built-in Plant Reasoning Engine)
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: messageText,
          model: selectedModel || undefined,
          history: messages
            .filter((m) => m.id !== 'welcome')
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
          databaseContext: {
            jobs,
            inventory,
            quotations,
            daybookAccounts,
            daybookEntries,
            fullPrompt: fullAppPrompt,
            databaseId: 'mg-manager-3ab66',
            timestamp: new Date().toISOString(),
          },
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Server responded with ${res.status}`);
      }

      const data = await res.json();
      const modelReply = data.reply || 'No response received from AI backend.';
      const sourceLabel =
        data.source === 'ollama' && data.model
          ? `Ollama (${data.model})`
          : 'Built-in Plant Engine (Ollama Offline)';

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                text: modelReply,
                isStreaming: false,
                modelUsed: sourceLabel,
              }
            : m
        )
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, text: m.text || '*(Stopped)*', isStreaming: false }
              : m
          )
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  text: `⚠️ Unable to get response: ${err?.message || 'Connection error'}. Make sure your local Ollama server is running and click "Scan Models".`,
                  isStreaming: false,
                }
              : m
          )
        );
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearChat = () => {
    handleStopGeneration();
    setMessages([
      {
        id: 'welcome',
        role: 'model',
        text: `Chat cleared. ${
          connectionMode !== 'offline' && selectedModel
            ? `Connected to local Ollama model **${selectedModel}**`
            : 'Ready to connect to local Ollama'
        } with full live access to **${jobs.length} jobs**, **${inventory.length} inventory lots**, **${quotations.length} quotations**, and **${daybookEntries.length} daybook entries**.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const isOllamaOnline = connectionMode !== 'offline' && ollamaModels.length > 0;

  return (
    <div className="flex flex-col h-[720px] bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
      {/* Chat Header */}
      <div className="px-4 sm:px-5 py-3 bg-slate-950/95 border-b border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-inner shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-white tracking-tight">
                  Local Ollama Plant AI
                </h3>
                {isScanningOllama ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1">
                    <RefreshCw className="w-2.5 h-2.5 animate-spin text-amber-400" />
                    <span>Scanning Ollama...</span>
                  </span>
                ) : isOllamaOnline ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                    <Wifi className="w-2.5 h-2.5 text-emerald-400" />
                    <span>Connected ({connectionMode === 'proxy' ? 'Local Proxy' : 'Direct'})</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSettingsPanel((v) => !v)}
                    className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 flex items-center gap-1 cursor-pointer transition-colors"
                    title="Click for local Ollama setup instructions"
                  >
                    <WifiOff className="w-2.5 h-2.5 text-amber-400" />
                    <span>Ollama Offline · Setup</span>
                  </button>
                )}
              </div>

              {/* Live Data Coverage Summary */}
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-0.5 flex-wrap font-mono">
                <Database className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>Reading All App Data:</span>
                <span className="text-amber-300">{jobs.length} Jobs</span>
                <span>·</span>
                <span className="text-sky-300">{inventory.length} Stock/Dies</span>
                <span>·</span>
                <span className="text-rose-300">{quotations.length} Quotes</span>
                <span>·</span>
                <span className="text-emerald-300">{daybookEntries.length} Daybook</span>
              </div>
            </div>
          </div>

          {/* Right Controls: Refresh, Settings, Reset */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => refreshOllamaModels()}
              disabled={isScanningOllama}
              title="Re-scan local Ollama models"
              className="p-1.5 text-slate-300 hover:text-amber-300 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors cursor-pointer text-xs flex items-center gap-1 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanningOllama ? 'animate-spin text-amber-400' : ''}`} />
              <span className="hidden sm:inline text-[11px]">Fetch Models</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettingsPanel((v) => !v)}
              title="Ollama connection settings"
              className={`p-1.5 border rounded-lg transition-colors cursor-pointer text-xs flex items-center gap-1 ${
                showSettingsPanel
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border-slate-800'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleClearChat}
              title="Clear chat history"
              className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 rounded-lg transition-colors cursor-pointer text-xs flex items-center gap-1"
            >
              <span className="text-[11px] px-1">Reset</span>
            </button>
          </div>
        </div>

        {/* Auto-Fetched Local Model Selector Bar */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 flex-wrap">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <Cpu className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-[11px] text-slate-400 font-medium shrink-0">Local Model:</span>
            {ollamaModels.length > 0 ? (
              <div className="relative flex-1 max-w-xs">
                <select
                  value={selectedModel}
                  onChange={(e) => handleSelectModel(e.target.value)}
                  className="w-full appearance-none pl-2.5 pr-7 py-1 bg-slate-900 border border-slate-700 hover:border-amber-500/50 focus:border-amber-500 rounded-lg text-xs font-mono text-amber-300 font-semibold focus:outline-none cursor-pointer"
                >
                  {ollamaModels.map((m) => {
                    const sizeLabel = formatBytesToGb(m.size);
                    const paramLabel = m.details?.parameter_size ? `${m.details.parameter_size}` : '';
                    const extra = [paramLabel, sizeLabel].filter(Boolean).join(' · ');
                    return (
                      <option key={m.name} value={m.name}>
                        {m.name} {extra ? `(${extra})` : ''}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            ) : (
              <span className="text-[11px] font-mono text-slate-500">
                {isScanningOllama ? 'Detecting installed models...' : 'No local models detected yet'}
              </span>
            )}
          </div>

          <div className="text-[10px] font-mono text-slate-500 flex items-center gap-2">
            <span>Ctx: {(numCtx / 1024).toFixed(0)}k</span>
            <span>·</span>
            <span className="truncate max-w-[160px]" title={activeBaseUrl}>
              {activeBaseUrl}
            </span>
          </div>
        </div>

        {/* Collapsible Ollama Connection & CORS Setup Panel */}
        {(showSettingsPanel || (!isScanningOllama && !isOllamaOnline && ollamaError && !setupDismissed)) && (
          <div className="p-3.5 rounded-xl bg-slate-900/95 border border-amber-500/30 text-xs space-y-3 max-h-[340px] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-amber-300 text-xs">
                    {isOllamaOnline
                      ? 'Local Ollama Connection Settings'
                      : 'Connect Your Local Ollama Server'}
                  </div>
                  {ollamaError && !isOllamaOnline && (
                    <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">{ollamaError}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsPanel(false);
                  setSetupDismissed(true);
                }}
                className="text-[11px] text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-800 cursor-pointer shrink-0"
              >
                Hide
              </button>
            </div>

            {/* Iframe warning + Open in New Tab button prominently shown at top */}
            {isInIframe && !isOllamaOnline && typeof window !== 'undefined' && (
              <div className="p-2.5 rounded-lg bg-indigo-950/70 border border-indigo-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-[11px] text-indigo-100">
                  <strong className="text-white block">Step 1: Open Outside Preview Frame</strong>
                  Chrome blocks <code className="text-amber-300">localhost</code> inside embedded frames. Open this app in its own tab first (or paste a tunnel URL below).
                </div>
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 bg-indigo-500 hover:bg-indigo-400 text-white font-bold rounded-lg text-[11px] flex items-center gap-1.5 shrink-0 justify-center transition-colors shadow-sm"
                >
                  <span>Open in New Tab</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 block">
                  Ollama Endpoint URL (Auto-scans 11434 &amp; 11435, or paste Tunnel URL)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={ollamaUrl}
                    onChange={(e) => handleSaveOllamaUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        refreshOllamaModels(ollamaUrl);
                      }
                    }}
                    placeholder="http://localhost:11434 or https://xxx.trycloudflare.com"
                    className="flex-1 px-2.5 py-1.5 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg text-xs font-mono text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => refreshOllamaModels(ollamaUrl)}
                    disabled={isScanningOllama}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold rounded-lg text-xs cursor-pointer shrink-0"
                  >
                    {isScanningOllama ? 'Scanning...' : 'Connect'}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-slate-400 block">
                  Context Size (For Full App Data)
                </label>
                <select
                  value={numCtx}
                  onChange={(e) => handleSelectNumCtx(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-slate-200 focus:outline-none cursor-pointer"
                >
                  <option value={8192}>8,192 tokens</option>
                  <option value={16384}>16,384 tokens (Recommended)</option>
                  <option value={32768}>32,768 tokens (Large Data)</option>
                </select>
              </div>
            </div>

            {!isOllamaOnline && failureReason !== 'no_models' && (
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2.5 text-[11px] text-slate-300">
                {/* Tabs: 1-Click Local Bridge vs Tunnel */}
                <div className="flex items-center gap-1.5 border-b border-slate-800 pb-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSetupTab('local')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                      setupTab === 'local'
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    Method 1: 1-Click Local Bridge (Recommended)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupTab('tunnel')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                      setupTab === 'tunnel'
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    Method 2: Tunnel (Works Inside Frame Too)
                  </button>
                </div>

                {setupTab === 'local' ? (
                  <div className="space-y-2.5">
                    <div className="text-[11px] text-slate-300 leading-relaxed">
                      Modern Chrome blocks direct HTTPS requests to <code className="text-amber-300">11434</code> because Ollama does not send Chrome&apos;s <code className="text-emerald-300">Private-Network</code> header—even with <code className="text-slate-200">OLLAMA_ORIGINS=&quot;*&quot;</code>. Run this 1-click bridge on your PC (no Ollama restart needed) and open the app in a <strong>New Tab</strong>:
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadBridgeScript('win')}
                        className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Windows Bridge (.bat)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadBridgeScript('unix')}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold rounded-lg text-[11px] flex items-center gap-1.5 cursor-pointer border border-slate-700 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Mac/Linux Bridge (.sh)</span>
                      </button>
                    </div>

                    <div className="space-y-1.5 font-mono text-[10px]">
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 flex items-center justify-between gap-2">
                        <div className="truncate">
                          <span className="text-amber-300 mr-1.5">1-Line Node Bridge:</span>
                          <span className="text-emerald-300 select-all">{ONE_LINE_NODE_BRIDGE_CMD}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyCommand('bridge', ONE_LINE_NODE_BRIDGE_CMD)}
                          className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer shrink-0"
                        >
                          {copiedCmd === 'bridge' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800 flex items-center justify-between gap-2">
                        <div className="truncate">
                          <span className="text-slate-400 mr-1.5">Or Ollama Env (Win):</span>
                          <span className="text-slate-300 select-all">setx OLLAMA_ORIGINS &quot;*&quot;</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyCommand('win', 'setx OLLAMA_ORIGINS "*"')}
                          className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer shrink-0"
                        >
                          {copiedCmd === 'win' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    <p className="text-[10px] text-slate-400">
                      Once running, this page auto-detects <code className="text-emerald-300">http://localhost:11435</code> when you return to the tab (or click <strong>Connect</strong>).
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 font-mono text-[10px]">
                    <div className="font-sans font-semibold text-slate-200 flex items-center gap-1.5 text-[11px]">
                      <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Run any HTTPS tunnel (works inside frames &amp; across devices):</span>
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-emerald-300 select-all truncate">
                        cloudflared tunnel --url http://localhost:11434 --http-host-header=&quot;localhost:11434&quot;
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(
                            'cf',
                            'cloudflared tunnel --url http://localhost:11434 --http-host-header="localhost:11434"'
                          )
                        }
                        className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer shrink-0"
                      >
                        {copiedCmd === 'cf' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="bg-slate-900 p-2 rounded border border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-sky-300 select-all truncate">
                        ngrok http 11434 --host-header=&quot;localhost:11434&quot;
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCommand(
                            'ngrok',
                            'ngrok http 11434 --host-header="localhost:11434"'
                          )
                        }
                        className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer shrink-0"
                      >
                        {copiedCmd === 'ngrok' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="font-sans text-[10px] text-slate-400">
                      Paste the generated <code className="text-amber-300">https://...</code> tunnel URL into the box above and click <strong>Connect</strong>.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Connection Diagnostics */}
            {probes.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowDiagnostics((v) => !v)}
                  className="text-[10px] font-mono text-slate-400 hover:text-amber-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Activity className="w-3 h-3" />
                  <span>
                    {showDiagnostics ? 'Hide' : 'Show'} Connection Diagnostics ({probes.length} checks)
                  </span>
                </button>
                {showDiagnostics && (
                  <div className="mt-1.5 p-2 rounded-lg bg-slate-950 border border-slate-800 font-mono text-[10px] space-y-1">
                    {probes.map((p, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2">
                        <span className="text-slate-300 truncate">{p.target}</span>
                        <span
                          className={
                            p.status === 'ok'
                              ? 'text-emerald-400 shrink-0'
                              : p.status === 'skipped'
                              ? 'text-slate-500 shrink-0'
                              : 'text-amber-400 shrink-0'
                          }
                        >
                          {p.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
              {!isUser && (
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 mt-0.5 border border-amber-500/30">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[88%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                  isUser
                    ? 'bg-amber-500 text-slate-950 font-medium rounded-tr-xs shadow-sm'
                    : 'bg-slate-950 text-slate-200 border border-slate-800/90 rounded-tl-xs shadow-sm'
                }`}
              >
                {msg.isStreaming && !msg.text ? (
                  <div className="flex items-center gap-2 text-amber-400 font-mono text-[11px] py-1">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                    <span>
                      {selectedModel ? `${selectedModel} is reading app data...` : 'Thinking...'}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {msg.text.split('\n').map((line, lineIdx) => {
                      const trimmed = line.trim();
                      if (!trimmed) return <div key={lineIdx} className="h-1" />;

                      if (trimmed.startsWith('#### ')) {
                        return (
                          <h5 key={lineIdx} className="font-bold text-amber-300 text-xs mt-2 mb-0.5 flex items-center gap-1.5">
                            <ArrowRight className="w-3 h-3 text-amber-400" />
                            <span>{trimmed.replace('#### ', '')}</span>
                          </h5>
                        );
                      }
                      if (trimmed.startsWith('### ')) {
                        return (
                          <h4 key={lineIdx} className="font-bold text-amber-400 text-xs mt-2.5 mb-1 pb-1 border-b border-slate-800">
                            {trimmed.replace('### ', '')}
                          </h4>
                        );
                      }
                      if (trimmed.startsWith('## ')) {
                        return (
                          <h3 key={lineIdx} className="font-bold text-amber-400 text-sm mt-3 mb-1">
                            {trimmed.replace('## ', '')}
                          </h3>
                        );
                      }
                      if (trimmed.startsWith('* ') || trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
                        const bulletContent = trimmed.replace(/^[\*\-•]\s*/, '');
                        return (
                          <div key={lineIdx} className="flex items-start gap-1.5 ml-1">
                            <span className="text-amber-400 leading-tight">•</span>
                            <span className="flex-1">{renderInlineBold(bulletContent)}</span>
                          </div>
                        );
                      }
                      if (/^\d+\.\s/.test(trimmed)) {
                        return (
                          <div key={lineIdx} className="font-medium text-slate-100 mt-1.5">
                            {renderInlineBold(trimmed)}
                          </div>
                        );
                      }

                      return (
                        <p key={lineIdx} className="leading-relaxed">
                          {renderInlineBold(line)}
                        </p>
                      );
                    })}
                  </div>
                )}

                <div
                  className={`mt-2.5 pt-1.5 border-t ${
                    isUser ? 'border-amber-600/30 text-slate-800' : 'border-slate-800/80 text-slate-500'
                  } flex items-center justify-between text-[10px] gap-2`}
                >
                  <div className="flex items-center gap-2 font-mono">
                    <span>{msg.timestamp}</span>
                    {!isUser && msg.modelUsed && (
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-900 border border-slate-800 text-slate-400">
                        {msg.modelUsed}
                      </span>
                    )}
                  </div>
                  {!isUser && !msg.isStreaming && msg.text && (
                    <button
                      onClick={() => handleCopyText(msg.id, msg.text)}
                      className="ml-3 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer flex items-center gap-1"
                      title="Copy response"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span className="text-[10px] text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span className="text-[10px]">Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {isUser && (
                <div className="w-7 h-7 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center shrink-0 mt-0.5 border border-slate-700">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts Carousel covering ALL app modules */}
      <div className="px-4 py-2 bg-slate-950/70 border-t border-slate-800/80 overflow-x-auto flex items-center gap-1.5 no-scrollbar">
        <span className="text-[10px] text-amber-400 whitespace-nowrap font-mono font-bold flex items-center gap-1 mr-1">
          <Brain className="w-3 h-3" /> Ask About App:
        </span>
        {QUICK_APP_PROMPTS.map((prompt, idx) => (
          <button
            key={idx}
            onClick={() => handleSendMessage(prompt)}
            disabled={isLoading}
            className="px-2.5 py-1 text-[11px] bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white rounded-lg whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <div className="p-3 bg-slate-950 border-t border-slate-800">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          <textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isOllamaOnline
                ? `Ask ${selectedModel} about jobs, stock, dies, quotations, or daybook...`
                : 'Ask about jobs, stock, quotations, or daybook...'
            }
            rows={1}
            disabled={isLoading}
            className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none max-h-24 disabled:opacity-50"
          />
          {isLoading ? (
            <button
              type="button"
              onClick={handleStopGeneration}
              className="p-2.5 bg-rose-500 hover:bg-rose-400 text-white font-bold rounded-xl transition-colors cursor-pointer shrink-0 shadow-sm flex items-center justify-center"
              title="Stop generation"
            >
              <Square className="w-4 h-4 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="p-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-40 text-slate-950 font-bold rounded-xl transition-colors cursor-pointer shrink-0 shadow-sm flex items-center justify-center"
              title="Send query"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
