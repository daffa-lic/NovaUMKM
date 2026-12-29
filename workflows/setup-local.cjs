const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.dirname(__dirname);
const secretFile = path.join(root, '.env.notifications');
const database = 'novaumkm_notifications';
const ledgerRole = 'novaumkm_ledger';
const n8nDatabase = 'novaumkm_n8n';
const docker = process.env.NOVAUMKM_DOCKER_CLI || (
  process.platform === 'win32' && process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'Programs', 'DockerDesktop', 'resources', 'bin', 'docker.exe')
    : 'docker'
);

const definitions = [
  ['welcome-email', 'NvUmkmWelcome641', 'NvUmkmHdrWelc641', 'NovaUMKM - Welcome Header', 'NOVAUMKM_WEBHOOK_WELCOME_TOKEN'],
  ['employee-invitation', 'NvUmkmInvite0641', 'NvUmkmHdrInvt641', 'NovaUMKM - Invitation Header', 'NOVAUMKM_WEBHOOK_INVITATION_TOKEN'],
  ['evaluation-result', 'NvUmkmResult0641', 'NvUmkmHdrRslt641', 'NovaUMKM - Result Header', 'NOVAUMKM_WEBHOOK_RESULT_TOKEN'],
  ['evaluation-reminder', 'NvUmkmRemind0641', 'NvUmkmHdrRmnd641', 'NovaUMKM - Reminder Service', 'NOVAUMKM_REMINDER_SERVICE_TOKEN']
];
const keyNames = ['NOVAUMKM_LEDGER_PASSWORD', ...definitions.map(item => item[4])];
let secrets = {};

function redact(value) {
  return Object.values(secrets).reduce((safe, secret) => safe.split(secret).join('[disunting]'), String(value));
}

function run(args, input) {
  const result = spawnSync(docker, args, { cwd: root, input, encoding: 'utf8', windowsHide: true, timeout: 90000 });
  if (result.status !== 0) throw new Error(redact(result.stderr || result.error?.message || 'Perintah Docker gagal.'));
  return result.stdout.trim();
}

function psql(db, sql) {
  return run(['exec', '-i', 'novaumkm-postgres', 'psql', '-X', '-Atq', '-U', 'postgres', '-d', db, '-v', 'ON_ERROR_STOP=1'], sql);
}

function protectWindowsFile(file) {
  const identity = spawnSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true });
  const sid = identity.stdout?.match(/"(S-[0-9-]+)"/)?.[1];
  if (identity.status !== 0 || !sid) throw new Error('SID akun Windows tidak dapat diperiksa.');
  const permission = spawnSync('icacls.exe', [file, '/inheritance:r', '/grant:r', `*${sid}:(F)`, '*S-1-5-18:(F)'], { windowsHide: true });
  if (permission.status !== 0) throw new Error('Izin Windows untuk .env.notifications tidak dapat dibatasi.');
}

function readSecrets(resourceExists, credentialsExist) {
  if (!fs.existsSync(secretFile)) {
    if (resourceExists || credentialsExist) throw new Error('Resource ledger atau credential sudah ada, tetapi .env.notifications tidak ditemukan.');
    const values = keyNames.map(key => key + '=' + randomBytes(32).toString('hex'));
    const fd = fs.openSync(secretFile, 'wx', 0o600);
    try {
      if (process.platform === 'win32') protectWindowsFile(secretFile);
      fs.writeFileSync(fd, values.join('\n') + '\n');
    } finally {
      fs.closeSync(fd);
    }
  }
  const content = fs.readFileSync(secretFile, 'utf8').trim().split(/\r?\n/);
  const values = {};
  for (const line of content) {
    const [key, secret, ...extra] = line.split('=');
    if (!keyNames.includes(key) || values[key] || extra.length || !/^[a-f0-9]{64}$/.test(secret || '')) {
      throw new Error('Format .env.notifications tidak valid.');
    }
    values[key] = secret;
  }
  if (content.length !== keyNames.length || new Set(Object.values(values)).size !== keyNames.length) {
    throw new Error('Nilai pada .env.notifications harus lengkap dan unik.');
  }
  return values;
}

function getMetadata(table, shared, key) {
  const isWorkflow = table === 'workflow_entity';
  const fields = isWorkflow
    ? 'obj.id, obj.name, obj.active, obj."activeVersionId", obj.nodes'
    : 'obj.id, obj.name, obj.type';
  return JSON.parse(psql(n8nDatabase, `
    SELECT COALESCE(jsonb_agg(to_jsonb(found)), '[]'::jsonb) FROM (
      SELECT ${fields}, share."projectId", share.role
      FROM ${table} obj LEFT JOIN ${shared} share ON share."${key}" = obj.id
      WHERE obj.name LIKE 'NovaUMKM%' OR obj.id LIKE 'NvUmkm%'
    ) found;`));
}

function matchResources(expected, records, project, role) {
  const missing = [];
  for (const item of expected) {
    const matches = records.filter(record => record.id === item.id || record.name === item.name);
    if (!matches.length) {
      missing.push(item);
      continue;
    }
    if (matches.length !== 1 || matches[0].id !== item.id || matches[0].name !== item.name ||
        matches[0].projectId !== project || matches[0].role !== role ||
        (item.type && item.type !== matches[0].type) || matches[0].active || matches[0].activeVersionId) {
      throw new Error('Identitas atau status resource bertabrakan: ' + item.name);
    }
  }
  return missing;
}

