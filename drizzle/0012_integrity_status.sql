ALTER TABLE \student_exams\\n  ADD COLUMN \integrity_status\ ENUM('clear','flagged','cheating') NOT NULL DEFAULT 'clear',\n  ADD COLUMN \integrity_note\ text;\n
