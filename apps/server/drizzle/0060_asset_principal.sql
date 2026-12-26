ALTER TABLE "app"."assets" ADD COLUMN "principal_cipher" "bytea";
--> statement-breakpoint
COMMENT ON COLUMN app.assets.principal_cipher IS '암호화된 투자 원금(원화 정수, 저축·투자·외화 중 입출금 계좌 제외 선택 입력)';
