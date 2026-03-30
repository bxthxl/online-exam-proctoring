import { Switch, Route } from "wouter";
import Dashboard from "@/pages/Dashboard";
import ExamCreate from "@/pages/ExamCreate";
import ExamList from "@/pages/ExamList";
import ExamTake from "@/pages/ExamTake";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import ExamManage from "@/pages/ExamManage";
import NotFound from "@/pages/NotFound";
import Reports from "@/pages/Reports";
import ExamResults from "@/pages/ExamResults";

export default function App() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/reports" component={Reports} />
      <Route path="/results" component={ExamResults} />

      <Route path="/login" component={Login} />
      <Route path="/register" component={Register} />

      <Route path="/exams" component={ExamList} />
      <Route path="/exams/create" component={ExamCreate} />
      <Route path="/exams/:examId/take" component={ExamTake} />

      {/* ✅ Lecturer exam management */}
      <Route path="/exams/:examId/manage" component={ExamManage} />

      <Route component={NotFound} />
    </Switch>
  );
}
