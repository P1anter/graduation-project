# 앱 시연 영상(최종 모델) 만들기 — 2026-11-03

> 공개본에는 시연 입력(`demo/`), 녹화 원본, 시연 영상이 없다(데이터셋 약관). 스크립트와 순서는 기록용으로 남긴다.

결과물: `ppt/와그닥_시연영상_DeepSight앱.mp4`(1분 38초)와 `ppt/와그닥_시연영상_DeepSight앱_40초.mp4`(38초), 1920×1080, 소리 없음. 대본 `ppt/와그닥_시연영상_대본.md`, `ppt/와그닥_시연영상_40초_대본.md`.

## 순서
1. **최종 모델로 앱 서버 실행** — `serve_final.py`
   - `code/server.py`를 모듈로 불러 전역 `MODEL`만 최종 병합 모델로 바꿔 띄운다(원본 코드·weights 수정 없음).
   - 병합: `exp/code/t5_merge.py`의 combine, θ0 + 0.5·τ_FF++ + 0.75·τ_SBI, seed 1(선택 세트 평균 최고, `reports/t5_merge_sel.json`).
   - 실행 전에 앱 모델(M2F2DetImproved)과 실험 모델(UModel)의 logit을 같은 입력에서 비교한다(이번 실행: 최대 차이 2.3e-5).
   - `python serve_final.py --verify-only` / `python serve_final.py --host 127.0.0.1 --port 8000` (m2f2 환경)
2. **시연 파일 판정 확인** — `check_demo_files.py [링크 …]` (앱과 같은 API 경로)
3. **앱 웹 버전 실행** — `cd C:\m2f2\app`에서 환경 변수 `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000`, `CI=1`로 `npx expo start --port 8081` (`.env`는 건드리지 않음)
4. **녹화** — `record_demo.py` (base Python + Playwright, Edge 헤드리스, 412×892 휴대폰 화면, CDP screencast로 프레임 수집 → `rec/raw.mp4`, 장면 시각 `rec/timeline.json`)
5. **편집** — `compose_demo.py` (16:9 전체판 1분 38초, 왼쪽 휴대폰 화면·오른쪽 기능 목록과 자막·아래 출처 → `ppt/`로 복사)
6. **40초판** — `compose_short.py` (진짜 사진 한 장 장면·끝 홈 복귀 제외, 이동·대기 구간 2.5~3배속에 '▶▶ 배속' 표시, 결과 화면 1~1.3배속 → `ppt/와그닥_시연영상_DeepSight앱_40초.mp4`, 38.5초)

## 이번 녹화에서 확인한 판정(최종 모델, 앱 API)
| 파일 | 결과 |
|---|---|
| 진짜_REAL_1.jpg | REAL 4.9% |
| 딥페이크_FAKE_1.jpg | FAKE 97.3%(근거: 턱·얼굴 아래 경계 등) |
| 여러 장 5장 | 의심 3(1장은 C2PA로 AI 생성 확인) · 정상 2 |
| 딥페이크_영상.mp4 | FAKE 71.5%, 16장면 중 14장면 FAKE |
| 링크(Celeb-DF 저자 README의 demo.png) | 합성 얼굴 하나 → FAKE 85.5% (실행에 따라 다른 합성 얼굴을 골라 69.4%가 나오기도 함, 둘 다 빨간 테두리=합성) |

시연 데이터는 `C:\m2f2\demo`(Celeb-DF 연구용 프레임, ChatGPT C2PA 이미지)만 쓴다. 개인 사진(3_확인필요)은 쓰지 않았다.
