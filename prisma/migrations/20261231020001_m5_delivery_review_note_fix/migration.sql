-- 2026-12-31 M5 fix: the deliveries review_note CHECK must also allow freshly submitted rows
-- (status = 'submitted' with review_note NULL) as created by delivery submission.

ALTER TABLE "deliveries" DROP CONSTRAINT "deliveries_review_note_check";

ALTER TABLE "deliveries"
    ADD CONSTRAINT "deliveries_review_note_check" CHECK (
        ("status" = 'submitted' AND "review_note" IS NULL)
        OR ("status" = 'accepted' AND ("review_note" IS NULL OR char_length("review_note") <= 3000))
        OR ("status" = 'changes_requested' AND char_length(btrim("review_note")) BETWEEN 10 AND 3000)
    );
