import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import * as db from "./db";
import { storagePut } from "./storage";

// Admin-only procedure
const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required' });
  }
  return next({ ctx });
});

// Lecturer-only procedure
const lecturerProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'lecturer' && ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Lecturer access required' });
  }
  return next({ ctx });
});

export const appRouter = router({
  system: systemRouter,
  
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  // User management routes
  users: router({
    list: adminProcedure.query(async () => {
      return await db.getAllUsers();
    }),
    
    updateRole: adminProcedure
      .input(z.object({
        userId: z.number(),
        role: z.enum(['user', 'admin', 'lecturer']),
      }))
      .mutation(async ({ input }) => {
        await db.updateUserRole(input.userId, input.role);
        return { success: true };
      }),
  }),

  // Exam management routes
  exams: router({
    create: lecturerProcedure
      .input(z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        duration: z.number().min(1),
        startTime: z.date(),
        endTime: z.date(),
        passcode: z.string().optional(),
        randomizeQuestions: z.boolean().default(false),
        proctorEnabled: z.boolean().default(true),
      }))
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
      if (ctx.user.role === 'lecturer' || ctx.user.role === 'admin') {
        return await db.getExamsByLecturer(ctx.user.id);
      }
      // Students see all available exams
      return await db.getAllExams();
    }),

    getById: protectedProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ input }) => {
        const exam = await db.getExamById(input.examId);
        if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: 'Exam not found' });
        return exam;
      }),

    update: lecturerProcedure
      .input(z.object({
        examId: z.number(),
        title: z.string().optional(),
        description: z.string().optional(),
        duration: z.number().optional(),
        startTime: z.date().optional(),
        endTime: z.date().optional(),
        passcode: z.string().optional(),
        randomizeQuestions: z.boolean().optional(),
        proctorEnabled: z.boolean().optional(),
      }))
      .mutation(async ({ input }) => {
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

    delete: lecturerProcedure
      .input(z.object({ examId: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteExam(input.examId);
        return { success: true };
      }),
  }),

  // Question management routes
  questions: router({
    create: lecturerProcedure
      .input(z.object({
        examId: z.number(),
        questionText: z.string().min(1),
        questionType: z.enum(['mcq', 'essay']),
        points: z.number().default(1),
        orderIndex: z.number(),
        options: z.array(z.object({
          optionText: z.string(),
          isCorrect: z.boolean(),
          orderIndex: z.number(),
        })).optional(),
      }))
      .mutation(async ({ input }) => {
        const questionId = await db.createQuestion({
          examId: input.examId,
          questionText: input.questionText,
          questionType: input.questionType,
          points: input.points,
          orderIndex: input.orderIndex,
        });

        if (input.options && input.questionType === 'mcq') {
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
        const questions = await db.getQuestionsByExam(input.examId);
        const questionsWithOptions = await Promise.all(
          questions.map(async (q) => ({
            ...q,
            options: q.questionType === 'mcq' ? await db.getOptionsByQuestion(q.id) : [],
          }))
        );
        return questionsWithOptions;
      }),

    delete: lecturerProcedure
      .input(z.object({ questionId: z.number() }))
      .mutation(async ({ input }) => {
        await db.deleteQuestion(input.questionId);
        return { success: true };
      }),
  }),

  // Student exam session routes
  studentExams: router({
    start: protectedProcedure
      .input(z.object({
        examId: z.number(),
        passcode: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // Verify exam exists and is accessible
        const exam = await db.getExamById(input.examId);
        if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: 'Exam not found' });

        // Check passcode if required
        if (exam.passcode && exam.passcode !== input.passcode) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Invalid passcode' });
        }

        // Check if exam is within time window
        const now = new Date();
        if (now < exam.startTime || now > exam.endTime) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Exam not available at this time' });
        }

        // Check if student already has a session
        const existing = await db.getStudentExamByStudentAndExam(ctx.user.id, input.examId);
        if (existing) {
          if (existing.status === 'submitted' || existing.status === 'graded') {
            throw new TRPCError({ code: 'FORBIDDEN', message: 'Exam already completed' });
          }
          return { studentExamId: existing.id };
        }

        // Create new student exam session
        const questions = await db.getQuestionsByExam(input.examId);
        const maxScore = questions.reduce((sum, q) => sum + q.points, 0);

        const studentExamId = await db.createStudentExam({
          studentId: ctx.user.id,
          examId: input.examId,
          startTime: new Date(),
          status: 'in_progress',
          maxScore,
        });

        return { studentExamId };
      }),

    getSession: protectedProcedure
      .input(z.object({ studentExamId: z.number() }))
      .query(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'Session not found' });
        
        // Verify ownership
        if (session.studentId !== ctx.user.id && ctx.user.role !== 'lecturer' && ctx.user.role !== 'admin') {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }

        const exam = await db.getExamById(session.examId);
        return { session, exam };
      }),

    submit: protectedProcedure
      .input(z.object({ studentExamId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'Session not found' });
        if (session.studentId !== ctx.user.id) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }

        // Auto-grade MCQ questions
        const answers = await db.getAnswersByStudentExam(input.studentExamId);
        let totalScore = 0;

        for (const answer of answers) {
          if (answer.selectedOptionId) {
            const options = await db.getOptionsByQuestion(answer.questionId);
            const selectedOption = options.find(o => o.id === answer.selectedOptionId);
            if (selectedOption?.isCorrect) {
              const question = await db.getQuestionsByExam(session.examId);
              const q = question.find(qu => qu.id === answer.questionId);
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
          status: 'submitted',
          score: totalScore,
        });

        return { success: true, score: totalScore };
      }),

    myExams: protectedProcedure.query(async ({ ctx }) => {
      return await db.getStudentExamsByStudent(ctx.user.id);
    }),
  }),

  // Answer submission routes
  answers: router({
    save: protectedProcedure
      .input(z.object({
        studentExamId: z.number(),
        questionId: z.number(),
        selectedOptionId: z.number().optional(),
        essayAnswer: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'Session not found' });
        if (session.studentId !== ctx.user.id) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }

        await db.upsertStudentAnswer(input);
        return { success: true };
      }),

    getBySession: protectedProcedure
      .input(z.object({ studentExamId: z.number() }))
      .query(async ({ input }) => {
        return await db.getAnswersByStudentExam(input.studentExamId);
      }),
  }),

  // Proctoring routes
  proctoring: router({
    startSession: protectedProcedure
      .input(z.object({
        studentExamId: z.number(),
        faceImageData: z.string(), // base64 encoded image
      }))
      .mutation(async ({ ctx, input }) => {
        const session = await db.getStudentExam(input.studentExamId);
        if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'Session not found' });
        if (session.studentId !== ctx.user.id) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Access denied' });
        }

        // Upload face image to S3
        const buffer = Buffer.from(input.faceImageData.split(',')[1] || input.faceImageData, 'base64');
        const fileKey = `proctoring/faces/${ctx.user.id}-${input.studentExamId}-${Date.now()}.jpg`;
        const { url } = await storagePut(fileKey, buffer, 'image/jpeg');

        const sessionId = await db.createProctoringSession({
          studentExamId: input.studentExamId,
          faceImageUrl: url,
          startTime: new Date(),
        });

        return { sessionId };
      }),

    logViolation: protectedProcedure
      .input(z.object({
        sessionId: z.number(),
        violationType: z.enum(['multiple_faces', 'no_face', 'tab_switch', 'browser_blur', 'suspicious_movement', 'unauthorized_device']),
        details: z.string().optional(),
        screenshotData: z.string().optional(), // base64 encoded
        severity: z.enum(['low', 'medium', 'high']).default('medium'),
      }))
      .mutation(async ({ ctx, input }) => {
        let screenshotUrl: string | undefined;

        if (input.screenshotData) {
          const buffer = Buffer.from(input.screenshotData.split(',')[1] || input.screenshotData, 'base64');
          const fileKey = `proctoring/violations/${input.sessionId}-${Date.now()}.jpg`;
          const { url } = await storagePut(fileKey, buffer, 'image/jpeg');
          screenshotUrl = url;
        }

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

  // Grading routes (for lecturers)
  grading: router({
    gradeEssay: lecturerProcedure
      .input(z.object({
        answerId: z.number(),
        pointsAwarded: z.number(),
      }))
      .mutation(async ({ input }) => {
        await db.updateStudentAnswer(input.answerId, {
          pointsAwarded: input.pointsAwarded,
        });

        // Recalculate total score
        const answer = await db.getAnswersByStudentExam(input.answerId);
        // TODO: Implement score recalculation

        return { success: true };
      }),

    getPendingGrading: lecturerProcedure
      .input(z.object({ examId: z.number() }))
      .query(async ({ input }) => {
        // Get all student exams for this exam that need grading
        const exam = await db.getExamById(input.examId);
        if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: 'Exam not found' });

        // TODO: Implement pending grading query
        return [];
      }),
  }),
});

export type AppRouter = typeof appRouter;
