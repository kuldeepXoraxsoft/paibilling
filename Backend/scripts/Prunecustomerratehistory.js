
const CustomerRate = require('../models/CustomerRate');
const sequelize = require('../models/db');

const MAX_KEPT_VERSIONS = 2;

async function run() {
  const groups = await CustomerRate.findAll({
    attributes: ['accountId', 'trunk'],
    group: ['accountId', 'trunk'],
  });

  let totalDeleted = 0;

  for (const group of groups) {
    const { accountId, trunk } = group;
    const versions = await CustomerRate.findAll({
      where: { accountId, trunk },
      order: [['uploadedAt', 'DESC']],
    });

    const toRemove = versions.slice(MAX_KEPT_VERSIONS);
    if (toRemove.length > 0) {
      await CustomerRate.destroy({ where: { id: toRemove.map((v) => v.id) } });
      totalDeleted += toRemove.length;
      console.log(`accountId=${accountId} trunk=${trunk}: removed ${toRemove.length} old version(s)`);
    }
  }

  console.log(`Done. Removed ${totalDeleted} old rate version(s) total.`);
  await sequelize.close();
}

run().catch((err) => {
  console.error('Prune failed:', err);
  process.exit(1);
});