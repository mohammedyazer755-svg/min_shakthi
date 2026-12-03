import nodemailer from 'nodemailer';

export type SendVerificationEmail = (email: string, code: string) => Promise<void>;

export function verificationEmail(code: string): { subject: string; html: string; text: string } {
  if (!/^\d{6}$/.test(code)) throw new Error('INVALID_CODE_FORMAT');
  return {
    subject: 'Your Min-Sakthi verification code',
    text: `MIN-SAKTHI\nYour verification code is ${code}. It expires in five minutes. Never share this code. If you did not request it, ignore this email.`,
    html: `<div style="background:#FFF4E9;padding:40px 20px;font-family:Arial,sans-serif;color:#241A1B"><div style="max-width:480px;margin:auto;border:1px solid #F2DCD0;border-radius:24px;padding:32px"><p style="color:#54202E;letter-spacing:4px;font-family:Georgia,serif">MIN-SAKTHI</p><p style="color:#687338;font-size:11px;letter-spacing:2px">SECURE VERIFICATION</p><h1 style="font-family:Georgia,serif;font-weight:normal">Verify your access.</h1><p>Your six-digit verification code:</p><p style="background:#F2DCD0;border-radius:16px;padding:24px;text-align:center;color:#801D38;font-size:36px;letter-spacing:8px">${code}</p><p>Expires in <strong>five minutes</strong>.</p><p>Never share this code, including with anyone claiming to be Min-Sakthi support. If you did not request it, you can ignore this email.</p></div></div>`,
  };
}

function selectedProvider(): string {
  return process.env['AUTH_EMAIL_PROVIDER'] || (process.env['SMTP_HOST'] ? 'smtp' : 'resend');
}

function smtpTransport() {
  const host = process.env['SMTP_HOST'];
  const user = process.env['SMTP_USER'];
  const configuredPassword = process.env['SMTP_PASS'];
  const port = Number(process.env['SMTP_PORT'] || '465');
  if (!host || !user || !configuredPassword || ![465,587].includes(port)) throw new Error('EMAIL_UNAVAILABLE');
  const pass = host === 'smtp.gmail.com' ? configuredPassword.replace(/\s/g,'') : configuredPassword;
  return nodemailer.createTransport({
    host,port,secure:port === 465,requireTLS:true,
    auth:{ user,pass },tls:{ minVersion:'TLSv1.2' },
    connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,
    logger:false,debug:false,
  });
}

/** Deployment check authenticates SMTP without sending any email. */
export async function verifyEmailDeliveryConfiguration(): Promise<void> {
  if (selectedProvider() === 'smtp') {
    const transport = smtpTransport();
    try { await transport.verify(); }
    catch { throw new Error('EMAIL_UNAVAILABLE'); }
    finally { transport.close(); }
  } else if (selectedProvider() !== 'resend' || !process.env['RESEND_API_KEY'] || !process.env['AUTH_EMAIL_FROM']) {
    throw new Error('EMAIL_UNAVAILABLE');
  }
}

async function sendWithResend(email: string, code: string): Promise<void> {
  const apiKey = process.env['RESEND_API_KEY'];
  const from = process.env['AUTH_EMAIL_FROM'];
  if (!apiKey || !from) throw new Error('EMAIL_UNAVAILABLE');
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], ...verificationEmail(code) }),
    });
    if (!result.ok) throw new Error('EMAIL_UNAVAILABLE');
  } catch { throw new Error('EMAIL_UNAVAILABLE'); }
}

/** Credentials and mail transport remain exclusively in the server bundle. */
export const sendVerificationEmail: SendVerificationEmail = async (email, code) => {
  if (selectedProvider() === 'resend') { await sendWithResend(email,code); return; }
  if (selectedProvider() !== 'smtp') throw new Error('EMAIL_UNAVAILABLE');
  const from = process.env['AUTH_EMAIL_FROM'] || process.env['SMTP_USER'];
  if (!from) throw new Error('EMAIL_UNAVAILABLE');
  const message = verificationEmail(code);
  const transport = smtpTransport();
  try {
    const result = await transport.sendMail({ from,to:email,...message,disableFileAccess:true,disableUrlAccess:true });
    if (!result.accepted.some(address => String(address).toLowerCase() === email.toLowerCase())) throw new Error('EMAIL_UNAVAILABLE');
  } catch { throw new Error('EMAIL_UNAVAILABLE'); }
  finally { transport.close(); }
};
