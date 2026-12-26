CREATE TABLE `regular_medicines` (
	`id` text PRIMARY KEY NOT NULL,
	`customer_id` text NOT NULL,
	`medicine_id` text NOT NULL,
	`medicine_name` text NOT NULL,
	`dose_per_day` real,
	`days_supply` integer NOT NULL,
	`last_dispensed_at` text NOT NULL,
	`notes` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`medicine_id`) REFERENCES `medicines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `regular_medicines_customer_idx` ON `regular_medicines` (`customer_id`);--> statement-breakpoint
CREATE INDEX `regular_medicines_medicine_idx` ON `regular_medicines` (`medicine_id`);--> statement-breakpoint
ALTER TABLE `customers` ADD `is_loyal` integer DEFAULT false NOT NULL;