function provisionLedger(roleExists, databaseExists) {
  if (!roleExists) {
    psql('postgres', `CREATE ROLE ${ledgerRole} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD '${secrets.NOVAUMKM_LEDGER_PASSWORD}';`);
  }
  if (!databaseExists) psql('postgres', `CREATE DATABASE ${database} OWNER postgres;`);
  psql(database, `
    BEGIN;
    REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
    REVOKE ALL ON SCHEMA public FROM PUBLIC;
    ${fs.readFileSync(path.join(__dirname, 'notification-ledger.sql'), 'utf8')}
    GRANT CONNECT ON DATABASE ${database} TO ${ledgerRole};
    GRANT USAGE ON SCHEMA novaumkm_notifications TO ${ledgerRole};
    GRANT SELECT, INSERT (event_key), UPDATE (state, updated_at)
      ON novaumkm_notifications.delivery TO ${ledgerRole};
    COMMIT;`);
}

function importMissing(command, rows, project) {
  if (!rows.length) return;
  run(['exec', '-i', 'novaumkm-n8n', 'n8n', command, '--input=/dev/stdin', '--projectId=' + project], JSON.stringify(rows));
}

function ledgerCredential() {
  return {
    id: 'NvUmkmLedger0641',
    name: 'NovaUMKM - PostgreSQL Notification Ledger',
    type: 'postgres',
    data: { host: 'postgres', port: 5432, database, user: ledgerRole, password: secrets.NOVAUMKM_LEDGER_PASSWORD, ssl: 'disable', maxConnections: 5 }
  };
}

function workflowBindings(workflow, ledger, header) {
  for (const node of workflow.nodes) {
    if (node.type === 'n8n-nodes-base.postgres') node.credentials = { postgres: { id: ledger.id, name: ledger.name } };
    if (['n8n-nodes-base.webhook', 'n8n-nodes-base.httpRequest'].includes(node.type)) {
      node.credentials = { httpHeaderAuth: { id: header.id, name: header.name } };
    }
  }
}

function main() {
  const project = psql(n8nDatabase, `
    SELECT DISTINCT p.id
    FROM project p JOIN project_relation r ON r."projectId"=p.id JOIN "user" u ON u.id=r."userId"
    WHERE p.type='personal' AND r.role='project:personalOwner' AND u."roleSlug"='global:owner' AND NOT u.disabled;`);
  if (!/^[a-zA-Z0-9_-]{8,36}$/.test(project)) throw new Error('Tidak dapat memastikan satu project Personal milik Owner.');

  const workflows = definitions.map(([file, id]) => ({
    ...JSON.parse(fs.readFileSync(path.join(__dirname, file + '.json'), 'utf8')), id, active: false
  }));
  const existingWorkflows = getMetadata('workflow_entity', 'shared_workflow', 'workflowId');
  const missingWorkflows = matchResources(workflows, existingWorkflows, project, 'workflow:owner');
  const existingCredentials = getMetadata('credentials_entity', 'shared_credentials', 'credentialsId');
  const flags = psql('postgres', `
    SELECT EXISTS(SELECT FROM pg_roles WHERE rolname='${ledgerRole}'),
           EXISTS(SELECT FROM pg_database WHERE datname='${database}');`);
  if (!/^[tf]\|[tf]$/.test(flags)) throw new Error('Status database ledger tidak dapat dipastikan.');
  const [roleExists, databaseExists] = flags.split('|').map(flag => flag === 't');
  const existingCredentialIds = new Set(['NvUmkmLedger0641', ...definitions.map(item => item[2])]);
  secrets = readSecrets(roleExists || databaseExists, existingCredentials.some(item => existingCredentialIds.has(item.id)));
  const ledger = ledgerCredential();
  const headers = definitions.map(([file, , id, name, key]) => ({
    id, name, type: 'httpHeaderAuth',
    data: file === 'evaluation-reminder'
      ? { name: 'Authorization', value: 'Bearer ' + secrets[key] }
      : { name: 'X-NovaUMKM-Webhook-Token', value: secrets[key] }
  }));
  const credentials = [ledger, ...headers];
  const missingCredentials = matchResources(credentials, existingCredentials, project, 'credential:owner');
  provisionLedger(roleExists, databaseExists);
  workflows.forEach((workflow, index) => workflowBindings(workflow, ledger, headers[index]));
  importMissing('import:credentials', missingCredentials, project);
  importMissing('import:workflow', missingWorkflows, project);

  const installedCredentials = getMetadata('credentials_entity', 'shared_credentials', 'credentialsId');
  const installedWorkflows = getMetadata('workflow_entity', 'shared_workflow', 'workflowId');
  if (matchResources(credentials, installedCredentials, project, 'credential:owner').length ||
      matchResources(workflows, installedWorkflows, project, 'workflow:owner').length) throw new Error('Hasil impor belum lengkap.');
  for (const workflow of workflows) {
    const actual = installedWorkflows.find(item => item.id === workflow.id);
    for (const node of workflow.nodes.filter(node => node.credentials)) {
      const actualNode = actual.nodes.find(item => item.id === node.id);
      for (const [type, credential] of Object.entries(node.credentials)) {
        if (actualNode?.credentials?.[type]?.id !== credential.id) {
          throw new Error('Binding credential berubah. Periksa node di editor: ' + workflow.name + ' / ' + node.name);
        }
      }
    }
    console.log(workflow.name + ' | Personal Owner | nonaktif | credential terpasang');
  }
  console.log('Impor baru: ' + missingWorkflows.length + ' workflow dan ' + missingCredentials.length + ' credential.');
}

try {
  main();
} catch (error) {
  console.error(redact(error.message));
  process.exitCode = 1;
}
