import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, ShieldAlert, CheckCircle2 } from "lucide-react";

type ResultItem = ReturnType<typeof trpc.studentExams.myResults.useQuery>["data"] extends (infer U)[]
  ? U
  : never;

const statusLabel = (status: string) => {
  switch (status) {
    case "graded":
      return "Graded";
    case "submitted":
      return "Awaiting grading";
    case "in_progress":
      return "In progress";
    default:
      return "Not started";
  }
};

const formatDate = (value: string | Date | null | undefined) => {
  if (!value) return "--";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return "--";
  }
};

export default function ExamResults() {
  const { isAuthenticated } = useAuth({
    redirectOnUnauthenticated: true,
  });

  const { data, isLoading } = trpc.studentExams.myResults.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  const hasResults = (data?.length ?? 0) > 0;

  return (
    <DashboardLayout>
      <div className="space-y-8">
        <div className="glass-panel rounded-3xl border px-6 py-6 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-primary/10 p-2 text-primary">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm uppercase tracking-[0.4em] text-slate-500">Results</p>
              <h1 className="text-3xl font-semibold text-slate-900">My Exam Results</h1>
            </div>
          </div>
          <p className="mt-3 text-slate-600">
            Every graded attempt appears below. If any exam is under disciplinary review, you will see the committee notice.
          </p>
        </div>

        {isLoading ? (
          <div className="flex min-h-[40vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : hasResults ? (
          <div className="grid gap-5 md:grid-cols-2">
            {data!.map((result) => (
              <ResultCard key={result.id} result={result} />
            ))}
          </div>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>No attempts yet</CardTitle>
              <CardDescription>
                Once you complete an exam and it is graded, your score and status will appear here automatically.
              </CardDescription>
            </CardHeader>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}

function ResultCard({ result }: { result: ResultItem }) {
  const isGraded = result.status === "graded";
  const requiresCommittee = result.integrityStatus === "cheating";

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{result.examTitle || "Exam"}</CardTitle>
          <Badge variant={isGraded ? "default" : "secondary"}>{statusLabel(result.status)}</Badge>
        </div>
        <CardDescription>
          {formatDate(result.examStart)} &mdash; {formatDate(result.examEnd)}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-2xl border border-white/60 bg-white/70 p-4">
          <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Score</p>
          {isGraded ? (
            <p className="mt-2 text-3xl font-semibold text-slate-900">
              {result.score ?? 0}
              <span className="text-base text-slate-500"> / {result.maxScore ?? 0}</span>
            </p>
          ) : (
            <p className="mt-2 text-lg text-slate-600">{statusLabel(result.status)}</p>
          )}
        </div>

        {requiresCommittee ? (
          <Alert variant="destructive" className="border-dashed border-red-300 bg-red-50/80">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription className="space-y-2 text-sm">
              <p>
                This submission has been escalated. Your presence is required before the disciplinary committee to review
                possible malpractice.
              </p>
              {result.integrityNote ? <p className="font-medium text-slate-700">{result.integrityNote}</p> : null}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="default" className="border border-white/50 bg-white/70">
            <AlertDescription className="text-sm text-slate-600">
              No disciplinary actions recorded for this attempt.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-slate-400">Started</p>
            <p className="font-medium">{formatDate(result.startTime)}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-slate-400">Submitted</p>
            <p className="font-medium">{formatDate(result.endTime)}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
