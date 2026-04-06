// server/db.ts
import mysql from "mysql2/promise";
import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { and, desc, eq, sql } from "drizzle-orm";

import * as schema from "../drizzle/schema";
import {
  users,
  exams,
  questions,
  questionOptions,
  studentExams,
  studentAnswers,
  proctoringSessions,
  proctoringViolations,
} from "../drizzle/schema";

/**
 * DB singleton
 */
let _db: MySql2Database<typeof schema> | null = null;
let _dbInit: Promise<MySql2Database<typeof schema>> | null = null;

async function ensureStudentExamIntegrityColumns(
  pool: mysql.Pool,
  database: string
) {
  // Repair environments where migration 0012 was recorded but the columns were never added.
  const hasColumn = async (columnName: string) => {
    const [rows] = await pool.query(
      `SELECT COUNT(*) AS count
       FROM information_schema.columns
       WHERE table_schema = ? AND table_name = 'student_exams' AND column_name = ?`,
      [database, columnName]
    );

    return Number((rows as Array<{ count: number }>)[0]?.count ?? 0) > 0;
  };

  if (!(await hasColumn("integrity_status"))) {
    await pool.query(
      "ALTER TABLE `student_exams` ADD COLUMN `integrity_status` ENUM('clear','flagged','cheating') NOT NULL DEFAULT 'clear'"
    );
  }

  if (!(await hasColumn("integrity_note"))) {
    await pool.query("ALTER TABLE `student_exams` ADD COLUMN `integrity_note` text");
  }
}

export async function getDb() {
  if (_db) return _db;
  if (_dbInit) return _dbInit;

  const host = process.env.DB_HOST ?? "localhost";
  const user = process.env.DB_USER ?? "root";
  const password = process.env.DB_PASSWORD ?? "";
  const database = process.env.DB_NAME ?? "online_exam_db";
  const port = Number(process.env.DB_PORT ?? 3306);

  _dbInit = (async () => {
    const pool = mysql.createPool({
      host,
      user,
      password,
      database,
      port,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
    });

    await ensureStudentExamIntegrityColumns(pool, database);

    _db = drizzle(pool, { schema, mode: "default" });
    return _db;
  })();

  try {
    return await _dbInit;
  } catch (error) {
    _dbInit = null;
    throw error;
  }
}

/**
 * -----------------------------
 * USERS (Auth + Admin)
 * -----------------------------
 */
export async function getAllUsers() {
  const dbi = await getDb();
  return dbi.select().from(users).orderBy(desc(users.id));
}

export async function getUserByEmail(email: string) {
  const dbi = await getDb();
  const rows = await dbi.select().from(users).where(eq(users.email, email)).limit(1);
  return rows[0] ?? null;
}

export async function getUserById(userId: number) {
  const dbi = await getDb();
  const rows = await dbi.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0] ?? null;
}

