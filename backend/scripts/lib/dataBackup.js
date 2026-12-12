
export const BACKUP_TABLES = [
  'profiles',
  'accounts',
  'households',
  'receipts',
  'account_reconciliations',
  'transactions',
  'transaction_items',
  'budgets',
  'bills',
  'bill_payments',
  'subscriptions',
  'subscription_payments',
  'debts',
  'debt_payments',
  'goals',
  'goal_contributions',
  'notifications',
  'proactive_alerts',
  'ai_conversations',
  'ai_messages',
  'device_push_tokens',
  'security_audit_log',
  'totp_recovery_codes',
  'email_action_tokens',
  'expense_groups',
  'group_members',
  'group_expenses',
  'group_expense_shares',
  'group_expense_items',
  'group_expense_item_members',
  'group_settlements',
  'household_members',
  'household_invitations',
  'household_bills',
  'household_bill_payments',
  'household_subscriptions',
  'household_subscription_payments',
  'household_goals',
  'household_goal_contributions',
  'household_budgets',
  'household_contribution_targets',
  'household_contributions',
  'household_proactive_alerts',
]

export async function dumpAllTables(client, dir, fs, path) {
  const manifest = { takenAt: new Date().toISOString(), tables: {} }
  for (const table of BACKUP_TABLES) {
    const res = await client.query(`select * from public.${table}`)
    fs.writeFileSync(path.join(dir, `${table}.json`), JSON.stringify(res.rows, null, 0))
    manifest.tables[table] = res.rows.length
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  return manifest
}

export async function loadAllTables(client, dir, fs, path) {
  const manifestPath = path.join(dir, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const loaded = {}

  for (const table of BACKUP_TABLES) {
    const file = path.join(dir, `${table}.json`)
    if (!fs.existsSync(file)) {
      loaded[table] = 0
      continue
    }
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const row of rows) {
      const columns = Object.keys(row)
      const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ')
      const values = columns.map((c) => row[c])
      await client.query(
        `insert into public.${table} (${columns.map((c) => `"${c}"`).join(', ')}) values (${placeholders})`,
        values
      )
    }
    loaded[table] = rows.length
  }

  return { manifest, loaded }
}
