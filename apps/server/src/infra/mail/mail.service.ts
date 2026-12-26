import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  constructor(private readonly config: ConfigService) {}

  async sendInvitation(to: string, invitationUrl: string, details?: { ledgerName: string; inviterName: string; expiresAt: Date }): Promise<void> {
    const user = this.config.get<string>('GMAIL_SMTP_USER')?.trim();
    const password = this.config.get<string>('GMAIL_APP_PASSWORD')?.replace(/\s/g, '');
    if (!user || !password) throw new ServiceUnavailableException('초대 메일 발송 설정을 확인해 주세요.');
    const link = new URL(invitationUrl);
    if (link.protocol !== 'https:' && !(link.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(link.hostname))) {
      throw new ServiceUnavailableException('초대 링크 설정을 확인해 주세요.');
    }
    const escapedUrl = link.href.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');
    const inviter = details?.inviterName ?? '가계부 구성원';
    const ledger = details?.ledgerName ?? '가계부';
    const expires = details
      ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(details.expiresAt)
      : '';
    const transport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass: password },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    });
    try {
      const result = await transport.sendMail({
        from: { name: '미리온돈', address: user },
        to,
        subject: '미리온돈 가계부에 초대받았어요',
        text: `${inviter}님이 '${ledger}'에 초대했어요.\n로그인 후 초대 내용을 확인하고 참여할 수 있어요.${expires ? `\n초대 유효기간: ${expires}까지 (한국 시간)` : ''}\n\n${link.href}\n\n이 메일은 가계부 구성원이 입력한 이메일 주소로 발송되었어요. 예상하지 못한 초대라면 무시해 주세요.\n문의: ${user}`,
        html: `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>미리온돈 가계부 초대</title></head><body style="margin:0;padding:0;background:#f7f4f7;font-family:Arial,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#251f24"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f4f7"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px"><tr><td style="padding:4px 4px 20px;font-size:19px;font-weight:800;letter-spacing:-1px"><span style="color:#6a2964">미리</span><span style="color:#2f4f6f">온돈</span></td></tr><tr><td style="background:#ffffff;border:1px solid #eee7ed;border-radius:18px;padding:36px 28px"><p style="margin:0 0 18px;color:#6a2964;font-size:12px;font-weight:700;letter-spacing:0.04em">가계부 초대</p><h1 style="margin:0 0 14px;font-size:25px;line-height:1.4;letter-spacing:-1px">함께 쓸 가계부에<br>초대받았어요</h1><p style="margin:0;color:#6f656c;font-size:15px;line-height:1.8"><strong style="color:#251f24">${escape(inviter)}</strong>님이 미리온돈 가계부에 초대했어요.<br>로그인한 뒤 내용을 확인하고 참여할 수 있어요.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:26px 0;background:#fbf4fa;border-radius:12px"><tr><td style="padding:18px 20px"><p style="margin:0 0 5px;color:#776a74;font-size:12px">초대받은 가계부</p><p style="margin:0;color:#6a2964;font-size:18px;font-weight:700;word-break:break-word">${escape(ledger)}</p>${expires ? `<p style="margin:8px 0 0;color:#776a74;font-size:12px">${escape(expires)}까지 · 한국 시간</p>` : ''}</td></tr></table><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" bgcolor="#6a2964" style="border-radius:10px"><a href="${escapedUrl}" style="display:block;padding:15px 18px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700">초대 확인하기 →</a></td></tr></table><p style="margin:20px 0 0;color:#847980;font-size:12px;line-height:1.7">예상하지 못한 초대라면 이 메일을 무시해 주세요.<br>초대받은 이메일과 다른 카카오 계정으로도 참여할 수 있어요.</p></td></tr><tr><td style="padding:20px 4px 0;color:#8b8188;font-size:12px;line-height:1.7">이 메일은 가계부 구성원이 입력한 이메일 주소로 발송되었어요.<br>문의: <a href="mailto:${escape(user)}" style="color:#6a2964;text-decoration:underline">${escape(user)}</a></td></tr></table></td></tr></table></body></html>`
      });
      if (result.accepted.length !== 1 || result.rejected.length !== 0) throw new Error('Recipient rejected');
    } catch {
      throw new ServiceUnavailableException('초대 메일을 발송하지 못했습니다.');
    } finally {
      transport.close();
    }
  }

  /** 운영 500 예외 발생 시 운영자 메일로 짧은 장애 알림을 발송한다. 실패해도 예외를 던지지 않는다. */
  async sendServerErrorAlert(details: {
    errorId?: string | null;
    method: string;
    path: string;
    statusCode: number;
    errorName: string;
    errorMessage: string;
    errorCode?: string | null;
    stack?: string | null;
    occurredAt: Date;
  }): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    const user = this.config.get<string>('GMAIL_SMTP_USER')?.trim();
    const password = this.config.get<string>('GMAIL_APP_PASSWORD')?.replace(/\s/g, '');
    const to = this.config.get<string>('ERROR_ALERT_EMAIL')?.trim() || (process.env.NODE_ENV === 'production' ? user : '');
    if (!user || !password || !to) return;

    const envLabel = process.env.VERCEL_ENV || process.env.NODE_ENV || 'local';
    const occurredKst = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).format(details.occurredAt);
    const transport = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass: password },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000
    });
    try {
      const lines = [
        `[${envLabel}] 미리온돈 서버 ${details.statusCode} 예외가 발생했습니다.`,
        '',
        `발생 시각(KST): ${occurredKst}`,
        details.errorId ? `기록 ID: ${details.errorId}` : null,
        `요청: ${details.method} ${details.path}`,
        `예외: ${details.errorName}${details.errorCode ? ` (${details.errorCode})` : ''}`,
        `메시지: ${details.errorMessage}`,
        details.stack ? `\n스택(요약):\n${details.stack.slice(0, 1500)}` : null
      ].filter((line): line is string => line !== null);

      await transport.sendMail({
        from: { name: '미리온돈 알림', address: user },
        to,
        subject: `[미리온돈 ${envLabel}] ${details.statusCode} ${details.method} ${details.path}`,
        text: lines.join('\n')
      });
    } catch {
      // 알림 메일 실패는 본 응답이나 예외 기록에 영향을 주지 않는다.
    } finally {
      transport.close();
    }
  }
}
