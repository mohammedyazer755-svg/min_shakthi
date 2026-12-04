/** Local-only real Chrome + PostgreSQL QA. No production email or universal code. */
/* global DataTransfer, ClipboardEvent, innerWidth, innerHeight, getComputedStyle */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import pg from 'pg';
import { hashPassword } from '../packages/db/dist/index.js';
import { AuthService } from '../apps/server/dist/auth/service.js';
import { createAuthRouter, createMeRouter } from '../apps/server/dist/auth/routes.js';
import { PostgresTelemetryRepository } from '../apps/server/dist/storage/postgres.js';
import { RealtimeSocketServer } from '../apps/server/dist/realtime/socket.js';
import { createDevicesRouter } from '../apps/server/dist/routes/devices.js';
import { createTelemetryRouter } from '../apps/server/dist/routes/telemetry.js';

if (process.env.NODE_ENV === 'production') throw new Error('Browser fixture cannot run in production');
const databaseUrl = new URL(process.env.OTP_TEST_DATABASE_URL);
assert(['localhost','127.0.0.1','[::1]'].includes(databaseUrl.hostname),'Local QA database required');
const { chromium } = await import(pathToFileURL(process.env.OTP_QA_PLAYWRIGHT_MODULE).href);
const output = path.resolve('docs/evidence/otp-auth');
await fs.mkdir(output,{ recursive:true });
const schema = `otp_browser_${crypto.randomBytes(8).toString('hex')}`;
const pool = new pg.Pool({ connectionString:databaseUrl.href });
await pool.query(`CREATE SCHEMA ${schema}`);
databaseUrl.searchParams.set('options',`-c search_path=${schema},public`);
const repo = new PostgresTelemetryRepository(databaseUrl.href);
const siteId = crypto.randomUUID();
const password = crypto.randomBytes(20).toString('base64');
const mailbox = new Map();
let mailDeliveryCount = 0;
const auth = new AuthService(repo,{ secret:crypto.randomBytes(32).toString('hex'),sendEmail:async (email,code) => { mailbox.set(email,code); ++mailDeliveryCount; } });
let browser;
let server;
let sockets;
const checks = [];
function checked(name) { checks.push(name); console.log(`PASS: ${name}`); }
try {
  for (const file of (await fs.readdir('packages/db/migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await repo.pool.query(await fs.readFile(path.join('packages/db/migrations',file),'utf8'));
  }
  await repo.pool.query('INSERT INTO sites(id,name) VALUES($1,$2)',[siteId,'Min-Sakthi QA']);
  const deviceId = crypto.randomUUID();
  await repo.pool.query("INSERT INTO devices(id,site_id,raw_device_id) VALUES($1,$2,'prototype1')",[deviceId,siteId]);
  for (const [rawChannelId,slot,label] of [['channel1',1,'Main Phase A'],['channel2',2,'Secondary Feed']]) {
    await repo.pool.query('INSERT INTO device_channels(device_id,raw_channel_id,display_slot,label) VALUES($1,$2,$3,$4)',[deviceId,rawChannelId,slot,label]);
  }
  for (const [email,role] of [['member@acme.energy','viewer'],['administrator@acme.energy','admin']]) {
    const id = crypto.randomUUID();
    await repo.pool.query('INSERT INTO users(id,normalized_email,password_hash,display_name) VALUES($1,$2,$3,$4)',[id,email,hashPassword(password),'QA Member']);
    await repo.pool.query('INSERT INTO memberships(user_id,site_id,role) VALUES($1,$2,$3)',[id,siteId,role]);
  }
  const app = express(); app.use(express.json()); app.use(cookieParser());
  app.use('/api/v1/auth',createAuthRouter(auth)); app.use('/api/v1/me',createMeRouter(auth));
  app.use('/api/v1',createDevicesRouter(auth,repo)); app.use('/api/v1',createTelemetryRouter(auth,repo));
  app.get('/health/ready',(_req,res) => res.json({ database:'connected',broker:{ connected:false,subscribed:false } }));
  app.use(express.static(path.resolve('apps/web/dist')));
  app.get('*',(_req,res) => res.sendFile(path.resolve('apps/web/dist/index.html')));
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  sockets = new RealtimeSocketServer(server,auth,repo,undefined,[base]);
  browser = await chromium.launch({ executablePath:process.env.OTP_QA_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const errors = [];
  async function newPage(viewport, reducedMotion = 'reduce') {
    const context = await browser.newContext({ viewport,reducedMotion,deviceScaleFactor:1 });
    const page = await context.newPage(); page.on('pageerror',error => errors.push(error.message));
    await page.goto(`${base}/overview?view=workspace`);
    await page.locator('.silk-nav-signin').waitFor();
    assert.equal(await page.locator('.overview-dashboard').count(),0);
    await page.locator('.silk-nav-signin').click();
    await page.locator('#signin-email').waitFor();
    await settled(page);
    return { context,page };
  }
  async function settled(page) {
    await page.getByRole('dialog').evaluate(element => Promise.all(element.getAnimations({ subtree:true })
      .filter(animation => animation.effect?.getTiming().iterations !== Infinity).map(animation => animation.finished)));
  }
  async function signIn(page,email) {
    await page.locator('#signin-email').fill(email); await page.locator('#signin-password').fill(password);
    await page.getByRole('dialog').getByRole('button',{ name:'Sign In',exact:true }).click();
  }
  async function paste(page,text) {
    await page.locator('.auth-otp-digit').first().evaluate((element,value) => {
      const clipboardData = new DataTransfer(); clipboardData.setData('text',value);
      element.dispatchEvent(new ClipboardEvent('paste',{ clipboardData,bubbles:true,cancelable:true }));
    },text);
  }
  async function fits(page,label) {
    const metrics = await page.locator('.auth-glass-card').evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:innerWidth,height:innerHeight,scroll:document.documentElement.scrollWidth };
    });
    assert(metrics.left >= 0 && metrics.right <= metrics.width && metrics.scroll <= metrics.width,`${label} horizontal fit`);
    assert(metrics.top >= 0 && metrics.bottom <= metrics.height,`${label} vertical fit`);
    checked(`${label} responsive bounds`);
  }

  const desktop = await newPage({ width:1440,height:1000 });
  await fits(desktop.page,'Desktop login');
  await desktop.page.screenshot({ path:path.join(output,'login-desktop.png') });
  checked('Production bundle blocks direct dashboard and workspace preview URL before authentication');
  await signIn(desktop.page,'member@acme.energy');
  await desktop.page.getByText('Verify your',{ exact:false }).waitFor();
  assert.equal(await desktop.page.locator('.auth-otp-digit').count(),6);
  assert.equal((await repo.pool.query('SELECT count(*) FROM sessions')).rows[0].count,'0');
  assert.equal((await desktop.context.request.get(`${base}/api/v1/me`)).status(),401);
  assert.equal(await desktop.page.locator('.auth-otp-digit').first().evaluate(e => e === document.activeElement),true);
  checked('Password automatically delivers OTP; temporary cookie cannot access protected API');
  await fits(desktop.page,'Desktop OTP');
  await settled(desktop.page);
  await desktop.page.screenshot({ path:path.join(output,'otp-desktop.png') });
  await desktop.page.locator('.auth-otp-digit').first().fill('8');
  assert.equal(await desktop.page.locator('.auth-otp-digit').nth(1).evaluate(e => e === document.activeElement),true);
  await desktop.page.keyboard.press('Backspace');
  assert.equal(await desktop.page.locator('.auth-otp-digit').first().inputValue(),'');
  await desktop.page.keyboard.press('ArrowRight');
  assert.equal(await desktop.page.locator('.auth-otp-digit').nth(1).evaluate(e => e === document.activeElement),true);
  checked('OTP advances focus and supports empty-box Backspace and arrow navigation');
  await paste(desktop.page,mailbox.get('member@acme.energy') === '000000' ? '000001' : '000000');
  await desktop.page.getByRole('button',{ name:'Verify & Continue' }).click();
  await desktop.page.getByText('Unable to verify this code.',{ exact:false }).waitFor();
  assert.equal(await desktop.page.locator('.auth-otp-digit').first().inputValue(),'');
  checked('Full-code paste and invalid-code UI work with real backend validation');
  await desktop.page.getByRole('button',{ name:'Change email',exact:true }).click();
  await desktop.page.locator('#signin-email').waitFor();
  assert.equal(await desktop.page.locator('#signin-password').inputValue(),'');
  checked('Change email returns to password authentication and cancels the challenge');
  await signIn(desktop.page,'administrator@acme.energy');
  await desktop.page.locator('.overview-dashboard').waitFor();
  checked('Administrator password-only login redirects to the existing dashboard');
  await desktop.context.close();

  const mobile = await newPage({ width:390,height:844 });
  await fits(mobile.page,'Mobile login');
  await mobile.page.screenshot({ path:path.join(output,'login-mobile.png') });
  await signIn(mobile.page,'member@acme.energy');
  await mobile.page.locator('.auth-otp-digit').first().waitFor();
  await fits(mobile.page,'Mobile OTP');
  await settled(mobile.page);
  await mobile.page.screenshot({ path:path.join(output,'otp-mobile.png') });
  for (const width of [320,360,768,1920]) {
    await mobile.page.setViewportSize({ width,height:width < 400 ? 740 : 1080 });
    await fits(mobile.page,`${width}px OTP`);
  }
  await mobile.page.setViewportSize({ width:390,height:844 });
  await mobile.page.getByRole('button',{ name:'Close authentication modal' }).focus();
  await mobile.page.keyboard.press('Shift+Tab');
  assert.equal(await mobile.page.getByRole('button',{ name:'Change email',exact:true }).evaluate(e => e === document.activeElement),true);
  checked('Dialog traps keyboard focus');
  const resend = mobile.page.getByRole('button',{ name:'Resend code',exact:true });
  assert.equal(await resend.isDisabled(),true);
  // Expire server challenge in this isolated QA schema, then exercise visible failure.
  await repo.pool.query(`UPDATE auth_security_records SET value=jsonb_set(value,'{expiresAt}',to_jsonb($1::bigint)) WHERE key LIKE 'challenge:%' AND value->>'consumed'='false'`,[Date.now()-1]);
  await paste(mobile.page,mailbox.get('member@acme.energy'));
  await mobile.page.getByRole('button',{ name:'Verify & Continue' }).click();
  await mobile.page.getByText('This code has expired.',{ exact:false }).waitFor();
  await mobile.page.screenshot({ path:path.join(output,'otp-expired-mobile.png') });
  checked('Expired-code state and initially disabled resend countdown');
  // Wait for the real countdown; both browser and server enforce the same cooldown.
  await resend.waitFor({ state:'visible' });
  await mobile.page.waitForFunction(() => !Array.from(document.querySelectorAll('button')).find(e => e.textContent === 'Resend code')?.disabled,{},{ timeout:50000 });
  await resend.click();
  await mobile.page.getByText('A new code has been sent.',{ exact:false }).waitFor();
  assert.equal(await resend.isDisabled(),true);
  checked('Real 45-second resend cooldown, successful delivery and reset countdown');
  await paste(mobile.page,mailbox.get('member@acme.energy'));
  await mobile.page.getByRole('button',{ name:'Verify & Continue' }).click();
  await mobile.page.getByRole('button',{ name:'Access verified' }).waitFor();
  await mobile.page.screenshot({ path:path.join(output,'otp-success-mobile.png') });
  await mobile.page.locator('.overview-dashboard').waitFor();
  await mobile.page.reload(); await mobile.page.locator('.overview-dashboard').waitFor();
  checked('OTP success state, dashboard redirect and refresh-cookie session restoration');
  await mobile.context.close();

  const signup = await newPage({ width:390,height:844 },'reduce');
  await signup.page.getByRole('button',{ name:'New to Min-Sakthi?',exact:false }).click();
  await signup.page.locator('#signup-name').fill('New Member');
  await signup.page.locator('#signup-site').fill(siteId);
  await signup.page.locator('#signin-email').fill('new.member@acme.energy');
  await signup.page.locator('#signin-password').fill(password);
  await fits(signup.page,'Mobile registration');
  await signup.page.getByRole('button',{ name:'Create Account',exact:true }).click();
  await signup.page.locator('.auth-otp-digit').first().waitFor();
  assert.equal(await signup.page.locator('.auth-otp-stage').evaluate(e => getComputedStyle(e).animationName),'none');
  checked('Reduced-motion preference disables verification transition');
  await paste(signup.page,mailbox.get('new.member@acme.energy'));
  await signup.page.getByRole('button',{ name:'Verify & Continue' }).click();
  await signup.page.getByText('Email verified.',{ exact:true }).waitFor();
  await signup.page.screenshot({ path:path.join(output,'pending-mobile.png') });
  assert.equal((await signup.context.request.get(`${base}/api/v1/me`)).status(),401);
  checked('New account verification shows pending approval and cannot access protected APIs');
  await signup.page.getByRole('button',{ name:'Back to Sign In',exact:true }).click();
  const deliveryCount = mailDeliveryCount;
  await signIn(signup.page,'new.member@acme.energy');
  await signup.page.getByText('Email verified.',{ exact:true }).waitFor();
  assert.equal(await signup.page.locator('.auth-otp-digit').count(),0);
  assert.equal(mailDeliveryCount,deliveryCount);
  checked('Verified pending account sign-in shows approval status without another OTP loop');

  const review = await newPage({ width:1440,height:1000 },'reduce');
  await signIn(review.page,'administrator@acme.energy');
  await review.page.locator('.overview-dashboard').waitFor();
  await review.page.evaluate(() => window.scrollTo(0,0));
  await review.page.waitForTimeout(1200);
  await review.page.screenshot({ path:path.join(output,'dashboard-desktop.png') });
  await review.page.goto(`${base}/settings`);
  await review.page.getByRole('heading',{ name:'Account approvals',exact:true }).waitFor();
  await review.page.getByRole('button',{ name:'Approve New Member as viewer' }).waitFor();
  await review.page.screenshot({ path:path.join(output,'account-approvals-desktop.png') });
  await review.page.getByRole('button',{ name:'Approve New Member as viewer' }).click();
  await review.page.getByText('New Member can now sign in with email verification.',{ exact:true }).waitFor();
  checked('Trusted organization administrator approves a verified member through Settings');
  await signup.page.getByRole('button',{ name:'Back to Sign In',exact:true }).click();
  await signIn(signup.page,'new.member@acme.energy');
  await signup.page.locator('.auth-otp-digit').first().waitFor();
  await paste(signup.page,mailbox.get('new.member@acme.energy'));
  await signup.page.getByRole('button',{ name:'Verify & Continue' }).click();
  await signup.page.locator('.overview-dashboard').waitFor();
  await signup.page.reload(); await signup.page.locator('.overview-dashboard').waitFor();
  checked('Approved member completes login OTP, enters the dashboard and restores their session');
  await review.context.close();
  await signup.context.close();
  assert.deepEqual(errors,[],'No uncaught browser errors');
  checked('No uncaught browser errors');
  await fs.writeFile(path.join(output,'browser-results.json'),JSON.stringify({ browser:await browser.version(),checks,mailDelivery:'Injected local mail capture; no external email sent during this QA run',database:'Isolated local PostgreSQL; all migrations applied' },null,2)+'\n');
} finally {
  await browser?.close(); await sockets?.close();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await repo.close(); await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await pool.end();
}
