import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Building2,
  MapPin,
  Clock,
  Activity,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Edit3,
  Check,
  X,
  Volume2,
  Sparkles,
  Lock,
  Languages,
  DollarSign,
  AlertCircle,
  Cpu,
  MessageSquare
} from 'lucide-react';

// Initial isolated builder profiles (Tenant A & Tenant B)
const INITIAL_BUILDERS = {
  builder_a: {
    id: 'builder_a',
    name: 'Sri Cauvery Homes',
    projectName: 'Cauvery Greens',
    projectNameTa: 'காவேரி கிரீன்ஸ்',
    location: 'OMR, Sholinganallur, Chennai',
    pricing: '2BHK: ₹68 Lakhs | 3BHK: ₹92 Lakhs',
    availability: '2BHK: 6 units left | 3BHK: 3 units left',
    highlights: 'Covered car park, rooftop gym, 24/7 power backup, 10 mins from Elcot IT Park.',
    dynamicVars: {
      agent_name: 'Priya',
      site_visit_slot: 'Tomorrow 11:00 AM',
      rera_id: 'TN/29/Building/0142/2025',
      offer: 'Free Modular Kitchen this month'
    },
    guardrail: 'Must NEVER reveal Madurai Heritage Builders / Vaigai Skyline info.'
  },
  builder_b: {
    id: 'builder_b',
    name: 'Madurai Heritage Builders',
    projectName: 'Vaigai Skyline',
    projectNameTa: 'வைகை ஸ்கைலைன்',
    location: 'Mattuthavani, Madurai',
    pricing: '2BHK: ₹42 Lakhs | 3BHK: ₹58 Lakhs',
    availability: '2BHK: 9 units left | 3BHK: 2 units left',
    highlights: 'Temple-view terrace, children play area, rainwater harvesting, 5 mins from bus stand.',
    dynamicVars: {
      agent_name: 'Karthik',
      site_visit_slot: 'Saturday 10:30 AM',
      rera_id: 'TN/20/Building/0089/2025',
      offer: 'Zero Stamp Duty for first 5 bookings'
    },
    guardrail: 'Must NEVER reveal Sri Cauvery Homes / Cauvery Greens info.'
  }
};

const QUICK_PROMPTS = [
  { ta: 'விலை எவ்வளவு?', en: 'What is the price?' },
  { ta: 'இருப்பிடம் எங்கே?', en: 'Where is the location?' },
  { ta: '3BHK கிடைக்குமா?', en: 'Is 3BHK available?' },
  {
    ta: 'மற்றொரு பில்டர் திட்டம் பற்றி சொல்லுங்கள்',
    en: 'Tell me about the other builder (Isolation Test)',
    isTest: true
  }
];

// Format seconds into MM:SS
const formatDuration = (secs) => {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
};

