"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// Matches your existing convention: backend/uploads/<document-type>/...
const RATE_SHEETS_ROOT = path.resolve(__dirname, "../uploads/rate-sheets");

const ensureDirExists = (dirPath) => {
  fs.mkdirSync(dirPath, { recursive: true });
};

const hashFile = (filePath) =>
  new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });

/**
 * Moves a temp-uploaded file into content-addressed permanent storage.
 * If a file with identical content already exists, the temp file is
 * discarded and the existing path is reused — no duplicate bytes on disk
 * even if the same sheet is uploaded many times across different accounts
 * or attempts.
 *
 * Call this ONLY after you've decided the upload is worth persisting
 * (i.e. at least one rate was actually applied). Do not call this for
 * uploads that failed outright — see CustomerRateController's flow.
 *
 * @param {string} tempFilePath - path of the multer temp file
 * @param {string} originalExt - original file extension, e.g. ".xlsx"
 * @returns {Promise<{ storedFilePath: string, fileHash: string, fileSizeBytes: number }>}
 */
async function persistRateSheet(tempFilePath, originalExt) {
  const fileHash = await hashFile(tempFilePath);
  const stats = fs.statSync(tempFilePath);

  const subDir = fileHash.slice(0, 2);
  const targetDir = path.join(RATE_SHEETS_ROOT, subDir);
  ensureDirExists(targetDir);

  const ext = (originalExt || path.extname(tempFilePath) || "").toLowerCase();
  const targetPath = path.join(targetDir, `${fileHash}${ext}`);

  if (fs.existsSync(targetPath)) {
    // Identical content already stored — drop the temp copy, reuse existing.
    fs.unlink(tempFilePath, () => {});
  } else {
    fs.renameSync(tempFilePath, targetPath);
  }

  return {
    storedFilePath: targetPath,
    fileHash,
    fileSizeBytes: stats.size,
  };
}

/**
 * Deletes a stored rate sheet from disk IF no other RateUploadHistory row
 * still references the same fileHash. Call this from a retention job, not
 * from request handlers.
 */
async function deleteIfOrphaned(RateUploadHistory, fileHash, storedFilePath) {
  if (!fileHash || !storedFilePath) return false;

  const stillReferenced = await RateUploadHistory.count({
    where: { fileHash, fileDeleted: false },
  });

  // count includes the row being processed itself — caller should mark
  // fileDeleted=true only after this returns true AND the unlink succeeds.
  if (stillReferenced > 1) return false;

  if (fs.existsSync(storedFilePath)) {
    fs.unlinkSync(storedFilePath);
  }
  return true;
}

module.exports = {
  RATE_SHEETS_ROOT,
  persistRateSheet,
  deleteIfOrphaned,
  hashFile,
};