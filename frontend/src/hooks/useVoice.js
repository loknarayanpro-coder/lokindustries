import { useCallback, useEffect, useRef, useState } from 'react';

const getRecognitionCtor = () => {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

/**
 * Reusable browser Web Speech hook for STT (microphone dictation) and TTS (voice output).
 * 100% free, zero external API keys, works on Chrome/Edge PC and Android Chrome.
 */
export function useVoice({ lang = 'en-US' } = {}) {
  const [sttSupported] = useState(() => Boolean(getRecognitionCtor()));
  const [ttsSupported] = useState(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
  );

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [voices, setVoices] = useState([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [rate, setRate] = useState(1.05);
  const [voiceError, setVoiceError] = useState('');

  const recognitionRef = useRef(null);
  const onFinalRef = useRef(null);

  // Load available OS / browser voices
  useEffect(() => {
    if (!ttsSupported) return undefined;
    const synth = window.speechSynthesis;

    const loadVoices = () => {
      const list = synth.getVoices() || [];
      setVoices(list);
      if (!selectedVoiceURI && list.length > 0) {
        const preferred =
          list.find((v) => /google us english|microsoft.*natural|samantha|aria|zira/i.test(v.name)) ||
          list.find((v) => v.lang?.toLowerCase().startsWith('en')) ||
          list[0];
        if (preferred) setSelectedVoiceURI(preferred.voiceURI);
      }
    };

    loadVoices();
    synth.addEventListener?.('voiceschanged', loadVoices);
    return () => synth.removeEventListener?.('voiceschanged', loadVoices);
  }, [ttsSupported, selectedVoiceURI]);

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (text, { onEnd } = {}) => {
      if (!ttsSupported || !text || !text.trim()) {
        onEnd?.();
        return;
      }
      // Strip markdown formatting symbols so voice reads naturally
      const cleanText = text
        .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[#*_~>|]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanText) {
        onEnd?.();
        return;
      }

      const synth = window.speechSynthesis;
      synth.cancel();

      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.rate = rate;
      utter.lang = lang;
      if (selectedVoiceURI) {
        const match = voices.find((v) => v.voiceURI === selectedVoiceURI);
        if (match) utter.voice = match;
      }

      utter.onstart = () => setIsSpeaking(true);
      utter.onend = () => {
        setIsSpeaking(false);
        onEnd?.();
      };
      utter.onerror = () => {
        setIsSpeaking(false);
        onEnd?.();
      };

      synth.speak(utter);
    },
    [ttsSupported, rate, lang, selectedVoiceURI, voices],
  );

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore if already stopped
    }
    setIsListening(false);
    setInterimText('');
  }, []);

  const startListening = useCallback(
    (onFinalTranscript) => {
      const Ctor = getRecognitionCtor();
      if (!Ctor) {
        setVoiceError('Speech recognition is not supported in this browser. Use Chrome or Edge.');
        return;
      }

      stopSpeaking();
      setVoiceError('');
      setInterimText('');
      onFinalRef.current = onFinalTranscript;

      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }

      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let finalCollected = '';

      rec.onstart = () => setIsListening(true);

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';
          if (res.isFinal) {
            finalCollected += `${text} `;
          } else {
            interim += text;
          }
        }
        setInterimText((finalCollected + interim).trim());
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed') {
          setVoiceError('Microphone permission denied. Allow mic access in your browser bar.');
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Tap again and speak clearly.');
        } else if (event.error !== 'aborted') {
          setVoiceError(`Voice error: ${event.error}`);
        }
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
        const committed = finalCollected.trim();
        setInterimText('');
        if (committed && onFinalRef.current) {
          onFinalRef.current(committed);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch (err) {
        setVoiceError(err.message || 'Could not start microphone.');
        setIsListening(false);
      }
    },
    [lang, stopSpeaking],
  );

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      if (ttsSupported) window.speechSynthesis.cancel();
    };
  }, [ttsSupported]);

  return {
    sttSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    interimText,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    rate,
    setRate,
    voiceError,
    setVoiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
