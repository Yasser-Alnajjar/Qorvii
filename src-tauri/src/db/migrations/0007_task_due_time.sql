-- An optional time of day for a task's due date, `HH:MM` in local time.
-- It only means something with a `due` date; clearing the date clears it.
ALTER TABLE tasks ADD COLUMN due_time TEXT;
