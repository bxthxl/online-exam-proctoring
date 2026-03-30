import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock } from "lucide-react";
import { Link } from "wouter";

export default function ExamList() {
  const { user, isAuthenticated, loading } = useAuth({
    redirectOnUnauthenticated: true,
    redirectPath: "/login",
  });

  const utils = trpc.useUtils();
  const { data: exams, isLoading } = trpc.exams.list.useQuery(undefined, { enabled: isAuthenticated });

  const deleteMutation = trpc.exams.delete.useMutation({
    onSuccess: async () => {
      await utils.exams.list.invalidate();
    },
  });

  const isLecturer = user?.role === "lecturer";
  const isAdmin = user?.role === "admin";
  const isStudent = user?.role === "student";

  const renderStatus = (exam: NonNullable<typeof exams>[number]) => {
    const now = Date.now();
    const start = new Date(exam.startTime).getTime();
    const end = new Date(exam.endTime).getTime();
    if (now < start) {
      return <Badge variant="secondary">Upcoming</Badge>;
    }
    if (now > end) {
      return <Badge variant="outline">Closed</Badge>;
    }
    return <Badge>Live</Badge>;
  };

  if (loading || isLoading) {
    return (
      <DashboardLayout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-8">
        <div className="glass-panel rounded-3xl border px-6 py-6 shadow-lg">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.4em] text-slate-500">Exam Catalog</p>
              <h1 className="text-3xl font-semibold text-slate-900">Exams</h1>
              <p className="text-slate-600">
                {isLecturer
                  ? "Manage every detail, from passcodes to proctoring windows."
                  : isAdmin
                    ? "Review lecturer-created sessions and ensure policies stay intact."
                    : "Browse live sessions you can join—identity checks start immediately."}
              </p>
            </div>
            {isLecturer && (
              <Link href="/exams/create">
                <Button size="lg" className="shadow-lg shadow-primary/20">
                  Create Exam
                </Button>
              </Link>
            )}
          </div>
        </div>

        {!exams || exams.length === 0 ? (
          <Card className="glass-panel border-transparent">
            <CardHeader>
              <CardTitle>No exams found</CardTitle>
              <CardDescription>
                {isLecturer
                  ? "Create an exam to get started."
                  : isAdmin
                    ? "No exams have been scheduled yet."
                    : "No available exams yet."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLecturer && (
                <Link href="/exams/create">
                  <Button>Create Your First Exam</Button>
                </Link>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {exams.map((exam) => (
              <Card
                key={exam.id}
                className="glass-panel flex flex-col border-transparent transition-all duration-300 hover:-translate-y-0.5 hover:shadow-2xl"
              >
                <CardHeader className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{exam.title}</CardTitle>
                    {renderStatus(exam)}
                  </div>
                  <CardDescription>{exam.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 mt-auto">
                  <div className="space-y-2 text-sm text-gray-600">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4" /> Duration: {exam.duration} mins
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      <span>
                        {new Date(exam.startTime).toLocaleString()} - {new Date(exam.endTime).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  {isStudent ? (
                    <Link href={`/exams/${exam.id}/take`}>
                      <Button className="w-full">Take Exam</Button>
                    </Link>
                  ) : isLecturer ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Link href={`/exams/${exam.id}/manage`} className="sm:flex-1">
                        <Button className="w-full" variant="default">
                          Manage
                        </Button>
                      </Link>
                      <Button
                        className="sm:flex-1"
                        variant="destructive"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          const ok = window.confirm(`Delete "${exam.title}"? This cannot be undone.`);
                          if (!ok) return;
                          deleteMutation.mutate({ examId: exam.id });
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  ) : isAdmin ? (
                    <Link href={`/exams/${exam.id}/manage`}>
                      <Button variant="outline" className="w-full">
                        View Details
                      </Button>
                    </Link>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}


