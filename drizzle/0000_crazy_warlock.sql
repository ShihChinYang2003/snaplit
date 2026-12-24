CREATE TABLE `participants` (
	`id` text PRIMARY KEY NOT NULL,
	`room_id` text NOT NULL,
	`owner_hash` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`selections` text DEFAULT '[]' NOT NULL,
	`done` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `splits`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_participants_room_owner` ON `participants` (`room_id`,`owner_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_participants_room_name` ON `participants` (`room_id`,`name_key`);--> statement-breakpoint
CREATE TABLE `splits` (
	`id` text PRIMARY KEY NOT NULL,
	`host_hash` text NOT NULL,
	`items` text NOT NULL,
	`expected` integer NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_splits_host_created` ON `splits` (`host_hash`,`created_at`);