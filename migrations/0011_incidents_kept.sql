-- A discipline record can be settled or marked wrong once. It is never rewritten or removed.
CREATE TRIGGER incident_locked BEFORE UPDATE ON incidents WHEN OLD.state <> 'open' OR NEW.state = 'open' OR NEW.id IS NOT OLD.id OR NEW.student_id IS NOT OLD.student_id OR NEW.happened_on IS NOT OLD.happened_on OR NEW.category IS NOT OLD.category OR NEW.body IS NOT OLD.body OR NEW.action IS NOT OLD.action OR NEW.staff_id IS NOT OLD.staff_id OR NEW.created_at IS NOT OLD.created_at BEGIN SELECT RAISE(ABORT, 'incidents cannot be changed'); END;
--> statement-breakpoint
CREATE TRIGGER incident_kept BEFORE DELETE ON incidents BEGIN SELECT RAISE(ABORT, 'incidents cannot be removed'); END;
