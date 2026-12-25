import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MicOff, Send, Square, Volume2, VolumeX } from 'lucide-react';
import { streamChatRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useVoice } from '../hooks/useVoice';
import { FuturisticCanvas } from '../components/ui/FuturisticCanvas';
import { GoldGyroCenter } from '../components/ui/GoldGyroCenter';
import { MarkdownRenderer } from '../components/chat/MarkdownRenderer';

export function VoicePage() {
  const { user, provider } = useAuth();
  const voice = useVoice({ lang: user?.language || 'en-US' });

  const [conversationId, setConversationId] = useState(null);
  const [lastUserText, setLastUserText] = useState('');
  const [assistantText, setAssistantText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [error, setError] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [continuous, setContinuous] = useState(false);
  const [manualInput, setManualInput] = useState('');

  const abortRef = useRef(null);
  const continuousRef = useRef(false);
  continuousRef.current = continuous;

  const statusLabel = voice.isListening
    ? 'LISTENING'
    : isThinking
      ? 'THINKING'
      : voice.isSpeaking
        ? 'SPEAKING'
        : 'STANDBY';

  const statusColor = voice.isListening
    ? '#f5c518'
    : isThinking
      ? '#d4a017'
      : voice.isSpeaking
        ? '#52c48a'
        : '#a8a391';

  const handlePrompt = useCallback(
    async (text) => {
      const prompt = (text || '').trim();
      if (!prompt) return;

      setError('');
      setLastUserText(prompt);
      setAssistantText('');
      setIsThinking(true);
      voice.stopSpeaking();

      const controller = new AbortController();
      abortRef.current = controller;
      let collected = '';

      try {
        await streamChatRequest(
          {
            conversationId: conversationId || undefined,
            message: prompt,
            personalityMode: user?.activePersonality || 'normal',
          },
          {
            signal: controller.signal,
            onEvent(event, payload) {
              if (event === 'meta' && payload.conversation?.id) {
                setConversationId(payload.conversation.id);
              } else if (event === 'delta') {
                collected += payload.content;
                setAssistantText(collected);
              } else if (event === 'done') {
                collected = payload.assistantMessage?.content || collected;
                setAssistantText(collected);
              } else if (event === 'error') {
                setError(payload.message || 'AI provider returned an error.');
              }
            },
          },
        );

        setIsThinking(false);
        if (collected && autoSpeak) {
          voice.speak(collected, {
            onEnd: () => {
              if (continuousRef.current && voice.sttSupported) {
                voice.startListening(handlePrompt);
              }
            },
          });
        }
      } catch (err) {
        setIsThinking(false);
        if (err.name !== 'AbortError') {
          setError(err.message || 'Could not reach assistant.');
        }
      } finally {
        abortRef.current = null;
      }
    },
    [conversationId, user?.activePersonality, autoSpeak, voice],
  );

  const handleMicToggle = () => {
    if (voice.isListening) {
      voice.stopListening();
    } else if (voice.isSpeaking) {
      voice.stopSpeaking();
      voice.startListening(handlePrompt);
    } else if (isThinking) {
      abortRef.current?.abort();
      setIsThinking(false);
    } else {
      voice.startListening(handlePrompt);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const val = manualInput.trim();
    if (!val) return;
    setManualInput('');
    handlePrompt(val);
  };

  return (
    <div className="relative min-h-[calc(100dvh-64px)] overflow-hidden bg-[#030302] px-4 py-8 md:px-10">
      {/* Cinematic backdrop + 60fps canvas */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src="/hub-city.jpg"
          alt=""
          className="ken-burns-bg h-full w-full object-cover opacity-[0.26] select-none"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(3,3,2,0.3) 0%, rgba(3,3,2,0.88) 74%, #030302 100%)',
          }}
        />
      </div>
      <FuturisticCanvas />

      <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center gap-6">
        {/* Header status readout */}
        <div className="text-center">
          <div className="inline-flex items-center gap-2 border border-[#f5c518]/30 bg-[#0c0b08]/90 px-3.5 py-1 font-mono text-[11px] uppercase tracking-[0.2em]">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: statusColor }}
            />
            <span style={{ color: statusColor }}>{statusLabel}</span>
          </div>
          <h1 className="font-display mt-3 text-4xl font-bold uppercase tracking-[0.06em] text-[#f5f3ed] sm:text-5xl">
            Voice <span className="text-[#f5c518]">Assistant</span>
          </h1>
          <p className="mt-1 text-xs text-[#a8a391]">
            Speak directly to {user?.assistantName || 'LOK'} — powered by{' '}
            {provider?.configured ? provider.model : 'unconfigured AI'}
          </p>
        </div>

        {/* Center reactive 3D gold triangle gyroscope */}
        <button
          type="button"
          onClick={handleMicToggle}
          className="group relative flex flex-col items-center focus:outline-none"
          aria-label={voice.isListening ? 'Stop listening' : 'Start listening'}
        >
          <GoldGyroCenter className="h-56 w-56 sm:h-64 sm:w-64" />
          {/* Live audio equalizer bars when listening or speaking */}
          <div className="mt-2 flex h-7 items-end gap-1.5" aria-hidden="true">
            {[0.05, 0.25, 0.5, 0.15, 0.65, 0.35, 0.1, 0.55, 0.4, 0.2, 0.6, 0.3].map((d, i) => (
              <span
                key={i}
                className={`w-1.5 transition-all duration-200 ${
                  voice.isListening || voice.isSpeaking ? 'signal-bar' : 'opacity-25'
                }`}
                style={{
                  height: voice.isListening || voice.isSpeaking ? `${12 + (i % 4) * 5}px` : '4px',
                  backgroundColor: voice.isSpeaking ? '#52c48a' : '#f5c518',
                  animationDelay: `${d}s`,
                  animationDuration: `${0.7 + (i % 3) * 0.22}s`,
                }}
              />
            ))}
          </div>
        </button>

        {/* Big thumb-friendly primary voice action controls */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleMicToggle}
            className="gold-btn hud-chamfer-sm inline-flex h-12 min-w-[200px] items-center justify-center gap-2.5 px-6 text-sm"
          >
            {voice.isListening ? (
              <>
                <MicOff className="h-4 w-4" strokeWidth={2.2} />
                Stop Listening
              </>
            ) : isThinking ? (
              <>
                <Square className="h-4 w-4 fill-current" />
                Stop Reply
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" strokeWidth={2.2} />
                Tap to Speak
              </>
            )}
          </button>

          {voice.isSpeaking && (
            <button
              type="button"
              onClick={voice.stopSpeaking}
              className="font-hud inline-flex h-12 items-center gap-2 border border-[#e5484d]/40 bg-[#e5484d]/15 px-5 text-xs font-bold uppercase tracking-wider text-[#f3a3a6]"
            >
              <VolumeX className="h-4 w-4" />
              Interrupt
            </button>
          )}
        </div>

        {/* Live transcript & AI answer panel */}
        <AnimatePresence mode="wait">
          {(voice.interimText || lastUserText || assistantText || error || voice.voiceError) && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="hud-panel hud-reticle hud-chamfer w-full max-w-2xl space-y-4 p-5"
            >
              {(voice.voiceError || error) && (
                <div className="border border-[#e5484d]/40 bg-[#e5484d]/10 px-3 py-2 text-xs text-[#f3a3a6]">
                  {voice.voiceError || error}
                  {!provider?.configured && (
                    <Link to="/settings" className="ml-2 underline">
                      Open Setup
                    </Link>
                  )}
                </div>
              )}

              {(voice.interimText || lastUserText) && (
                <div className="border-l-2 border-[#f5c518] pl-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#f5c518]">
                    {voice.isListening ? 'Hearing you…' : 'You asked'}
                  </div>
                  <p className="mt-1 text-sm text-[#f5f3ed]">
                    {voice.interimText || lastUserText}
                  </p>
                </div>
              )}

              {(assistantText || isThinking) && (
                <div className="border-t border-[#f5c518]/15 pt-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#52c48a]">
                      {isThinking && !assistantText ? 'Thinking…' : `${user?.assistantName || 'LOK'} Response`}
                    </span>
                    {assistantText && voice.ttsSupported && (
                      <button
                        type="button"
                        onClick={() =>
                          voice.isSpeaking ? voice.stopSpeaking() : voice.speak(assistantText)
                        }
                        className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[#a8a391] hover:text-[#f5c518]"
                      >
                        {voice.isSpeaking ? (
                          <VolumeX className="h-3.5 w-3.5" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                        {voice.isSpeaking ? 'Stop' : 'Replay'}
                      </button>
                    )}
                  </div>
                  <MarkdownRenderer content={assistantText} isStreaming={isThinking} />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Text fallback input */}
        <form onSubmit={handleManualSubmit} className="flex w-full max-w-2xl gap-2">
          <input
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder={
              voice.sttSupported
                ? 'Or type a command here…'
                : 'Mic unsupported in this browser — type your command here'
            }
            className="h-11 flex-1 border border-[#f5c518]/25 bg-[#0c0b08] px-4 text-sm text-[#f5f3ed] placeholder:text-[#787364] focus:border-[#f5c518]"
          />
          <button
            type="submit"
            disabled={!manualInput.trim() || isThinking}
            className="gold-btn hud-chamfer-sm inline-flex h-11 items-center gap-1.5 px-5 text-xs disabled:opacity-45"
          >
            <Send className="h-4 w-4" strokeWidth={2} />
            Send
          </button>
        </form>

        {/* Voice settings panel */}
        <div className="hud-panel grid w-full max-w-2xl grid-cols-1 gap-4 p-4 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-2">
            <label className="font-mono text-[10px] uppercase tracking-wider text-[#a8a391]">
              Voice
            </label>
            <select
              value={voice.selectedVoiceURI}
              onChange={(e) => voice.setSelectedVoiceURI(e.target.value)}
              className="h-9 w-full border border-[#f5c518]/20 bg-[#050504] px-2.5 text-xs text-[#f5f3ed]"
            >
              {voice.voices.length === 0 ? (
                <option value="">Default system voice</option>
              ) : (
                voice.voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between font-mono text-[10px] uppercase tracking-wider text-[#a8a391]">
              <span>Speed</span>
              <span className="tabular text-[#f5c518]">{voice.rate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min="0.75"
              max="1.6"
              step="0.05"
              value={voice.rate}
              onChange={(e) => voice.setRate(Number(e.target.value))}
              className="w-full accent-[#f5c518]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 border-t border-[#f5c518]/12 pt-3 text-xs sm:col-span-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[#a8a391]">
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => setAutoSpeak(e.target.checked)}
                className="h-4 w-4 accent-[#f5c518]"
              />
              Speak replies automatically
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[#a8a391]">
              <input
                type="checkbox"
                checked={continuous}
                onChange={(e) => setContinuous(e.target.checked)}
                className="h-4 w-4 accent-[#f5c518]"
              />
              Hands-free loop (listen again after speaking)
            </label>
            {conversationId && (
              <Link
                to={`/chat/${conversationId}`}
                className="ml-auto font-mono text-[11px] uppercase text-[#f5c518] hover:underline"
              >
                Open in AI Chat →
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
