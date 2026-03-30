import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import * as db from "./db";
import { and, eq, inArray } from "drizzle-orm";
import {
  exams,
  questions,
  questionOptions,
  studentExams,
  studentAnswers,
  proctoringSessions,
  proctoringViolations,
} from "../drizzle/schema";
import { storagePut } from "./storage";

function toDataUrl(base64OrDataUrl: string, mime: string) {
  const s = (base64OrDataUrl ?? "").trim();
  if (!s) return "";
  if (s.startsWith("data:")) return s;
  const base64 = s.includes(",") ? s.split(",")[1] : s;
  return `data:${mime};base64,${base64}`;
}

function parseDataUrl(input: string | undefined, fallbackMime: string) {
  if (!input) return null;
  const normalized = toDataUrl(input, fallbackMime);
  const match = normalized.match(/^data:(.+);base64,(.+)$/);
  if (!match) {
    return null;
  }
  const [, mime, base64] = match;
  if (!base64) return null;
  return {
    mime: mime || fallbackMime,
    buffer: Buffer.from(base64, "base64"),
    original: normalized,
  };
}

function mimeToExtension(mime: string) {
  if (!mime) return "jpg";
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  return "jpg";
}

async function saveProctoringImage(
  data: string | undefined,
  keyParts: Array<string | number>,
  fallbackMime = "image/jpeg"
) {
  const parsed = parseDataUrl(data, fallbackMime);
  if (!parsed) return undefined;
  const keySegments = keyParts.map((part) => `${part}`.trim().replace(/^\/+|\/+$/g, ""));
  const ext = mimeToExtension(parsed.mime);
  const key = [...keySegments, `${Date.now()}.${ext}`].join("/");
  try {
    const { url } = await storagePut(key, parsed.buffer, parsed.mime);
    return url;
  } catch (error) {
    console.error("Failed to persist proctoring image", error);
    return parsed.original;
  }
}

async function saveUserAvatar(userId: number, avatarData: string) {
  const parsed = parseDataUrl(avatarData, "image/png");
  if (!parsed) return null;

  const ext = mimeToExtension(parsed.mime);
  const key = ["avatars", userId, `${Date.now()}.${ext}`].join("/");

  try {
    const { url } = await storagePut(key, parsed.buffer, parsed.mime);
    return url;
  } catch (error) {
    console.error("Failed to store profile avatar", error);
    return parsed.original;
  }
}

const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
  }
  return next({ ctx });
});

const lecturerProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "lecturer" && ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Lecturer access required" });
  }
  return next({ ctx });
});

const lecturerOnlyProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "lecturer") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Lecturer access required" });
  }
  return next({ ctx });
});

const studentProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "student") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Student access required" });
  }
  return next({ ctx });
});

