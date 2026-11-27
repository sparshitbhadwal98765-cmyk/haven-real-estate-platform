ALTER TABLE "rateLimit" ALTER COLUMN "last_request" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "rateLimit" ALTER COLUMN "last_request" SET DATA TYPE bigint USING (extract(epoch FROM "last_request") * 1000)::bigint;
