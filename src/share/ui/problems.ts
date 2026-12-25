import { ApiError, MAX_UPLOAD } from '../client';
import { GoogleError } from '../google';
import { t } from '../../ui';

/** What the dialog can say about the service. `absent`: nothing answers at /api, as in local development. */
export type ServiceProblem = 'offline' | 'absent' | 'portal' | 'busy';

export function serviceProblem(e: unknown): ServiceProblem {
  if (!(e instanceof ApiError)) return 'absent';
  if (e.code === 'offline') return navigator.onLine === false ? 'offline' : 'absent';
  if (e.code === 'portal-unavailable' || e.code === 'google-unavailable') return 'portal';
  if (e.code === 'too-many-requests') return 'busy';
  return 'absent';
}

export const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';

/** True when an upload that failed here may still have gone through on the server. */
export const isUnclear = (e: unknown): boolean => isAbort(e) || (e instanceof ApiError && (e.status === 0 || e.status >= 500 || e.code === 'unknown'));

/** One sentence on what happened and what to do. */
export function shareProblem(e: unknown): string {
  if (e instanceof GoogleError) {
    return e.code === 'origin' ? t('Google doesn’t accept sign-in from this address. Open the site at its usual address.', 'Google ไม่รับการลงชื่อเข้าใช้จากที่อยู่นี้ เปิดเว็บจากที่อยู่ปกติ')
      : t('Google’s sign-in did not load. Check the connection, and allow accounts.google.com if you use a content blocker.', 'โหลดหน้าลงชื่อเข้าใช้ของ Google ไม่ได้ ตรวจสอบการเชื่อมต่อ และอนุญาต accounts.google.com หากใช้ตัวบล็อกเนื้อหา');
  }
  const code = e instanceof ApiError ? e.code : 'unknown';
  switch (code) {
    case 'offline': return t('The connection was lost. Check it and try again.', 'การเชื่อมต่อขาดหาย ตรวจสอบแล้วลองอีกครั้ง');
    case 'sign-in-required': return t('You have been signed out. Sign in again.', 'คุณออกจากระบบแล้ว ลงชื่อเข้าใช้อีกครั้ง');
    case 'not-allowed': return t('This account may not share decks.', 'บัญชีนี้ยังไม่มีสิทธิ์แชร์');
    case 'invalid-token': return t('Google’s answer has expired. Sign in once more.', 'คำตอบจาก Google หมดอายุแล้ว ลงชื่อเข้าใช้อีกครั้ง');
    case 'too-large': return t('This deck is larger than {n} MB. Use smaller pictures or fewer slides, then try again.', 'งานนี้ใหญ่เกิน {n} MB ใช้รูปที่เล็กลงหรือลดจำนวนสไลด์แล้วลองอีกครั้ง', { n: Math.round(MAX_UPLOAD / 1024 / 1024) });
    case 'storage-full': return t('The sharing space is full. Delete a link you no longer need, then try again.', 'พื้นที่แชร์เต็มแล้ว ลบลิงก์ที่ไม่ใช้แล้วลองอีกครั้ง');
    case 'too-many-requests': return t('Too many tries in a short time. Wait a few minutes.', 'ลองถี่เกินไป รอสักครู่แล้วลองใหม่');
    case 'portal-unavailable': case 'google-unavailable': return t('Sign-in can’t be checked right now. Try again in a few minutes.', 'ตรวจสอบการลงชื่อเข้าใช้ไม่ได้ในขณะนี้ ลองอีกครั้งในอีกไม่กี่นาที');
    case 'other-account': return t('This link was made with another account and still works. Sign in with that account to change or stop it.', 'ลิงก์นี้สร้างจากอีกบัญชีและยังใช้ได้อยู่ ลงชื่อเข้าใช้ด้วยบัญชีนั้นเพื่อแก้ไขหรือหยุดแชร์');
    case 'not-found': return t('This link no longer exists. Make a new one.', 'ลิงก์นี้ไม่มีแล้ว สร้างลิงก์ใหม่ได้');
    default: return t('Sharing did not work. Try again.', 'แชร์ไม่สำเร็จ ลองอีกครั้ง');
  }
}

export const megabytes = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`);
