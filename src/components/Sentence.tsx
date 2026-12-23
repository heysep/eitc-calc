import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { won } from '../core/format';
import { Icon } from './icons';

/*
  문장 속 입력. 밑줄 친 값을 누르면 아래에서 입력창이 올라온다.
  사용자가 눌렀을 때만 연다 — 접속 직후 바텀시트는 심사 반려 사유다.
  여닫기는 값 변경이 아니다. 전면광고 횟수는 onChange 를 받는 쪽(App 의 patch)만 센다.
*/

/** 굵은 숫자 글자열의 폭(em). 한 줄에 들어갈 크기를 정하는 데 쓴다. */
export function textEm(text: string): string {
  let em = 0;
  for (const c of text) em += c === ',' ? 0.3 : /\d/.test(c) ? 0.64 : 0.92;
  return em.toFixed(2);
}

function Sheet({
  title,
  opener,
  onClose,
  children,
}: {
  title: string;
  /** 연 값. 닫히면 초점을 여기로 돌려준다 */
  opener: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [keyboard, setKeyboard] = useState(0);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const root = document.getElementById('root');
    if (root) root.inert = true;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    // iOS 는 키보드가 올라와도 fixed 요소를 밀어 올리지 않는다 — 가려진 만큼 직접 올린다
    const vv = window.visualViewport;
    const fit = () => {
      if (vv) setKeyboard(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    };
    document.addEventListener('keydown', key);
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      document.body.style.overflow = '';
      if (root) root.inert = false;
      opener.current?.focus({ preventScroll: true });
    };
  }, [opener]);
  return createPortal(
    <div className="dim" style={{ paddingBottom: keyboard }}>
      <button type="button" className="dim-close" aria-label="닫기" onClick={onClose} />
      <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** 문장 속 금액. 바꾸는 동안 뒤의 답이 바로 다시 계산된다. */
export function NumVal({
  label,
  text,
  hint,
  value,
  onChange,
  max,
  step,
}: {
  label: string;
  text: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  /** 슬라이더의 끝일 뿐 허용 한계가 아니다. 직접 넣은 값은 넘어도 자르지 않는다 */
  max: number;
  step: number;
}) {
  const [open, setOpen] = useState(false);
  const val = useRef<HTMLButtonElement>(null);
  const knob = Math.min(value, max);
  const shown = value === 0 ? '' : won(value);
  return (
    <>
      <button ref={val} type="button" className="val" aria-label={`${label} ${text}, 바꾸기`} onClick={() => setOpen(true)}>
        {text}
      </button>
      {open && (
        <Sheet title={label} opener={val} onClose={() => setOpen(false)}>
          {hint && <p className="note">{hint}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
            }}
          >
            <label className="ask-box" style={{ '--em': textEm(`${shown || '0'}원`) } as CSSProperties}>
              <input
                className="ask-input"
                inputMode="numeric"
                enterKeyHint="done"
                autoComplete="off"
                aria-label={label}
                placeholder="0"
                style={{ '--w': `${textEm(shown || '0')}em` } as CSSProperties}
                value={shown}
                onChange={(e) => onChange(Number(e.target.value.replace(/[^0-9]/g, '').slice(0, 12)) || 0)}
              />
              <span>원</span>
            </label>
            <input
              className="slider"
              type="range"
              aria-label={`${label} 조절`}
              min={0}
              max={max}
              step={step}
              value={knob}
              style={{ '--fill': `${(knob / max) * 100}%` } as CSSProperties}
              onChange={(e) => onChange(Number(e.target.value))}
            />
            <button className="btn-primary">확인</button>
          </form>
        </Sheet>
      )}
    </>
  );
}

/** 문장 속 고르기. 하나를 누르면 바로 닫힌다. */
export function PickVal<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: T; label: string; help?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const val = useRef<HTMLButtonElement>(null);
  const text = options.find((o) => o.key === value)?.label ?? '';
  return (
    <>
      <button ref={val} type="button" className="val" aria-label={`${label} ${text}, 바꾸기`} onClick={() => setOpen(true)}>
        {text}
      </button>
      {open && (
        <Sheet title={label} opener={val} onClose={() => setOpen(false)}>
          <div className="picks" role="radiogroup" aria-label={label}>
            {options.map((o) => (
              <button
                type="button"
                key={o.key}
                role="radio"
                aria-checked={value === o.key}
                className="pick"
                onClick={() => {
                  onChange(o.key);
                  setOpen(false);
                }}
              >
                <span>
                  {o.label}
                  {o.help && <small>{o.help}</small>}
                </span>
                {value === o.key && <Icon name="check" size={22} strokeWidth={2.4} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
