import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { trpc } from "@/lib/trpc";
import { Shield, Clock, Calendar, Lock } from "lucide-react";
import { Link } from "wouter";

export default function ExamList() {
  const { user, isAuthenticated } = useAuth();
  const { data: exams, isLoading } = trpc.exams.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  const isLecturer = user?.role === 'lecturer' || user?.role === 'admin';

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b bg-white">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Shield className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">Exams</h1>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/dashboard">
              <Button variant="ghost">Dashboard</Button>
            </Link>
            {isLecturer && (
              <Link href="/exams/create">
                <Button>Create Exam</Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="mb-6">
          <h2 className="text-3xl font-bold mb-2">
            {isLecturer ? 'Your Exams' : 'Available Exams'}
          </h2>
          <p className="text-gray-600">
            {isLecturer ? 'Manage and monitor your examinations' : 'Browse and take available examinations'}
          </p>
        </div>

        {isLoading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          </div>
        ) : exams && exams.length > 0 ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {exams.map((exam) => {
              const now = new Date();
              const isActive = now >= new Date(exam.startTime) && now <= new Date(exam.endTime);
              const isPast = now > new Date(exam.endTime);
              const isFuture = now < new Date(exam.startTime);

              return (
                <Card key={exam.id} className="hover:shadow-lg transition-shadow">
                  <CardHeader>
                    <div className="flex justify-between items-start mb-2">
                      <CardTitle className="text-xl">{exam.title}</CardTitle>
                      {isActive && <Badge className="bg-green-500">Active</Badge>}
                      {isPast && <Badge variant="secondary">Ended</Badge>}
                      {isFuture && <Badge variant="outline">Upcoming</Badge>}
                    </div>
                    <CardDescription className="line-clamp-2">
                      {exam.description || 'No description provided'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2 text-sm text-gray-600 mb-4">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4" />
                        <span>Duration: {exam.duration} minutes</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        <span>Start: {new Date(exam.startTime).toLocaleString()}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        <span>End: {new Date(exam.endTime).toLocaleString()}</span>
                      </div>
                      {exam.passcode && (
                        <div className="flex items-center gap-2">
                          <Lock className="h-4 w-4" />
                          <span>Passcode required</span>
                        </div>
                      )}
                    </div>

                    <Link href={`/exams/${exam.id}/take`}>
                      <Button className="w-full" disabled={!isActive && !isLecturer}>
                        {isLecturer ? 'View Exam' : isActive ? 'Take Exam' : isPast ? 'View Results' : 'Not Available'}
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardContent className="text-center py-12">
              <p className="text-gray-500 mb-4">No exams found</p>
              {isLecturer && (
                <Link href="/exams/create">
                  <Button>Create Your First Exam</Button>
                </Link>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
