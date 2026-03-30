import { useMemo, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type OptionDraft = { optionText: string; isCorrect: boolean };

export default function ExamQuestions() {
  const [, params] = useRoute("/exams/:examId/questions");
  const [, setLocation] = useLocation();

  const examId = useMemo(() => Number(params?.examId), [params?.examId]);

  const [questionType, setQuestionType] = useState<"mcq" | "essay">("mcq");
  const [questionText, setQuestionText] = useState("");
  const [points, setPoints] = useState(1);

  const [options, setOptions] = useState<OptionDraft[]>([
    { optionText: "", isCorrect: true },
    { optionText: "", isCorrect: false },
    { optionText: "", isCorrect: false },
    { optionText: "", isCorrect: false },
  ]);

  const examQuery = trpc.exams.getById.useQuery(
    { examId },
    { enabled: Number.isFinite(examId) && examId > 0 }
  );

  const questionsQuery = trpc.questions.listByExam.useQuery(
    { examId },
    { enabled: Number.isFinite(examId) && examId > 0 }
  );

  const createMutation = trpc.questions.create.useMutation({
    onSuccess: async () => {
      toast.success("Question added");
      setQuestionText("");
      setPoints(1);
      setOptions([
        { optionText: "", isCorrect: true },
        { optionText: "", isCorrect: false },
        { optionText: "", isCorrect: false },
        { optionText: "", isCorrect: false },
      ]);
      await questionsQuery.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const deleteMutation = trpc.questions.delete.useMutation({
    onSuccess: async () => {
      toast.success("Question deleted");
      await questionsQuery.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const nextOrderIndex = useMemo(() => {
    const count = questionsQuery.data?.length ?? 0;
    return count + 1;
  }, [questionsQuery.data?.length]);

  const submit = () => {
    if (!questionText.trim()) {
      toast.error("Question text is required");
      return;
    }

    if (questionType === "mcq") {
      const cleaned = options
        .map((o) => ({ ...o, optionText: o.optionText.trim() }))
        .filter((o) => o.optionText.length > 0);

      if (cleaned.length < 2) {
        toast.error("MCQ needs at least 2 options");
        return;
      }
      if (!cleaned.some((o) => o.isCorrect)) {
        toast.error("Mark at least 1 option as correct");
        return;
      }

      createMutation.mutate({
        examId,
        questionText: questionText.trim(),
        questionType: "mcq",
        points,
        orderIndex: nextOrderIndex,
        options: cleaned.map((o, idx) => ({
          optionText: o.optionText,
          isCorrect: o.isCorrect,
          orderIndex: idx + 1,
        })),
      });
      return;
    }

    // essay
    createMutation.mutate({
      examId,
      questionText: questionText.trim(),
      questionType: "essay",
      points,
      orderIndex: nextOrderIndex,
    });
  };

  if (!Number.isFinite(examId) || examId <= 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Invalid exam id</CardTitle>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="container mx-auto px-4 max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Manage Questions</h1>
            <p className="text-sm text-gray-600">
              Exam: {examQuery.data?.title ?? `#${examId}`}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setLocation("/exams")}>
              Back to Exams
            </Button>
            <Button onClick={() => setLocation(`/exams/${examId}/take`)}>
              Test as Student
            </Button>
          </div>
        </div>

        {/* Add question */}
        <Card>
          <CardHeader>
            <CardTitle>Add a Question</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Question Type</Label>
              <select
                className="mt-1 w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                value={questionType}
                onChange={(e) => setQuestionType(e.target.value as "mcq" | "essay")}
              >
                <option value="mcq">MCQ</option>
                <option value="essay">Essay</option>
              </select>
            </div>

            <div>
              <Label>Question Text</Label>
              <Textarea
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                rows={4}
              />
            </div>

            <div>
              <Label>Points</Label>
              <Input
                type="number"
                min={1}
                value={points}
                onChange={(e) => setPoints(parseInt(e.target.value || "1", 10))}
              />
            </div>

            {questionType === "mcq" && (
              <div className="space-y-3">
                <Label>Options (tick correct)</Label>

                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={opt.isCorrect}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = { ...next[idx], isCorrect: e.target.checked };
                        setOptions(next);
                      }}
                    />
                    <Input
                      placeholder={`Option ${idx + 1}`}
                      value={opt.optionText}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = { ...next[idx], optionText: e.target.value };
                        setOptions(next);
                      }}
                    />
                  </div>
                ))}
              </div>
            )}

            <Button onClick={submit} disabled={createMutation.isPending}>
              {createMutation.isPending ? "Adding..." : "Add Question"}
            </Button>
          </CardContent>
        </Card>

        {/* Existing questions */}
        <Card>
          <CardHeader>
            <CardTitle>Existing Questions</CardTitle>
          </CardHeader>
          <CardContent>
            {questionsQuery.isLoading ? (
              <div className="text-sm text-gray-600">Loading...</div>
            ) : (questionsQuery.data?.length ?? 0) === 0 ? (
              <div className="text-sm text-gray-600">No questions yet.</div>
            ) : (
              <div className="space-y-4">
                {questionsQuery.data!.map((q) => (
                  <div key={q.id} className="border rounded-lg p-4 bg-white">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold">
                          {q.orderIndex}. {q.questionText}
                        </div>
                        <div className="text-xs text-gray-600">
                          Type: {q.questionType} • Points: {q.points}
                        </div>
                      </div>

                      <Button
                        variant="destructive"
                        onClick={() => deleteMutation.mutate({ questionId: q.id })}
                        disabled={deleteMutation.isPending}
                      >
                        Delete
                      </Button>
                    </div>

                    {q.questionType === "mcq" && q.options?.length ? (
                      <ul className="mt-3 list-disc pl-5 text-sm">
                        {q.options.map((o: any) => (
                          <li key={o.id}>
                            {o.optionText} {o.isCorrect ? "(correct)" : ""}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}