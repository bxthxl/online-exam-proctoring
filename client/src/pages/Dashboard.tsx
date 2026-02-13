import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { BookOpen, ClipboardList, Users, BarChart3, Shield } from "lucide-react";
import { Link } from "wouter";
import { getLoginUrl } from "@/const";

export default function Dashboard() {
  const { user, isAuthenticated, loading, logout } = useAuth();
  const { data: exams, isLoading: examsLoading } = trpc.exams.list.useQuery(undefined, {
    enabled: isAuthenticated,
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Authentication Required</CardTitle>
            <CardDescription>Please sign in to access the dashboard</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="w-full">
              <a href={getLoginUrl()}>Sign In</a>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isLecturer = user?.role === 'lecturer' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="border-b bg-white">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Shield className="h-8 w-8 text-primary" />
            <h1 className="text-2xl font-bold">ExamGuard Dashboard</h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-600">
              {user?.name} ({user?.role})
            </span>
            <Button variant="outline" onClick={() => logout()}>
              Logout
            </Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        {/* Welcome Section */}
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-2">Welcome back, {user?.name}!</h2>
          <p className="text-gray-600">
            {isLecturer ? 'Manage your exams and monitor student performance' : 'View available exams and your results'}
          </p>
        </div>

        {/* Quick Actions */}
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {isLecturer && (
            <Link href="/exams/create">
              <Card className="hover:shadow-lg transition-shadow cursor-pointer">
                <CardHeader>
                  <ClipboardList className="h-8 w-8 text-primary mb-2" />
                  <CardTitle className="text-lg">Create Exam</CardTitle>
                  <CardDescription>Set up a new examination</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}

          <Link href="/exams">
            <Card className="hover:shadow-lg transition-shadow cursor-pointer">
              <CardHeader>
                <BookOpen className="h-8 w-8 text-primary mb-2" />
                <CardTitle className="text-lg">{isLecturer ? 'My Exams' : 'Available Exams'}</CardTitle>
                <CardDescription>
                  {isLecturer ? 'View and manage your exams' : 'Browse exams to take'}
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          {isAdmin && (
            <Link href="/admin">
              <Card className="hover:shadow-lg transition-shadow cursor-pointer">
                <CardHeader>
                  <Users className="h-8 w-8 text-primary mb-2" />
                  <CardTitle className="text-lg">Admin Panel</CardTitle>
                  <CardDescription>Manage users and system</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}

          <Card className="hover:shadow-lg transition-shadow cursor-pointer">
            <CardHeader>
              <BarChart3 className="h-8 w-8 text-primary mb-2" />
              <CardTitle className="text-lg">Reports</CardTitle>
              <CardDescription>View performance analytics</CardDescription>
            </CardHeader>
          </Card>
        </div>

        {/* Recent Exams */}
        <Card>
          <CardHeader>
            <CardTitle>{isLecturer ? 'Recent Exams' : 'Your Exams'}</CardTitle>
            <CardDescription>
              {isLecturer ? 'Exams you have created' : 'Exams you have taken or can take'}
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
                  <div key={exam.id} className="flex justify-between items-center p-4 border rounded-lg hover:bg-gray-50">
                    <div>
                      <h3 className="font-semibold">{exam.title}</h3>
                      <p className="text-sm text-gray-600">{exam.description}</p>
                      <p className="text-xs text-gray-500 mt-1">
                        Duration: {exam.duration} minutes | 
                        Start: {new Date(exam.startTime).toLocaleString()}
                      </p>
                    </div>
                    <Link href={`/exams/${exam.id}/take`}>
                      <Button variant="outline">
                        {isLecturer ? 'View' : 'Take Exam'}
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-gray-500">
                <p>No exams found</p>
                {isLecturer && (
                  <Link href="/exams/create">
                    <Button className="mt-4">Create Your First Exam</Button>
                  </Link>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
