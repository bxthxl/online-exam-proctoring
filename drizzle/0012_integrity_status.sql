ALTER TABLE `student_exams`
  ADD COLUMN `integrity_status` ENUM('clear','flagged','cheating') NOT NULL DEFAULT 'clear',
  ADD COLUMN `integrity_note` text;
