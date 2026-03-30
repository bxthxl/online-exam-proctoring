import { int, longtext, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** OAuth identifier (openId) - optional for local auth */
  openId: varchar("openId", { length: 64 }).unique(),
  name: text("name").notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  /** Hashed password for local authentication */
  password: varchar("password", { length: 255 }).notNull(),
  loginMethod: varchar("loginMethod", { length: 64 }),
  /** Matriculation number for students */
  matricNumber: varchar("matric_number", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin", "lecturer", "student"]).default("student").notNull(),
  avatarUrl: longtext("avatar_url"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Exams table - stores exam configurations and metadata
 */
export const exams = mysqlTable("exams", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description"),
  lecturerId: int("lecturer_id").notNull().references(() => users.id),
  duration: int("duration").notNull(), // in minutes
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time").notNull(),
  passcode: varchar("passcode", { length: 64 }),
  randomizeQuestions: int("randomize_questions").default(0).notNull(), // boolean as int
  proctorEnabled: int("proctor_enabled").default(1).notNull(), // boolean as int
  reactivationVersion: int("reactivation_version").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export type Exam = typeof exams.$inferSelect;
export type InsertExam = typeof exams.$inferInsert;

/**
 * Questions table - stores question bank
 */
export const questions = mysqlTable("questions", {
  id: int("id").autoincrement().primaryKey(),
  examId: int("exam_id").notNull().references(() => exams.id, { onDelete: "cascade" }),
  questionText: text("question_text").notNull(),
  questionType: mysqlEnum("question_type", ["mcq", "essay"]).notNull(),
  points: int("points").default(1).notNull(),
  orderIndex: int("order_index").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type Question = typeof questions.$inferSelect;
export type InsertQuestion = typeof questions.$inferInsert;

/**
 * Question options table - stores MCQ options
 */
export const questionOptions = mysqlTable("question_options", {
  id: int("id").autoincrement().primaryKey(),
  questionId: int("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  optionText: text("option_text").notNull(),
  isCorrect: int("is_correct").default(0).notNull(), // boolean as int
  orderIndex: int("order_index").notNull(),
});

export type QuestionOption = typeof questionOptions.$inferSelect;
export type InsertQuestionOption = typeof questionOptions.$inferInsert;

/**
 * Student exams table - tracks exam sessions
 */
export const studentExams = mysqlTable("student_exams", {
  id: int("id").autoincrement().primaryKey(),
  studentId: int("student_id").notNull().references(() => users.id),
  examId: int("exam_id").notNull().references(() => exams.id),
  startTime: timestamp("start_time"),
  endTime: timestamp("end_time"),
  status: mysqlEnum("status", ["not_started", "in_progress", "submitted", "graded"]).default("not_started").notNull(),
  score: int("score"),
  maxScore: int("max_score"),
  attemptVersion: int("attempt_version").default(0).notNull(),
  integrityStatus: mysqlEnum("integrity_status", ["clear", "flagged", "cheating"]).default("clear").notNull(),
  integrityNote: text("integrity_note"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type StudentExam = typeof studentExams.$inferSelect;
export type InsertStudentExam = typeof studentExams.$inferInsert;

/**
 * Student answers table - stores student responses
 */
export const studentAnswers = mysqlTable("student_answers", {
  id: int("id").autoincrement().primaryKey(),
  studentExamId: int("student_exam_id").notNull().references(() => studentExams.id, { onDelete: "cascade" }),
  questionId: int("question_id").notNull().references(() => questions.id),
  selectedOptionId: int("selected_option_id").references(() => questionOptions.id),
  essayAnswer: text("essay_answer"),
  isCorrect: int("is_correct"), // boolean as int, null for essay questions
  pointsAwarded: int("points_awarded"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});

export type StudentAnswer = typeof studentAnswers.$inferSelect;
export type InsertStudentAnswer = typeof studentAnswers.$inferInsert;

/**
 * Proctoring sessions table - tracks monitoring sessions
 */
export const proctoringSessions = mysqlTable("proctoring_sessions", {
  id: int("id").autoincrement().primaryKey(),
  studentExamId: int("student_exam_id").notNull().references(() => studentExams.id, { onDelete: "cascade" }),
  faceImageUrl: longtext("face_image_url"),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ProctoringSession = typeof proctoringSessions.$inferSelect;
export type InsertProctoringSession = typeof proctoringSessions.$inferInsert;

/**
 * Proctoring violations table - logs detected violations
 */
export const proctoringViolations = mysqlTable("proctoring_violations", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("session_id").notNull().references(() => proctoringSessions.id, { onDelete: "cascade" }),
  violationType: mysqlEnum("violation_type", [
    "multiple_faces",
    "no_face",
    "tab_switch",
    "browser_blur",
    "suspicious_movement",
    "unauthorized_device",
    "missing_profile_photo",
    "identity_mismatch",
  ]).notNull(),
  timestamp: timestamp("timestamp").notNull(),
  details: text("details"),
  screenshotUrl: longtext("screenshot_url"),
  severity: mysqlEnum("severity", ["low", "medium", "high"]).default("medium").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type ProctoringViolation = typeof proctoringViolations.$inferSelect;
export type InsertProctoringViolation = typeof proctoringViolations.$inferInsert;
