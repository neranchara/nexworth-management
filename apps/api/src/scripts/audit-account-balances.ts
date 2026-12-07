// READ-ONLY diagnostic CLI script - does not write/modify/delete anything.
// Uses the shared canonical `scanOrganizationIntegrity()` engine (NEX-95), supporting
// BOTH Asset.amount and Liability.amount accounts, duplicate-transfer checks, and
// anomaly date detection (outside Safe Zone 1900–2100).
//
// Usage:
//   DATABASE_URL="<connection string>" npx tsx src/scripts/audit-account-balances.ts <email> [accountType]
//
// accountType is optional (e.g. CASHFLOW, LIABILITY) - omit it to audit every account for that org.
import { prisma, logConnectedDatabase } from '../lib/prisma-script.js';
import { scanOrganizationIntegrity } from '../services/reconciliation.service.js';

async function main() {
  await logConnectedDatabase();

  const email = process.argv[2];
  const accountType = process.argv[3];
  if (!email) {
    console.error('Usage: npx tsx src/scripts/audit-account-balances.ts <email> [accountType]');
    process.exit(1);
  }

  const user = await prisma.user.findFirst({ where: { email: email.toLowerCase().trim() } });
  if (!user || !user.organizationId) {
    console.log(`User or organization not found: ${email}`);
    return;
  }

  const report = await scanOrganizationIntegrity(
    user.organizationId,
    accountType ? { accountType } : {},
    prisma
  );

  console.log(`\n=== Balance Reconciliation Summary for ${email}${accountType ? ` (type=${accountType})` : ''} ===`);
  console.log(report.summary);

  for (const acc of report.accounts) {
    const status = acc.isMatch ? 'OK' : '<-- MISMATCH!';
    console.log(
      `\n[${acc.isLiability ? 'LIABILITY' : 'ASSET'}] "${acc.accountName}" (${acc.accountType}, active=${acc.isActive})` +
        `\n  stored=${acc.storedBalance.toFixed(2)} | ledger=${acc.calculatedBalance.toFixed(2)} | diff=${acc.diff.toFixed(2)}  ${status}` +
        `\n  transactions=${acc.transactionCount} | duplicateWarnings=${acc.duplicateWarnings.length}`
    );
    for (const dup of acc.duplicateWarnings) {
      console.log(`    dup x${dup.count}: ${dup.key} -> ids=${dup.transactionIds.join(', ')}`);
    }
  }

  if (report.anomalyDates.length > 0) {
    console.log(`\n=== Anomaly Transaction Dates (${report.anomalyDates.length}) ===`);
    for (const item of report.anomalyDates) {
      console.log(
        `  tx=${item.transactionId} (${item.accountName}) current=${item.currentDate} -> suggested=${item.suggestedDate} [${item.reason}]`
      );
    }
  } else {
    console.log('\n=== Anomaly Transaction Dates: none found ===');
  }
}

main().catch((e) => console.error(e)).finally(() => prisma.$disconnect());
