import { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Copy, Mic, Square } from "lucide-react";

function SpeechInputDemoPage() {
  const [status, setStatus] = useState("idle");
  const [transcribedText, setTranscribedText] = useState("");
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const animationFrameRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const timerRef = useRef(null);
  const recognitionRef = useRef(null);
  const transcriptRef = useRef("");

  const formattedDuration = useMemo(
    () => `${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, "0")}`,
    [recordingSeconds]
  );

  const wordCount = useMemo(() => {
    return transcribedText.trim() ? transcribedText.trim().split(/\s+/).length : 0;
  }, [transcribedText]);

  const drawWaveform = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const bars = 42;

    const render = () => {
      analyser.getByteFrequencyData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#0b1220";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const barWidth = canvas.width / bars;
      for (let i = 0; i < bars; i += 1) {
        const index = Math.floor((i / bars) * dataArray.length);
        const value = dataArray[index] / 255;
        const barHeight = Math.max(3, value * canvas.height * 0.95);
        const x = i * barWidth;
        const y = (canvas.height - barHeight) / 2;
        ctx.fillStyle = "#3b82f6";
        ctx.fillRect(x + 1, y, Math.max(2, barWidth - 2), barHeight);
      }
      animationFrameRef.current = requestAnimationFrame(render);
    };
    render();
  };

  const stopVisualizers = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setAudioBlob(null);
      setAudioUrl("");
      setTranscribedText("");
      transcriptRef.current = "";
      setRecordingSeconds(0);
      setStatus("recording");

      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      drawWaveform();

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = "en-US";
        recognition.onresult = (event) => {
          let combined = "";
          for (let i = 0; i < event.results.length; i += 1) {
            combined += `${event.results[i][0].transcript} `;
          }
          transcriptRef.current = combined.trim();
          setTranscribedText(transcriptRef.current);
        };
        recognition.onerror = () => {};
        recognition.start();
        recognitionRef.current = recognition;
      }

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
    } catch (error) {
      toast.error(error.message || "Unable to access microphone");
      setStatus("idle");
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    setStatus("recorded");
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      setAudioBlob(blob);
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      stopVisualizers();
    };
    recorder.stop();
    streamRef.current?.getTracks?.().forEach((t) => t.stop());
    streamRef.current = null;
    mediaRecorderRef.current = null;
  };

  const transcribeRecording = async () => {
    if (!audioBlob) {
      toast.error("Record audio first");
      return;
    }
    if (!transcriptRef.current.trim()) {
      toast.error("No speech recognized. Try speaking clearly and closer to the mic.");
      return;
    }
    setTranscribedText(transcriptRef.current);
    toast.success("Transcription completed");
    setStatus("idle");
  };

  const copyTranscript = async () => {
    if (!transcribedText.trim()) return;
    try {
      await navigator.clipboard.writeText(transcribedText);
      toast.success("Copied to clipboard");
    } catch (error) {
      toast.error(error.message || "Failed to copy");
    }
  };

  useEffect(() => {
    return () => {
      stopVisualizers();
      streamRef.current?.getTracks?.().forEach((t) => t.stop());
      recognitionRef.current?.stop();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Speech Input</h2>
      <div className="page-card space-y-4">
        <p className="text-sm text-[var(--text-secondary)]">
          Practice speaking your answers here before your interview. This helps you get comfortable with the
          speech-to-text feature.
        </p>
        <div className="flex items-center gap-2">
          {status !== "recording" ? (
            <button
              type="button"
              className="btn-primary"
              onClick={startRecording}
              disabled={status === "processing"}
            >
              <Mic className="h-4 w-4" />
              Start Recording
            </button>
          ) : (
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-500"
              onClick={stopRecording}
            >
              <Square className="h-4 w-4" />
              Stop Recording
            </button>
          )}
          <button
            type="button"
            className="btn-ghost"
            onClick={transcribeRecording}
            disabled={!audioBlob || status === "processing" || status === "recording"}
          >
            Transcribe
          </button>
          <span className="badge badge-slate">Status: {status}</span>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#0b1220] p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs text-[var(--text-muted)]">Live waveform</p>
            <p className="font-mono text-xs text-[var(--text-secondary)]">{formattedDuration}</p>
          </div>
          <canvas ref={canvasRef} width={720} height={100} className="w-full rounded-md border border-white/10" />
        </div>

        {audioUrl && (
          <div className="space-y-2">
            <label className="text-sm font-medium text-[var(--text-primary)]">Playback</label>
            <audio controls src={audioUrl} className="w-full" />
          </div>
        )}

        <div className="space-y-2">
          <label className="text-sm font-medium text-[var(--text-primary)]">Transcribed Text</label>
          <textarea
            className="input-field min-h-40"
            value={transcribedText}
            onChange={(e) => setTranscribedText(e.target.value)}
            placeholder="Transcribed text appears here..."
          />
          <div className="flex items-center justify-between">
            <p className="text-xs text-[var(--text-muted)]">Word count: {wordCount}</p>
            <button
              type="button"
              className="btn-ghost px-3 py-1.5"
              onClick={copyTranscript}
              disabled={!transcribedText.trim()}
            >
              <Copy className="h-4 w-4" />
              Copy to Clipboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SpeechInputDemoPage;
