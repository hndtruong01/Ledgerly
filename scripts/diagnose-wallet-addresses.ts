// scripts/diagnose-wallet-addresses.ts — Read-only diagnostic summary of wallet_addresses (counts and index metadata only)
import { getMongoClient, getMongoDb, type WalletAddressDocument } from '@/lib/db/mongo'

interface TypeCountRow {
  _id: string
  count: number
}

interface SizeDistributionRow {
  _id: number
  groupCount: number
  totalDocsInGroups: number
}

interface DuplicateSummary {
  duplicateGroupCount: number
  totalDocsInDuplicateGroups: number
  excessDuplicateDocs: number
  sizeDistribution: Array<{
    groupSize: number
    groupCount: number
    totalDocs: number
  }>
}

const summarizeDistribution = (rows: SizeDistributionRow[]): DuplicateSummary => {
  let duplicateGroupCount = 0
  let totalDocsInDuplicateGroups = 0
  const sizeDistribution = rows.map((row) => {
    duplicateGroupCount += row.groupCount
    totalDocsInDuplicateGroups += row.totalDocsInGroups
    return {
      groupSize: row._id,
      groupCount: row.groupCount,
      totalDocs: row.totalDocsInGroups,
    }
  })
  return {
    duplicateGroupCount,
    totalDocsInDuplicateGroups,
    excessDuplicateDocs: totalDocsInDuplicateGroups - duplicateGroupCount,
    sizeDistribution,
  }
}

async function runDiagnostics(): Promise<void> {
  const db = await getMongoDb()
  const col = db.collection<WalletAddressDocument>('wallet_addresses')

  const [
    totalDocs,
    missingUserId,
    missingFamily,
    missingChainFamily,
    missingAddressLower,
    missingType,
    missingAnyRequiredField,
    typeCountRows,
    dupChainFamilyAddressLowerRows,
    dupUserFamilyAddressRows,
    rawIndexes,
  ] = await Promise.all([
    col.countDocuments({}),
    col.countDocuments({ $or: [{ userId: { $exists: false } }, { userId: '' }] }),
    col.countDocuments({ $or: [{ family: { $exists: false } }] }),
    col.countDocuments({ $or: [{ chainFamily: { $exists: false } }] }),
    col.countDocuments({ $or: [{ addressLower: { $exists: false } }, { addressLower: '' }] }),
    col.countDocuments({ $or: [{ type: { $exists: false } }] }),
    col.countDocuments({
      $or: [
        { userId: { $exists: false } },
        { userId: '' },
        { family: { $exists: false } },
        { chainFamily: { $exists: false } },
        { addressLower: { $exists: false } },
        { addressLower: '' },
        { type: { $exists: false } },
      ],
    }),
    col
      .aggregate<TypeCountRow>([
        {
          $group: {
            _id: { $ifNull: ['$type', '<missing>'] },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    col
      .aggregate<SizeDistributionRow>([
        {
          $group: {
            _id: { chainFamily: '$chainFamily', addressLower: '$addressLower' },
            groupSize: { $sum: 1 },
          },
        },
        { $match: { groupSize: { $gt: 1 } } },
        {
          $group: {
            _id: '$groupSize',
            groupCount: { $sum: 1 },
            totalDocsInGroups: { $sum: '$groupSize' },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    col
      .aggregate<SizeDistributionRow>([
        {
          $group: {
            _id: { userId: '$userId', family: '$family', address: '$address' },
            groupSize: { $sum: 1 },
          },
        },
        { $match: { groupSize: { $gt: 1 } } },
        {
          $group: {
            _id: '$groupSize',
            groupCount: { $sum: 1 },
            totalDocsInGroups: { $sum: '$groupSize' },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    col.listIndexes().toArray(),
  ])

  const countsByType: Record<string, number> = {}
  for (const row of typeCountRows) {
    countsByType[row._id] = row.count
  }

  const indexes = rawIndexes.map((idx) => ({
    name: typeof idx.name === 'string' ? idx.name : 'unknown',
    unique: Boolean(idx.unique),
    key: idx.key,
  }))

  const report = {
    totalDocs,
    missingFields: {
      userId: missingUserId,
      family: missingFamily,
      chainFamily: missingChainFamily,
      addressLower: missingAddressLower,
      type: missingType,
      anyMissing: missingAnyRequiredField,
    },
    countsByType,
    duplicatesByChainFamilyAndAddressLower: summarizeDistribution(dupChainFamilyAddressLowerRows),
    duplicatesByUserIdFamilyAndAddress: summarizeDistribution(dupUserFamilyAddressRows),
    indexes,
  }

  console.log(JSON.stringify(report, null, 2))
}

runDiagnostics()
  .catch((err: unknown) => {
    const rawMsg = err instanceof Error ? err.message : 'Unknown error'
    const redactedMsg = rawMsg.replace(/mongodb(\+srv)?:\/\/[^\s"']+/gi, '<redacted-mongo-uri>')
    console.error('Diagnostic failed:', redactedMsg)
    process.exitCode = 1
  })
  .finally(async () => {
    try {
      const client = await getMongoClient()
      await client.close()
    } catch {}
  })
