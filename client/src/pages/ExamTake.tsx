import { useState, useEffect, useRef } from "react";
import { useParams, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Camera, AlertTriangle, Clock, Eye } from "lucide-react";
import * as faceapi from "@vladmandic/face-api";

type ExamStage =
  | "passcode"
  | "face-verification"
  | "instructions"
  | "exam"
  | "completed";

const FACE_DETECTOR_OPTIONS = new faceapi.TinyFaceDetectorOptions({
  inputSize: 416,
  scoreThreshold: 0.5,
});

export default function ExamTake() {
  const { examId } = useParams<{ examId: string }>();
  const [, setLocation] = useLocation();
  const { user, isAuthenticated } = useAuth();

  const [stage, setStage] = useState<ExamStage>("passcode");
  const [passcode, setPasscode] = useState("");
  const [studentExamId, setStudentExamId] = useState<number | null>(null);
  const [proctoringSessionId, setProctoringSessionId] = useState<number | null>(
    null
  );
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [answers, setAnswers] = useState<
    Record<number, { selectedOptionId?: number; essayAnswer?: string }>
  >({});
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [faceVerified, setFaceVerified] = useState(false);
  const [profileDescriptorStatus, setProfileDescriptorStatus] = useState<"idle" | "loading" | "ready" | "failed">(
    "idle"
  );
  const profileDescriptorRef = useRef<Float32Array | null>(null);
  const lastViolationRef = useRef<Record<string, number>>({});

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const monitoringIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const previewIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const RECOGNITION_THRESHOLD = 0.55;

  const { data: exam } = trpc.exams.getById.useQuery(
    { examId: parseInt(examId || "0") },
    { enabled: !!examId }
  );

  const { data: questions } = trpc.questions.listByExam.useQuery(
    { examId: parseInt(examId || "0") },
    { enabled: !!examId && stage === "exam" }
  );

  const startExamMutation = trpc.studentExams.start.useMutation();
  const saveAnswerMutation = trpc.answers.save.useMutation();
  const submitExamMutation = trpc.studentExams.submit.useMutation();
  const startProctoringMutation = trpc.proctoring.startSession.useMutation();
  const logViolationMutation = trpc.proctoring.logViolation.useMutation();

  // Load face-api models
  useEffect(() => {
    const loadModels = async () => {
      try {
        const MODEL_URL =
          "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model";
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ]);
        setModelsLoaded(true);
      } catch (error) {
        console.error("Error loading face-api models:", error);
        toast.error("Failed to load proctoring models");
      }
    };
    loadModels();
  }, []);

  // ✅ Start webcam (store stream even if video isn't mounted yet)
  const startWebcam = async () => {
    try {
      // If already running, do nothing
      if (streamRef.current) return;

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        // Some browsers need play() explicitly
        try {
          await videoRef.current.play();
        } catch {
          // ignore
        }
      }
    } catch (error) {
      console.error("Error accessing webcam:", error);
      toast.error("Webcam access required for proctored exams");
    }
  };

  // ✅ Attach stream to video when the face-verification UI mounts
  useEffect(() => {
    if (stage !== "face-verification") return;

    // if we already have a stream, just attach it
    if (streamRef.current && videoRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
      return;
    }

    // otherwise start it now (this is the key fix)
    startWebcam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  useEffect(() => {
    if (!streamRef.current || !videoRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch(() => {});
  }, [stage]);

  // Cleanup webcam on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadDescriptor = async () => {
      if (!modelsLoaded) return;
      if (!user?.avatarUrl) {
        profileDescriptorRef.current = null;
        setProfileDescriptorStatus("failed");
        return;
      }
      setProfileDescriptorStatus("loading");
      try {
        const img = await faceapi.fetchImage(user.avatarUrl);
        const detection = await faceapi
          .detectSingleFace(img, FACE_DETECTOR_OPTIONS)
          .withFaceLandmarks()
          .withFaceDescriptor();
        if (!cancelled && detection?.descriptor) {
          profileDescriptorRef.current = detection.descriptor;
          setProfileDescriptorStatus("ready");
        } else if (!cancelled) {
          profileDescriptorRef.current = null;
          setProfileDescriptorStatus("failed");
        }
      } catch (error) {
        console.error("Failed to load profile descriptor", error);
        if (!cancelled) {
          profileDescriptorRef.current = null;
          setProfileDescriptorStatus("failed");
        }
      }
    };
    loadDescriptor();
    return () => {
      cancelled = true;
    };
  }, [modelsLoaded, user?.avatarUrl]);

  // Face verification
  const verifyFace = async () => {
    if (!videoRef.current || !modelsLoaded) return;
    if (user?.role === "student" && profileDescriptorStatus !== "ready") {
      toast.error("Upload a clear profile photo on your dashboard before verifying.");
      return;
    }

    const detection = await faceapi
      .detectSingleFace(videoRef.current, FACE_DETECTOR_OPTIONS)
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (detection) {
      if (profileDescriptorRef.current) {
        const matchDistance = faceapi.euclideanDistance(
          detection.descriptor,
          profileDescriptorRef.current
        );
        if (matchDistance > RECOGNITION_THRESHOLD) {
          drawFaceBoxes([detection], [{ label: "Mismatch", color: "#f43f5e" }]);
          toast.error(
            "Face verification failed. Ensure the person in front of the webcam matches the saved profile photo."
          );
          return;
        }
      }
      // Capture face image
      const canvas = document.createElement("canvas");
      canvas.width = videoRef.current.videoWidth || 640;
      canvas.height = videoRef.current.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0);
        const faceImageData = canvas.toDataURL("image/jpeg", 0.8);

        try {
          const result = await startProctoringMutation.mutateAsync({
            studentExamId: studentExamId!,
            faceImageData,
          });
          setProctoringSessionId(result.sessionId);
          setFaceVerified(true);
          toast.success("Face verified successfully!");
          setStage("instructions");
        } catch (error: any) {
          toast.error(error.message || "Face verification failed");
        }
      }
    } else {
      toast.error(
        "No face detected. Please position yourself in front of the camera."
      );
    }
  };

  const drawFaceBoxes = (
    detections: faceapi.WithFaceDescriptor<faceapi.WithFaceLandmarks<faceapi.FaceDetection>>[],
    statuses?: Array<{ label: string; color: string }>
  ) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.left = "0";
    canvas.style.top = "0";
    ctx.clearRect(0, 0, width, height);
    detections.forEach((det, idx) => {
      const box = det.detection.box;
      const status = statuses?.[idx];
      ctx.strokeStyle = status?.color ?? "#3b82f6";
      ctx.lineWidth = 2;
      ctx.strokeRect(box.x, box.y, box.width, box.height);
      if (status?.label) {
        ctx.fillStyle = status.color ?? "#3b82f6";
        ctx.font = "14px sans-serif";
        ctx.fillText(status.label, box.x + 6, box.y + 18);
      }
    });
  };

  const analyzeFrame = async (shouldLog: boolean) => {
    if (!videoRef.current || !modelsLoaded) return;
    try {
      const detections = await faceapi
        .detectAllFaces(videoRef.current, FACE_DETECTOR_OPTIONS)
        .withFaceLandmarks()
        .withFaceDescriptors();

      let statuses: Array<{ label: string; color: string }> = [];

      if (detections.length === 0) {
        drawFaceBoxes([]);
        if (shouldLog) {
          logViolation("no_face", "Student not visible in frame", "high", 15000);
        }
        return;
      }

      if (profileDescriptorRef.current) {
        const distances = detections.map((d) =>
          faceapi.euclideanDistance(d.descriptor, profileDescriptorRef.current!)
        );
        const bestDistance = Math.min(...distances);
        const bestIndex = distances.indexOf(bestDistance);
        const recognized = bestDistance <= RECOGNITION_THRESHOLD;
        statuses = detections.map((_, idx) => {
          const isStudent = idx === bestIndex && recognized;
          return {
            label: isStudent ? "Student" : "Unknown",
            color: isStudent ? "#22c55e" : "#f43f5e",
          };
        });
        if (shouldLog && !recognized) {
          logViolation(
            "identity_mismatch",
            "Detected face does not match the registered profile photo",
            "high",
            60000
          );
        }
      } else {
        statuses = detections.map(() => ({
          label: "Unverified",
          color: "#f97316",
        }));
      }

      drawFaceBoxes(detections, statuses);

      if (shouldLog) {
        if (detections.length > 1) {
          logViolation(
            "multiple_faces",
            `${detections.length} faces detected`,
            "high",
            20000
          );
        }
      }
    } catch (error) {
      console.error("Error analyzing frame", error);
    }
  };

  // Monitor for violations during exam
  const monitorForViolations = async () => {
    if (!proctoringSessionId) return;
    await analyzeFrame(true);
  };

  // Log violation
  const logViolation = async (
    type:
      | "multiple_faces"
      | "no_face"
      | "tab_switch"
      | "browser_blur"
      | "suspicious_movement"
      | "unauthorized_device"
      | "missing_profile_photo"
      | "identity_mismatch",
    details: string,
    severity: "low" | "medium" | "high",
    cooldownMs = 0
  ) => {
    if (!proctoringSessionId) return;
    if (cooldownMs > 0) {
      const lastAt = lastViolationRef.current[type] ?? 0;
      const now = Date.now();
      if (now - lastAt < cooldownMs) {
        return;
      }
      lastViolationRef.current[type] = now;
    }

    let screenshotData: string | undefined;
    if (videoRef.current) {
      const canvas = document.createElement("canvas");
      canvas.width = videoRef.current.videoWidth || 640;
      canvas.height = videoRef.current.videoHeight || 480;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0);
        screenshotData = canvas.toDataURL("image/jpeg", 0.7);
      }
    }

    try {
      await logViolationMutation.mutateAsync({
        sessionId: proctoringSessionId,
        violationType: type,
        details,
        screenshotData,
        severity,
      });
    } catch (error) {
      console.error("Error logging violation:", error);
    }
  };

  // Detect tab switching
  useEffect(() => {
    if (stage !== "exam") return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        logViolation(
          "tab_switch",
          "Student switched tabs or minimized browser",
          "high"
        );
      }
    };

    const handleBlur = () => {
      logViolation("browser_blur", "Browser lost focus", "medium");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, proctoringSessionId]);

  // Start monitoring when exam begins
  useEffect(() => {
    if (stage === "exam" && modelsLoaded && proctoringSessionId) {
      monitoringIntervalRef.current = setInterval(monitorForViolations, 3000);
    }

    return () => {
      if (monitoringIntervalRef.current) {
        clearInterval(monitoringIntervalRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, modelsLoaded, proctoringSessionId]);

  useEffect(() => {
    if (!modelsLoaded) return;
    if (stage !== "face-verification" && stage !== "exam") return;
    const intervalMs = stage === "face-verification" ? 800 : 1500;
    previewIntervalRef.current = setInterval(() => analyzeFrame(false), intervalMs);
    return () => {
      if (previewIntervalRef.current) {
        clearInterval(previewIntervalRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, modelsLoaded]);

  // Timer countdown
  useEffect(() => {
    if (stage === "exam" && timeRemaining > 0) {
      timerIntervalRef.current = setInterval(() => {
        setTimeRemaining((prev) => {
          if (prev <= 1) {
            handleSubmit();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, timeRemaining]);

  // Handle passcode submission
  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await startExamMutation.mutateAsync({
        examId: parseInt(examId || "0"),
        passcode: exam?.passcode ? passcode : undefined,
      });
      setStudentExamId(result.studentExamId);

      if (exam?.proctorEnabled) {
        // ✅ don't call startWebcam here (video not mounted yet)
        setStage("face-verification");
      } else {
        setStage("instructions");
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to start exam");
    }
  };

  const renderProfilePhotoWarning = () => {
    if (user?.role !== "student" || user?.avatarUrl) return null;
    return (
      <Alert variant="destructive">
        <AlertDescription>
          We don't have a profile photo on file for you. Upload one on your{" "}
          <a
            href="/dashboard"
            className="font-semibold underline"
            target="_blank"
            rel="noreferrer"
          >
            dashboard
          </a>{" "}
          before starting the exam.{" "}
          <span className="font-semibold">
            Identity verification is required, so the live proctor will block your attempt until a clear portrait is saved.
          </span>
        </AlertDescription>
      </Alert>
    );
  };

  const renderCameraPanel = (options?: { showStatusText?: boolean }) => (
    <div className="space-y-2">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border bg-black shadow-inner">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="h-full w-full object-cover"
          onLoadedMetadata={() => {
            videoRef.current?.play().catch(() => {});
          }}
        />
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
        {!modelsLoaded ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-sm text-white">
            Initializing computer-vision models...
          </div>
        ) : null}
      </div>
      {options?.showStatusText ? (
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Eye className="h-3.5 w-3.5" />
          <span>
            {profileDescriptorStatus === "ready"
              ? "Live feed ready. Stay centered and alone within the bounding box."
              : profileDescriptorStatus === "loading"
                ? "Loading your profile photo for matching..."
                : "No usable profile photo detected--upload a clearer portrait on your dashboard."}
          </span>
        </div>
      ) : null}
    </div>
  );

  // Start exam
  const startExam = () => {
    if (exam) {
      setTimeRemaining(exam.duration * 60);
      setStage("exam");
    }
  };

  // Save answer
  const saveAnswer = (
    questionId: number,
    answer: { selectedOptionId?: number; essayAnswer?: string }
  ) => {
    setAnswers((prev) => ({ ...prev, [questionId]: answer }));

    if (studentExamId) {
      saveAnswerMutation.mutate({
        studentExamId,
        questionId,
        ...answer,
      });
    }
  };

  // Submit exam
  const handleSubmit = async () => {
    if (!studentExamId) return;

    try {
      await submitExamMutation.mutateAsync({ studentExamId });

      // Stop webcam
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      streamRef.current = null;

      setStage("completed");
      toast.success("Exam submitted successfully!");
    } catch (error: any) {
      toast.error(error.message || "Failed to submit exam");
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card>
          <CardContent className="pt-6">
            <p>Please sign in to take exams</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (user && user.role !== "student") {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <CardTitle>Not Available</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p>Only student accounts can access the exam experience.</p>
            <Button onClick={() => setLocation("/dashboard")} className="w-full">
              Back to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Passcode stage
  if (stage === "passcode") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="glass-panel-strong w-full max-w-lg border px-8 py-6 shadow-2xl">
          <CardHeader>
            <CardTitle>{exam?.title}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 mb-4">{renderProfilePhotoWarning()}</div>
            <form onSubmit={handlePasscodeSubmit} className="space-y-4">
              {exam?.passcode && (
                <div>
                  <Label htmlFor="passcode">Exam Passcode</Label>
                  <Input
                    id="passcode"
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    required
                  />
                </div>
              )}
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  Keep your webcam on, remain clearly visible, and make sure the face on camera matches your saved profile portrait for the entire duration.
                </AlertDescription>
              </Alert>
              <Button
                type="submit"
                className="w-full"
                disabled={startExamMutation.isPending}
              >
                {startExamMutation.isPending ? "Starting..." : "Start Exam"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Face verification stage
  if (stage === "face-verification") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="glass-panel-strong w-full max-w-2xl border p-6 shadow-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Camera className="h-6 w-6" />
              Face Verification
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {renderProfilePhotoWarning()}
            <Alert>
              <Eye className="h-4 w-4" />
              <AlertDescription>
                Position your face in the center of the frame. This image will
                be used to verify your identity during the exam.
              </AlertDescription>
            </Alert>

            {renderCameraPanel({ showStatusText: true })}

            {!modelsLoaded && (
              <p className="text-sm text-gray-600">
                Loading face detection models...
              </p>
            )}

            <Button
              onClick={verifyFace}
              className="w-full"
              disabled={
                !modelsLoaded ||
                startProctoringMutation.isPending ||
                (user?.role === "student" && profileDescriptorStatus !== "ready")
              }
            >
              {startProctoringMutation.isPending
                ? "Verifying..."
                : "Verify Face & Continue"}
            </Button>
            {user?.role === "student" && profileDescriptorStatus !== "ready" && (
              <p className="text-sm text-red-600 text-center">
                Upload a clear portrait on your dashboard before continuing.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Instructions stage
  if (stage === "instructions") {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="glass-panel-strong w-full max-w-2xl border p-6 shadow-2xl">
          <CardHeader>
            <CardTitle>Exam Instructions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {renderProfilePhotoWarning()}
            <div className="space-y-2">
              <p>
                <strong>Duration:</strong> {exam?.duration} minutes
              </p>
              <p>
                <strong>Questions:</strong> {questions?.length || 0}
              </p>
            </div>
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                <strong>Important Rules:</strong>
                <ul className="list-disc list-inside mt-2 space-y-1">
                  <li>Do not switch tabs or minimize the browser</li>
                  <li>Remain visible in the webcam throughout</li>
                  <li>No additional people should be visible</li>
                  <li>Keep the webcam preview visible so bounding boxes can track you</li>
                  <li>Any attempt to cheat may invalidate your exam</li>
                  <li>Exam will auto-submit when time expires</li>
                  <li>You have only one attempt for this exam—submissions are final.</li>
                </ul>
              </AlertDescription>
            </Alert>
            <Button onClick={startExam} className="w-full">
              I Understand - Start Exam
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Exam stage
  if (stage === "exam") {
    return (
      <div className="min-h-screen bg-transparent">
        {/* Fixed header with timer */}
        <div className="sticky top-0 z-50 border-b border-white/60 bg-white/80 shadow-[0_25px_65px_-45px_rgba(15,23,42,0.85)] backdrop-blur-2xl">
          <div className="container mx-auto flex items-center justify-between px-4 py-4">
            <h1 className="text-xl font-bold">{exam?.title}</h1>
            <div className="flex items-center gap-4">
              <Badge
                variant={timeRemaining < 300 ? "destructive" : "default"}
                className="text-lg px-4 py-2"
              >
                <Clock className="h-4 w-4 mr-2" />
                {formatTime(timeRemaining)}
              </Badge>
              <Button
                onClick={handleSubmit}
                disabled={submitExamMutation.isPending}
              >
                {submitExamMutation.isPending ? "Submitting..." : "Submit Exam"}
              </Button>
            </div>
          </div>
        </div>

        <div className="container mx-auto grid gap-6 px-4 py-8 lg:grid-cols-4">
          {/* Main content */}
          <div className="lg:col-span-3 space-y-6">
            {renderProfilePhotoWarning()}
            {questions?.map((q, idx) => (
              <Card key={q.id}>
                <CardHeader>
                  <CardTitle className="text-lg">
                    Question {idx + 1}: {q.questionText}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {q.type === "mcq" ? (
                    <RadioGroup
                      value={
                        answers[q.id]?.selectedOptionId
                          ? String(answers[q.id]?.selectedOptionId)
                          : ""
                      }
                      onValueChange={(val) =>
                        saveAnswer(q.id, { selectedOptionId: Number(val) })
                      }
                    >
                      {q.options?.map((opt) => (
                        <div
                          key={opt.id}
                          className="flex items-center space-x-2"
                        >
                          <RadioGroupItem
                            value={String(opt.id)}
                            id={`q${q.id}-opt${opt.id}`}
                          />
                          <Label htmlFor={`q${q.id}-opt${opt.id}`}>
                            {opt.optionText}
                          </Label>
                        </div>
                      ))}
                    </RadioGroup>
                  ) : (
                    <Textarea
                      value={answers[q.id]?.essayAnswer || ""}
                      onChange={(e) =>
                        saveAnswer(q.id, { essayAnswer: e.target.value })
                      }
                      placeholder="Type your answer..."
                    />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Live Webcam</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {renderCameraPanel()}
                <p className="text-xs text-gray-500">
                  Bounding boxes highlight every detected face. Keep only yourself in frame and remain clearly visible.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  // Completed stage
  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Card className="glass-panel-strong w-full max-w-md border px-6 py-6 shadow-2xl">
        <CardHeader>
          <CardTitle>Exam Completed</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p>Your exam has been submitted successfully.</p>
          <Button onClick={() => setLocation("/dashboard")} className="w-full">
            Back to Dashboard
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