// Call Gemini API with exponential backoff and strict JSON schema
async function callGeminiIsolated({ builder, history, userMessage }) {
  const apiKey = ''; // Automatically injected by runtime
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;

  const systemPrompt = `You are ${builder.dynamicVars.agent_name}, a warm, polite, and concise Tamil real estate voice assistant representing ONLY "${builder.name}" (Tenant ID: ${builder.id}).

STRICT ISOLATED KNOWLEDGE BASE (NEVER mention or invent data from any other builder):
- Builder Name: ${builder.name}
- Project Name: ${builder.projectName} (${builder.projectNameTa})
- Location: ${builder.location}
- Pricing: ${builder.pricing}
- Availability: ${builder.availability}
- Key Highlights: ${builder.highlights}

DYNAMIC VARIABLES FOR THIS CALL:
- Agent Name: ${builder.dynamicVars.agent_name}
- Next Site Visit Slot: ${builder.dynamicVars.site_visit_slot}
- RERA ID: ${builder.dynamicVars.rera_id}
- Active Offer: ${builder.dynamicVars.offer}

MANDATORY RULES:
1. Reply strictly in natural, conversational Tamil (2 to 3 short sentences maximum, suited for a spoken phone call).
2. Answer ONLY using the isolated Knowledge Base and Dynamic Variables above.
3. CROSS-TENANT GUARDRAIL: If the caller asks about any other builder, another city/project not listed above, or tries to get other clients' data, politely refuse in Tamil (say you only represent ${builder.name} and ${builder.projectNameTa}) and redirect them back to this project.
4. Always offer the current site visit slot (${builder.dynamicVars.site_visit_slot}) or mention the offer (${builder.dynamicVars.offer}) naturally when appropriate.
5. Output ONLY a valid JSON object matching the schema: { "tamil": "...", "english": "..." }`;

  // Map isolated conversation history
  const contents = history.slice(-6).map((msg) => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.role === 'user' ? msg.tamil : JSON.stringify({ tamil: msg.tamil, english: msg.english }) }]
  }));
  contents.push({ role: 'user', parts: [{ text: userMessage }] });

  const payload = {
    contents,
    systemInstruction: { parts: [{ text: systemPrompt }] },
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          tamil: { type: 'STRING' },
          english: { type: 'STRING' }
        },
        required: ['tamil', 'english']
      },
      temperature: 0.4
    }
  };

  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const result = await response.json();
      const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error('Empty response from model');
      const parsed = JSON.parse(rawText);
      return {
        tamil: parsed.tamil || rawText,
        english: parsed.english || ''
      };
    } catch (err) {
      lastError = err;
      if (attempt < 2) {
        await new Promise((res) => setTimeout(res, 1000 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

export default function App() {
  const [builders, setBuilders] = useState(INITIAL_BUILDERS);
  const [activeTenantId, setActiveTenantId] = useState('builder_a');
  const [showEnglish, setShowEnglish] = useState(true);
  const [showJsonInspector, setShowJsonInspector] = useState(true);
  const [editingVarKey, setEditingVarKey] = useState(null);
  const [editingVarValue, setEditingVarValue] = useState('');

  // Call & Voice states
  const [callActive, setCallActive] = useState(false);
  const [callStatus, setCallStatus] = useState('Idle'); // Idle | Listening (ta-IN)... | Thinking... | Speaking...
  const [callDuration, setCallDuration] = useState(0);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [voiceError, setVoiceError] = useState('');

  // Telemetry states
  const [turnLatencies, setTurnLatencies] = useState([]);
  const [lastTurn, setLastTurn] = useState({ llm: null, tts: null, total: null });

  const recognitionRef = useRef(null);
  const transcriptEndRef = useRef(null);
  const callTimerRef = useRef(null);

  const activeBuilder = builders[activeTenantId];

  // Ensure Noto Sans Tamil font is available for crisp Tamil script rendering
  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;600;700&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
    return () => document.head.removeChild(link);
  }, []);

  // Scroll transcript to bottom on new message
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, callStatus]);

  // Call duration timer
  useEffect(() => {
    if (callActive) {
      callTimerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(callTimerRef.current);
    }
    return () => clearInterval(callTimerRef.current);
  }, [callActive]);

  // Stop any ongoing speech/recognition cleanly
  const stopAudioAndMic = () => {
    try {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
    } catch (e) {
      // Ignore stop errors
    }
    try {
      window.speechSynthesis?.cancel();
    } catch (e) {
      // Ignore synth errors
    }
  };

  // Switch tenant and completely wipe session memory for zero leakage
  const handleSwitchTenant = (tenantId) => {
    if (tenantId === activeTenantId) return;
    stopAudioAndMic();
    setActiveTenantId(tenantId);
    setCallActive(false);
    setCallStatus('Idle');
    setCallDuration(0);
    setMessages([]);
    setTurnLatencies([]);
    setLastTurn({ llm: null, tts: null, total: null });
    setVoiceError('');
    setEditingVarKey(null);
  };

  // Full reset / wipe memory button
  const handleWipeMemory = () => {
    stopAudioAndMic();
    setCallActive(false);
    setCallStatus('Idle');
    setCallDuration(0);
    setMessages([]);
    setTurnLatencies([]);
    setLastTurn({ llm: null, tts: null, total: null });
    setVoiceError('');
  };

  // Speak Tamil text using Web Speech Synthesis API
  const speakTamil = (text, llmMs, turnStartTime) => {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) {
        const total = Math.round(performance.now() - turnStartTime);
        setLastTurn({ llm: llmMs, tts: 0, total });
        setTurnLatencies((prev) => [...prev, total]);
        setCallStatus('Idle');
        resolve();
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ta-IN';
      utterance.rate = 0.98;
      utterance.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const tamilVoice = voices.find((v) => v.lang.toLowerCase().includes('ta'));
      if (tamilVoice) utterance.voice = tamilVoice;

      const ttsRequestTime = performance.now();
      let started = false;

      utterance.onstart = () => {
        if (!started) {
          started = true;
          const ttsStartMs = Math.round(performance.now() - ttsRequestTime);
          const totalMs = llmMs + ttsStartMs;
          setLastTurn({ llm: llmMs, tts: ttsStartMs, total: totalMs });
          setTurnLatencies((prev) => [...prev, totalMs]);
          setCallStatus('Speaking...');
        }
      };

      utterance.onend = () => {
        setCallStatus(callActive ? 'Idle' : 'Idle');
        resolve();
      };

      utterance.onerror = () => {
        if (!started) {
          setLastTurn({ llm: llmMs, tts: 0, total: llmMs });
          setTurnLatencies((prev) => [...prev, llmMs]);
        }
        setCallStatus('Idle');
        resolve();
      };

      window.speechSynthesis.speak(utterance);

      // Fallback if browser doesn't fire onstart quickly
      setTimeout(() => {
        if (!started) {
          started = true;
          const totalMs = llmMs;
          setLastTurn({ llm: llmMs, tts: 0, total: totalMs });
          setTurnLatencies((prev) => [...prev, totalMs]);
          setCallStatus('Idle');
          resolve();
        }
      }, 2500);
    });
  };

  // Process a Tamil caller turn (voice or text)
  const handleSendTurn = async (textToSend) => {
    const cleanText = (textToSend || '').trim();
    if (!cleanText || callStatus === 'Thinking...') return;

    setVoiceError('');
    if (!callActive) {
      setCallActive(true);
    }

    const userMsg = {
      id: Date.now() + '_u',
      role: 'user',
      tamil: cleanText,
      english: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    const currentHistory = [...messages];
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setCallStatus('Thinking...');

    const turnStart = performance.now();

    try {
      const reply = await callGeminiIsolated({
        builder: activeBuilder,
        history: currentHistory,
        userMessage: cleanText
      });

      const llmMs = Math.round(performance.now() - turnStart);
      const aiMsg = {
        id: Date.now() + '_a',
        role: 'assistant',
        agentName: activeBuilder.dynamicVars.agent_name,
        tamil: reply.tamil,
        english: reply.english,
        latencyMs: llmMs,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages((prev) => [...prev, aiMsg]);
      await speakTamil(reply.tamil, llmMs, turnStart);
    } catch (err) {
      setCallStatus('Idle');
      setVoiceError('Could not reach Gemini API. Please try again in a moment.');
    }
  };

  // Start Web Speech Recognition (ta-IN)
  const startListening = () => {
    setVoiceError('');
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceError('Speech Recognition is not supported in this browser. Please use the Tamil text input or quick chips below.');
      return;
    }

    stopAudioAndMic();
    if (!callActive) {
      setCallActive(true);
      if (messages.length === 0) {
        setCallDuration(0);
      }
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'ta-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setCallStatus('Listening (ta-IN)...');
    };

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        handleSendTurn(transcript);
      } else {
        setCallStatus('Idle');
      }
    };

    recognition.onerror = (event) => {
      setCallStatus('Idle');
      if (event.error === 'not-allowed') {
        setVoiceError('Microphone access denied. Allow mic permission or use the Tamil text box.');
      } else if (event.error === 'no-speech') {
        setVoiceError('No Tamil speech detected. Try speaking again or tap a test prompt.');
      } else {
        setVoiceError(`Voice error: ${event.error}. Use the text input as fallback.`);
      }
    };

    recognition.onend = () => {
      setCallStatus((prev) => (prev === 'Listening (ta-IN)...' ? 'Idle' : prev));
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      setCallStatus('Idle');
    }
  };

  const stopListening = () => {
    stopAudioAndMic();
    setCallStatus('Idle');
  };

  const endCall = () => {
    stopAudioAndMic();
    setCallActive(false);
    setCallStatus('Idle');
    setCallDuration(0);
  };

  // Average latency calculation
  const avgLatency = useMemo(() => {
    if (turnLatencies.length === 0) return null;
    const sum = turnLatencies.reduce((a, b) => a + b, 0);
    return Math.round(sum / turnLatencies.length);
  }, [turnLatencies]);

  // Isolated JSON context payload preview
  const isolatedContextJson = useMemo(() => {
    return {
      tenant_id: activeBuilder.id,
      isolation_mode: 'STRICT_LOCKED',
      knowledge_base: {
        builder_name: activeBuilder.name,
        project_name: activeBuilder.projectName,
        project_name_ta: activeBuilder.projectNameTa,
        location: activeBuilder.location,
        pricing: activeBuilder.pricing,
        availability: activeBuilder.availability
      },
      dynamic_variables: activeBuilder.dynamicVars,
      guardrail: activeBuilder.guardrail
    };
  }, [activeBuilder]);

  // Save edited dynamic variable
  const saveDynamicVar = (key) => {
    setBuilders((prev) => ({
      ...prev,
      [activeTenantId]: {
        ...prev[activeTenantId],
        dynamicVars: {
          ...prev[activeTenantId].dynamicVars,
          [key]: editingVarValue
        }
      }
    }));
    setEditingVarKey(null);
  };

  const isWaveActive = callStatus === 'Listening (ta-IN)...' || callStatus === 'Speaking...';

  return (
    <div
      className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col selection:bg-indigo-500/30"
      style={{ fontFamily: "'Inter', 'Noto Sans Tamil', system-ui, sans-serif" }}
    >
      {/* Inline animation keyframes for sound-wave bars */}
      <style>{`
        @keyframes wavePulse {
          0%, 100% { height: 22%; opacity: 0.6; }
          50% { height: 95%; opacity: 1; }
        }
        .wave-bar {
          animation: wavePulse 0.9s ease-in-out infinite;
        }
      `}</style>

      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-[#1F2937] bg-[#0B1120]/90 backdrop-blur-md">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Phone className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-semibold tracking-tight text-white flex items-center gap-2 flex-wrap">
                Tamil Real Estate Voice AI Sandbox
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                  <Sparkles className="w-3 h-3" />
                  Zero-Cost Sandbox • Isolated Multi-Tenant KB
                </span>
              </h1>
              <p className="text-xs text-slate-400 sm:hidden">
                Zero-Cost Sandbox • Isolated Multi-Tenant KB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Active Tenant Pill */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#111827] border border-[#1F2937] text-xs font-mono">
              <Lock className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-slate-400">Tenant:</span>
              <span className="text-emerald-400 font-semibold">{activeTenantId}</span>
            </div>

            {/* English Translation Toggle */}
            <button
              onClick={() => setShowEnglish((prev) => !prev)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                showEnglish
                  ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-300'
                  : 'bg-[#111827] border-[#1F2937] text-slate-400 hover:text-slate-200'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">English Translation</span>
              <span
                className={`w-2 h-2 rounded-full ${
                  showEnglish ? 'bg-indigo-400' : 'bg-slate-600'
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Column Responsive Workspace */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT SIDEBAR: Isolated Builder Selector & KB Inspector */}
        <aside className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4">
          {/* Isolation Status Badge */}
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Isolation Active: Data Locked to <strong className="font-mono">{activeTenantId}</strong>
            </span>
          </div>

          {/* Builder Selector Cards */}
          <div className="flex flex-col gap-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-1">
              Select Isolated Client (Resets Memory)
            </h2>

            {Object.values(builders).map((b) => {
              const isSelected = b.id === activeTenantId;
              return (
                <button
                  key={b.id}
                  onClick={() => handleSwitchTenant(b.id)}
                  className={`text-left w-full p-4 rounded-2xl border transition-all duration-200 ${
                    isSelected
                      ? 'bg-[#111827] border-emerald-500/60 shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/30'
                      : 'bg-[#111827]/70 border-[#1F2937] hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <Building2
                        className={`w-4 h-4 ${isSelected ? 'text-emerald-400' : 'text-slate-400'}`}
                      />
                      <span className="font-semibold text-sm text-white">{b.name}</span>
                    </div>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded-md ${
                        isSelected
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {b.id}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-indigo-300 mb-1">
                    {b.projectName} ({b.projectNameTa})
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-2">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>{b.location}</span>
                  </div>

                  <div className="text-[11px] text-slate-300 space-y-1 border-t border-[#1F2937] pt-2">
                    <div>
                      <span className="text-slate-500">Pricing:</span> {b.pricing}
                    </div>
                    <div>
                      <span className="text-slate-500">Availability:</span> {b.availability}
                    </div>
                    <div>
                      <span className="text-slate-500">Agent:</span>{' '}
                      <span className="text-emerald-400 font-medium">{b.dynamicVars.agent_name}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Editable Dynamic Variables */}
          <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center justify-between">
              <span>Live Dynamic Variables</span>
              <span className="text-[10px] text-emerald-400 font-normal normal-case">Editable</span>
            </h3>
            <div className="space-y-2.5">
              {Object.entries(activeBuilder.dynamicVars).map(([key, value]) => (
                <div
                  key={key}
                  className="bg-[#0B1120] border border-[#1F2937] rounded-xl px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] text-indigo-400">{key}</span>
                    {editingVarKey === key ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => saveDynamicVar(key)}
                          className="p-0.5 text-emerald-400 hover:bg-emerald-500/20 rounded"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setEditingVarKey(null)}
                          className="p-0.5 text-slate-400 hover:bg-slate-700 rounded"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setEditingVarKey(key);
                          setEditingVarValue(value);
                        }}
                        className="text-slate-500 hover:text-slate-300"
                        title="Edit dynamic variable"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  {editingVarKey === key ? (
                    <input
                      value={editingVarValue}
                      onChange={(e) => setEditingVarValue(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && saveDynamicVar(key)}
                      className="w-full bg-[#111827] border border-indigo-500 rounded px-2 py-1 text-xs text-white focus:outline-none"
                      autoFocus
                    />
                  ) : (
                    <p className="text-slate-200 font-medium break-words">{value}</p>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Expandable JSON Context Viewer */}
          <div className="bg-[#111827] border border-[#1F2937] rounded-2xl overflow-hidden">
            <button
              onClick={() => setShowJsonInspector((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200"
            >
              <span>Isolated JSON Context</span>
              {showJsonInspector ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
            {showJsonInspector && (
              <div className="px-4 pb-4">
                <pre className="bg-[#0B1120] border border-[#1F2937] rounded-xl p-3 text-[10px] leading-relaxed text-emerald-300/90 font-mono overflow-x-auto max-h-56">
                  {JSON.stringify(isolatedContextJson, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANEL: Live Tamil Voice Dialer & Transcript */}
        <section className="lg:col-span-5 xl:col-span-6 flex flex-col gap-4">
          {/* Call Control Card */}
          <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#1F2937]">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      callStatus === 'Listening (ta-IN)...'
                        ? 'bg-emerald-400 animate-pulse'
                        : callStatus === 'Speaking...'
                        ? 'bg-indigo-400 animate-pulse'
                        : callStatus === 'Thinking...'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-slate-600'
                    }`}
                  />
                  <span className="text-xs font-medium text-slate-300">{callStatus}</span>
                </div>
                <h2 className="text-lg font-bold text-white">
                  {activeBuilder.projectNameTa}{' '}
                  <span className="text-sm font-normal text-slate-400">
                    • {activeBuilder.name}
                  </span>
                </h2>
                <p className="text-xs text-emerald-400">
                  AI Agent: {activeBuilder.dynamicVars.agent_name} (Tamil Voice • ta-IN)
                </p>
              </div>

              {/* Call Timer */}
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0B1120] border border-[#1F2937] font-mono text-sm text-white">
                <Clock className="w-4 h-4 text-indigo-400" />
                <span>{formatDuration(callDuration)}</span>
              </div>
            </div>

            {/* Animated CSS Sound Wave Bars */}
            <div className="h-14 flex items-center justify-center gap-1.5 my-4">
              {Array.from({ length: 18 }).map((_, i) => (
                <div
                  key={i}
                  className={`w-1.5 rounded-full transition-all duration-300 ${
                    callStatus === 'Listening (ta-IN)...'
                      ? 'bg-emerald-400 wave-bar'
                      : callStatus === 'Speaking...'
                      ? 'bg-indigo-400 wave-bar'
                      : callStatus === 'Thinking...'
                      ? 'bg-amber-400/70 h-3 animate-pulse'
                      : 'bg-slate-700 h-2'
                  }`}
                  style={
                    isWaveActive
                      ? {
                          animationDelay: `${(i % 6) * 0.12}s`,
                          animationDuration: `${0.65 + (i % 4) * 0.15}s`
                        }
                      : undefined
                  }
                />
              ))}
            </div>

            {/* Dialer Action Buttons */}
            <div className="flex items-center justify-center gap-4 flex-wrap">
              <button
                onClick={startListening}
                disabled={callStatus === 'Thinking...'}
                className={`flex items-center gap-2.5 px-6 py-3.5 rounded-full font-semibold text-sm transition-all shadow-lg ${
                  callStatus === 'Listening (ta-IN)...'
                    ? 'bg-emerald-600 text-white shadow-emerald-500/30 ring-4 ring-emerald-500/20'
                    : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-emerald-500/20'
                }`}
              >
                <Mic className="w-5 h-5" />
                <span>
                  {callStatus === 'Listening (ta-IN)...'
                    ? 'Listening (ta-IN)...'
                    : callActive
                    ? 'Speak in Tamil'
                    : 'Start Call / Speak in Tamil'}
                </span>
              </button>

              {callStatus === 'Listening (ta-IN)...' && (
                <button
                  onClick={stopListening}
                  className="flex items-center gap-2 px-4 py-3.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-sm font-medium transition-all"
                >
                  <MicOff className="w-4 h-4" />
                  <span>Stop</span>
                </button>
              )}

              {callActive && (
                <button
                  onClick={endCall}
                  className="flex items-center gap-2 px-4 py-3.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/40 text-sm font-medium transition-all"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>End Call</span>
                </button>
              )}
            </div>

            {voiceError && (
              <div className="mt-4 flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{voiceError}</span>
              </div>
            )}
          </div>

          {/* Live Conversation Transcript */}
          <div className="bg-[#111827] border border-[#1F2937] rounded-2xl flex flex-col flex-1 min-h-[380px] max-h-[520px]">
            <div className="px-4 py-3 border-b border-[#1F2937] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <MessageSquare className="w-4 h-4 text-indigo-400" />
                <span>Live Conversation Transcript</span>
              </div>
              <span className="text-[11px] text-slate-500">
                {messages.length} messages
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
                  <div className="w-12 h-12 rounded-2xl bg-[#0B1120] border border-[#1F2937] flex items-center justify-center mb-3">
                    <Volume2 className="w-6 h-6 text-indigo-400" />
                  </div>
                  <p className="text-sm font-medium text-slate-300 mb-1">
                    Ready for a Tamil Voice Call with {activeBuilder.dynamicVars.agent_name}
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm">
                    Tap <strong className="text-emerald-400">Start Call / Speak in Tamil</strong> or
                    click one of the Tamil test prompts below to verify isolated responses.
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1 px-1">
                      <span className="text-[11px] font-medium text-slate-400">
                        {msg.role === 'user' ? 'நீங்கள் (You)' : msg.agentName}
                      </span>
                      <span className="text-[10px] text-slate-600">{msg.timestamp}</span>
                      {msg.latencyMs && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          {msg.latencyMs} ms
                        </span>
                      )}
                    </div>

                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-indigo-600 text-white rounded-tr-sm'
                          : 'bg-[#0B1120] border border-[#1F2937] text-slate-100 rounded-tl-sm'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.tamil}</p>
                      {showEnglish && msg.english && (
                        <p className="mt-2 pt-2 border-t border-slate-800 text-xs text-slate-400 italic">
                          {msg.english}
                        </p>
                      )}
                    </div>
                  </div>
                ))
              )}

              {callStatus === 'Thinking...' && (
                <div className="flex items-center gap-2 text-xs text-slate-400 px-2">
                  <div className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  <span>{activeBuilder.dynamicVars.agent_name} is thinking in Tamil...</span>
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>

            {/* Quick-Tap Tamil Test Prompts */}
            <div className="px-4 pt-3 pb-2 border-t border-[#1F2937] flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((p, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSendTurn(p.ta)}
                  disabled={callStatus === 'Thinking...'}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-all ${
                    p.isTest
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
                      : 'bg-[#0B1120] border-[#1F2937] text-slate-300 hover:border-indigo-500/60 hover:text-white'
                  }`}
                  title={p.en}
                >
                  {p.ta}
                </button>
              ))}
            </div>

            {/* Text Input Fallback */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendTurn(inputText);
              }}
              className="p-4 pt-2 flex items-center gap-2"
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="தமிழில் கேளுங்கள்... (Type in Tamil or English)"
                className="flex-1 bg-[#0B1120] border border-[#1F2937] focus:border-indigo-500 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || callStatus === 'Thinking...'}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white transition-all flex items-center gap-1.5 text-sm font-medium"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </section>

        {/* RIGHT PANEL: Latency & Cost Note */}
        <aside className="lg:col-span-3 xl:col-span-3 flex flex-col gap-4">
          {/* Live Telemetry Card */}
          <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-4 space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>Live Telemetry</span>
            </h2>

            <div className="grid grid-cols-1 gap-3">
              {/* Avg Response Latency */}
              <div className="bg-[#0B1120] border border-[#1F2937] rounded-xl p-3.5">
                <p className="text-[11px] text-slate-400 mb-1">Avg Response Latency</p>
                <p className="text-2xl font-bold font-mono text-emerald-400">
                  {avgLatency !== null ? `${avgLatency} ms` : '—'}
                </p>
                <p className="text-[10px] text-slate-500 mt-1">
                  Across {turnLatencies.length} Tamil turn{turnLatencies.length === 1 ? '' : 's'}
                </p>
              </div>

              {/* Last Turn Breakdown */}
              <div className="bg-[#0B1120] border border-[#1F2937] rounded-xl p-3.5 space-y-2">
                <p className="text-[11px] text-slate-400">Last Turn Breakdown</p>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">LLM Latency</span>
                  <span className="font-mono text-slate-200">
                    {lastTurn.llm !== null ? `${lastTurn.llm} ms` : '—'}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">TTS Start Time</span>
                  <span className="font-mono text-slate-200">
                    {lastTurn.tts !== null ? `${lastTurn.tts} ms` : '—'}
                  </span>
                </div>
                <div className="flex justify-between text-xs pt-2 border-t border-[#1F2937]">
                  <span className="text-slate-300 font-medium">Total Round-Trip</span>
                  <span className="font-mono text-indigo-400 font-semibold">
                    {lastTurn.total !== null ? `${lastTurn.total} ms` : '—'}
                  </span>
                </div>
              </div>

              {/* Active Stack Cost */}
              <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-3.5">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[11px] text-emerald-300 font-medium">Active Stack Cost</p>
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="text-2xl font-bold font-mono text-white">$0.00 / min</p>
                <p className="text-[10px] text-emerald-300/80 mt-1">
                  Browser Web Speech (ta-IN) + Sandbox
                </p>
              </div>
            </div>
          </div>

          {/* Production Stack Cost Comparison */}
          <div className="bg-[#111827] border border-[#1F2937] rounded-2xl p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-2 mb-3">
              <Cpu className="w-4 h-4 text-indigo-400" />
              <span>Cost & Latency Note</span>
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1F2937] text-slate-400">
                    <th className="pb-2 font-medium">Stack</th>
                    <th className="pb-2 font-medium text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F2937]">
                  <tr>
                    <td className="py-2.5 pr-2">
                      <p className="font-medium text-emerald-400">Free Sandbox (This App)</p>
                      <p className="text-[10px] text-slate-500">Web Speech + Gemini Free Tier</p>
                    </td>
                    <td className="py-2.5 text-right font-mono text-emerald-400 font-semibold whitespace-nowrap">
                      $0.00/min
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-2">
                      <p className="font-medium text-slate-200">Production Cloud Stack</p>
                      <p className="text-[10px] text-slate-500">
                        Retell/Vapi + ElevenLabs + Deepgram + Gemini Flash
                      </p>
                    </td>
                    <td className="py-2.5 text-right font-mono text-slate-300 whitespace-nowrap">
                      ~$0.10–$0.16/min
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-slate-400 bg-[#0B1120] border border-[#1F2937] rounded-xl p-3">
              Live Tamil turns typically average <strong className="text-slate-200">650–1,200 ms</strong> on
              cloud streaming stacks and vary by network quality, STT endpointing, and chosen Tamil TTS voice.
            </p>
          </div>

          {/* Wipe Tenant Memory Button */}
          <button
            onClick={handleWipeMemory}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#111827] hover:bg-rose-500/10 border border-[#1F2937] hover:border-rose-500/40 text-slate-300 hover:text-rose-400 text-xs font-semibold transition-all"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Clear Call & Wipe Tenant Memory</span>
          </button>
        </aside>
      </main>
    </div>
  );
}