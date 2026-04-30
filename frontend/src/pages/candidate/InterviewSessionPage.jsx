import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  Maximize2,
  Mic,
  MicOff,
  PencilLine,
  Timer,
} from "lucide-react";
import ConfirmDialog from "../../components/ConfirmDialog";
import { candidateApi } from "../../services/api";

function formatTime(seconds) {
  if (seconds < 0) return "00:00:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function normalizeType(question) {
  const raw = String(question?.question_type || question?.type || "text").toLowerCase();
  if (raw.includes("mcq") || raw.includes("choice")) return "mcq";
  if (raw.includes("code")) return "coding";
  return "text";
}

function normalizeDifficulty(question) {
  const raw = String(question?.difficulty || question?.level || "easy").toLowerCase();
  if (raw === "hard") return "hard";
  if (raw === "medium") return "medium";
  return "easy";
}

function InterviewSessionPage() {
  const { interviewId } = useParams();
  const navigate = useNavigate();

  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // { questionId: { value, type } }
  const [saving, setSaving] = useState(false);
  const [timer, setTimer] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [speechProcessing, setSpeechProcessing] = useState(false);
  const [answerMode, setAnswerMode] = useState({});
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcribedResult, setTranscribedResult] = useState({});
  const [speechStatus, setSpeechStatus] = useState("idle");
  const [violationBanner, setViolationBanner] = useState(false);
  const [cameraAllowed, setCameraAllowed] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(true);
  const [violationCount, setViolationCount] = useState(0);

  const submitRef = useRef(null);
  const speechRecorderRef = useRef(null);
  const speechStreamRef = useRef(null);
  const speechCanvasRef = useRef(null);
  const animationFrameRef = useRef(null);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const recordingIntervalRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const videoRef = useRef(null); // for live camera preview
  const autoSaveTimers = useRef({}); // debounce timers per question
  const majorViolationCountRef = useRef(0);
  const speechRecognitionRef = useRef(null);
  const speechTranscriptRef = useRef("");

  const questions = useMemo(() => {
    if (Array.isArray(session?.questions)) return session.questions;
    if (Array.isArray(session?.interview?.questions)) return session.interview.questions;
    return [];
  }, [session]);

  const currentQuestion = questions[currentIndex];
  const currentTranscribedText = currentQuestion?.id ? transcribedResult[currentQuestion.id] || "" : "";
  const answeredCount = Object.keys(answers).filter((qid) => {
    const val = answers[qid]?.value;
    return val !== undefined && val !== null && String(val).trim() !== "";
  }).length;

  // Severity levels: "minor" = count only, "major" = warn + count, "critical" = force submit
  const CHEAT_SEVERITY = {
    window_blur: "minor",
    copy_paste: "major",
    tab_switch: "major",
    fullscreen_exit: "major",
    camera_disabled: "major",
  };

  // Thresholds before action
  const MAJOR_WARN_THRESHOLD = 2; // warn after 2 major violations
  const MAJOR_SUBMIT_THRESHOLD = 3; // force submit after 3 major violations

  const logCheatEvent = useCallback(
    (eventType, details) => {
      const severity = CHEAT_SEVERITY[eventType] || "minor";

      // Always log to backend
      candidateApi
        .logCheating({
          interview_id: Number(interviewId),
          event_type: eventType,
          details,
        })
        .catch(() => {});

      if (severity === "minor") {
        // Just count it, no banner
        setViolationCount((prev) => prev + 1);
        return;
      }

      if (severity === "major") {
        majorViolationCountRef.current += 1;
        setViolationCount((prev) => prev + 1);

        const majorCount = majorViolationCountRef.current;

        if (majorCount >= MAJOR_SUBMIT_THRESHOLD) {
          // FORCE SUBMIT — too many violations
          toast.error("⚠️ Too many violations detected. Interview is being submitted automatically.", {
            duration: 5000,
          });
          // Show banner
          setViolationBanner(true);
          // Force submit after 3 seconds so candidate can see the message
          setTimeout(() => {
            submitRef.current?.();
          }, 3000);
          return;
        }

        if (majorCount >= MAJOR_WARN_THRESHOLD) {
          // Strong warning
          toast.error(
            `⚠️ Warning ${majorCount}/${MAJOR_SUBMIT_THRESHOLD}: Serious violation detected. One more and your interview will be auto-submitted.`,
            { duration: 6000 }
          );
        }

        // Show violation banner for 4 seconds
        setViolationBanner(true);
        setTimeout(() => setViolationBanner(false), 4000);
      }
    },
    [interviewId]
  );

  const setupCamera = async () => {
    setCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
      cameraStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraAllowed(true);
    } catch {
      setCameraAllowed(false);
      candidateApi
        .logCheating({
          interview_id: Number(interviewId),
          event_type: "camera_disabled",
          details: "Candidate denied camera access or camera unavailable",
        })
        .catch(() => {});
    } finally {
      setCameraLoading(false);
    }
  };

  const handleSubmit = useCallback(async () => {
    if (!session || submitting) return;
    try {
      setSubmitting(true);
      // Stop camera before submit
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      await candidateApi.completeInterview(interviewId);
      toast.success("Interview submitted successfully!");
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      navigate(`/candidate/submit/${interviewId}`);
    } catch (error) {
      const msg =
        error?.response?.data?.message ||
        error?.message ||
        "Failed to submit interview. Please try again.";
      toast.error(msg, { duration: 6000 });
      setSubmitting(false);
    }
  }, [session, submitting, interviewId, navigate]);

  const initSession = useCallback(async () => {
    let sessionInitialized = false;
    try {
      let data = await candidateApi.sessionByInterview(interviewId).catch(() => null);
      if (!data) {
        await candidateApi.startInterview({ interview_id: Number(interviewId) });
        data = await candidateApi.sessionByInterview(interviewId);
      }
      setSession(data);
      sessionInitialized = true;
      // Backend returns either ends_at or end_time - handle both
      const endTimeStr = data.ends_at || data.end_time;
      const endTime = endTimeStr ? new Date(endTimeStr).getTime() : null;
      // Use remaining_seconds from backend as primary source (most accurate)
      // Fall back to calculating from end_time
      let remaining = 0;
      if (data.remaining_seconds && data.remaining_seconds > 0) {
        remaining = data.remaining_seconds;
      } else if (endTime) {
        const now = Date.now();
        remaining = Math.max(0, Math.floor((endTime - now) / 1000));
      }
      setTimer(remaining || 3600);
    } catch (error) {
      toast.error(error.message);
      navigate("/candidate/interviews");
    } finally {
      setLoading(false);
      if (sessionInitialized) {
        setupCamera();
      }
    }
  }, [interviewId, navigate]);

  const handleAnswerChange = useCallback(
    (questionId, value, type) => {
      setAnswers((prev) => ({ ...prev, [questionId]: { value, type } }));
      if (!session?.session_id) return;

      if (autoSaveTimers.current[questionId]) {
        clearTimeout(autoSaveTimers.current[questionId]);
      }

      autoSaveTimers.current[questionId] = setTimeout(async () => {
        try {
          setSaving(true);
          const payload = type === "mcq" ? { selected_option: value } : { answer_text: value };
          await candidateApi.saveAnswer(session.session_id, questionId, payload);
        } catch {
          // Silent fail - answer is still saved locally
        } finally {
          setSaving(false);
        }
      }, 1500);
    },
    [session]
  );

  const handleMCQSelect = useCallback(
    (questionId, optionKey) => {
      if (!session?.session_id) return;
      setAnswers((prev) => ({ ...prev, [questionId]: { value: optionKey, type: "mcq" } }));
      setSaving(true);
      candidateApi
        .saveAnswer(session.session_id, questionId, { selected_option: optionKey })
        .catch(() => {})
        .finally(() => setSaving(false));
    },
    [session]
  );

  const drawWaveform = useCallback(() => {
    const canvas = speechCanvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const barCount = 36;

    const render = () => {
      analyser.getByteFrequencyData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const barWidth = canvas.width / barCount;
      for (let i = 0; i < barCount; i += 1) {
        const sampleIndex = Math.floor((i / barCount) * bufferLength);
        const value = dataArray[sampleIndex] / 255;
        const barHeight = Math.max(4, value * canvas.height);
        const x = i * barWidth;
        const y = (canvas.height - barHeight) / 2;
        ctx.fillStyle = "#3b82f6";
        ctx.fillRect(x + 1, y, Math.max(2, barWidth - 2), barHeight);
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();
  }, []);

  const startSpeechRecording = useCallback(async () => {
    if (!session || !currentQuestion) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      speechStreamRef.current = stream;
      setSpeechStatus("recording");
      setRecordingSeconds(0);
      const qId = currentQuestion.id;
      speechTranscriptRef.current = "";
      setTranscribedResult((prev) => ({ ...prev, [qId]: "" }));

      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      drawWaveform();

      recordingIntervalRef.current = setInterval(() => {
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
          speechTranscriptRef.current = combined.trim();
          setTranscribedResult((prev) => ({
            ...prev,
            [qId]: speechTranscriptRef.current,
          }));
        };
        recognition.onerror = () => {};
        recognition.start();
        speechRecognitionRef.current = recognition;
      }

      const recorder = new MediaRecorder(stream);
      recorder.onstop = async () => {
        setSpeechStatus("processing");
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
          animationFrameRef.current = null;
        }
        if (recordingIntervalRef.current) {
          clearInterval(recordingIntervalRef.current);
          recordingIntervalRef.current = null;
        }
        if (audioContextRef.current) {
          audioContextRef.current.close().catch(() => {});
          audioContextRef.current = null;
        }
        speechRecognitionRef.current?.stop();
        speechRecognitionRef.current = null;
        analyserRef.current = null;
        try {
          const text = speechTranscriptRef.current.trim();
          setTranscribedResult((prev) => ({ ...prev, [qId]: text }));
          setSpeechStatus("done");
          if (text) {
            await candidateApi
              .saveSpeechAnalysis(session.session_id, qId, {
                analysis_result: {
                  word_count: text.split(" ").filter(Boolean).length,
                  transcribed_text: text,
                },
              })
              .catch(() => {});
          } else if (!("SpeechRecognition" in window || "webkitSpeechRecognition" in window)) {
            // Browser has no native recognition support; keep explicit error guidance.
            toast.error("Speech-to-text is not supported in this browser. Please type your answer.");
            setSpeechStatus("idle");
          }
        } catch (err) {
          toast.error(`Transcription failed: ${err.message}`);
          setSpeechStatus("idle");
        }
        speechStreamRef.current?.getTracks().forEach((t) => t.stop());
        speechStreamRef.current = null;
      };
      recorder.start();
      speechRecorderRef.current = recorder;
      toast("Recording started - click mic again to stop", { icon: "🎤" });
    } catch (err) {
      toast.error(`Microphone access denied: ${err.message}`);
      setSpeechStatus("idle");
    }
  }, [session, currentQuestion, drawWaveform]);

  const stopSpeechRecording = useCallback(() => {
    speechRecognitionRef.current?.stop();
    speechRecognitionRef.current = null;
    speechRecorderRef.current?.stop();
  }, []);

  const toggleSpeech = useCallback(() => {
    if (speechStatus === "recording") stopSpeechRecording();
    else startSpeechRecording();
  }, [speechStatus, startSpeechRecording, stopSpeechRecording]);

  const useTranscribedAnswer = useCallback(() => {
    if (!currentQuestion?.id || !currentTranscribedText.trim()) return;
    handleAnswerChange(currentQuestion.id, currentTranscribedText, "text");
    setAnswerMode((prev) => ({ ...prev, [currentQuestion.id]: "type" }));
  }, [currentQuestion, currentTranscribedText, handleAnswerChange]);

  useEffect(() => {
    setSpeechStatus("idle");
    setSpeechProcessing(false);
    setRecordingSeconds(0);
  }, [currentQuestion?.id]);

  useEffect(() => {
    initSession();
  }, [initSession]);

  useEffect(() => {
    // 1. Tab switch
    const handleVisibility = () => {
      if (document.hidden) {
        logCheatEvent("tab_switch", "User switched tab or minimized window");
      } else {
        // When they come back, show a specific warning toast
        if (majorViolationCountRef.current > 0) {
          toast("You left the interview window. This has been recorded.", {
            icon: "⚠️",
            duration: 4000,
          });
        }
      }
    };

    // 2. Window blur
    const handleBlur = () => logCheatEvent("window_blur", "Window lost focus");

    // 3. Copy
    const handleCopy = (e) => {
      e.preventDefault();
      logCheatEvent("copy_paste", "User attempted to copy content");
    };

    // 4. Paste
    const handlePaste = (e) => {
      e.preventDefault();
      logCheatEvent("copy_paste", "User attempted to paste content");
    };

    // 5. Cut
    const handleCut = (e) => {
      e.preventDefault();
      logCheatEvent("copy_paste", "User attempted to cut content");
    };

    // 6. Right click
    const handleContextMenu = (e) => {
      e.preventDefault();
      logCheatEvent("copy_paste", "User right-clicked");
    };

    // 7. Keyboard shortcuts
    const handleKeyDown = (e) => {
      const blocked = [
        e.ctrlKey && e.key === "c",
        e.ctrlKey && e.key === "v",
        e.ctrlKey && e.key === "x",
        e.ctrlKey && e.key === "a",
        e.ctrlKey && e.key === "u",
        e.ctrlKey && e.shiftKey && e.key === "I",
        e.ctrlKey && e.shiftKey && e.key === "J",
        e.ctrlKey && e.shiftKey && e.key === "C",
        e.key === "F12",
      ];
      if (blocked.some(Boolean)) {
        e.preventDefault();
        logCheatEvent("copy_paste", `Blocked keyboard shortcut: ${e.key}`);
      }
    };

    // 8. Fullscreen exit
    const handleFullscreen = () => {
      if (!document.fullscreenElement) {
        logCheatEvent("fullscreen_exit", "User exited fullscreen");
        document.documentElement.requestFullscreen().catch(() => {});
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);
    document.addEventListener("copy", handleCopy);
    document.addEventListener("paste", handlePaste);
    document.addEventListener("cut", handleCut);
    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("fullscreenchange", handleFullscreen);

    document.documentElement.requestFullscreen().catch(() => {});

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      document.removeEventListener("copy", handleCopy);
      document.removeEventListener("paste", handlePaste);
      document.removeEventListener("cut", handleCut);
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("fullscreenchange", handleFullscreen);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
        recordingIntervalRef.current = null;
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      speechStreamRef.current?.getTracks().forEach((t) => t.stop());
      Object.values(autoSaveTimers.current).forEach(clearTimeout);
    };
  }, [logCheatEvent]);

  // Store submit function in ref so timer callback can always access latest version
  useEffect(() => {
    submitRef.current = handleSubmit;
  }, [handleSubmit]);

  useEffect(() => {
    if (!session || timer <= 0) return;
    const id = setInterval(() => {
      setTimer((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          submitRef.current?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [session, timer]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-base)]">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!session || !currentQuestion) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-base)] p-6">
        <div className="page-card text-center text-[var(--text-secondary)]">Invalid session or no questions found.</div>
      </div>
    );
  }

  const title = session?.title || session?.interview?.title || `Interview #${interviewId}`;
  const questionType = normalizeType(currentQuestion);
  const questionDifficulty = normalizeDifficulty(currentQuestion);
  const questionAnswer = answers[currentQuestion.id]?.value || "";
  const currentAnswerMode = answerMode[currentQuestion.id] || "type";
  const timeClass =
    timer <= 300
      ? "bg-red-500/15 text-red-400"
      : timer <= 900
      ? "bg-amber-500/15 text-amber-300"
      : "bg-white/10 text-[var(--text-secondary)]";

  const mcqOptions = [
    { key: "A", text: currentQuestion.option_a || currentQuestion.options?.A || "Option A" },
    { key: "B", text: currentQuestion.option_b || currentQuestion.options?.B || "Option B" },
    { key: "C", text: currentQuestion.option_c || currentQuestion.options?.C || "Option C" },
    { key: "D", text: currentQuestion.option_d || currentQuestion.options?.D || "Option D" },
  ];

  return (
    <div className="h-screen overflow-hidden bg-[var(--bg-base)]">
      <header className="fixed left-0 right-0 top-0 z-30 flex h-14 items-center justify-between border-b border-white/10 bg-[#090b12] px-4">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
        </div>

        <div className="px-3">
          {violationCount > 0 && (
            <span className="badge badge-red">{violationCount} violations</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {violationCount > 0 && (
            <div className="flex items-center gap-1.5 rounded-md bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-400">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
              {violationCount} violation{violationCount !== 1 ? "s" : ""} logged
            </div>
          )}
          <span className="inline-flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-xs text-[var(--text-secondary)]">
            <span
              className={`h-2 w-2 rounded-full ${
                speechStatus === "recording" ? "animate-pulse bg-red-500" : "bg-red-400"
              }`}
            />
            REC
          </span>
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-[var(--text-secondary)]">
            {cameraAllowed ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-mono text-sm ${timeClass}`}>
            <Timer className="h-4 w-4" />
            {formatTime(timer)}
          </span>
          <div
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ${
              cameraAllowed
                ? "bg-emerald-500/10 text-emerald-400"
                : "bg-red-500/10 text-red-400"
            }`}
          >
            {cameraAllowed ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
            {cameraAllowed ? "Camera On" : "Camera Off"}
          </div>
          <button
            type="button"
            className="btn-ghost px-2 py-1.5"
            onClick={() => document.documentElement.requestFullscreen().catch(() => {})}
            title="Fullscreen"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Violation Warning Banner */}
      {violationBanner && (
        <div className="w-full bg-red-600 px-4 py-2.5 text-center text-sm font-semibold text-white">
          ⚠️ Serious violation detected and logged ({majorViolationCountRef.current}/{MAJOR_SUBMIT_THRESHOLD}
          {" "}before auto-submit). Continued violations will result in automatic submission.
        </div>
      )}

      <main className="flex h-full min-h-0 pt-14">
        <aside className="w-[260px] border-r border-white/10 bg-[#0b0f1a]">
          <div className="h-full overflow-y-auto p-4">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Questions</h3>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {answeredCount} of {questions.length} answered
            </p>
            <div className="mt-4 space-y-2">
              {questions.map((q, idx) => {
                const qType = normalizeType(q);
                const active = idx === currentIndex;
                const answered = Boolean(answers[q.id]?.value && String(answers[q.id].value).trim() !== "");
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`w-full border-l-2 rounded-r-md border border-white/10 px-3 py-2 text-left transition ${
                      active
                        ? "border-l-blue-500 bg-blue-600/15"
                        : "border-l-transparent hover:bg-white/5"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-sm text-[var(--text-primary)]">
                        <span className={`h-2 w-2 rounded-full ${answered ? "bg-emerald-400" : "bg-slate-500"}`} />
                        Q{idx + 1}
                      </span>
                      <span className="badge badge-slate text-[10px]">{qType}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <section className="relative min-h-0 flex-1 overflow-y-auto px-6 pb-24 pt-6">
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-[var(--text-muted)]">
                Q{currentIndex + 1} of {questions.length}
              </span>
              <span className="badge badge-blue">{questionType}</span>
              <span
                className={`badge ${
                  questionDifficulty === "hard"
                    ? "badge-red"
                    : questionDifficulty === "medium"
                    ? "badge-amber"
                    : "badge-green"
                }`}
              >
                {questionDifficulty}
              </span>
            </div>

            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              {currentQuestion.question_text || currentQuestion.text || "Question"}
            </h1>

            {questionType === "text" && (
              <div className="space-y-4">
                <div className="inline-flex rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-1">
                  <button
                    type="button"
                    className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      currentAnswerMode === "type"
                        ? "bg-blue-600 text-white"
                        : "text-[var(--text-secondary)] hover:bg-white/5"
                    }`}
                    onClick={() => {
                      if (transcribedResult.trim()) {
                        handleAnswerChange(currentQuestion.id, transcribedResult, "text");
                      }
                      setAnswerMode((prev) => ({ ...prev, [currentQuestion.id]: "type" }));
                    }}
                  >
                    <PencilLine className="h-4 w-4" />
                    Type
                  </button>
                  <button
                    type="button"
                    className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      currentAnswerMode === "speak"
                        ? "bg-blue-600 text-white"
                        : "text-[var(--text-secondary)] hover:bg-white/5"
                    }`}
                    onClick={() => setAnswerMode((prev) => ({ ...prev, [currentQuestion.id]: "speak" }))}
                  >
                    <Mic className="h-4 w-4" />
                    Speak
                  </button>
                </div>

                {currentAnswerMode === "type" ? (
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-[var(--text-secondary)]">Type your answer</label>
                    <div className="relative">
                      <textarea
                        className="input-field min-h-[220px] pr-16"
                        value={questionAnswer}
                        onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value, "text")}
                        placeholder="Type your answer here..."
                      />
                      <span className="absolute bottom-2 right-3 text-xs text-[var(--text-muted)]">
                        {String(questionAnswer).length}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/10 bg-[var(--bg-elevated)] p-5">
                    <p className="text-sm font-medium text-[var(--text-secondary)]">Speak your answer</p>
                    <div className="mt-4 flex flex-col items-center gap-3">
                      <button
                        type="button"
                        className={`inline-flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition ${
                          speechStatus === "recording"
                            ? "animate-pulse bg-red-600"
                            : "bg-blue-600 hover:bg-blue-500"
                        }`}
                        onClick={toggleSpeech}
                        disabled={speechStatus === "processing"}
                      >
                        {speechStatus === "recording" ? (
                          <MicOff className="h-8 w-8" />
                        ) : (
                          <Mic className="h-8 w-8" />
                        )}
                      </button>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {speechStatus === "recording"
                          ? "Recording... tap to stop"
                          : speechStatus === "processing"
                          ? "Processing your speech..."
                          : "Click to start recording"}
                      </p>
                      <p className="font-mono text-sm text-[var(--text-muted)]">
                        {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, "0")}
                      </p>
                      <canvas
                        ref={speechCanvasRef}
                        width={560}
                        height={90}
                        className="w-full rounded-md border border-white/10 bg-[#0b0f1a]"
                      />
                    </div>

                    {speechStatus === "done" && (
                      <div className="mt-4 space-y-3">
                        <div className="rounded-lg border border-white/10 bg-[#0b0f1a] p-3">
                          <p className="text-xs text-[var(--text-muted)]">Transcribed answer</p>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
                            {currentTranscribedText || "No speech detected."}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={useTranscribedAnswer}
                            disabled={!currentTranscribedText.trim()}
                          >
                            Use this answer
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => {
                              setTranscribedResult((prev) => ({
                                ...prev,
                                [currentQuestion.id]: "",
                              }));
                              setSpeechStatus("idle");
                              setRecordingSeconds(0);
                            }}
                          >
                            Re-record
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {questionType === "mcq" && (
              <div className="space-y-3">
                {mcqOptions.map((option) => {
                  const selected = questionAnswer === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => handleMCQSelect(currentQuestion.id, option.key)}
                      className={`w-full rounded-lg border p-4 text-left transition ${
                        selected
                          ? "border-blue-500 bg-blue-600/10"
                          : "border-white/10 bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <p className="text-sm text-[var(--text-primary)]">
                        <span className="mr-2 font-semibold">{option.key}.</span>
                        {option.text}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {questionType === "coding" && (
              <div className="space-y-3">
                <div className="max-h-64 overflow-auto rounded-lg border border-white/10 bg-[#0b0f1a] p-4 font-mono text-sm text-emerald-400">
                  {currentQuestion.code_snippet || "// No starter code provided"}
                </div>
                <label className="text-sm font-medium text-[var(--text-secondary)]">Your Solution</label>
                <textarea
                  className="input-field min-h-[200px] font-mono"
                  value={questionAnswer}
                  onChange={(e) => handleAnswerChange(currentQuestion.id, e.target.value, "coding")}
                  placeholder="Write your solution here..."
                />
              </div>
            )}

            {saving && <p className="text-xs text-[var(--text-muted)]">Auto-saving...</p>}
          </div>

          {/* Camera Preview */}
          <div className="absolute bottom-4 right-4 z-10">
            <div
              className="relative overflow-hidden rounded-xl border-2 border-white/10 bg-black shadow-2xl"
              style={{ width: 160, height: 120 }}
            >
              {cameraLoading ? (
                <div className="flex h-full items-center justify-center bg-black">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                </div>
              ) : cameraAllowed ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    className="h-full w-full object-cover scale-x-[-1]"
                  />
                  {/* REC indicator */}
                  <div className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-xs font-bold text-white">REC</span>
                  </div>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1 bg-slate-900">
                  <CameraOff className="h-6 w-6 text-slate-500" />
                  <span className="text-xs text-slate-500">Camera Off</span>
                  <span className="px-2 text-center text-xs text-red-400">Logged</span>
                </div>
              )}
            </div>
            {/* Camera status label */}
            <p className="mt-1 text-center text-xs text-[var(--text-muted)]">
              {cameraAllowed ? (
                <span className="flex items-center justify-center gap-1 text-emerald-400">
                  <Camera className="h-3 w-3" /> Live
                </span>
              ) : (
                <span className="text-red-400">Disabled</span>
              )}
            </p>
          </div>
        </section>
      </main>

      <footer className="fixed bottom-0 left-0 right-0 z-30 flex h-14 items-center justify-between border-t border-white/10 bg-[#090b12] px-4">
        <button
          type="button"
          className="btn-ghost"
          onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
          disabled={currentIndex === 0}
        >
          <ArrowLeft className="h-4 w-4" />
          Previous
        </button>

        <p className="text-sm text-[var(--text-secondary)]">
          {answeredCount} of {questions.length} answered
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-primary"
            onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
            disabled={currentIndex === questions.length - 1}
          >
            Next
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="inline-flex items-center rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-60"
            onClick={() => setConfirmSubmit(true)}
            disabled={submitting}
          >
            {submitting ? "Submitting..." : "Submit Interview"}
          </button>
        </div>
      </footer>

      <ConfirmDialog
        open={confirmSubmit}
        title="Submit interview?"
        message={`You answered ${answeredCount} of ${questions.length} questions.`}
        confirmText={submitting ? "Submitting..." : "Submit Interview"}
        onCancel={() => setConfirmSubmit(false)}
        onConfirm={async () => {
          setConfirmSubmit(false);
          await handleSubmit();
        }}
        loading={submitting}
        danger
      />
    </div>
  );
}

export default InterviewSessionPage;
