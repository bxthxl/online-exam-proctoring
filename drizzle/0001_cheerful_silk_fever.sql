CREATE TABLE `exams` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`lecturer_id` int NOT NULL,
	`duration` int NOT NULL,
	`start_time` timestamp NOT NULL,
	`end_time` timestamp NOT NULL,
	`passcode` varchar(64),
	`randomize_questions` int NOT NULL DEFAULT 0,
	`proctor_enabled` int NOT NULL DEFAULT 1,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `exams_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `proctoring_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`student_exam_id` int NOT NULL,
	`face_image_url` varchar(512),
	`start_time` timestamp NOT NULL,
	`end_time` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `proctoring_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `proctoring_violations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`session_id` int NOT NULL,
	`violation_type` enum('multiple_faces','no_face','tab_switch','browser_blur','suspicious_movement','unauthorized_device') NOT NULL,
	`timestamp` timestamp NOT NULL,
	`details` text,
	`screenshot_url` varchar(512),
	`severity` enum('low','medium','high') NOT NULL DEFAULT 'medium',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `proctoring_violations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `question_options` (
	`id` int AUTO_INCREMENT NOT NULL,
	`question_id` int NOT NULL,
	`option_text` text NOT NULL,
	`is_correct` int NOT NULL DEFAULT 0,
	`order_index` int NOT NULL,
	CONSTRAINT `question_options_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`exam_id` int NOT NULL,
	`question_text` text NOT NULL,
	`question_type` enum('mcq','essay') NOT NULL,
	`points` int NOT NULL DEFAULT 1,
	`order_index` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `student_answers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`student_exam_id` int NOT NULL,
	`question_id` int NOT NULL,
	`selected_option_id` int,
	`essay_answer` text,
	`is_correct` int,
	`points_awarded` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `student_answers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `student_exams` (
	`id` int AUTO_INCREMENT NOT NULL,
	`student_id` int NOT NULL,
	`exam_id` int NOT NULL,
	`start_time` timestamp,
	`end_time` timestamp,
	`status` enum('not_started','in_progress','submitted','graded') NOT NULL DEFAULT 'not_started',
	`score` int,
	`max_score` int,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `student_exams_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `exams` ADD CONSTRAINT `exams_lecturer_id_users_id_fk` FOREIGN KEY (`lecturer_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `proctoring_sessions` ADD CONSTRAINT `proctoring_sessions_student_exam_id_student_exams_id_fk` FOREIGN KEY (`student_exam_id`) REFERENCES `student_exams`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `proctoring_violations` ADD CONSTRAINT `proctoring_violations_session_id_proctoring_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `proctoring_sessions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `question_options` ADD CONSTRAINT `question_options_question_id_questions_id_fk` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `questions` ADD CONSTRAINT `questions_exam_id_exams_id_fk` FOREIGN KEY (`exam_id`) REFERENCES `exams`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `student_answers` ADD CONSTRAINT `student_answers_student_exam_id_student_exams_id_fk` FOREIGN KEY (`student_exam_id`) REFERENCES `student_exams`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `student_answers` ADD CONSTRAINT `student_answers_question_id_questions_id_fk` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `student_answers` ADD CONSTRAINT `student_answers_selected_option_id_question_options_id_fk` FOREIGN KEY (`selected_option_id`) REFERENCES `question_options`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `student_exams` ADD CONSTRAINT `student_exams_student_id_users_id_fk` FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `student_exams` ADD CONSTRAINT `student_exams_exam_id_exams_id_fk` FOREIGN KEY (`exam_id`) REFERENCES `exams`(`id`) ON DELETE no action ON UPDATE no action;