export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: "admin" | "lecturer" | "student" | string;
  matricNumber?: string | null;
}) {
  const dbi = await getDb();

  const res: any = await dbi.insert(users).values({
    name: input.name,
    email: input.email,
    password: input.password,
    role: input.role as any,
    matricNumber: input.matricNumber ?? null,
    avatarUrl: null,
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to create user (missing insertId)");
  return insertId;
}

export async function updateUserRole(userId: number, role: string) {
  const dbi = await getDb();
  await dbi.update(users).set({ role: role as any }).where(eq(users.id, userId));
}

export async function updateUserLastSignIn(userId: number) {
  const dbi = await getDb();

  // If your schema has `updatedAt`, this will work. If not, it silently does nothing.
  try {
    await dbi
      .update(users as any)
      .set({ updatedAt: new Date() } as any)
      .where(eq((users as any).id, userId));
  } catch {
    // no-op
  }
}

export async function updateUserProfile(
  userId: number,
  updates: {
    avatarUrl?: string | null;
    name?: string;
  }
) {
  const dbi = await getDb();
  const payload: Record<string, any> = {};
  if ("avatarUrl" in updates) {
    payload.avatarUrl = updates.avatarUrl ?? null;
  }
  if (updates.name !== undefined) {
    payload.name = updates.name;
  }
  if (Object.keys(payload).length === 0) return;
  await dbi.update(users).set(payload as any).where(eq(users.id, userId));
}

/**
 * -----------------------------
 * EXAMS
 * -----------------------------
 */
export async function createExam(input: {
  title: string;
  description?: string;
  lecturerId: number;
  duration: number;
  startTime: Date;
  endTime: Date;
  passcode?: string;
  randomizeQuestions: number;
  proctorEnabled: number;
}) {
  const dbi = await getDb();

  const res: any = await dbi.insert(exams).values({
    title: input.title,
    description: input.description ?? null,
    lecturerId: input.lecturerId,
    duration: input.duration,
    startTime: input.startTime,
    endTime: input.endTime,
    passcode: input.passcode ?? null,
    randomizeQuestions: input.randomizeQuestions,
    proctorEnabled: input.proctorEnabled,
    reactivationVersion: 0,
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to create exam (missing insertId)");
  return insertId;
}

export async function getAllExams() {
  const dbi = await getDb();
  return dbi.select().from(exams).orderBy(desc(exams.createdAt));
}

export async function getExamsByLecturer(lecturerId: number) {
  const dbi = await getDb();
  return dbi.select().from(exams).where(eq(exams.lecturerId, lecturerId)).orderBy(desc(exams.createdAt));
}

export async function getExamById(examId: number) {
  const dbi = await getDb();
  const rows = await dbi.select().from(exams).where(eq(exams.id, examId)).limit(1);
  return rows[0] ?? null;
}

export async function updateExam(examId: number, updates: Partial<any>) {
  const dbi = await getDb();
  await dbi.update(exams as any).set(updates as any).where(eq(exams.id, examId));
}

export async function deleteExam(examId: number) {
  const dbi = await getDb();
  await dbi.delete(exams).where(eq(exams.id, examId));
}

/**
 * -----------------------------
 * QUESTIONS
 * -----------------------------
 */
export async function createQuestion(input: {
  examId: number;
  questionText: string;
  questionType: "mcq" | "essay";
  points: number;
  orderIndex: number;
}) {
  const dbi = await getDb();

  const res: any = await dbi.insert(questions).values({
    examId: input.examId,
    questionText: input.questionText,
    questionType: input.questionType,
    points: input.points,
    orderIndex: input.orderIndex,
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to create question (missing insertId)");
  return insertId;
}

export async function createQuestionOption(input: {
  questionId: number;
  optionText: string;
  isCorrect: number;
  orderIndex: number;
}) {
  const dbi = await getDb();

  const res: any = await dbi.insert(questionOptions).values({
    questionId: input.questionId,
    optionText: input.optionText,
    isCorrect: input.isCorrect,
    orderIndex: input.orderIndex,
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to create option (missing insertId)");
  return insertId;
}

export async function getQuestionsByExam(examId: number) {
  const dbi = await getDb();
  return dbi
    .select()
    .from(questions)
    .where(eq(questions.examId, examId))
    .orderBy(sql`${questions.orderIndex} asc, ${questions.id} asc`);
}

export async function getOptionsByQuestion(questionId: number) {
  const dbi = await getDb();
  return dbi
    .select()
    .from(questionOptions)
    .where(eq(questionOptions.questionId, questionId))
    .orderBy(sql`${questionOptions.orderIndex} asc, ${questionOptions.id} asc`);
}

export async function deleteQuestion(questionId: number) {
  const dbi = await getDb();
  await dbi.delete(questions).where(eq(questions.id, questionId));
}

/**
 * -----------------------------
 * STUDENT EXAMS (sessions)
 * -----------------------------
 */
export async function getStudentExamByStudentAndExam(
  studentId: number,
  examId: number,
  attemptVersion?: number
) {
  const dbi = await getDb();
  let predicate = and(eq(studentExams.studentId, studentId), eq(studentExams.examId, examId));
  if (typeof attemptVersion === "number") {
    predicate = and(predicate, eq(studentExams.attemptVersion, attemptVersion));
  }
  const rows = await dbi
    .select()
    .from(studentExams)
    .where(predicate)
    .orderBy(desc(studentExams.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function createStudentExam(input: {
  studentId: number;
  examId: number;
  startTime: Date;
  status: "in_progress" | "submitted" | "graded" | "not_started";
  maxScore: number;
  attemptVersion: number;
}) {
  const dbi = await getDb();

  const res: any = await dbi.insert(studentExams).values({
    studentId: input.studentId,
    examId: input.examId,
    startTime: input.startTime,
    status: input.status as any,
    maxScore: input.maxScore,
    attemptVersion: input.attemptVersion,
    integrityStatus: "clear",
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to create student exam (missing insertId)");
  return insertId;
}

export async function getStudentExam(studentExamId: number) {
  const dbi = await getDb();
  const rows = await dbi.select().from(studentExams).where(eq(studentExams.id, studentExamId)).limit(1);
  return rows[0] ?? null;
}

export async function updateStudentExam(studentExamId: number, updates: Partial<any>) {
  const dbi = await getDb();
  await dbi.update(studentExams as any).set(updates as any).where(eq(studentExams.id, studentExamId));
}

export async function getStudentExamsByStudent(studentId: number) {
  const dbi = await getDb();
  return dbi
    .select()
    .from(studentExams)
    .where(eq(studentExams.studentId, studentId))
    .orderBy(desc(studentExams.createdAt));
}

export async function getStudentResultsByStudent(studentId: number) {
  const dbi = await getDb();
  return dbi
    .select({
      id: studentExams.id,
      status: studentExams.status,
      score: studentExams.score,
      maxScore: studentExams.maxScore,
      integrityStatus: studentExams.integrityStatus,
      integrityNote: studentExams.integrityNote,
      examId: studentExams.examId,
      startTime: studentExams.startTime,
      endTime: studentExams.endTime,
      createdAt: studentExams.createdAt,
      examTitle: exams.title,
      examDescription: exams.description,
      examStart: exams.startTime,
      examEnd: exams.endTime,
    })
    .from(studentExams)
    .leftJoin(exams, eq(studentExams.examId, exams.id))
    .where(eq(studentExams.studentId, studentId))
    .orderBy(desc(studentExams.createdAt));
}

/**
 * -----------------------------
 * ANSWERS
 * -----------------------------
 */
export async function getAnswersByStudentExam(studentExamId: number) {
  const dbi = await getDb();
  return dbi
    .select()
    .from(studentAnswers)
    .where(eq(studentAnswers.studentExamId, studentExamId))
    .orderBy(desc(studentAnswers.updatedAt));
}

export async function getAnswerById(answerId: number) {
  const dbi = await getDb();
  const rows = await dbi
    .select()
    .from(studentAnswers)
    .where(eq(studentAnswers.id, answerId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getQuestionById(questionId: number) {
  const dbi = await getDb();
  const rows = await dbi
    .select()
    .from(questions)
    .where(eq(questions.id, questionId))
    .limit(1);
  return rows[0] ?? null;
}

export async function upsertStudentAnswer(input: {
  studentExamId: number;
  questionId: number;
  selectedOptionId?: number;
  essayAnswer?: string;
}) {
  const dbi = await getDb();

  const existing = await dbi
    .select()
    .from(studentAnswers)
    .where(and(eq(studentAnswers.studentExamId, input.studentExamId), eq(studentAnswers.questionId, input.questionId)))
    .limit(1);

  if (existing[0]) {
    await dbi
      .update(studentAnswers)
      .set({
        selectedOptionId: input.selectedOptionId ?? null,
        essayAnswer: input.essayAnswer ?? null,
        updatedAt: new Date(),
      } as any)
      .where(eq(studentAnswers.id, existing[0].id));
    return existing[0].id;
  }

  const res: any = await dbi.insert(studentAnswers).values({
    studentExamId: input.studentExamId,
    questionId: input.questionId,
    selectedOptionId: input.selectedOptionId ?? null,
    essayAnswer: input.essayAnswer ?? null,
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to insert student answer (missing insertId)");
  return insertId;
}

export async function updateStudentAnswer(answerId: number, updates: Partial<any>) {
  const dbi = await getDb();
  await dbi.update(studentAnswers as any).set({ ...updates, updatedAt: new Date() } as any).where(eq(studentAnswers.id, answerId));
}

export async function recalculateStudentExamScore(studentExamId: number) {
  const dbi = await getDb();
  const rows = await dbi
    .select({
      total: sql<number>`COALESCE(SUM(${studentAnswers.pointsAwarded}), 0)`,
    })
    .from(studentAnswers)
    .where(eq(studentAnswers.studentExamId, studentExamId));
  const totalScore = Number(rows?.[0]?.total ?? 0);
  await dbi
    .update(studentExams)
    .set({
      score: totalScore,
    })
    .where(eq(studentExams.id, studentExamId));
  return totalScore;
}

/**
 * -----------------------------
 * PROCTORING
 * -----------------------------
 */
export async function createProctoringSession(input: {
  studentExamId: number;
  faceImageUrl: string | null;
  startTime: Date;
}) {
  const dbi = await getDb();

  const res: any = await dbi.insert(proctoringSessions).values({
    studentExamId: input.studentExamId,
    faceImageUrl: input.faceImageUrl,
    startTime: input.startTime,
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to create proctoring session (missing insertId)");
  return insertId;
}

export async function getProctoringSessionByStudentExam(studentExamId: number) {
  const dbi = await getDb();
  const rows = await dbi
    .select()
    .from(proctoringSessions)
    .where(eq(proctoringSessions.studentExamId, studentExamId))
    .orderBy(desc(proctoringSessions.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function createProctoringViolation(input: {
  sessionId: number;
  violationType:
    | "multiple_faces"
    | "no_face"
    | "tab_switch"
    | "browser_blur"
    | "suspicious_movement"
    | "unauthorized_device"
    | "missing_profile_photo"
    | "identity_mismatch";
  timestamp: Date;
  details?: string;
  screenshotUrl?: string;
  severity: "low" | "medium" | "high";
}) {
  const dbi = await getDb();

  const res: any = await dbi.insert(proctoringViolations).values({
    sessionId: input.sessionId,
    violationType: input.violationType as any,
    timestamp: input.timestamp,
    details: input.details ?? null,
    screenshotUrl: input.screenshotUrl ?? null,
    severity: input.severity as any,
  });

  const insertId = Number(res?.[0]?.insertId ?? res?.insertId ?? 0);
  if (!insertId) throw new Error("Failed to create violation (missing insertId)");
  return insertId;
}

export async function getViolationsBySession(sessionId: number) {
  const dbi = await getDb();
  return dbi
    .select()
    .from(proctoringViolations)
    .where(eq(proctoringViolations.sessionId, sessionId))
    .orderBy(desc(proctoringViolations.timestamp));
}

/**
 * -----------------------------
 * LECTURER: Submissions + Reports
 * -----------------------------
 */

// ✅ Lecturer submissions list (with student info)
export async function getStudentExamsByExam(examId: number) {
  const dbi = await getDb();

  const rows = await dbi
    .select({
      id: studentExams.id,
      studentId: studentExams.studentId,
      examId: studentExams.examId,
      startTime: studentExams.startTime,
      endTime: studentExams.endTime,
      status: studentExams.status,
      score: studentExams.score,
      maxScore: studentExams.maxScore,
      attemptVersion: studentExams.attemptVersion,
      integrityStatus: studentExams.integrityStatus,
      integrityNote: studentExams.integrityNote,
      createdAt: studentExams.createdAt,
      studentName: users.name,
      studentEmail: users.email,
    })
    .from(studentExams)
    .leftJoin(users, eq(studentExams.studentId, users.id))
    .where(eq(studentExams.examId, examId))
    .orderBy(desc(studentExams.createdAt));

  return rows;
}

// ✅ Simple report summary for one exam
export async function getExamReportSummary(examId: number) {
  const dbi = await getDb();

  const attemptCounts = await dbi
    .select({
      totalAttempts: sql<number>`COUNT(*)`,
      submitted: sql<number>`SUM(CASE WHEN ${studentExams.status} IN ('submitted','graded') THEN 1 ELSE 0 END)`,
      inProgress: sql<number>`SUM(CASE WHEN ${studentExams.status} = 'in_progress' THEN 1 ELSE 0 END)`,
      avgScore: sql<number>`AVG(COALESCE(${studentExams.score}, 0))`,
    })
    .from(studentExams)
    .where(eq(studentExams.examId, examId));

  const violationsCount = await dbi
    .select({
      vcount: sql<number>`COUNT(*)`,
    })
    .from(proctoringViolations)
    .leftJoin(proctoringSessions, eq(proctoringViolations.sessionId, proctoringSessions.id))
    .leftJoin(studentExams, eq(proctoringSessions.studentExamId, studentExams.id))
    .where(eq(studentExams.examId, examId));

  return {
    totalAttempts: Number(attemptCounts?.[0]?.totalAttempts ?? 0),
    submitted: Number(attemptCounts?.[0]?.submitted ?? 0),
    inProgress: Number(attemptCounts?.[0]?.inProgress ?? 0),
    avgScore: Number(attemptCounts?.[0]?.avgScore ?? 0),
    violations: Number(violationsCount?.[0]?.vcount ?? 0),
  };
}
