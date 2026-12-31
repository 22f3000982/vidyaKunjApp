-- The database itself keeps money right, whatever the app does.
-- Every payment line adds to what is paid. A line can only pay for the same student's fee.
CREATE TRIGGER line_same_student BEFORE INSERT ON payment_lines WHEN (SELECT student_id FROM payments WHERE id = NEW.payment_id) IS NOT (SELECT student_id FROM charges WHERE id = NEW.charge_id) BEGIN SELECT RAISE(ABORT, 'line belongs to another student'); END;
--> statement-breakpoint
CREATE TRIGGER line_adds AFTER INSERT ON payment_lines BEGIN UPDATE charges SET paid = paid + NEW.amount WHERE id = NEW.charge_id; END;
--> statement-breakpoint
CREATE TRIGGER payment_cancelled AFTER UPDATE OF cancelled_at ON payments WHEN OLD.cancelled_at IS NULL AND NEW.cancelled_at IS NOT NULL BEGIN UPDATE charges SET paid = paid - (SELECT amount FROM payment_lines WHERE payment_id = NEW.id AND charge_id = charges.id) WHERE id IN (SELECT charge_id FROM payment_lines WHERE payment_id = NEW.id); END;
--> statement-breakpoint
-- Saved money rows can only be cancelled, once.
CREATE TRIGGER payment_locked BEFORE UPDATE ON payments WHEN OLD.cancelled_at IS NOT NULL OR NEW.cancelled_at IS NULL OR NEW.id IS NOT OLD.id OR NEW.student_id IS NOT OLD.student_id OR NEW.paid_on IS NOT OLD.paid_on OR NEW.method IS NOT OLD.method OR NEW.amount IS NOT OLD.amount OR NEW.receipt IS NOT OLD.receipt OR NEW.book IS NOT OLD.book OR NEW.batch IS NOT OLD.batch OR NEW.note IS NOT OLD.note OR NEW.refund_of IS NOT OLD.refund_of OR NEW.imported IS NOT OLD.imported OR NEW.token IS NOT OLD.token OR NEW.staff_id IS NOT OLD.staff_id OR NEW.created_at IS NOT OLD.created_at BEGIN SELECT RAISE(ABORT, 'payments cannot be changed'); END;
--> statement-breakpoint
CREATE TRIGGER payment_kept BEFORE DELETE ON payments BEGIN SELECT RAISE(ABORT, 'payments cannot be removed'); END;
--> statement-breakpoint
CREATE TRIGGER line_locked BEFORE UPDATE ON payment_lines BEGIN SELECT RAISE(ABORT, 'payment lines cannot be changed'); END;
--> statement-breakpoint
CREATE TRIGGER line_kept BEFORE DELETE ON payment_lines BEGIN SELECT RAISE(ABORT, 'payment lines cannot be removed'); END;
--> statement-breakpoint
-- Students added before this version: turn the agreed fee into rows. Monthly rows are added by the app.
UPDATE fee_plans SET fee_from = substr(start_on, 1, 7);
--> statement-breakpoint
INSERT INTO charges (student_id, session_id, kind, due_on, amount) SELECT student_id, session_id, 'admission', start_on, admission FROM fee_plans WHERE admission > 0;
--> statement-breakpoint
INSERT INTO charges (student_id, session_id, kind, due_on, amount) SELECT student_id, session_id, 'test', start_on, test FROM fee_plans WHERE test > 0;
--> statement-breakpoint
INSERT INTO charges (student_id, session_id, kind, due_on, amount) SELECT student_id, session_id, 'part', start_on, amount FROM fee_plans WHERE type = 'year' AND amount > 0;
