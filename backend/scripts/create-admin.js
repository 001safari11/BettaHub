// Creates an admin account. Usage:
//   npm run create-admin -- --email you@shop.ph --username shop_admin --name "Your Name"
// The password is typed at a hidden prompt, never passed as an argument, so it stays out of shell history.
// Stop the backend first when using the local database: only one process can open it.
import 'dotenv/config';
import { parseArgs } from 'node:util';
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import { openDb } from '../src/db/open.js';
import { insertUser } from '../src/db/users.js';
import { signupBody } from '../src/routes/auth.js';

function askHidden(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  let prompted = false;
  // Print the question once, then echo nothing while the password is typed.
  rl._writeToOutput = (s) => { if (!prompted) { process.stdout.write(s); prompted = true; } };
  return new Promise((resolve) => rl.question(question, (answer) => {
    rl.close();
    process.stdout.write('\n');
    resolve(answer);
  }));
}

const fail = (message) => { console.error(message); process.exit(1); };

const { values } = parseArgs({ options: { email: { type: 'string' }, username: { type: 'string' }, name: { type: 'string' } } });
if (!values.email || !values.username || !values.name) {
  fail('Usage: npm run create-admin -- --email <email> --username <username> --name "<full name>"');
}
if (!process.stdin.isTTY) fail('Run this in a terminal: the password is read from a hidden prompt.');

const password = await askHidden('Password for the new admin: ');
if (password !== (await askHidden('Type it again: '))) fail('The passwords do not match. Nothing was created.');

const parsed = signupBody.safeParse({ fullName: values.name, username: values.username, email: values.email, password });
if (!parsed.success) fail(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));

const { db, label } = await openDb(process.env);
if (!db) fail('DATABASE_URL is not set.');
try {
  const { fullName, username, email } = parsed.data;
  const user = await insertUser(db, { fullName, username, email, passwordHash: await bcrypt.hash(password, 10), role: 'admin' });
  console.log(`Created admin ${user.username} <${user.email}> in ${label}. Restart the backend so it can log in.`);
} catch (err) {
  fail(err.status === 409 ? err.message : `Could not create the admin: ${err.message}`);
} finally {
  await db.close();
}
