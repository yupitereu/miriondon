import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

import { MailService } from './mail.service';

describe('invitation SMTP delivery', () => {
  afterEach(() => jest.restoreAllMocks());

  it('uses Gmail TLS with the configured account and never puts the token in the subject', async () => {
    const sendMail = jest.fn().mockResolvedValue({ accepted: ['recipient@example.test'], rejected: [] });
    const close = jest.fn();
    const create = jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close } as never);
    const service = new MailService(new ConfigService({ GMAIL_SMTP_USER: 'sender@example.test', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' }));
    await service.sendInvitation('recipient@example.test', 'https://example.test/invite#token=secret');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: 'sender@example.test', pass: 'abcdefghijklmnop' } }));
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'recipient@example.test', subject: '미리온돈 가계부에 초대받았어요', text: expect.stringContaining('https://example.test/invite#token=secret') })
    );
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ html: expect.stringContaining('href="https://example.test/invite#token=secret"') }));
    expect(close).toHaveBeenCalled();
  });

  it('does not expose SMTP errors or credentials', async () => {
    const close = jest.fn();
    jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail: jest.fn().mockRejectedValue(new Error('secret')), close } as never);
    const service = new MailService(new ConfigService({ GMAIL_SMTP_USER: 'sender@example.test', GMAIL_APP_PASSWORD: 'secret' }));
    await expect(service.sendInvitation('recipient@example.test', 'https://example.test')).rejects.toThrow('초대 메일을 발송하지 못했습니다.');
    expect(close).toHaveBeenCalled();
  });

  it('escapes names and includes the invitation context and contact', async () => {
    const sendMail = jest.fn().mockResolvedValue({ accepted: ['recipient@example.test'], rejected: [] });
    jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail, close: jest.fn() } as never);
    const service = new MailService(new ConfigService({ GMAIL_SMTP_USER: 'sender@example.test', GMAIL_APP_PASSWORD: 'secret' }));
    await service.sendInvitation('recipient@example.test', 'https://example.test/#invite=token', { ledgerName: '<가계부>', inviterName: '초대자 & 가족', expiresAt: new Date('2026-12-05T03:00:00Z') });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ html: expect.stringContaining('&lt;가계부&gt;') }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ html: expect.stringContaining('초대자 &amp; 가족') }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ html: expect.stringContaining('mailto:sender@example.test') }));
  });

  it('rejects missing credentials without connecting', async () => {
    const create = jest.spyOn(nodemailer, 'createTransport');
    const service = new MailService(new ConfigService());
    await expect(service.sendInvitation('recipient@example.test', 'https://example.test')).rejects.toThrow('초대 메일 발송 설정을 확인해 주세요.');
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects unsafe invitation links without connecting', async () => {
    const create = jest.spyOn(nodemailer, 'createTransport');
    const service = new MailService(new ConfigService({ GMAIL_SMTP_USER: 'sender@example.test', GMAIL_APP_PASSWORD: 'secret' }));
    await expect(service.sendInvitation('recipient@example.test', 'javascript:alert(1)')).rejects.toThrow('초대 링크 설정을 확인해 주세요.');
    expect(create).not.toHaveBeenCalled();
  });

  it('reports a rejected recipient as a failed delivery request', async () => {
    const close = jest.fn();
    jest.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail: jest.fn().mockResolvedValue({ accepted: [], rejected: ['recipient@example.test'] }), close } as never);
    const service = new MailService(new ConfigService({ GMAIL_SMTP_USER: 'sender@example.test', GMAIL_APP_PASSWORD: 'secret' }));
    await expect(service.sendInvitation('recipient@example.test', 'https://example.test')).rejects.toThrow('초대 메일을 발송하지 못했습니다.');
    expect(close).toHaveBeenCalled();
  });
});
