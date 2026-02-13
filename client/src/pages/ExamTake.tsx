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
import { Camera, AlertTriangle, Clock, Eye, CheckCircle2 } from "lucide-react";
import * as faceapi from "@vladmandic/face-api";

type ExamStage = "passcode" | "face-verification" | "instructions" | "exam" | "completed";

export default function ExamTake() {
  const { examId } = useParams<{ examId: string }>();
  const [, setLocation] = useLocation();
  const { user, isAuthenticated } = useAuth();
  
  const [stage, setStage] = useState<ExamStage>("passcode");
  const [passcode, setPasscode] = useState("");
  const [studentExamId, setStudentExamId] = useState<number | null>(null);
  const [proctoringSessionId, setProctoringSessionId] = useState<number | null>(null);
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<number, { selectedOptionId?: number; essayAnswer?: string }>>({});
  const [violations, setViolations] = useState<string[]>([]);
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [faceVerified, setFaceVerified] = useState(false);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const monitoringIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);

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
        const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model";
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

  // Start webcam
  const startWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: 640, height: 480 },
        audio: false 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
      }
    } catch (error) {
      console.error("Error accessing webcam:", error);
      toast.error("Webcam access required for proctored exams");
    }
  };

  // Face verification
  const verifyFace = async () => {
    if (!videoRef.current || !modelsLoaded) return;

    const detection = await faceapi
      .detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor();

    if (detection) {
      // Capture face image
      const canvas = document.createElement("canvas");
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(videoRef.current, 0, 0);
        const faceImageData = canvas.toDataURL("image/jpeg", 0.8);
        
        // Start proctoring session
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
      toast.error("No face detected. Please position yourself in front of the camera.");
    }
  };

  // Monitor for violations during exam
  const monitorForViolations = async () => {
    if (!videoRef.current || !modelsLoaded || !proctoringSessionId) return;

    try {
      const detections = await faceapi
        .detectAllFaces(videoRef.current, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks();

      if (detections.length === 0) {
        // No face detected
        logViolation("no_face", "Student not visible in frame", "high");
      } else if (detections.length > 1) {
        // Multiple faces detected
        logViolation("multiple_faces", `${detections.length} faces detected`, "high");
      }
    } catch (error) {
      console.error("Error during monitoring:", error);
    }
  };

  // Log violation
  const logViolation = async (
    type: "multiple_faces" | "no_face" | "tab_switch" | "browser_blur" | "suspicious_movement" | "unauthorized_device",
    details: string,
    severity: "low" | "medium" | "high"
  ) => {
    if (!proctoringSessionId) return;

    // Capture screenshot
    let screenshotData: string | undefined;
    if (videoRef.current) {
      const canvas = document.createElement("canvas");
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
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
      setViolations(prev => [...prev, `${type}: ${details}`]);
      toast.warning(`Violation detected: ${details}`);
    } catch (error) {
      console.error("Error logging violation:", error);
    }
  };

  // Detect tab switching
  useEffect(() => {
    if (stage !== "exam") return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        logViolation("tab_switch", "Student switched tabs or minimized browser", "high");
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
  }, [stage, modelsLoaded, proctoringSessionId]);

  // Timer countdown
  useEffect(() => {
    if (stage === "exam" && timeRemaining > 0) {
      timerIntervalRef.current = setInterval(() => {
        setTimeRemaining(prev => {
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
  }, [stage, timeRemaining]);

  // Cleanup webcam on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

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
        await startWebcam();
        setStage("face-verification");
      } else {
        setStage("instructions");
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to start exam");
    }
  };

  // Start exam
  const startExam = () => {
    if (exam) {
      setTimeRemaining(exam.duration * 60);
      setStage("exam");
    }
  };

  // Save answer
  const saveAnswer = (questionId: number, answer: { selectedOptionId?: number; essayAnswer?: string }) => {
    setAnswers(prev => ({ ...prev, [questionId]: answer }));
    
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
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      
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

  // Passcode stage
  if (stage === "passcode") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{exam?.title}</CardTitle>
          </CardHeader>
          <CardContent>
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
                  This exam is proctored. You will need to grant webcam access and remain visible throughout.
                </AlertDescription>
              </Alert>
              <Button type="submit" className="w-full" disabled={startExamMutation.isPending}>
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
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Camera className="h-6 w-6" />
              Face Verification
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert>
              <Eye className="h-4 w-4" />
              <AlertDescription>
                Position your face in the center of the frame. This image will be used to verify your identity during the exam.
              </AlertDescription>
            </Alert>
            <div className="relative">
              <video
                ref={videoRef}
                autoPlay
                muted
                className="w-full rounded-lg border"
              />
              <canvas ref={canvasRef} className="hidden" />
            </div>
            {!modelsLoaded && (
              <p className="text-sm text-gray-600">Loading face detection models...</p>
            )}
            <Button
              onClick={verifyFace}
              className="w-full"
              disabled={!modelsLoaded || startProctoringMutation.isPending}
            >
              {startProctoringMutation.isPending ? "Verifying..." : "Verify Face & Continue"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Instructions stage
  if (stage === "instructions") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle>Exam Instructions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p><strong>Duration:</strong> {exam?.duration} minutes</p>
              <p><strong>Questions:</strong> {questions?.length || 0}</p>
            </div>
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                <strong>Important Rules:</strong>
                <ul className="list-disc list-inside mt-2 space-y-1">
                  <li>Do not switch tabs or minimize the browser</li>
                  <li>Remain visible in the webcam throughout</li>
                  <li>No additional people should be visible</li>
                  <li>Violations will be logged and reported</li>
                  <li>Exam will auto-submit when time expires</li>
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
      <div className="min-h-screen bg-gray-50">
        {/* Fixed header with timer */}
        <div className="sticky top-0 z-50 bg-white border-b shadow-sm">
          <div className="container mx-auto px-4 py-4 flex justify-between items-center">
            <h1 className="text-xl font-bold">{exam?.title}</h1>
            <div className="flex items-center gap-4">
              <Badge variant={timeRemaining < 300 ? "destructive" : "default"} className="text-lg px-4 py-2">
                <Clock className="h-4 w-4 mr-2" />
                {formatTime(timeRemaining)}
              </Badge>
              <Button onClick={handleSubmit} disabled={submitExamMutation.isPending}>
                {submitExamMutation.isPending ? "Submitting..." : "Submit Exam"}
              </Button>
            </div>
          </div>
        </div>

        <div className="container mx-auto px-4 py-8 grid lg:grid-cols-4 gap-6">
          {/* Main content */}
          <div className="lg:col-span-3 space-y-6">
            {questions?.map((question, index) => (
              <Card key={question.id}>
                <CardHeader>
                  <CardTitle className="text-lg">
                    Question {index + 1} ({question.points} {question.points === 1 ? "point" : "points"})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-gray-900">{question.questionText}</p>

                  {question.questionType === "mcq" && (
                    <RadioGroup
                      value={answers[question.id]?.selectedOptionId?.toString()}
                      onValueChange={(value) => saveAnswer(question.id, { selectedOptionId: parseInt(value) })}
                    >
                      {question.options.map((option) => (
                        <div key={option.id} className="flex items-center space-x-2">
                          <RadioGroupItem value={option.id.toString()} id={`option-${option.id}`} />
                          <Label htmlFor={`option-${option.id}`} className="cursor-pointer">
                            {option.optionText}
                          </Label>
                        </div>
                      ))}
                    </RadioGroup>
                  )}

                  {question.questionType === "essay" && (
                    <Textarea
                      value={answers[question.id]?.essayAnswer || ""}
                      onChange={(e) => saveAnswer(question.id, { essayAnswer: e.target.value })}
                      placeholder="Type your answer here..."
                      rows={6}
                    />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Sidebar with webcam and violations */}
          <div className="lg:col-span-1 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Proctoring Monitor</CardTitle>
              </CardHeader>
              <CardContent>
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  className="w-full rounded border"
                />
              </CardContent>
            </Card>

            {violations.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm text-destructive">Violations ({violations.length})</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-xs">
                    {violations.slice(-5).map((v, i) => (
                      <p key={i} className="text-gray-600">{v}</p>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Completed stage
  if (stage === "completed") {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="pt-6 space-y-4">
            <CheckCircle2 className="h-16 w-16 text-green-500 mx-auto" />
            <h2 className="text-2xl font-bold">Exam Submitted!</h2>
            <p className="text-gray-600">
              Your exam has been submitted successfully. Results will be available once grading is complete.
            </p>
            <Button onClick={() => setLocation("/dashboard")} className="w-full">
              Return to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return null;
}
