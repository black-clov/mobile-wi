-- AlterTable
ALTER TABLE "people" ADD COLUMN     "photo_file_id" UUID;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_photo_file_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

