import { eq, and, desc, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { 
  InsertUser, users, 
  exams, Exam, InsertExam,
  questions, Question, InsertQuestion,
  questionOptions, QuestionOption, InsertQuestionOption,
  studentExams, StudentExam, InsertStudentExam,
  studentAnswers, StudentAnswer, InsertStudentAnswer,
  proctoringSessions, ProctoringSession, InsertProctoringSession,
  proctoringViolations, ProctoringViolation, InsertProctoringViolation
} from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ========== User Management ==========

/**
 * Create a new user with local authentication
 */
export async function createUser(user: {
  name: string;
  email: string;
  password: string;
  role: "admin" | "lecturer" | "student";
  matricNumber?: string | null;
}): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.insert(users).values({
    name: user.name,
    email: user.email,
    password: user.password,
    role: user.role,
    matricNumber: user.matricNumber || null,
    loginMethod: "local",
    openId: null,
  });
  return Number(result[0].insertId);
}

/**
 * Get user by email
 */
export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

/**
 * Get user by ID
 */
export async function getUserById(userId: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

/**
 * Update user's last sign in timestamp
 */
export async function updateUserLastSignIn(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userId));
}

// OAuth-related functions removed - using local authentication only

export async function getAllUsers() {
  const db = await getDb();
  if (!db) return [];
  return await db.select().from(users).orderBy(desc(users.createdAt));
}

export async function updateUserRole(userId: number, role: "user" | "admin" | "lecturer") {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(users).set({ role }).where(eq(users.id, userId));
}

// ========== Exam Management ==========

export async function createExam(exam: InsertExam): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(exams).values(exam);
  return Number(result[0].insertId);
}

export async function getExamById(examId: number): Promise<Exam | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select().from(exams).where(eq(exams.id, examId)).limit(1);
  return result[0];
}

export async function getExamsByLecturer(lecturerId: number): Promise<Exam[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(exams)
    .where(eq(exams.lecturerId, lecturerId))
    .orderBy(desc(exams.createdAt));
}

export async function getAllExams(): Promise<Exam[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(exams).orderBy(desc(exams.createdAt));
}

export async function updateExam(examId: number, updates: Partial<InsertExam>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(exams).set(updates).where(eq(exams.id, examId));
}

export async function deleteExam(examId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(exams).where(eq(exams.id, examId));
}

// ========== Question Management ==========

export async function createQuestion(question: InsertQuestion): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(questions).values(question);
  return Number(result[0].insertId);
}

export async function getQuestionsByExam(examId: number): Promise<Question[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(questions)
    .where(eq(questions.examId, examId))
    .orderBy(questions.orderIndex);
}

export async function deleteQuestion(questionId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(questions).where(eq(questions.id, questionId));
}

// ========== Question Options Management ==========

export async function createQuestionOption(option: InsertQuestionOption): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(questionOptions).values(option);
  return Number(result[0].insertId);
}

export async function getOptionsByQuestion(questionId: number): Promise<QuestionOption[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(questionOptions)
    .where(eq(questionOptions.questionId, questionId))
    .orderBy(questionOptions.orderIndex);
}

// ========== Student Exam Management ==========

export async function createStudentExam(studentExam: InsertStudentExam): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(studentExams).values(studentExam);
  return Number(result[0].insertId);
}

export async function getStudentExam(studentExamId: number): Promise<StudentExam | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select().from(studentExams)
    .where(eq(studentExams.id, studentExamId))
    .limit(1);
  return result[0];
}

export async function getStudentExamByStudentAndExam(studentId: number, examId: number): Promise<StudentExam | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select().from(studentExams)
    .where(and(
      eq(studentExams.studentId, studentId),
      eq(studentExams.examId, examId)
    ))
    .limit(1);
  return result[0];
}

export async function getStudentExamsByStudent(studentId: number): Promise<StudentExam[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(studentExams)
    .where(eq(studentExams.studentId, studentId))
    .orderBy(desc(studentExams.createdAt));
}

export async function updateStudentExam(studentExamId: number, updates: Partial<InsertStudentExam>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(studentExams).set(updates).where(eq(studentExams.id, studentExamId));
}

// ========== Student Answer Management ==========

export async function createStudentAnswer(answer: InsertStudentAnswer): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(studentAnswers).values(answer);
  return Number(result[0].insertId);
}

export async function upsertStudentAnswer(answer: InsertStudentAnswer): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.insert(studentAnswers).values(answer).onDuplicateKeyUpdate({
    set: {
      selectedOptionId: answer.selectedOptionId,
      essayAnswer: answer.essayAnswer,
      updatedAt: new Date(),
    },
  });
}

export async function getAnswersByStudentExam(studentExamId: number): Promise<StudentAnswer[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(studentAnswers)
    .where(eq(studentAnswers.studentExamId, studentExamId));
}

export async function updateStudentAnswer(answerId: number, updates: Partial<InsertStudentAnswer>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(studentAnswers).set(updates).where(eq(studentAnswers.id, answerId));
}

// ========== Proctoring Session Management ==========

export async function createProctoringSession(session: InsertProctoringSession): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(proctoringSessions).values(session);
  return Number(result[0].insertId);
}

export async function getProctoringSession(sessionId: number): Promise<ProctoringSession | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select().from(proctoringSessions)
    .where(eq(proctoringSessions.id, sessionId))
    .limit(1);
  return result[0];
}

export async function getProctoringSessionByStudentExam(studentExamId: number): Promise<ProctoringSession | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  
  const result = await db.select().from(proctoringSessions)
    .where(eq(proctoringSessions.studentExamId, studentExamId))
    .limit(1);
  return result[0];
}

export async function updateProctoringSession(sessionId: number, updates: Partial<InsertProctoringSession>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(proctoringSessions).set(updates).where(eq(proctoringSessions.id, sessionId));
}

// ========== Proctoring Violation Management ==========

export async function createProctoringViolation(violation: InsertProctoringViolation): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(proctoringViolations).values(violation);
  return Number(result[0].insertId);
}

export async function getViolationsBySession(sessionId: number): Promise<ProctoringViolation[]> {
  const db = await getDb();
  if (!db) return [];
  
  return await db.select().from(proctoringViolations)
    .where(eq(proctoringViolations.sessionId, sessionId))
    .orderBy(proctoringViolations.timestamp);
}

export async function getViolationCountBySession(sessionId: number): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  
  const result = await db.select({ count: sql<number>`count(*)` })
    .from(proctoringViolations)
    .where(eq(proctoringViolations.sessionId, sessionId));
  
  return result[0]?.count ?? 0;
}