export const appRouter = router({
  system: systemRouter,

  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
    updateProfile: protectedProcedure
      .input(
        z.object({
          avatarData: z.string().nullable().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        let avatarUrl: string | null | undefined;

        if (input.avatarData === null) {
          avatarUrl = null;
        } else if (input.avatarData) {
          avatarUrl = await saveUserAvatar(ctx.user.id, input.avatarData);
        }

        if (avatarUrl !== undefined) {
          await db.updateUserProfile(ctx.user.id, { avatarUrl });
        }

        const updatedUser = await db.getUserById(ctx.user.id);
        return { success: true, user: updatedUser };
      }),
  }),

  users: router({
    list: adminProcedure.query(async () => {
      return await db.getAllUsers();
    }),

    updateRole: adminProcedure
      .input(
        z.object({
          userId: z.number(),
          role: z.enum(["user", "admin", "lecturer"]),
        })
      )
      .mutation(async ({ input }) => {
        await db.updateUserRole(input.userId, input.role);
        return { success: true };
      }),
  }),

  exams: router({
    create: lecturerOnlyProcedure
      .input(
        z.object({
          title: z.string().min(1),
          description: z.string().optional(),
          duration: z.number().min(1),
          startTime: z.date(),
          endTime: z.date(),
          passcode: z.string().optional(),
          randomizeQuestions: z.boolean().default(false),
          proctorEnabled: z.boolean().default(true),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const examId = await db.createExam({
          ...input,
          lecturerId: ctx.user.id,
          randomizeQuestions: input.randomizeQuestions ? 1 : 0,
          proctorEnabled: input.proctorEnabled ? 1 : 0,
        });
        return { examId };
      }),

    list: protectedProcedure.query(async ({ ctx }) => {
      if (ctx.user.role === "admin") {
        return await db.getAllExams();
      }
      if (ctx.user.role === "lecturer") {
        return await db.getExamsByLecturer(ctx.user.id);
      }
      return await db.getAllExams();
    }),

    getById: protectedProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }
        return exam;
      }),

    update: lecturerOnlyProcedure
      .input(
        z.object({
          examId: z.number(),
          title: z.string().optional(),
          description: z.string().optional(),
          duration: z.number().optional(),
          startTime: z.date().optional(),
          endTime: z.date().optional(),
          passcode: z.string().optional(),
          randomizeQuestions: z.boolean().optional(),
          proctorEnabled: z.boolean().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (ctx.user.role !== "admin" && exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const { examId, ...updates } = input;
        const processedUpdates: any = { ...updates };

        if (updates.randomizeQuestions !== undefined) {
          processedUpdates.randomizeQuestions = updates.randomizeQuestions ? 1 : 0;
        }

        if (updates.proctorEnabled !== undefined) {
          processedUpdates.proctorEnabled = updates.proctorEnabled ? 1 : 0;
        }

        await db.updateExam(examId, processedUpdates);
        return { success: true };
      }),

    reactivate: lecturerOnlyProcedure
      .input(
        z.object({
          examId: z.number(),
          startTime: z.date(),
          endTime: z.date(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (ctx.user.role !== "admin" && exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        if (input.startTime >= input.endTime) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "End time must be after start time" });
        }

        const nextVersion = (exam.reactivationVersion ?? 0) + 1;

        await db.updateExam(input.examId, {
          startTime: input.startTime,
          endTime: input.endTime,
          reactivationVersion: nextVersion,
        });

        const dbi = await db.getDb();
        await dbi
          .update(studentExams)
          .set({ status: "graded", endTime: new Date() } as any)
          .where(and(eq(studentExams.examId, input.examId), eq(studentExams.status, "in_progress")));

        return { success: true, version: nextVersion };
      }),

    delete: lecturerOnlyProcedure
      .input(z.object({ examId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (ctx.user.role !== "admin" && exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const dbi = await db.getDb();

        const examQuestions = await dbi
          .select({ id: questions.id })
          .from(questions)
          .where(eq(questions.examId, input.examId));

        const questionIds = examQuestions.map((q) => q.id);

        const examStudentExams = await dbi
          .select({ id: studentExams.id })
          .from(studentExams)
          .where(eq(studentExams.examId, input.examId));

        const studentExamIds = examStudentExams.map((s) => s.id);

        let proctoringSessionIds: number[] = [];
        if (studentExamIds.length > 0) {
          const sessions = await dbi
            .select({ id: proctoringSessions.id })
            .from(proctoringSessions)
            .where(inArray(proctoringSessions.studentExamId, studentExamIds));

          proctoringSessionIds = sessions.map((s) => s.id);
        }

        if (proctoringSessionIds.length > 0) {
          await dbi
            .delete(proctoringViolations)
            .where(inArray(proctoringViolations.sessionId, proctoringSessionIds));
        }

        if (studentExamIds.length > 0) {
          await dbi
            .delete(proctoringSessions)
            .where(inArray(proctoringSessions.studentExamId, studentExamIds));

          await dbi
            .delete(studentAnswers)
            .where(inArray(studentAnswers.studentExamId, studentExamIds));

          await dbi
            .delete(studentExams)
            .where(inArray(studentExams.id, studentExamIds));
        }

        if (questionIds.length > 0) {
          await dbi
            .delete(questionOptions)
            .where(inArray(questionOptions.questionId, questionIds));

          await dbi
            .delete(studentAnswers)
            .where(inArray(studentAnswers.questionId, questionIds));

          await dbi
            .delete(questions)
            .where(inArray(questions.id, questionIds));
        }

        await dbi.delete(exams).where(eq(exams.id, input.examId));

        return { success: true };
      }),
  }),

  questions: router({
    create: lecturerOnlyProcedure
      .input(
        z.object({
          examId: z.number(),
          questionText: z.string().min(1),
          questionType: z.enum(["mcq", "essay"]),
          points: z.number().default(1),
          orderIndex: z.number(),
          options: z
            .array(
              z.object({
                optionText: z.string(),
                isCorrect: z.boolean(),
                orderIndex: z.number(),
              })
            )
            .optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (ctx.user.role !== "admin" && exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const questionId = await db.createQuestion({
          examId: input.examId,
          questionText: input.questionText,
          questionType: input.questionType,
          points: input.points,
          orderIndex: input.orderIndex,
        });

        if (input.options && input.questionType === "mcq") {
          for (const option of input.options) {
            await db.createQuestionOption({
              questionId,
              optionText: option.optionText,
              isCorrect: option.isCorrect ? 1 : 0,
              orderIndex: option.orderIndex,
            });
          }
        }

        return { questionId };
      }),

    listByExam: protectedProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ input }) => {
        const questionList = await db.getQuestionsByExam(input.examId);

        const questionsWithOptions = await Promise.all(
          questionList.map(async (q) => ({
            ...q,
            options:
              q.questionType === "mcq"
                ? await db.getOptionsByQuestion(q.id)
                : [],
          }))
        );

        return questionsWithOptions;
      }),

    delete: lecturerOnlyProcedure
      .input(z.object({ questionId: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteQuestion(input.questionId);
        return { success: true };
      }),
  }),

  studentExams: router({
    start: studentProcedure
      .input(
        z.object({
          examId: z.number(),
          passcode: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.passcode && exam.passcode !== input.passcode) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Invalid passcode" });
        }

        const now = new Date();
        if (now < exam.startTime || now > exam.endTime) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Exam not available at this time",
          });
        }

        const examVersion = exam.reactivationVersion ?? 0;
        const attemptForVersion = await db.getStudentExamByStudentAndExam(
          ctx.user.id,
          input.examId,
          examVersion
        );

        if (attemptForVersion) {
          if (attemptForVersion.status === "submitted" || attemptForVersion.status === "graded") {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "You have already completed this exam",
            });
          }
          return { studentExamId: attemptForVersion.id };
        }

        const questionList = await db.getQuestionsByExam(input.examId);
        const maxScore = questionList.reduce((sum, q) => sum + q.points, 0);

        const studentExamId = await db.createStudentExam({
          studentId: ctx.user.id,
          examId: input.examId,
          startTime: new Date(),
          status: "in_progress",
          maxScore,
          attemptVersion: examVersion,
        });

        return { studentExamId };
      }),

    getSession: protectedProcedure
      .input(z.object({ studentExamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Session not found" });
        }

        if (
          session.studentId !== ctx.user.id &&
          ctx.user.role !== "lecturer" &&
          ctx.user.role !== "admin"
        ) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const exam = await db.getExamById(session.examId);
        return { session, exam };
      }),

    listByExam: lecturerProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        return await db.getStudentExamsByExam(input.examId);
      }),

    submit: studentProcedure
      .input(z.object({ studentExamId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Session not found" });
        }

        if (session.studentId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const answers = await db.getAnswersByStudentExam(input.studentExamId);
        let totalScore = 0;

        for (const answer of answers) {
          if (answer.selectedOptionId) {
            const options = await db.getOptionsByQuestion(answer.questionId);
            const selectedOption = options.find((o) => o.id === answer.selectedOptionId);

            if (selectedOption?.isCorrect) {
              const questionList = await db.getQuestionsByExam(session.examId);
              const q = questionList.find((qu) => qu.id === answer.questionId);
              const points = q?.points || 0;

              await db.updateStudentAnswer(answer.id, {
                isCorrect: 1,
                pointsAwarded: points,
              });

              totalScore += points;
            } else {
              await db.updateStudentAnswer(answer.id, {
                isCorrect: 0,
                pointsAwarded: 0,
              });
            }
          }
        }

        await db.updateStudentExam(input.studentExamId, {
          endTime: new Date(),
          status: "submitted",
          score: totalScore,
        });

        return { success: true, score: totalScore };
      }),

    myExams: studentProcedure.query(async ({ ctx }) => {
      return await db.getStudentExamsByStudent(ctx.user.id);
    }),

    myResults: studentProcedure.query(async ({ ctx }) => {
      return await db.getStudentResultsByStudent(ctx.user.id);
    }),
  }),

  answers: router({
    save: studentProcedure
      .input(
        z.object({
          studentExamId: z.number(),
          questionId: z.number(),
          selectedOptionId: z.number().optional(),
          essayAnswer: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Session not found" });
        }

        if (session.studentId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        await db.upsertStudentAnswer(input);
        return { success: true };
      }),

    getBySession: protectedProcedure
      .input(z.object({ studentExamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Session not found" });
        }

        if (session.studentId !== ctx.user.id) {
          if (ctx.user.role !== "lecturer" && ctx.user.role !== "admin") {
            throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
          }

          const exam = await db.getExamById(session.examId);
          if (!exam) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
          }

          if (ctx.user.role !== "admin" && exam.lecturerId !== ctx.user.id) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
          }
        }

        return await db.getAnswersByStudentExam(input.studentExamId);
      }),
  }),

  proctoring: router({
    startSession: studentProcedure
      .input(
        z.object({
          studentExamId: z.number(),
          faceImageData: z.string(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const studentExam = await db.getStudentExam(input.studentExamId);
        if (!studentExam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Session not found" });
        }

        if (studentExam.studentId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const faceImageUrl = await saveProctoringImage(input.faceImageData, [
          "proctoring",
          studentExam.examId,
          input.studentExamId,
          "face",
        ]);

        const sessionId = await db.createProctoringSession({
          studentExamId: input.studentExamId,
          faceImageUrl: faceImageUrl ?? null,
          startTime: new Date(),
        });

        if (!ctx.user.avatarUrl) {
          await db.createProctoringViolation({
            sessionId,
            violationType: "missing_profile_photo",
            timestamp: new Date(),
            details: "Student has no profile photo on file.",
            severity: "medium",
          });
        }

        return { sessionId };
      }),

    logViolation: protectedProcedure
      .input(
        z.object({
          sessionId: z.number(),
          violationType: z.enum([
            "multiple_faces",
            "no_face",
            "tab_switch",
            "browser_blur",
            "suspicious_movement",
            "unauthorized_device",
            "missing_profile_photo",
            "identity_mismatch",
          ]),
          details: z.string().optional(),
          screenshotData: z.string().optional(),
          severity: z.enum(["low", "medium", "high"]).default("medium"),
        })
      )
      .mutation(async ({ input }) => {
        const screenshotUrl = await saveProctoringImage(input.screenshotData, [
          "proctoring",
          "violations",
          input.sessionId,
          input.violationType,
        ]);

        await db.createProctoringViolation({
          sessionId: input.sessionId,
          violationType: input.violationType,
          timestamp: new Date(),
          details: input.details,
          screenshotUrl,
          severity: input.severity,
        });

        return { success: true };
      }),

    getViolations: protectedProcedure
      .input(z.object({ sessionId: z.number() }))
      .query(async ({ input }) => {
        return await db.getViolationsBySession(input.sessionId);
      }),

    getSessionByStudentExam: protectedProcedure
      .input(z.object({ studentExamId: z.number() }))
      .query(async ({ input }) => {
        return await db.getProctoringSessionByStudentExam(input.studentExamId);
      }),
  }),

  reports: router({
    examSummary: lecturerProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        return await db.getExamReportSummary(input.examId);
      }),
  }),

  grading: router({
    // examiner sees all submissions for one exam
    listSubmissions: lecturerProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        return await db.getStudentExamsByExam(input.examId);
      }),

    // examiner sees one student's full response set
    getSubmissionDetail: lecturerProcedure
      .input(z.object({ studentExamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Submission not found" });
        }

        const exam = await db.getExamById(session.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const answerRows = await db.getAnswersByStudentExam(input.studentExamId);
        const questionRows = await db.getQuestionsByExam(session.examId);

        const questionsWithAnswers = await Promise.all(
          questionRows.map(async (q) => {
            const options =
              q.questionType === "mcq"
                ? await db.getOptionsByQuestion(q.id)
                : [];

            const answer =
              answerRows.find((a) => a.questionId === q.id) ?? null;

            return {
              ...q,
              options,
              answer,
            };
          })
        );

        const proctoringSession = await db.getProctoringSessionByStudentExam(input.studentExamId);
        const violations = proctoringSession
          ? await db.getViolationsBySession(proctoringSession.id)
          : [];

        return {
          session,
          exam,
          questions: questionsWithAnswers,
          proctoringSession,
          violations,
        };
      }),

    setIntegrityStatus: lecturerProcedure
      .input(
        z.object({
          studentExamId: z.number(),
          status: z.enum(["clear", "cheating"]),
          note: z.string().max(1000).optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const submission = await db.getStudentExam(input.studentExamId);
        if (!submission) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Submission not found" });
        }

        const exam = await db.getExamById(submission.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        await db.updateStudentExam(submission.id, {
          integrityStatus: input.status,
          integrityNote: input.note ?? null,
        });

        return { success: true };
      }),

    // examiner grades essay / overrides marks
    gradeEssay: lecturerOnlyProcedure
      .input(
        z.object({
          answerId: z.number(),
          pointsAwarded: z.number().min(0),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const answer = await db.getAnswerById(input.answerId);
        if (!answer) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Answer not found" });
        }

        const studentExam = await db.getStudentExam(answer.studentExamId);
        if (!studentExam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Submission not found" });
        }

        const exam = await db.getExamById(studentExam.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const question = await db.getQuestionById(answer.questionId);
        const maxPoints = Math.max(question?.points ?? 0, 0);
        const sanitizedPoints = Math.min(
          Math.max(input.pointsAwarded, 0),
          maxPoints || input.pointsAwarded
        );

        await db.updateStudentAnswer(answer.id, {
          pointsAwarded: sanitizedPoints,
          isCorrect: sanitizedPoints > 0 ? 1 : 0,
        });

        const totalScore = await db.recalculateStudentExamScore(studentExam.id);

        return { success: true, totalScore };
      }),

    // examiner publishes results for all submitted attempts in one exam
    publishResults: lecturerOnlyProcedure
      .input(z.object({ examId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        if (exam.lecturerId !== ctx.user.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
        }

        const submissions = await db.getStudentExamsByExam(input.examId);

        for (const sub of submissions) {
          if (sub.status === "submitted") {
            await db.updateStudentExam(sub.id, {
              status: "graded",
            });
          }
        }

        return { success: true };
      }),

    getPendingGrading: lecturerProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Exam not found" });
        }

        return [];
      }),
  }),
});

export type AppRouter = typeof appRouter;
