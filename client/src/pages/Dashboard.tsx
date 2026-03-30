import { useEffect, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";

import DashboardLayout from "@/components/DashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { BarChart3, BookOpen, ClipboardList, Shield, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export default function Dashboard() {
  const { user, isAuthenticated, logout } = useAuth({
    redirectOnUnauthenticated: true,
  });

  const utils = trpc.useUtils();
  const { data: exams, isLoading: examsLoading } = trpc.exams.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  const updateProfile = trpc.auth.updateProfile.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      toast.success("Profile updated");
      setAvatarUpload(null);
    },
    onError: (error) => {
      toast.error(error.message || "Unable to update profile");
    },
  });

  const isLecturer = user?.role === "lecturer";
  const isAdmin = user?.role === "admin";
  const canManageExams = isLecturer;

  const [avatarPreview, setAvatarPreview] = useState<string | null>(user?.avatarUrl ?? null);
  const [avatarUpload, setAvatarUpload] = useState<string | null>(null);

  useEffect(() => {
    if (!avatarUpload) {
      setAvatarPreview(user?.avatarUrl ?? null);
    }
  }, [user?.avatarUrl, avatarUpload]);

  const initials = user?.name?.charAt(0).toUpperCase() || "-";
  const now = new Date();
  const examList = exams ?? [];
  const activeExams = examList.filter((exam) => {
    const start = new Date(exam.startTime);
    const end = new Date(exam.endTime);
    return start <= now && end >= now;
  }).length;
  const upcomingExam = examList
    .filter((exam) => new Date(exam.startTime) > now)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime())[0];
  const greeting =
    user?.role === "lecturer"
      ? "Your command center is ready"
      : user?.role === "admin"
        ? "Monitor every signal across the platform"
        : "Stay verified and exam-ready";

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose an image file");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error("Image must be under 3 MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result?.toString() ?? null;
      setAvatarPreview(dataUrl);
      setAvatarUpload(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAvatar = () => {
    if (!avatarUpload) {
      toast.error("Select an image first");
      return;
    }
    updateProfile.mutate({ avatarData: avatarUpload });
  };

  const handleRemoveAvatar = () => {
    setAvatarUpload(null);
    setAvatarPreview(null);
    updateProfile.mutate({ avatarData: null });
  };

  return (
    <DashboardLayout>
      <div className="space-y-8">
        <section className="glass-panel-strong relative overflow-hidden rounded-3xl border px-6 py-8 shadow-xl md:px-10">
          <div className="pointer-events-none absolute inset-0 opacity-70">
            <div className="absolute inset-y-0 right-0 hidden w-2/3 bg-gradient-to-r from-transparent via-white/30 to-white md:block" />
            <div className="absolute -left-10 top-0 h-72 w-72 rounded-full bg-gradient-to-br from-blue-200/80 via-violet-200/60 to-indigo-200/50 blur-3xl" />
          </div>
          <div className="relative grid gap-8 lg:grid-cols-[1.7fr,1fr]">
            <div className="space-y-5">
              <div className="flex items-center gap-3 text-sm text-slate-500">
                <div className="rounded-full bg-primary/15 p-2 text-primary">
                  <Shield className="h-5 w-5" />
                </div>
                <span>{greeting}</span>
              </div>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                  {user?.name || "Welcome"}
                </h1>
                <p className="mt-3 max-w-2xl text-base text-slate-600">
                  {isLecturer
                    ? "Design immersive assessments, keep tabs on live identity checks, and publish scores with complete context."
                    : isAdmin
                      ? "Track lecturer activity, exam availability, and policy compliance without leaving this workspace."
                      : "Your identity profile is tied to every proctored session—keep your portrait updated and stay focused."}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href={isLecturer ? "/exams/create" : "/exams"}>
                  <Button size="lg" className="shadow-lg shadow-primary/30">
                    {isLecturer ? "Schedule an Exam" : "Browse Exams"}
                  </Button>
                </Link>
                {user?.role === "student" && (
                  <Link href="/results">
                    <Button variant="secondary" size="lg">
                      My Results
                    </Button>
                  </Link>
                )}
                <Link href="/reports">
                  <Button variant="outline" size="lg">
                    View Insights
                  </Button>
                </Link>
                <Button variant="ghost" size="lg" onClick={() => logout()}>
                  Logout
                </Button>
              </div>
            </div>
            <div className="glass-panel rounded-2xl border border-white/60 bg-white/70 p-6 shadow-inner">
              <div className="flex items-center justify-between text-sm text-slate-500">
                <span>Status</span>
                <Badge variant="secondary" className="rounded-full px-3 py-1 text-xs">
                  {isLecturer ? "Lecturer" : isAdmin ? "Admin" : "Student"}
                </Badge>
              </div>
              <div className="soft-divider my-5" />
              <div className="space-y-4">
                <div className="rounded-2xl border border-white/60 bg-white/80 p-4 text-slate-600 shadow-sm">
                  <p className="text-xs uppercase tracking-[0.3em] text-slate-400">Active Exams</p>
                  <p className="mt-2 text-3xl font-semibold text-slate-900">{activeExams}</p>
                  <p className="text-xs text-slate-500">Within the current time window</p>
                </div>
                <div className="rounded-2xl border border-white/60 bg-white/80 p-4 text-slate-600 shadow-sm">
                  <p className="text-xs uppercase tracking-[0.3em] text-slate-400">Next Exam</p>
                  {upcomingExam ? (
                    <div className="mt-2">
                      <p className="text-sm font-semibold text-slate-900">{upcomingExam.title}</p>
                      <p className="text-xs text-slate-500">
                        {new Date(upcomingExam.startTime).toLocaleString()}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">No upcoming sessions scheduled</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {canManageExams && (
            <Link href="/exams/create">
              <Card className="glass-panel border-transparent transition-all duration-300 hover:-translate-y-0.5 hover:shadow-2xl cursor-pointer">
                <CardHeader>
                  <ClipboardList className="h-8 w-8 text-primary mb-2" />
                  <CardTitle className="text-lg">Create Exam</CardTitle>
                  <CardDescription>Set up a new examination</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}

          <Link href="/exams">
            <Card className="glass-panel border-transparent transition-all duration-300 hover:-translate-y-0.5 hover:shadow-2xl cursor-pointer">
              <CardHeader>
                <BookOpen className="h-8 w-8 text-primary mb-2" />
                <CardTitle className="text-lg">
                  {isLecturer ? "My Exams" : isAdmin ? "All Exams" : "Available Exams"}
                </CardTitle>
                <CardDescription>
                  {isLecturer
                    ? "View and manage your exams"
                    : isAdmin
                      ? "Review every lecturer-created exam"
                      : "Browse exams to take"}
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          {isAdmin && (
            <Link href="/admin">
              <Card className="glass-panel border-transparent transition-all duration-300 hover:-translate-y-0.5 hover:shadow-2xl cursor-pointer">
                <CardHeader>
                  <Users className="h-8 w-8 text-primary mb-2" />
                  <CardTitle className="text-lg">Admin Panel</CardTitle>
                  <CardDescription>Manage users and system</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}

          <Link href="/reports">
            <Card className="glass-panel border-transparent transition-all duration-300 hover:-translate-y-0.5 hover:shadow-2xl cursor-pointer">
              <CardHeader>
                <BarChart3 className="h-8 w-8 text-primary mb-2" />
                <CardTitle className="text-lg">Reports</CardTitle>
                <CardDescription>View performance analytics</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </section>

        <Card className="glass-panel border-transparent">
          <CardHeader>
            <CardTitle>Profile Photo</CardTitle>
            <CardDescription>Personalize your workspace with a profile image.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <Avatar className="h-20 w-20 border">
                {avatarPreview ? (
                  <AvatarImage src={avatarPreview} alt={user?.name ?? "Profile photo"} />
                ) : null}
                <AvatarFallback className="text-lg font-semibold">{initials}</AvatarFallback>
              </Avatar>
              <div className="space-y-3 w-full">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarChange}
                  className="block w-full text-sm text-gray-600 file:mr-4 file:rounded-md file:border file:border-border file:bg-background file:px-3 file:py-2 file:text-sm file:font-medium hover:file:bg-accent cursor-pointer"
                />
                <div className="flex flex-wrap gap-2">
                  <Button onClick={handleSaveAvatar} disabled={!avatarUpload || updateProfile.isPending}>
                    {updateProfile.isPending ? "Saving..." : "Save"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={handleRemoveAvatar}
                    disabled={updateProfile.isPending || (!user?.avatarUrl && !avatarPreview)}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass-panel border-transparent">
          <CardHeader>
            <CardTitle>
              {isLecturer ? "Recent Exams" : isAdmin ? "All Exams" : "Your Exams"}
            </CardTitle>
            <CardDescription>
              {isLecturer
                ? "Exams you have created"
                : isAdmin
                  ? "Lecturer exams across the system"
                  : "Exams you have taken or can take"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {examsLoading ? (
              <div className="text-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
              </div>
            ) : exams && exams.length > 0 ? (
              <div className="space-y-4">
                {exams.slice(0, 5).map((exam) => (
                  <div
                    key={exam.id}
                    className="flex flex-col gap-3 rounded-2xl border border-white/60 bg-white/60 p-4 shadow-sm backdrop-blur lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div>
                      <h3 className="font-semibold">{exam.title}</h3>
                      <p className="text-sm text-gray-600">{exam.description}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        Duration: {exam.duration} minutes - Starts {new Date(exam.startTime).toLocaleString()}
                      </p>
                    </div>
                    <Link
                      href={
                        isLecturer
                          ? `/exams/${exam.id}/manage`
                          : isAdmin
                            ? `/exams/${exam.id}/manage`
                            : `/exams/${exam.id}/take`
                      }
                    >
                      <Button variant="outline">
                        {isLecturer ? "Manage" : isAdmin ? "View" : "Take Exam"}
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                <p>No exams found</p>
                {canManageExams && (
                  <Link href="/exams/create">
                    <Button className="mt-4">Create Your First Exam</Button>
                  </Link>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}

