import DashboardLayout from "@/components/DashboardLayout";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Shield,
  Users2,
} from "lucide-react";

type ExamsQueryResult = ReturnType<typeof trpc.exams.list.useQuery>;
type Exam = NonNullable<ExamsQueryResult["data"]>[number];

type SubmissionsQueryResult = ReturnType<
  typeof trpc.grading.listSubmissions.useQuery
>;
type Submission = NonNullable<SubmissionsQueryResult["data"]>[number];

const PASS_THRESHOLD = 0.6;

export default function Reports() {
  const { user, isAuthenticated, loading } = useAuth({
    redirectOnUnauthenticated: true,
  });
  const [, setLocation] = useLocation();

  const isLecturer = user?.role === "lecturer" || user?.role === "admin";

  const {
    data: exams,
    isLoading: examsLoading,
    isError: examsError,
  } = trpc.exams.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);

  useEffect(() => {
    if (!selectedExamId && exams && exams.length > 0) {
      setSelectedExamId(exams[0].id);
    }
  }, [exams, selectedExamId]);

  const selectedExam = useMemo(
    () => exams?.find((exam) => exam.id === selectedExamId),
    [exams, selectedExamId]
  );

  const reportQuery = trpc.reports.examSummary.useQuery(
    { examId: selectedExamId ?? 0 },
    { enabled: !!selectedExamId }
  );

  const submissionsQuery = trpc.grading.listSubmissions.useQuery(
    { examId: selectedExamId ?? 0 },
    { enabled: !!selectedExamId }
  );

  const submissions = submissionsQuery.data ?? [];

  const statusBreakdown = useMemo(() => {
    if (!submissions.length) return [];
    const counts: Record<string, number> = {};
    submissions.forEach((submission) => {
      counts[submission.status] = (counts[submission.status] ?? 0) + 1;
    });
    return Object.entries(counts).map(([status, count]) => ({
      status,
      count,
    }));
  }, [submissions]);

  const pendingGrades = useMemo(
    () => submissions.filter((s) => s.status !== "graded").length,
    [submissions]
  );

  const scoreStats = useMemo(() => {
    const graded = submissions.filter(
      (submission) =>
        typeof submission.score === "number" &&
        typeof submission.maxScore === "number" &&
        (submission.maxScore ?? 0) > 0
    );

    if (!graded.length) {
      return {
        gradedCount: 0,
        passRate: 0,
        averagePercent: null,
        highestPercent: null,
        lowestPercent: null,
      };
    }

    let sumPercent = 0;
    let highest = 0;
    let lowest = 1;
    let passCount = 0;

    graded.forEach((submission) => {
      const percent =
        Math.max(submission.score ?? 0, 0) /
        Math.max(submission.maxScore ?? 0, 1);
      sumPercent += percent;
      highest = Math.max(highest, percent);
      lowest = Math.min(lowest, percent);
      if (percent >= PASS_THRESHOLD) {
        passCount += 1;
      }
    });

    return {
      gradedCount: graded.length,
      passRate: passCount / graded.length,
      averagePercent: sumPercent / graded.length,
      highestPercent: highest,
      lowestPercent: lowest,
    };
  }, [submissions]);

  const topPerformers = useMemo(() => {
    return submissions
      .filter(
        (submission) =>
          typeof submission.score === "number" &&
          typeof submission.maxScore === "number"
      )
      .sort(
        (a, b) =>
          (b.score ?? 0) - (a.score ?? 0) ||
          (b.endTime ? new Date(b.endTime).valueOf() : 0) -
            (a.endTime ? new Date(a.endTime).valueOf() : 0)
      )
      .slice(0, 3);
  }, [submissions]);

  const completionRate = useMemo(() => {
    const summary = reportQuery.data;
    if (!summary || !summary.totalAttempts) return 0;
    return Math.round((summary.submitted / summary.totalAttempts) * 100);
  }, [reportQuery.data]);

  const insights = useMemo(() => {
    const list: { tone: "positive" | "neutral" | "warning"; message: string }[] =
      [];
    const summary = reportQuery.data;

    if (!summary) {
      list.push({
        tone: "neutral",
        message: reportQuery.isLoading
          ? "Loading analytics..."
          : "Select an exam to see analytics.",
      });
      return list;
    }

    if (completionRate >= 80) {
      list.push({
        tone: "positive",
        message: "Most candidates have completed the exam.",
      });
    } else {
      list.push({
        tone: "warning",
        message: "Less than 80% of attempts are submitted--send a reminder.",
      });
    }

    if (scoreStats.gradedCount === 0) {
      list.push({
        tone: "neutral",
        message: "No graded submissions yet. Publish grades once review ends.",
      });
    } else {
      const avgPercent = scoreStats.averagePercent ?? 0;
      list.push({
        tone: avgPercent >= 0.7 ? "positive" : "warning",
        message:
          avgPercent >= 0.7
            ? "Average performance is on track."
            : "Average score is below 70%. Consider rechecking tough questions.",
      });

      if (scoreStats.passRate < 0.6) {
        list.push({
          tone: "warning",
          message: "Pass rate is below 60%. Verify grading criteria.",
        });
      }
    }

    if ((summary.violations ?? 0) > 0) {
      list.push({
        tone: "warning",
        message: `${summary.violations} proctoring flag(s) require review.`,
      });
    } else {
      list.push({
        tone: "positive",
        message: "No proctoring violations have been reported.",
      });
    }

    if (pendingGrades > 0) {
      list.push({
        tone: "warning",
        message: `${pendingGrades} submission(s) still awaiting grading.`,
      });
    }

    return list;
  }, [reportQuery.data, reportQuery.isLoading, completionRate, scoreStats, pendingGrades]);

  if (loading || (examsLoading && !exams)) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  if (!isLecturer) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Access Denied</CardTitle>
              <CardDescription>
                Reports are available to lecturers and admins only.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={() => setLocation("/dashboard")}>
                Back to dashboard
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  if (examsError) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Unable to load exams</CardTitle>
              <CardDescription>
                Please refresh the page or try again later.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={() => window.location.reload()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  if (!exams || exams.length === 0) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[60vh] items-center justify-center p-6">
          <Card className="w-full max-w-lg text-center">
            <CardHeader>
              <CardTitle>No exams yet</CardTitle>
              <CardDescription>
                Create an exam to unlock performance analytics and reports.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Link href="/exams/create">
                <Button>Create Exam</Button>
              </Link>
              <Button variant="outline" onClick={() => setLocation("/exams")}>
                View exams
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <header className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-full bg-primary/10 text-primary">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm uppercase text-gray-500 tracking-wide">
                Insights
              </p>
              <h1 className="text-3xl font-bold">Reports & Analytics</h1>
            </div>
          </div>
          <p className="text-gray-600">
            Monitor completion rates, grades, and proctoring alerts for all of
            your exams.
          </p>
        </header>

        <Card>
          <CardHeader className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>Select exam</CardTitle>
              <CardDescription>
                Switch between your exams to update the analytics.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Select
                value={selectedExamId?.toString() ?? ""}
                onValueChange={(value) => setSelectedExamId(Number(value))}
              >
                <SelectTrigger className="w-[260px]">
                  <SelectValue placeholder="Choose an exam" />
                </SelectTrigger>
                <SelectContent>
                  {exams?.map((exam) => (
                    <SelectItem key={exam.id} value={exam.id.toString()}>
                      {exam.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                disabled={!selectedExam}
                onClick={() =>
                  selectedExam &&
                  setLocation(`/exams/${selectedExam.id}/manage`)
                }
              >
                Open exam manager
              </Button>
            </div>
          </CardHeader>
        </Card>

        {selectedExam && (
          <Card>
            <CardHeader>
              <CardTitle>{selectedExam.title}</CardTitle>
              <CardDescription>{selectedExam.description}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <div>
                <p className="text-xs uppercase text-gray-500">Schedule</p>
                <p className="text-sm text-gray-700">
                  {formatDate(selectedExam.startTime)} &mdash;{" "}
                  {formatDate(selectedExam.endTime)}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-gray-500">Duration</p>
                <p className="text-sm text-gray-700">
                  {selectedExam.duration} minutes
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-gray-500">Proctoring</p>
                <p className="text-sm text-gray-700 flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary" />
                  {selectedExam.proctorEnabled ? "Enabled" : "Off"}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {buildStatCards({
            summary: reportQuery.data,
            completionRate,
            passRate: scoreStats.passRate,
          }).map((stat) => (
            <Card key={stat.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {stat.label}
                </CardTitle>
                <stat.icon className="h-4 w-4 text-gray-400" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stat.value}</div>
                {stat.hint && (
                  <p className="text-xs text-gray-500 mt-2">{stat.hint}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Submission health</CardTitle>
              <CardDescription>
                Track how many students have submitted and what remains.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span>Completion</span>
                  <span>{completionRate}%</span>
                </div>
                <Progress value={completionRate} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {statusBreakdown.map((status) => (
                  <div
                    key={status.status}
                    className="rounded-lg border p-3 flex items-center justify-between"
                  >
                    <div className="space-y-1">
                      <p className="text-xs text-gray-500">Status</p>
                      <p className="text-sm font-medium">
                        {formatStatus(status.status)}
                      </p>
                    </div>
                    <Badge variant="secondary">{status.count}</Badge>
                  </div>
                ))}
                {!statusBreakdown.length && (
                  <p className="text-sm text-gray-500">
                    No submissions for this exam yet.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Insights & alerts</CardTitle>
              <CardDescription>
                Prioritized recommendations based on live data.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {insights.map((insight, index) => (
                <div
                  key={`${insight.message}-${index}`}
                  className="rounded-lg border p-3 flex items-start gap-3"
                >
                  {insight.tone === "warning" ? (
                    <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5" />
                  ) : insight.tone === "positive" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-0.5" />
                  ) : (
                    <Activity className="h-4 w-4 text-blue-500 mt-0.5" />
                  )}
                  <p className="text-sm text-gray-700">{insight.message}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Score snapshot</CardTitle>
              <CardDescription>
                Based on graded submissions ({scoreStats.gradedCount} total).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-gray-500">Average</p>
                <p className="text-2xl font-bold">
                  {formatPercent(scoreStats.averagePercent)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-gray-500">Pass rate</p>
                <p className="text-2xl font-bold">
                  {formatPercent(scoreStats.passRate)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-gray-500">Best score</p>
                <p className="text-2xl font-bold">
                  {formatPercent(scoreStats.highestPercent)}
                </p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-gray-500">Lowest score</p>
                <p className="text-2xl font-bold">
                  {formatPercent(scoreStats.lowestPercent)}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Top performers</CardTitle>
              <CardDescription>
                Celebrate students with the strongest results so far.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {topPerformers.length === 0 && (
                <p className="text-sm text-gray-500">
                  Grade submissions to highlight standout students.
                </p>
              )}
              {topPerformers.map((submission) => (
                <div
                  key={submission.id}
                  className="flex items-center justify-between border rounded-lg p-3"
                >
                  <div>
                    <p className="text-sm font-medium">
                      {submission.studentName ??
                        `Student #${submission.studentId}`}
                    </p>
                    {submission.studentEmail && (
                      <p className="text-xs text-gray-500">
                        {submission.studentEmail}
                      </p>
                    )}
                  </div>
                  <Badge variant="secondary">
                    {formatPercent(
                      (submission.score ?? 0) /
                        Math.max(submission.maxScore ?? 0, 1)
                    )}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Submission log</CardTitle>
                <CardDescription>
                  Raw attempts with timestamps and grading status.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => submissionsQuery.refetch()}
                disabled={submissionsQuery.isFetching}
              >
                {submissionsQuery.isFetching ? "Refreshing..." : "Refresh"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {submissionsQuery.isLoading ? (
              <div className="text-sm text-gray-500">Loading submissions...</div>
            ) : submissions.length === 0 ? (
              <div className="text-sm text-gray-500">
                No submissions recorded yet.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Student</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Started</TableHead>
                    <TableHead>Finished</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {submissions.map((submission) => (
                    <TableRow key={submission.id}>
                      <TableCell>
                        <div className="font-medium">
                          {submission.studentName ??
                            `Student #${submission.studentId}`}
                        </div>
                        {submission.studentEmail && (
                          <div className="text-xs text-gray-500">
                            {submission.studentEmail}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusToVariant(submission.status)}>
                          {formatStatus(submission.status)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {typeof submission.score === "number" &&
                        typeof submission.maxScore === "number"
                          ? `${submission.score}/${submission.maxScore}`
                          : "--"}
                      </TableCell>
                      <TableCell>{formatDate(submission.startTime)}</TableCell>
                      <TableCell>{formatDate(submission.endTime)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}

function formatDate(value?: string | Date | null) {
  if (!value) return "--";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return "--";
  }
}

function formatStatus(status: string) {
  return status
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function statusToVariant(
  status: string
): "default" | "secondary" | "outline" | "destructive" {
  switch (status) {
    case "graded":
      return "default";
    case "submitted":
      return "secondary";
    case "in_progress":
      return "outline";
    default:
      return "outline";
  }
}

function formatPercent(value: number | null) {
  if (value === null || Number.isNaN(value)) {
    return "--";
  }
  return `${Math.round(value * 100)}%`;
}

function buildStatCards({
  summary,
  completionRate,
  passRate,
}: {
  summary?: {
    totalAttempts: number;
    submitted: number;
    inProgress: number;
    avgScore: number;
    violations: number;
  } | null;
  completionRate: number;
  passRate: number;
}) {
  return [
    {
      label: "Total attempts",
      value: summary ? summary.totalAttempts : "--",
      hint: "Students that started this exam.",
      icon: Users2,
    },
    {
      label: "Submitted",
      value: summary ? summary.submitted : "--",
      hint: `Completion rate: ${completionRate}%`,
      icon: CheckCircle2,
    },
    {
      label: "In progress",
      value: summary ? summary.inProgress : "--",
      hint: "Currently active sessions.",
      icon: Clock,
    },
    {
      label: "Average score",
      value: summary ? Math.round(summary.avgScore) : "--",
      hint: "Across all attempts (0 if ungraded).",
      icon: BarChart3,
    },
    {
      label: "Pass rate",
      value: formatPercent(passRate),
      hint: `Threshold: ${Math.round(PASS_THRESHOLD * 100)}%`,
      icon: Award,
    },
    {
      label: "Proctoring flags",
      value: summary ? summary.violations : "--",
      hint:
        summary && summary.violations > 0
          ? "Investigate violations before publishing."
          : "No violations recorded.",
      icon: AlertTriangle,
    },
  ];
}

