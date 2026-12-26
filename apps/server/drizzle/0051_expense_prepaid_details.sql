ALTER TABLE "app"."expenses" ADD COLUMN "prepaid_details_cipher" "bytea";
--> statement-breakpoint
COMMENT ON COLUMN "app"."expenses"."prepaid_details_cipher" IS '승인 전 선불금·포인트 사용액과 해당 현금영수증 유형·발급액 암호문. 승인금액에서 다시 차감하지 않음';
