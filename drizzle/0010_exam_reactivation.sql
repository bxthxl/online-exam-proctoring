ALTER TABLE exams ADD COLUMN reactivation_version int NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE student_exams ADD COLUMN attempt_version int NOT NULL DEFAULT 0;

