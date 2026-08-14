import { Notification } from '@apps-in-toss/web-framework';

/**
 * 알림 동의 요청.
 *
 * 콘솔의 알림동의문 `termsId 115356`("근로장려금 신청 알림")에 묶인 템플릿 코드다.
 * 같은 동의문에 묶인 세 건이 예약돼 있다 — 9/1 신청 시작, 9/12 마감 D-3, 9/15 마감 당일.
 * 하나에 동의하면 세 건 모두 받는다.
 */
const TEMPLATE_CODE = 'eitc-half-open';

export function isNotifySupported(): boolean {
  try {
    return Notification.requestAgreement.isSupported();
  } catch {
    return false;
  }
}

export function requestNotifyAgreement(onDone: () => void): void {
  try {
    if (!isNotifySupported()) {
      onDone();
      return;
    }
    Notification.requestAgreement({
      options: { templateCode: TEMPLATE_CODE },
      onEvent: () => onDone(),
      onError: (error) => console.error('알림 동의 요청 실패', error),
    });
  } catch (error) {
    console.error('알림 동의 호출 실패', error);
  }
}
