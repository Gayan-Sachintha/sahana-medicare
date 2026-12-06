import nodemailer from 'nodemailer';
import { config } from '../../config.js';

const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

export async function sendEmail(to: string, subject: string, text: string) {
  if (!transport) {
    console.log(`\n[EMAIL -> ${to}] ${subject}\n${text}\n`);
    return;
  }
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#101828">
    <div style="background:#0e9384;color:#fff;padding:14px 18px;font-weight:bold;border-radius:8px 8px 0 0">Sahana Medicare</div>
    <div style="border:1px solid #eaecf0;border-top:0;padding:18px;border-radius:0 0 8px 8px;white-space:pre-line">${text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')}</div></div>`;
  await transport.sendMail({ from: config.smtp.from, to, subject, text, html });
}
