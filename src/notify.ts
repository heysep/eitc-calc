import { Notification } from '@apps-in-toss/web-framework';

/**
 * 알림 동의 요청.
 *
 * 콘솔의 알림동의문 `termsId 115356`("근로장려금 신청 알림")에 묶인 템플릿 코드다.
 * 2026-09 예약 세 건(9/1 신청 시작, 9/12 마감 D-3, 9/15 마감 당일)은 이미 나갔다.
 * 카드는 이제 다음 창구의 「시작하는 날·마감 사흘 전」을 약속한다(core/notifyNote.ts) —
 * 2027-03-01·2027-03-12(반기 하반기분), 2027-05-01·2027-05-28(정기) 발송을 이 동의문으로
 * 콘솔에 예약해야 약속이 지켜진다. 예약은 대상 수·문구·시각을 사람이 승인한 뒤에만(retention-ops).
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
