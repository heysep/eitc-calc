import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { initAds } from './ads/BannerAd';
import { recordVisit } from './review';

recordVisit();

/*
  화면을 먼저 그리고, 광고 SDK는 그 뒤에 붙인다.

  전에는 initAds()를 createRoot보다 앞에서 동기로 불렀다. 배너를 빨리 붙이려던 것인데,
  적금 메이트가 SDK 3.0.3에서 이 한 줄 때문에 첫 페인트가 막혀
  "미니앱 최초 접속 시간이 20초를 초과"로 반려됐다(2026-08-15). 이 앱도 3.0.3이라
  같은 지뢰를 밟고 있었다.

  광고는 화면이 뜬 뒤에 붙어도 되지만 화면이 광고를 기다리면 안 된다.
*/
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

setTimeout(initAds, 0);
