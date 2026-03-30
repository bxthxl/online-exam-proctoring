ALTER TABLE proctoring_violations MODIFY violation_type ENUM('multiple_faces','no_face','tab_switch','browser_blur','suspicious_movement','unauthorized_device','missing_profile_photo') NOT NULL;


