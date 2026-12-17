CREATE TABLE `checkpoint` (
	`id` integer PRIMARY KEY NOT NULL,
	`voyage_id` integer NOT NULL,
	`kind` text NOT NULL,
	`session_index` integer,
	`casual_effort` text,
	`casual_length` integer,
	`started_at_ms` integer NOT NULL,
	`checkpoint_json` text NOT NULL,
	FOREIGN KEY (`voyage_id`) REFERENCES `voyages`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "checkpoint_single_row" CHECK("checkpoint"."id" = 1),
	CONSTRAINT "checkpoint_identity" CHECK(("checkpoint"."kind" = 'voyage'
        and "checkpoint"."session_index" is not null and "checkpoint"."session_index" >= 0
        and "checkpoint"."casual_effort" is null and "checkpoint"."casual_length" is null)
      or ("checkpoint"."kind" = 'casual' and "checkpoint"."session_index" is null
        and "checkpoint"."casual_effort" is not null and "checkpoint"."casual_effort" in ('easy', 'intermediate', 'hard')
        and "checkpoint"."casual_length" is not null and "checkpoint"."casual_length" in (20, 30, 45, 60))
      or ("checkpoint"."kind" = 'free' and "checkpoint"."session_index" is null
        and "checkpoint"."casual_effort" is null and "checkpoint"."casual_length" is null))
);
--> statement-breakpoint
CREATE TABLE `heart_rate_samples` (
	`row_id` integer NOT NULL,
	`at_ms` integer NOT NULL,
	`bpm` integer NOT NULL,
	FOREIGN KEY (`row_id`) REFERENCES `rows`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "heart_rate_samples_reading" CHECK("heart_rate_samples"."at_ms" >= 0 and "heart_rate_samples"."bpm" > 0)
);
--> statement-breakpoint
CREATE INDEX `heart_rate_samples_row` ON `heart_rate_samples` (`row_id`,`at_ms`);--> statement-breakpoint
CREATE TABLE `profile` (
	`id` integer PRIMARY KEY NOT NULL,
	`path` text NOT NULL,
	`name` text NOT NULL,
	`level` text NOT NULL,
	`max_heart_rate_source` text NOT NULL,
	`max_heart_rate_bpm` integer NOT NULL,
	`age` integer,
	`takes_heart_rate_medication` integer,
	`warning_acknowledged_at_ms` integer,
	`rowing_days` integer NOT NULL,
	`easy_row_length` integer NOT NULL,
	`last_casual_effort` text,
	`last_casual_length` integer,
	`sound_sea` real NOT NULL,
	`sound_drum` real NOT NULL,
	`sound_crew` real NOT NULL,
	`sound_signals` real NOT NULL,
	`is_stroke_demo_on` integer NOT NULL,
	`get_seated_hold_ms` integer NOT NULL,
	CONSTRAINT "profile_single_row" CHECK("profile"."id" = 1),
	CONSTRAINT "profile_path" CHECK("profile"."path" in ('fourByFour', 'casual')),
	CONSTRAINT "profile_level" CHECK("profile"."level" in ('beginner', 'intermediate', 'expert')),
	CONSTRAINT "profile_max_heart_rate" CHECK("profile"."max_heart_rate_bpm" > 0
        and (("profile"."max_heart_rate_source" = 'known' and "profile"."age" is null)
          or ("profile"."max_heart_rate_source" = 'age' and "profile"."age" is not null and "profile"."age" > 0))),
	CONSTRAINT "profile_medication" CHECK("profile"."takes_heart_rate_medication" is null or "profile"."takes_heart_rate_medication" in (0, 1)),
	CONSTRAINT "profile_rowing_days" CHECK("profile"."rowing_days" between 0 and 127),
	CONSTRAINT "profile_easy_row_length" CHECK("profile"."easy_row_length" in (20, 30, 45)),
	CONSTRAINT "profile_last_casual_row" CHECK(("profile"."last_casual_effort" is null and "profile"."last_casual_length" is null)
        or ("profile"."last_casual_effort" is not null and "profile"."last_casual_effort" in ('easy', 'intermediate', 'hard')
          and "profile"."last_casual_length" is not null
          and "profile"."last_casual_length" in (20, 30, 45, 60))),
	CONSTRAINT "profile_sound_mix" CHECK("profile"."sound_sea" between 0 and 1 and "profile"."sound_drum" between 0 and 1
        and "profile"."sound_crew" between 0 and 1 and "profile"."sound_signals" between 0 and 1),
	CONSTRAINT "profile_stroke_demo" CHECK("profile"."is_stroke_demo_on" in (0, 1)),
	CONSTRAINT "profile_get_seated_hold" CHECK("profile"."get_seated_hold_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE `rows` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`voyage_id` integer NOT NULL,
	`kind` text NOT NULL,
	`session_index` integer,
	`casual_effort` text,
	`casual_length` integer,
	`path` text NOT NULL,
	`started_at_ms` integer NOT NULL,
	`day` text NOT NULL,
	`planned_ms` integer,
	`rowed_ms` integer NOT NULL,
	`outcome` text NOT NULL,
	`enjoyment` integer,
	`distance_metres` real,
	FOREIGN KEY (`voyage_id`) REFERENCES `voyages`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "rows_identity" CHECK(("rows"."kind" = 'voyage'
        and "rows"."session_index" is not null and "rows"."session_index" >= 0
        and "rows"."casual_effort" is null and "rows"."casual_length" is null)
      or ("rows"."kind" = 'casual' and "rows"."session_index" is null
        and "rows"."casual_effort" is not null and "rows"."casual_effort" in ('easy', 'intermediate', 'hard')
        and "rows"."casual_length" is not null and "rows"."casual_length" in (20, 30, 45, 60))
      or ("rows"."kind" = 'free' and "rows"."session_index" is null
        and "rows"."casual_effort" is null and "rows"."casual_length" is null)),
	CONSTRAINT "rows_path" CHECK("rows"."path" in ('fourByFour', 'casual')),
	CONSTRAINT "rows_outcome" CHECK("rows"."outcome" in ('completed', 'partlyRowed')),
	CONSTRAINT "rows_enjoyment" CHECK("rows"."enjoyment" is null or "rows"."enjoyment" in (1, 2, 3, 4, 5)),
	CONSTRAINT "rows_day" CHECK("rows"."day" glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
	CONSTRAINT "rows_lengths" CHECK("rows"."rowed_ms" >= 0 and ("rows"."planned_ms" is null or "rows"."planned_ms" > 0)
        and ("rows"."distance_metres" is null or "rows"."distance_metres" >= 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rows_voyage_start` ON `rows` (`voyage_id`,`started_at_ms`);--> statement-breakpoint
CREATE TABLE `voyages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`started_at_ms` integer NOT NULL
);
