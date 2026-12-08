require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const VerifiedDocument = require('../models/VerifiedDocument');
const { generateVerificationCode, signatureFor } = require('../services/documentVerificationService');

const confirm = process.argv[2] === '--confirm';
const outputArgument = process.argv[3];

function csvCell(value) {
  const text = String(value || '');
  return `"${text.replace(/"/g, '""')}"`;
}

async function main() {
  if (!confirm || !outputArgument) {
    throw new Error('Usage: node scripts/rotateDocumentCodes.js --confirm <new-private-csv-path>');
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');

  const outputPath = path.resolve(outputArgument);
  const temporaryPath = `${outputPath}.pending`;
  if (fs.existsSync(outputPath) || fs.existsSync(temporaryPath)) {
    throw new Error('The output or pending output file already exists; choose a new path and inspect any pending file first.');
  }

  await mongoose.connect(process.env.MONGO_URI);
  const session = await mongoose.startSession();
  try {
    const replacements = await VerifiedDocument.find({ verificationCodeVersion: { $ne: 2 } })
      .select('+verificationCodeHash +signature')
      .session(session)
      .lean();
    const rows = replacements.map((document) => {
      const code = generateVerificationCode();
      return {
        id: document._id,
        code,
        hash: crypto.createHash('sha256').update(code).digest('hex'),
        signature: signatureFor({
          ...document,
          verificationCodeHash: crypto.createHash('sha256').update(code).digest('hex'),
          verificationCodeVersion: 2,
        }),
        type: document.documentType,
        issuedAt: document.issuedAt,
      };
    });

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const csv = [
      'documentId,documentType,issuedAt,newVerificationCode',
      ...rows.map((row) => [
        row.id,
        row.type,
        row.issuedAt?.toISOString?.() || row.issuedAt,
        row.code,
      ].map(csvCell).join(',')),
    ].join('\r\n');
    fs.writeFileSync(temporaryPath, `${csv}\r\n`, { flag: 'wx', mode: 0o600 });

    await session.withTransaction(async () => {
      for (const row of rows) {
        const result = await VerifiedDocument.updateOne(
          { _id: row.id, verificationCodeVersion: { $ne: 2 } },
          {
            $set: {
              verificationCodeHash: row.hash,
              verificationCodeVersion: 2,
              signature: row.signature,
            },
          },
          { session }
        );
        if (result.modifiedCount !== 1) throw new Error(`Document ${row.id} changed during code rotation; transaction aborted.`);
      }
      const remaining = await VerifiedDocument.countDocuments({
        verificationCodeVersion: { $ne: 2 },
      }).session(session);
      if (remaining) throw new Error('Some documents were not included in the rotation; transaction aborted.');
    });

    fs.renameSync(temporaryPath, outputPath);
    console.log(`Rotated ${rows.length} document codes. New codes are in ${outputPath}.`);
  } catch (error) {
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    throw error;
  } finally {
    await session.endSession();
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error('[DOCUMENT CODE ROTATION ERROR]', error.message);
  process.exitCode = 1;
});
