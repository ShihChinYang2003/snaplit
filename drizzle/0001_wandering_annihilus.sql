CREATE TABLE `split_devices` (
	`room_id` text NOT NULL,
	`device_hash` text NOT NULL,
	`participant_id` text NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `splits`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_split_devices_room_device` ON `split_devices` (`room_id`,`device_hash`);--> statement-breakpoint
ALTER TABLE `participants` ADD `edit_code_hash` text;