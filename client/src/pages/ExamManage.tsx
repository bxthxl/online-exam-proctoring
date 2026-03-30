import DashboardLayout from "@/components/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useParams } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { toast } from "sonner";

type Tab = "questions" | "submissions" | "report";

export default function ExamManage() {
  const { examId } = useParams<{ examId: string }>();
  const numericExamId = Number(examId);
  const [, setLocation] = useLocation();

  const { user } = useAuth({
    redirectOnUnauthenticated: true,
    redirectPath: "/login",
  });

  const isLecturer = user?.role === "lecturer";
  const isAdmin = user?.role === "admin";

  const [tab, setTab] = useState<Tab>("questions");
  const [selectedStudentExamId, setSelectedStudentExamId] = useState<number | null>(null);
  const [reactivateOpen, setReactivateOpen] = useState(false);
  const [reactivateStart, setReactivateStart] = useState("");
  const [reactivateEnd, setReactivateEnd] = useState("");
  const [gradeDrafts, setGradeDrafts] = useState<Record<number, number>>({});

  const utils = trpc.useUtils();

  const examQuery = trpc.exams.getById.useQuery(
    { examId: numericExamId },
    { enabled: Number.isFinite(numericExamId) && numericExamId > 0 }
  );

  const questionsQuery = trpc.questions.listByExam.useQuery(
    { examId: numericExamId },
    { enabled: Number.isFinite(numericExamId) && numericExamId > 0 }
  );

  const submissionsQuery = trpc.grading.listSubmissions.useQuery(
    { examId: numericExamId },
    {
      enabled:
        Number.isFinite(numericExamId) &&
        numericExamId > 0 &&
        (tab === "submissions" || tab === "report"),
    }
  );

  const reportQuery = trpc.reports.examSummary.useQuery(
    { examId: numericExamId },
    {
      enabled: Number.isFinite(numericExamId) && numericExamId > 0 && tab === "report",
    }
  );

  const submissionDetailQuery = trpc.grading.getSubmissionDetail.useQuery(
    { studentExamId: selectedStudentExamId ?? 0 },
    {
      enabled: tab === "submissions" && !!selectedStudentExamId,
    }
  );

  const createQuestion = trpc.questions.create.useMutation({
    onSuccess: async () => {
      await utils.questions.listByExam.invalidate({ examId: numericExamId });
      setQuestionText("");
      setPoints(1);
      setQuestionType("mcq");
      setOptions([
        { optionText: "", isCorrect: true, orderIndex: 0 },
        { optionText: "", isCorrect: false, orderIndex: 1 },
        { optionText: "", isCorrect: false, orderIndex: 2 },
        { optionText: "", isCorrect: false, orderIndex: 3 },
      ]);
    },
  });

  const deleteQuestion = trpc.questions.delete.useMutation({
    onSuccess: async () => {
      await utils.questions.listByExam.invalidate({ examId: numericExamId });
    },
  });

  const reactivateExam = trpc.exams.reactivate.useMutation({
    onSuccess: async () => {
      await Promise.all([
        examQuery.refetch(),
        utils.exams.list.invalidate(),
      ]);
      toast.success("Exam schedule updated");
      setReactivateOpen(false);
    },
    onError: (error) => {
      toast.error(error.message || "Unable to update exam schedule");
    },
  });

  const publishResults = trpc.grading.publishResults.useMutation({
    onSuccess: async () => {
      await utils.grading.listSubmissions.invalidate({ examId: numericExamId });
      await utils.reports.examSummary.invalidate({ examId: numericExamId });
      toast.success("Results published successfully.");
    },
  });

  const gradeEssay = trpc.grading.gradeEssay.useMutation({
    onSuccess: async () => {
      if (selectedStudentExamId) {
        await utils.grading.getSubmissionDetail.invalidate({
          studentExamId: selectedStudentExamId,
        });
      }
      await Promise.all([
        utils.grading.listSubmissions.invalidate({ examId: numericExamId }),
        utils.reports.examSummary.invalidate({ examId: numericExamId }),
      ]);
      toast.success("Score saved");
    },
    onError: (error) => {
      toast.error(error.message || "Could not save score");
    },
  });

  const setIntegrityStatus = trpc.grading.setIntegrityStatus.useMutation({
    onSuccess: async () => {
      if (selectedStudentExamId) {
        await Promise.all([
          utils.grading.getSubmissionDetail.invalidate({ studentExamId: selectedStudentExamId }),
          utils.grading.listSubmissions.invalidate({ examId: numericExamId }),
          utils.reports.examSummary.invalidate({ examId: numericExamId }),
        ]);
      }
      toast.success("Integrity status updated");
    },
    onError: (error) => {
      toast.error(error.message || "Unable to update integrity status");
    },
  });

  const handleSaveGrade = (answerId: number, maxPoints: number) => {
    const draft = gradeDrafts[answerId] ?? 0;
    const sanitized = Math.max(0, Math.min(draft, maxPoints));
    setGradeDrafts((prev) => ({ ...prev, [answerId]: sanitized }));
    gradeEssay.mutate({
      answerId,
      pointsAwarded: sanitized,
    });
  };

  const [questionText, setQuestionText] = useState("");
  const [questionType, setQuestionType] = useState<"mcq" | "essay">("mcq");
  const [points, setPoints] = useState(1);
  const [options, setOptions] = useState([
    { optionText: "", isCorrect: true, orderIndex: 0 },
    { optionText: "", isCorrect: false, orderIndex: 1 },
    { optionText: "", isCorrect: false, orderIndex: 2 },
    { optionText: "", isCorrect: false, orderIndex: 3 },
  ]);

  useEffect(() => {
    const detail = submissionDetailQuery.data;
    if (!detail) return;
    const drafts: Record<number, number> = {};
    detail.questions.forEach((question: any) => {
      if (question.answer?.id) {
        drafts[question.answer.id] = question.answer.pointsAwarded ?? 0;
      }
    });
    setGradeDrafts(drafts);
  }, [submissionDetailQuery.data]);

  const nextOrderIndex = useMemo(() => {
    const list = questionsQuery.data ?? [];
    if (list.length === 0) return 0;
    return Math.max(...list.map((q: any) => q.orderIndex ?? 0)) + 1;
  }, [questionsQuery.data]);

  if (!isLecturer && !isAdmin) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Access Denied</CardTitle>
              <CardDescription>Lecturer/Admin only.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={() => setLocation("/dashboard")}>
                Go back
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  if (examQuery.isLoading) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  const exam = examQuery.data;
  if (!exam) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <Card className="w-full max-w-md text-center">
            <CardHeader>
              <CardTitle>Exam not found</CardTitle>
              <CardDescription>The requested exam does not exist.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={() => setLocation("/exams")} className="w-full">
                Back to exams
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  const ownsExam = isLecturer && exam.lecturerId === user?.id;
  const canEditExam = ownsExam;
  const canViewExam = isAdmin || ownsExam;

  if (!canViewExam) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <Card className="w-full max-w-md text-center">
            <CardHeader>
              <CardTitle>Access restricted</CardTitle>
              <CardDescription>This exam belongs to another lecturer.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={() => setLocation("/exams")}>
                Back to exams
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  const examEnded = new Date(exam.endTime).getTime() < Date.now();

  const formatDateTimeLocal = (value: Date | string) => {
    const date = typeof value === "string" ? new Date(value) : value;
    const pad = (num: number) => num.toString().padStart(2, "0");
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  const openReactivateDialog = () => {
    const start = new Date();
    const suggestedEnd = new Date(
      start.getTime() + Math.max(exam.duration, 30) * 60 * 1000
    );
    setReactivateStart(formatDateTimeLocal(start));
    setReactivateEnd(formatDateTimeLocal(suggestedEnd));
    setReactivateOpen(true);
  };

  const handleReactivate = () => {
    if (!reactivateStart || !reactivateEnd) {
      toast.error("Select both start and end time");
      return;
    }
    const startDate = new Date(reactivateStart);
    const endDate = new Date(reactivateEnd);
    if (startDate >= endDate) {
      toast.error("End time must be after start time");
      return;
    }
    reactivateExam.mutate({
      examId: numericExamId,
      startTime: startDate,
      endTime: endDate,
    });
  };

  const handleIntegrityUpdate = (status: "clear" | "cheating") => {
    if (!selectedStudentExamId) {
      toast.error("Select a submission first");
      return;
    }

    if (status === "cheating") {
      const confirmFlag = window.confirm(
        "Flag this submission for disciplinary committee review? The student will see the notice immediately."
      );
      if (!confirmFlag) return;
    }

    setIntegrityStatus.mutate({
      studentExamId: selectedStudentExamId,
      status,
    });
  };

  const downloadEvidencePacket = () => {
    const detail = submissionDetailQuery.data;
    if (!detail) {
      toast.error("Load a submission first");
      return;
    }

    const payload = {
      generatedAt: new Date().toISOString(),
      exam: {
        id: detail.exam.id,
        title: detail.exam.title,
        duration: detail.exam.duration,
        startTime: detail.exam.startTime,
        endTime: detail.exam.endTime,
      },
      submission: {
        id: detail.session.id,
        studentId: detail.session.studentId,
        status: detail.session.status,
        score: detail.session.score,
        maxScore: detail.session.maxScore,
        integrityStatus: detail.session.integrityStatus,
        integrityNote: detail.session.integrityNote,
        startTime: detail.session.startTime,
        endTime: detail.session.endTime,
      },
      answers: detail.questions.map((q: any) => ({
        question: q.questionText,
        type: q.questionType,
        points: q.points,
        answer: q.answer?.essayAnswer ?? q.answer?.selectedOptionId ?? null,
        awarded: q.answer?.pointsAwarded ?? 0,
      })),
      violations: detail.violations.map((v: any) => ({
        id: v.id,
        type: v.violationType,
        severity: v.severity,
        details: v.details,
        timestamp: v.timestamp,
        screenshotUrl: v.screenshotUrl,
      })),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `evidence_exam-${detail.exam.id}_student-${detail.session.studentId}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <DashboardLayout>
      <div className="space-y-8">
        <div className="glass-panel rounded-3xl border px-6 py-6 shadow-lg">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.4em] text-slate-500">Exam Control</p>
              <h1 className="text-3xl font-semibold text-slate-900">{exam.title}</h1>
              <p className="text-slate-600">{exam.description || "No description provided."}</p>
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-500">
                <Badge variant={examEnded ? "outline" : "default"} className="rounded-full border border-white/60">
                  {examEnded ? "Closed" : "Active"}
                </Badge>
                <span>
                  Window: {new Date(exam.startTime).toLocaleString()} — {new Date(exam.endTime).toLocaleString()}
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button variant="outline" onClick={() => setLocation("/exams")} className="rounded-full">
                Back to Exams
              </Button>
              {canEditExam && (
                <Button
                  variant={examEnded ? "default" : "secondary"}
                  onClick={openReactivateDialog}
                  className="rounded-full shadow-lg shadow-primary/20"
                >
                  {examEnded ? "Reactivate Exam" : "Adjust Schedule"}
                </Button>
              )}
            </div>
          </div>
        </div>

        {!canEditExam && (
          <div className="glass-panel rounded-2xl border border-dashed border-white/60 bg-white/70 p-4 text-sm text-slate-700">
            You are viewing this exam in read-only mode. Only the lecturer who created it can make changes.
          </div>
        )}

        <Dialog open={reactivateOpen} onOpenChange={setReactivateOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Update exam schedule</DialogTitle>
              <DialogDescription>
                Pick the window when this exam should be available again. Students can only start within this period.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="reactivate-start">Start time</Label>
                <Input
                  id="reactivate-start"
                  type="datetime-local"
                  value={reactivateStart}
                  onChange={(e) => setReactivateStart(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reactivate-end">End time</Label>
                <Input
                  id="reactivate-end"
                  type="datetime-local"
                  value={reactivateEnd}
                  onChange={(e) => setReactivateEnd(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => setReactivateOpen(false)} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button onClick={handleReactivate} disabled={reactivateExam.isPending} className="w-full sm:w-auto">
                {reactivateExam.isPending ? "Saving..." : "Save schedule"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <div className="glass-panel inline-flex flex-wrap gap-2 rounded-full border border-transparent bg-white/75 p-1 shadow-inner">
          <Button
            variant={tab === "questions" ? "default" : "outline"}
            className={`rounded-full ${tab === "questions" ? "shadow-md shadow-primary/25" : "bg-transparent border-transparent text-slate-600 hover:bg-white/70"}`}
            onClick={() => setTab("questions")}
          >
            Questions
          </Button>
          <Button
            variant={tab === "submissions" ? "default" : "outline"}
            className={`rounded-full ${tab === "submissions" ? "shadow-md shadow-primary/25" : "bg-transparent border-transparent text-slate-600 hover:bg-white/70"}`}
            onClick={() => setTab("submissions")}
          >
            Submissions
          </Button>
          <Button
            variant={tab === "report" ? "default" : "outline"}
            className={`rounded-full ${tab === "report" ? "shadow-md shadow-primary/25" : "bg-transparent border-transparent text-slate-600 hover:bg-white/70"}`}
            onClick={() => setTab("report")}
          >
            Report
          </Button>
        </div>

        {tab === "questions" && (
          <div className={`grid gap-4 ${canEditExam ? "lg:grid-cols-2" : ""}`}>
            {canEditExam && (

            <Card className="glass-panel border-transparent">
              <CardHeader>
                <CardTitle>Add Question</CardTitle>
                <CardDescription>Create MCQ or Essay question</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1">
                  <div className="text-sm font-medium">Question Text</div>
                  <textarea
                    className="w-full min-h-[110px] rounded-md border p-2"
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="text-sm font-medium">Type</div>
                    <select
                      className="w-full rounded-md border p-2"
                      value={questionType}
                      onChange={(e) => setQuestionType(e.target.value as "mcq" | "essay")}
                    >
                      <option value="mcq">MCQ</option>
                      <option value="essay">Essay</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <div className="text-sm font-medium">Points</div>
                    <input
                      className="w-full rounded-md border p-2"
                      type="number"
                      min={1}
                      value={points}
                      onChange={(e) => setPoints(Number(e.target.value))}
                    />
                  </div>
                </div>

                {questionType === "mcq" && (
                  <div className="space-y-2">
                    <div className="text-sm font-medium">Options (select correct one)</div>
                    {options.map((op, i) => (
                      <div key={i} className="flex gap-2 items-center">
                        <input
                          type="radio"
                          name="correct"
                          checked={op.isCorrect}
                          onChange={() => {
                            setOptions((prev) =>
                              prev.map((p, idx) => ({ ...p, isCorrect: idx === i }))
                            );
                          }}
                        />
                        <input
                          className="w-full rounded-md border p-2"
                          placeholder={`Option ${i + 1}`}
                          value={op.optionText}
                          onChange={(e) => {
                            const val = e.target.value;
                            setOptions((prev) =>
                              prev.map((p, idx) => (idx === i ? { ...p, optionText: val } : p))
                            );
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                <Button
                  className="w-full"
                  disabled={createQuestion.isPending}
                  onClick={() => {
                    if (!questionText.trim()) {
                      toast.error("Enter question text");
                      return;
                    }
                    if (questionType === "mcq") {
                      const filled = options.filter((o) => o.optionText.trim().length > 0);
                      if (filled.length < 2) {
                        toast.error("Add at least 2 options");
                        return;
                      }
                      if (!filled.some((o) => o.isCorrect)) {
                        toast.error("Pick a correct option");
                        return;
                      }
                    }

                    createQuestion.mutate({
                      examId: numericExamId,
                      questionText: questionText.trim(),
                      questionType,
                      points,
                      orderIndex: nextOrderIndex,
                      options:
                        questionType === "mcq"
                          ? options
                              .map((o, idx) => ({ ...o, orderIndex: idx }))
                              .filter((o) => o.optionText.trim().length > 0)
                          : undefined,
                    });
                  }}
                >
                  Add Question
                </Button>
              </CardContent>
            </Card>
            )}


            <Card className="glass-panel border-transparent">
              <CardHeader>
                <CardTitle>Existing Questions</CardTitle>
                <CardDescription>Delete and re-create for edits</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {questionsQuery.isLoading ? (
                  <div className="text-sm text-gray-500">Loading…</div>
                ) : (questionsQuery.data?.length ?? 0) === 0 ? (
                  <div className="text-sm text-gray-500">No questions yet.</div>
                ) : (
                  <div className="space-y-3">
                    {questionsQuery.data!.map((q: any) => (
                      <div key={q.id} className="border rounded-lg p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-semibold">{q.questionText}</div>
                            <div className="text-xs text-gray-600">
                              Type: {q.questionType.toUpperCase()} • Points: {q.points} • Order:{" "}
                              {q.orderIndex}
                            </div>
                          </div>
                          {canEditExam && (
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={deleteQuestion.isPending}
                              onClick={() => {
                                const ok = window.confirm("Delete this question?");
                                if (!ok) return;
                                deleteQuestion.mutate({ questionId: q.id });
                              }}
                            >
                              Delete
                            </Button>
                          )}
                        </div>

                        {q.questionType === "mcq" && q.options?.length > 0 && (
                          <ul className="mt-2 text-sm list-disc pl-5">
                            {q.options.map((o: any) => (
                              <li key={o.id}>
                                {o.optionText} {o.isCorrect ? "✅" : ""}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {tab === "submissions" && (
          <div className="grid lg:grid-cols-2 gap-4">

            <Card className="glass-panel border-transparent">
              <CardHeader>
                <CardTitle>Student Submissions</CardTitle>
                <CardDescription>Select a submission to inspect answers</CardDescription>
              </CardHeader>
              <CardContent>
                {submissionsQuery.isLoading ? (
                  <div className="text-sm text-gray-500">Loading…</div>
                ) : (submissionsQuery.data?.length ?? 0) === 0 ? (
                  <div className="text-sm text-gray-500">No submissions yet.</div>
                ) : (
                  <div className="space-y-3">
                    {submissionsQuery.data!.map((s: any) => (
                      <div
                        key={s.id}
                        className={`border rounded-lg p-3 cursor-pointer ${
                          selectedStudentExamId === s.id ? "border-blue-600 bg-blue-50" : ""
                        }`}
                        onClick={() => setSelectedStudentExamId(s.id)}
                      >
                        <div className="font-semibold">
                          {s.studentName ?? `Student #${s.studentId}`}
                        </div>
                        <div className="text-xs text-gray-500">{s.studentEmail ?? ""}</div>
                        <div className="text-sm mt-2">
                          Status: <b>{s.status}</b>
                        </div>
                        <div className="text-sm">
                          Score: <b>{s.score ?? 0}</b> / {s.maxScore ?? 0}
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          Started: {s.startTime ? new Date(s.startTime).toLocaleString() : "-"}
                        </div>
                        <div className="text-xs text-gray-500">
                          Ended: {s.endTime ? new Date(s.endTime).toLocaleString() : "-"}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>


            <Card className="glass-panel border-transparent">
              <CardHeader>
                <CardTitle>Submission Detail</CardTitle>
                <CardDescription>
                  View responses, grade essays, inspect violations
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!selectedStudentExamId ? (
                  <div className="text-sm text-gray-500">Select a student submission.</div>
                ) : submissionDetailQuery.isLoading ? (
                  <div className="text-sm text-gray-500">Loading…</div>
                ) : !submissionDetailQuery.data ? (
                  <div className="text-sm text-gray-500">No detail found.</div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-white/60 bg-white/75 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold text-slate-800">Academic integrity status</p>
                        <Badge variant={submissionDetailQuery.data.session.integrityStatus === "cheating" ? "destructive" : "secondary"}>
                          {submissionDetailQuery.data.session.integrityStatus === "cheating" ? "Requires committee" : "Clear"}
                        </Badge>
                      </div>
                      {submissionDetailQuery.data.session.integrityStatus === "cheating" ? (
                        <Alert variant="destructive">
                          <AlertDescription className="text-sm">
                            This submission has been marked as cheating. Notify the disciplinary committee and invite the student for questioning.
                            {submissionDetailQuery.data.session.integrityNote ? (
                              <span className="block font-semibold text-slate-800 mt-2">
                                {submissionDetailQuery.data.session.integrityNote}
                              </span>
                            ) : null}
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <Alert>
                          <AlertDescription className="text-sm text-slate-600">
                            No disciplinary action recorded. Use the buttons below if you need to escalate.
                          </AlertDescription>
                        </Alert>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {canEditExam && (
                          <>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={setIntegrityStatus.isPending}
                              onClick={() => handleIntegrityUpdate("cheating")}
                            >
                              Mark for disciplinary hearing
                            </Button>
                            {submissionDetailQuery.data.session.integrityStatus === "cheating" && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={setIntegrityStatus.isPending}
                                onClick={() => handleIntegrityUpdate("clear")}
                              >
                                Clear flag
                              </Button>
                            )}
                          </>
                        )}
                        <Button size="sm" variant="ghost" onClick={downloadEvidencePacket}>
                          Download evidence packet
                        </Button>
                      </div>
                    </div>

                    {submissionDetailQuery.data.proctoringSession && (
                      <div className="rounded-lg border p-3 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">Proctoring Session</p>
                          {submissionDetailQuery.data.proctoringSession.startTime && (
                            <p className="text-xs text-gray-500">
                              Started{" "}
                              {new Date(
                                submissionDetailQuery.data.proctoringSession.startTime
                              ).toLocaleString()}
                            </p>
                          )}
                        </div>
                        {submissionDetailQuery.data.proctoringSession.faceImageUrl ? (
                          <img
                            src={submissionDetailQuery.data.proctoringSession.faceImageUrl}
                            alt="Face verification capture"
                            className="h-44 w-full rounded-lg object-cover"
                          />
                        ) : (
                          <p className="text-xs text-gray-500">
                            No verification snapshot captured.
                          </p>
                        )}
                      </div>
                    )}
                    {submissionDetailQuery.data.questions.map((q: any, idx: number) => (
                      <div key={q.id} className="border rounded-lg p-3">
                        <div className="font-semibold mb-2">
                          {idx + 1}. {q.questionText}
                        </div>
                        <div className="text-xs text-gray-500 mb-2">
                          {q.questionType.toUpperCase()} • Points: {q.points}
                        </div>

                        {q.questionType === "mcq" ? (
                          <div className="space-y-1">
                            {q.options.map((opt: any) => {
                              const selected = q.answer?.selectedOptionId === opt.id;
                              return (
                                <div
                                  key={opt.id}
                                  className={`text-sm rounded border p-2 ${
                                    selected ? "border-blue-600 bg-blue-50" : ""
                                  }`}
                                >
                                  {opt.optionText}{" "}
                                  {opt.isCorrect ? <span className="text-green-600">✅ correct</span> : null}
                                  {selected ? <span className="text-blue-600"> • selected</span> : null}
                                </div>
                              );
                            })}
                            <div className="text-sm mt-2">
                              Auto score: <b>{q.answer?.pointsAwarded ?? 0}</b>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="rounded border p-3 bg-gray-50 text-sm whitespace-pre-wrap">
                              {q.answer?.essayAnswer || "No response"}
                            </div>
                          </div>
                        )}

                        {q.answer ? (
                          <div className="mt-3 flex items-center gap-2">
                            <input
                              type="number"
                              min={0}
                              max={q.points}
                              value={gradeDrafts[q.answer.id] ?? 0}
                              onChange={(e) => {
                                const value = Number(e.target.value);
                                setGradeDrafts((prev) => ({
                                  ...prev,
                                  [q.answer.id]: Number.isFinite(value) ? value : 0,
                                }));
                              }}
                              className="w-28 rounded border p-2"
                              disabled={!canEditExam}
                            />
                            <Button
                              size="sm"
                              disabled={!canEditExam || gradeEssay.isPending}
                              onClick={() => handleSaveGrade(q.answer.id, q.points)}
                            >
                              Save Grade
                            </Button>
                            <span className="text-sm text-gray-600">
                              / {q.points} marks
                            </span>
                          </div>
                        ) : null}
                      </div>
                    ))}

                    <div className="border rounded-lg p-3">
                      <div className="font-semibold mb-2">Proctoring Violations</div>
                      {(submissionDetailQuery.data.violations?.length ?? 0) === 0 ? (
                        <div className="text-sm text-gray-500">No violations logged.</div>
                      ) : (
                        <div className="space-y-2">
                          {submissionDetailQuery.data.violations.map((v: any) => (
                            <div key={v.id} className="border rounded p-3 text-sm space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold">{formatViolationLabel(v.violationType)}</span>
                                <Badge variant={mapSeverityToVariant(v.severity)} className="text-xs capitalize">
                                  {v.severity}
                                </Badge>
                              </div>
                              <div className="text-gray-600">{v.details || "-"}</div>
                              {v.screenshotUrl && (
                                <a
                                  href={v.screenshotUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="block overflow-hidden rounded-md border"
                                >
                                  <img
                                    src={v.screenshotUrl}
                                    alt={`${v.violationType} evidence`}
                                    className="h-40 w-full object-cover"
                                  />
                                </a>
                              )}
                              <div className="text-xs text-gray-500">
                                {v.timestamp ? new Date(v.timestamp).toLocaleString() : ""}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {tab === "report" && (
          <div className="space-y-4">

            <Card className="glass-panel border-transparent">
              <CardHeader>
                <CardTitle>Report</CardTitle>
                <CardDescription>Quick exam statistics</CardDescription>
              </CardHeader>
              <CardContent className="grid md:grid-cols-2 gap-3">
                {reportQuery.isLoading ? (
                  <div className="text-sm text-gray-500">Loading…</div>
                ) : (
                  <>
                    <div className="border rounded-lg p-3">
                      <div className="text-xs text-gray-500">Total attempts</div>
                      <div className="text-2xl font-bold">
                        {reportQuery.data?.totalAttempts ?? 0}
                      </div>
                    </div>
                    <div className="border rounded-lg p-3">
                      <div className="text-xs text-gray-500">Submitted</div>
                      <div className="text-2xl font-bold">
                        {reportQuery.data?.submitted ?? 0}
                      </div>
                    </div>
                    <div className="border rounded-lg p-3">
                      <div className="text-xs text-gray-500">In Progress</div>
                      <div className="text-2xl font-bold">
                        {reportQuery.data?.inProgress ?? 0}
                      </div>
                    </div>
                    <div className="border rounded-lg p-3">
                      <div className="text-xs text-gray-500">Average Score</div>
                      <div className="text-2xl font-bold">
                        {Math.round(reportQuery.data?.avgScore ?? 0)}
                      </div>
                    </div>
                    <div className="border rounded-lg p-3">
                      <div className="text-xs text-gray-500">Violations</div>
                      <div className="text-2xl font-bold">
                        {reportQuery.data?.violations ?? 0}
                      </div>
                    </div>
                    <div className="border rounded-lg p-3 flex items-end">
                      <Button
                        className="w-full"
                        disabled={!canEditExam || publishResults.isPending}
                        onClick={() => {
                          if (!canEditExam) return;
                          const ok = window.confirm(
                            "Publish results for all submitted students in this exam?"
                          );
                          if (!ok) return;
                          publishResults.mutate({ examId: numericExamId });
                        }}
                      >
                        {publishResults.isPending ? "Publishing..." : "Publish Results"}
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>


            <Card className="glass-panel border-transparent">
              <CardHeader>
                <CardTitle>Result Status</CardTitle>
                <CardDescription>Who has graded/published results</CardDescription>
              </CardHeader>
              <CardContent>
                {submissionsQuery.isLoading ? (
                  <div className="text-sm text-gray-500">Loading…</div>
                ) : (submissionsQuery.data?.length ?? 0) === 0 ? (
                  <div className="text-sm text-gray-500">No submissions yet.</div>
                ) : (
                  <div className="overflow-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left border-b">
                          <th className="py-2">Student</th>
                          <th>Status</th>
                          <th>Score</th>
                          <th>Started</th>
                          <th>Ended</th>
                        </tr>
                      </thead>
                      <tbody>
                        {submissionsQuery.data!.map((s: any) => (
                          <tr key={s.id} className="border-b">
                            <td className="py-2">
                              <div className="font-medium">
                                {s.studentName ?? `Student #${s.studentId}`}
                              </div>
                              <div className="text-xs text-gray-500">
                                {s.studentEmail ?? ""}
                              </div>
                            </td>
                            <td>{s.status}</td>
                            <td>
                              {s.score ?? 0}/{s.maxScore ?? 0}
                            </td>
                            <td>
                              {s.startTime ? new Date(s.startTime).toLocaleString() : "-"}
                            </td>
                            <td>
                              {s.endTime ? new Date(s.endTime).toLocaleString() : "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

function formatViolationLabel(value: string) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function mapSeverityToVariant(
  severity: string
): "default" | "secondary" | "destructive" | "outline" {
  switch (severity) {
    case "high":
      return "destructive";
    case "medium":
      return "default";
    default:
      return "secondary";
  }
}
