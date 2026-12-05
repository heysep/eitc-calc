import { Notification, type NotificationAgreementResult } from '@apps-in-toss/web-framework';
import { describeError, promoDebug } from './promoDebug';

/**
 * 알림 동의 요청.
 *
 * 콘솔의 알림동의문 `termsId 115356`("근로장려금 신청 알림")에 묶인 템플릿 코드다.
 * 2026-09 예약 세 건(9/1 신청 시작, 9/12 마감 D-3, 9/15 마감 당일)은 이미 나갔다.
 * 카드는 이제 다음 **반기신청**의 「시작하는 날·마감 사흘 전·마감 당일 오전 9시」를 약속한다(core/notifyNote.ts) —
 * 이 동의문의 발송 시점 문구와 같다. 정기신청(5월)은 동의 범위 밖이라 약속하지 않는다.
 * 2027-03-01·03-12·03-15 09:00 발송을 이 동의문으로 콘솔에 예약해야 약속이 지켜진다.
 * 예약은 대상 수·문구·시각을 사람이 승인한 뒤에만(retention-ops).
 *
 * ⚠️ 2026-12-04 콘솔 확인: 이 앱의 푸시 템플릿이 0건이다(보관함 포함). 아래 코드의 템플릿이 없어서
 * 라이브 번들의 「알림 받기」는 지금 동의 시트를 못 띄울 가능성이 크다(문서: 템플릿 코드가 잘못되면
 * NOTIFICATION_AGREEMENT_FAILED).
 *
 * 그래서 코드를 3월 발송 세 건 중 **가장 늦게 나가는 것(마감 당일 2027-03-15 09:00)** 의 그룹 코드로 바꾼다 —
 * 발송이 끝난 템플릿은 목록에서 사라지는 것으로 보여서, 가장 오래 살아 있는 템플릿에 동의 시트를 건다.
 * 세 건의 그룹 코드: eitc-h2-2027-start(03-01) · eitc-h2-2027-d3(03-12) · eitc-h2-2027-close(03-15).
 * 이 템플릿들은 사용자가 발송(대상·문구·시각)을 승인한 뒤에 만든다 — 만들기 전에는 이 번들을 검수에 올리지 않는다.
 * 3/15 이후에는 카드도 숨는다(core/notifyNote.ts nextSemiannual) — 다음 반기(2027-09) 일정을 넣을 때 이 코드도 바꾼다.
 */
export const TEMPLATE_CODE = 'eitc-h2-2027-close';

export function isNotifySupported(): boolean {
  try {
    return Notification.requestAgreement.isSupported();
  } catch {
    return false;
  }
}

/** onDone 은 동의 시트 결과(새로 동의·이미 동의·거절)를 받는다. 토스 밖·구버전이면 결과 없이 부른다 — 프로모션 지급(promo.ts)이 이 결과를 본다. */
export function requestNotifyAgreement(onDone: (result?: NotificationAgreementResult) => void): void {
  try {
    if (!isNotifySupported()) {
      promoDebug('알림 미지원');
      onDone();
      return;
    }
    promoDebug(`알림 요청(${TEMPLATE_CODE})`);
    Notification.requestAgreement({
      options: { templateCode: TEMPLATE_CODE },
      onEvent: (e) => {
        promoDebug(`동의 결과 ${e?.type ?? JSON.stringify(e)}`);
        onDone(e?.type);
      },
      onError: (error) => {
        promoDebug(`알림 오류 ${describeError(error)}`);
        console.error('알림 동의 요청 실패', error);
      },
    });
  } catch (error) {
    promoDebug(`알림 호출 실패 ${describeError(error)}`);
    console.error('알림 동의 호출 실패', error);
  }
}
