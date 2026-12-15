import bcrypt from 'bcryptjs';
import { pool } from '../db/pool.js';
import { BCRYPT_COST } from '../modules/auth/auth.routes.js';

// Usage:  npm run admin:create -- founder@example.com "Founder Name"
// The password is typed hidden in the terminal (or taken from ADMIN_PASSWORD).

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    let value = '';
    stdin.setRawMode?.(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n' || c === '\u0004') {
          stdin.setRawMode?.(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          return resolve(value);
        }
        if (c === '\u0003') process.exit(1); // Ctrl+C
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const name = process.argv[3]?.trim();
  if (!email || !name) {
    console.error('Usage: npm run admin:create -- <email> "<Full Name>"');
    process.exit(1);
  }
  const password = process.env.ADMIN_PASSWORD ?? (await promptHidden('Choose a password (at least 10 characters): '));
  if (password.length < 10) {
    console.error('The password must have at least 10 characters.');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  await pool.query(
    // role and status are written on purpose: the table's defaults create a *pending volunteer*.
    `INSERT INTO users (email, password_hash, name, role, status) VALUES ($1, $2, $3, 'admin', 'approved')
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name,
                                       role = 'admin', status = 'approved', is_active = TRUE`,
    [email, hash, name],
  );
  console.log(`Admin account ready for ${email}`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
