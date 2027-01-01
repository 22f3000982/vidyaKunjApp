-- Money that went out can only be cancelled, once, like fee payments.
CREATE TRIGGER spend_locked BEFORE UPDATE ON spends WHEN OLD.cancelled_at IS NOT NULL OR NEW.cancelled_at IS NULL OR NEW.id IS NOT OLD.id OR NEW.kind IS NOT OLD.kind OR NEW.spent_on IS NOT OLD.spent_on OR NEW.category IS NOT OLD.category OR NEW.teacher_id IS NOT OLD.teacher_id OR NEW.month IS NOT OLD.month OR NEW.amount IS NOT OLD.amount OR NEW.method IS NOT OLD.method OR NEW.note IS NOT OLD.note OR NEW.token IS NOT OLD.token OR NEW.staff_id IS NOT OLD.staff_id OR NEW.created_at IS NOT OLD.created_at BEGIN SELECT RAISE(ABORT, 'spends cannot be changed'); END;
--> statement-breakpoint
CREATE TRIGGER spend_kept BEFORE DELETE ON spends BEGIN SELECT RAISE(ABORT, 'spends cannot be removed'); END;
--> statement-breakpoint
-- A teacher is never paid more than the month's salary, even if two people press Pay together.
CREATE TRIGGER spend_not_above BEFORE INSERT ON spends WHEN NEW.kind = 'salary' AND NEW.amount + (SELECT coalesce(sum(amount), 0) FROM spends WHERE teacher_id = NEW.teacher_id AND month = NEW.month AND cancelled_at IS NULL) > (SELECT amount + extra FROM salaries WHERE staff_id = NEW.teacher_id AND month = NEW.month) BEGIN SELECT RAISE(ABORT, 'above the salary'); END;
--> statement-breakpoint
CREATE TRIGGER salary_not_below BEFORE UPDATE ON salaries WHEN NEW.amount + NEW.extra < (SELECT coalesce(sum(amount), 0) FROM spends WHERE teacher_id = NEW.staff_id AND month = NEW.month AND cancelled_at IS NULL) BEGIN SELECT RAISE(ABORT, 'above the salary'); END;
--> statement-breakpoint
CREATE TRIGGER salary_not_below_new BEFORE INSERT ON salaries WHEN NOT EXISTS (SELECT 1 FROM salaries WHERE staff_id = NEW.staff_id AND month = NEW.month) AND NEW.amount + NEW.extra < (SELECT coalesce(sum(amount), 0) FROM spends WHERE teacher_id = NEW.staff_id AND month = NEW.month AND cancelled_at IS NULL) BEGIN SELECT RAISE(ABORT, 'above the salary'); END;
