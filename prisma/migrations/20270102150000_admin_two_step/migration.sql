-- Task 0109: a school may ask its administrators to use two-step verification. Off until it does, so nothing changes for anybody by itself.
ALTER TABLE "SchoolSettings" ADD COLUMN "mfaRequiredForAdmins" BOOLEAN NOT NULL DEFAULT false;
