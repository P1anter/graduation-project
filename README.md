# DeepSight — 처음 보는 딥페이크에도 강한 얼굴 위조 탐지 모델과 앱

공개 탐지 모델 M2F2-Det(CVPR 2025)을 바탕으로, **학습 때 보지 못한 데이터셋에서 성능이 떨어지는 문제**를 줄이고 판정 근거(의심 부위)를 보여 주는 탐지 모델을 만들었다.
결과 모델은 FastAPI 서버와 Expo(React Native) 앱으로 서비스했다.

- 4학년 졸업 프로젝트(2026, 1년 과정), 3인 팀
- **핵심 결과**: 추가 학습 없이 두 전문가 모델의 가중치를 합친 **단일 모델**이 학습 데이터(FF++) 성능은 유지하면서, 처음 보는 데이터셋 3곳의 영상 AUC를 **+2.8 ~ +5.0%p** 올렸다. seed 5개 평균이고, 영상 단위 bootstrap 95% 신뢰구간은 모두 0 밖이다.
- **실험 방식**: 같은 데이터·학습법·seed로 단계마다 하나씩만 바꾸는 통제 비교로 진행했다. 학습 실행 124번의 설정과 결과, 효과가 없었던 시도와 그 이유까지 모두 기록했다.

<!-- TODO(작성자): 시연 GIF가 있으면 여기에 넣는다. 예) ![앱 시연](docs/demo.gif) — 테스트 데이터만 쓴 화면으로 -->

## 내 역할

3인 팀에서 **모델과 실험 전부**를 맡았다. 앱(Expo)은 팀원이 만들었다.

- **모델 설계·구현** — 원 모델에 국소 분기(의심 지도 → 3곳 잘라내기 → DenseNet121 → 동적 결합)를 붙인 구조를 설계하고 구현했다. 원 모델 코드가 RTX 5080(sm_120)과 새 transformers 버전에서 돌도록 고쳤다. (`code/`, `third_party/`)
- **평가 규칙 재정립** — 데이터 누수, 저자 평가 코드의 라벨 귀속 버그, 정확도 착시를 찾아 평가 규칙을 새로 세웠다. (`exp/PROTOCOL.md`)
- **실험 설계와 파이프라인** — 단계마다 하나씩만 바꾸는 통제 비교 실험을 설계했다. 캐시 → SBI 생성 → 학습 → 병합 → 평가 파이프라인을 만들고, 학습 124회를 돌려 모두 기록했다. (`exp/code/`, `exp/runs/`, `exp/registry.csv`)
- **최종 모델** — 두 전문가가 서로 반대로 강하다는 것을 찾아, 학습 없는 가중치 병합으로 단일 모델을 만들었다. 대조 실험, 다른 방법과의 비교, 일반성 검증까지 했다. (`exp/TASKS4~7.md`, `exp/reports/`)
- **통계 분석** — 영상 단위 짝 bootstrap 신뢰구간, Holm 보정, seed 5개 재현, 오탐률 기준 탐지율·위치 적중률·추론 시간을 분석했다. (`exp/code/`, `exp/ref/`)

---

## 1. 문제

- 딥페이크 탐지기는 학습한 데이터셋에서는 잘 맞히지만, **처음 보는 위조 방식이나 촬영 환경**에서는 성능이 크게 떨어진다.
- 대부분 "진짜/가짜"만 알려 주고 **어디가 의심스러운지** 보여 주지 않는다.
- 공개 모델 M2F2-Det(저자 가중치)도 학습 데이터 FF++ test에서는 AUC 95.22였지만, Celeb-DF 76.15, FaceShifter 68.01, DFD 70.78에 그쳤다(우리가 같은 규칙으로 잰 값).

## 2. 방법

### 2.1 국소 분기 — 의심 부위를 다시 본다

<p align="center"><img src="docs/figures/fig1_architecture.png" width="820" alt="모델 구조: 원 모델 M2F2-Det에 heatmap, 의심 위치 3곳 잘라내기, 분기 판정기, 동적 결합을 붙인 구조"></p>

- 원 모델의 중간 특징에서 11×11 **의심 지도(heatmap)**를 만들고, 값이 높은 3곳을 64×64로 잘라 **DenseNet121 분기**가 다시 판정한다.
- 두 점수는 입력마다 비율이 달라지는 **동적 결합**으로 합친다: z = α·z_원모델 + (1−α)·z_분기.
- 의심 지도가 앱의 "의심 부위" 표시가 된다. heatmap 입력은 gradient를 끊어(detach) 위치 정보를 지킨다.
- 분기는 먼저 SBI(진짜 얼굴로 만든 합성 가짜)로 사전학습해 위조 경계를 찾게 한다.

### 2.2 학습 데이터 전문가 병합 — 두 강점을 모델 하나에

<p align="center"><img src="docs/figures/fig2_merge.png" width="820" alt="병합 과정: 같은 출발점에서 FF++ 전문가와 SBI 전문가를 따로 학습하고, 두 변화량을 비율 a, b로 더한다"></p>

- 실험 중 **FF++로 학습한 전문가와 SBI로 학습한 전문가가 처음 보는 데이터셋에서 서로 반대로 강하다**는 것을 발견했다(아래 그림 3).
- 두 전문가는 같은 출발점 θ0에서 학습했으므로, 가중치 변화량(task vector)을 더해 **모델 하나**로 합칠 수 있다.

  θ = θ0 + 0.5·(θ_FF++ − θ0) + 0.75·(θ_SBI − θ0)

- 비율 (a, b)는 **선택 세트(FF++ val + DFD-val)로만** 골랐다. 보고에 쓰는 테스트 세트는 고르는 데 쓰지 않았다.
- 추가 학습이 없고, 추론 비용은 모델 하나와 같다. BatchNorm 통계는 외삽하면 분산이 음수가 될 수 있어 두 값의 볼록 결합으로 섞었다.

## 3. 결과

원 모델(P0) 대비 영상 AUC 변화. seed 5개 평균이고, 대괄호는 영상 단위 짝 bootstrap 95% 신뢰구간이다(출처 `exp/reports/t7_report.md` §5).

| 평가 세트 | 무엇을 보나 | 원 모델 P0 | 최종 모델 − P0 |
|---|---|---|---|
| FF++ test | 학습과 같은 데이터 | 95.22 | −0.04 [−0.72, +0.65] (유지) |
| Celeb-DF | 처음 보는 데이터셋 | 76.15 | **+2.81** [+0.56, +5.24] |
| FaceShifter | 처음 보는 위조 방식 | 68.01 | **+4.98** [+2.91, +7.31] |
| DFD-test | 처음 보는 배우·촬영 | 70.78 | **+4.86** [+3.46, +6.29] |

- 네 데이터셋 비교를 함께 보정(Holm)해도 세 곳의 향상은 유의했다. seed 5개 모두에서 세 곳이 원 모델보다 높았다.
- 병합 비율은 seed 0~2로 골랐고, seed 3·4는 비율을 고정한 채 새로 학습해 재현을 확인했다.

<p align="center"><img src="docs/figures/fig3_results.png" width="640" alt="FF++ 전문가, SBI 전문가, 병합 모델의 데이터셋별 AUC 변화 막대 그래프"></p>
<p align="center"><sub>그림 3. 원 모델 대비 AUC 변화(seed 0~2 평균). SBI 전문가는 FaceShifter·DFD에서 강하지만 FF++·Celeb-DF에서 떨어진다. 병합 모델은 FF++를 지키며 세 곳 모두 오른다.</sub></p>

| 함께 본 지표 | 결과 | 출처 |
|---|---|---|
| 오탐률 5%에서의 탐지율(seed 3개) | Celeb-DF 24.1→33.8%, FaceShifter 18.6→28.3%, DFD 19.2→34.3%, FF++ 77.0→78.0% | `exp/reports/qa_followup.md` |
| 의심 위치의 위조 경계 적중률 | 병합 모델 35.1~35.3%. 무작위로 찍으면 18.3%라 약 1.9배이고, 병합 전 모델(35.6%)과 같은 수준 | `exp/reports/t5_final.md`, `qa_followup.md` |
| 다른 방법과 비교 | 두 모델 출력 결합(비용 2배)과 같거나 낫고, 두 데이터를 섞은 학습보다 FaceShifter +8.6, 증류보다 FaceShifter +2.4·DFD +1.7 | `exp/reports/t5_final.md` |
| 추론 시간 | 원 모델 대비 +3.4%(배치 32), +39%(배치 1), RTX 5080 fp16 | `exp/reports/qa_followup.md` |

## 4. 실험 과정 — 어떻게 여기까지 왔나

처음 목표는 "우리가 붙인 기능이 실제로 성능을 올리는가"를 통제 실험으로 확인하는 것이었다. 결과가 기대와 달랐던 지점에서 원인을 찾아 다음 실험을 설계했다.

| 단계 | 질문 | 결과 | 기록 |
|---|---|---|---|
| S0~S7 기능 추가 실험 | 원 모델 위에 붙인 기능(분기 → heatmap·Top-3 → 패치 정규화·동적 결합 → detach 제거)이 성능을 올리나? | 기능 하나로는 원 모델을 확실히 넘지 못했다. 대신 **detach가 위치 정보와 일반화를 지키고, 동적 결합이 과적합을 막는다**는 것을 확인했다 | `exp/reports/S7_report.md` |
| S8~S10 원인 검증 | 학습 데이터를 SBI로 바꾸면? 원 모델 상단을 풀면? 다른 데이터셋에서는? | 어느 쪽도 일관되게 넘지 못했다. **효과가 데이터셋마다 반대**였다 → 하나의 데이터셋만 보는 평가는 위험하다 | `exp/reports/s8~s10_*.md` |
| TASKS4 개선 1차 | 반대로 강한 두 모델을 함께 쓰면? | 출력 결합(모델 2개)으로 DFD +4.8, FaceShifter +5.8. 다른 개선 시도는 효과가 없었다 | `exp/reports/t4_*.md` |
| **TASKS5 최종 모델** | 모델 하나로 같은 이득을 얻을 수 있나? | **학습 없는 가중치 병합**으로 해결. 대조 실험으로 이득이 "두 전문가의 지식을 합친 데서" 온다는 것을 확인 | `exp/reports/t5_final.md` |
| TASKS6 추가 탐색 | 더 올릴 수 있나?(8가지 방법) | 한 가지(Xp3 병합)가 FaceShifter +1.9를 더했지만 결과를 본 뒤 정한 규칙으로 고른 것이었고, 선택 세트 과적합도 발견했다. 미리 정한 규칙을 지키려고 최종 모델은 바꾸지 않았다 | `exp/reports/t6_final.md` |
| TASKS7 일반성 검증 | SBI라서 되는 건가? 분기는 왜 필요한가? | 다른 합성 방식(BI)이나 실제 위조(Celeb-DF) 전문가와도 병합 이득이 났다. 분기는 원 모델 상단을 SBI로 학습할 때 Celeb-DF 성능을 지켰고, 이 효과는 학습률을 낮추는 것으로 대신되지 않았다 | `exp/reports/t7_report.md` |

- 세 전문가(FF++·SBI·BI) 병합은 최종 모델보다 Celeb-DF +2.52, FaceShifter +1.74 높았다(seed 5개). 다만 미리 정한 선택 규칙으로는 뽑히지 않는 구성이라, 최종 모델은 바꾸지 않고 후속 과제로 남겼다.
- 처음부터 흐름을 따라가려면 [`exp/PROJECT_FLOW/00_프로젝트_흐름_안내.md`](exp/PROJECT_FLOW/00_프로젝트_흐름_안내.md)를 읽는다. 단계별 모델 구조 그림과 읽는 순서가 있다.

## 5. 평가에서 찾아 고친 함정

결과를 믿을 수 있게 하려고 평가 규칙부터 다시 세웠다(`exp/PROTOCOL.md`).

1. **데이터 누수**: 1학기 학습/검증 분할에서 공식 test 140영상 중 115개가 학습 쪽에 들어 있었다. 2학기에는 공식 분할만 쓰고, DFD는 배우 기준으로 나눴다.
2. **저자 평가 코드의 라벨 귀속 버그**: 그대로 쓰면 영상 AUC가 95.11, 고치면 95.22다. 논문 보고값 96.58은 공개 가중치로 재현되지 않아, 비교 기준을 우리가 직접 잰 원 모델 값으로 정했다.
3. **정확도 착시**: 테스트에서 고른 기준값의 정확도(91.3%)가 오탐률 27.1%를 가렸다(진짜:가짜 1:4 불균형). 그래서 AUC와 함께 기준값 0.5 정확도, 균형 정확도, 오탐률·미탐률을 보고했다.
4. **선택과 보고의 분리**: 모델·체크포인트·병합 비율·기준값은 모두 선택 세트로만 골랐다. 차이는 영상 단위 짝 bootstrap 신뢰구간으로 판정하고, 여러 비교는 Holm으로 보정했다.

## 6. 앱

<p align="center"><img src="docs/diagrams/5_connection.png" width="360" alt="앱과 서버 연결 구조: 휴대폰 Expo 앱 → API → FastAPI 서버 → 분석 파이프라인 → 모델"></p>

- **분석 방식**: 사진 한 장, 카메라 촬영, 여러 장 한 번에, 영상(장면별 판정 그래프), 링크(인스타그램·기사 이미지 주소)
- **판정 근거**: 의심 부위 히트맵, 근거 태그(턱선·경계 등), 원본·히트맵 비교 슬라이더
- **출처 검사**: C2PA 서명과 EXIF·XMP 메타데이터로 AI 생성 표시를 읽는다(OpenAI·Google·Adobe 등)
- **공유**: 결과 카드를 이미지로 저장·공유
- 서버는 요청을 받으면 작업 번호를 바로 돌려주고, GPU 작업은 스레드 하나에서 차례로 처리한다. 앱은 2초마다 결과를 조회한다.
- 구조도: `docs/diagrams/`(모델, 사진·영상·링크 처리, 앱 화면 흐름, 요청 순서, 히트맵 생성). `.mmd`(Mermaid) 원본이 함께 있다.

## 7. 기술 스택

| 영역 | 사용 |
|---|---|
| 모델·실험 | Python 3.11, PyTorch 2.12(CUDA, AMP), Hugging Face transformers(CLIP ViT-L/14-336), torchvision(EfficientNet-B4, DenseNet121), dlib·OpenCV(얼굴 정렬), h5py, NumPy, scikit-learn, matplotlib |
| 통계 | 영상 단위 짝 bootstrap 95% 신뢰구간, Holm 보정, seed 5개 재현 |
| 서버 | FastAPI, uvicorn, 비동기 작업 큐(스레드), C2PA·EXIF 파싱 |
| 앱 | Expo SDK 54, React Native 0.81, TypeScript, Expo Router, react-native-view-shot |
| 기타 | Playwright(시연 영상 자동 녹화), Mermaid(구조도) |
| 환경 | Windows 11, RTX 5080 16GB |

## 8. 저장소 구조

```
├ README.md
├ docs/
│  ├ 데이터셋.md              필요한 데이터셋, 받는 곳, 놓을 위치, 캐시 만들기
│  ├ 가중치와_재현.md          가중치 구성, 만드는 방법, 불러오는 법
│  ├ figures/                README 그림
│  └ diagrams/               앱·서버·모델 구조도(Mermaid 원본 + png·svg)
├ code/                      국소 분기 모델(improved_model.py 등)과 앱 서버(server.py, server_features.py)
├ app/                       Expo 앱 소스. 변경 기록 CHANGES_*.md
├ exp/                       2학기 통제 비교 실험
│  ├ GUIDE.md                실험 전체 파일 지도
│  ├ HANDOFF.md, PROTOCOL.md 설계와 규칙(설정 P0~P4, 학습·평가 규칙)
│  ├ PROGRESS.md             결정 기록(설계를 바꾼 이유)과 날짜별 실행 기록
│  ├ TASKS4~7.md             개선·탐색·일반성 실험의 계획과 기록
│  ├ PROJECT_FLOW/           처음 읽는 사람을 위한 흐름 문서와 단계별 구조 그림
│  ├ code/                   캐시 → SBI 사전학습 → 전문가 학습 → 병합 → 평가 파이프라인
│  ├ reports/                결과 보고서·표·그림·json
│  ├ runs/                   학습 실행 124개의 설정·학습 곡선·지표
│  ├ registry.csv            학습 실행 1회 1줄(설정, seed, 지표, 시간, 코드 해시)
│  ├ cache/                  분할 인덱스, 모든 모델의 영상 점수(scorebank*.npz), 마스크 정렬 결과
│  ├ app_final/              최종 모델로 앱 서버 띄우기, 시연 영상 녹화 스크립트
│  ├ queues/                 학습 대기열
│  └ ref/                    원 모델 평가 결과, 운영점·추론 시간 분석 스크립트
└ third_party/M2F2_Det_patch/ 원 모델 코드에 한 로컬 수정(패치)과 저자 라이선스
```

## 9. 실행

코드는 저장소를 `C:\m2f2`에 두고 실행한 그대로다. 다른 위치라면 아래 경로를 고친다.
- 학습·병합·평가(`exp/code/`): `exp/code/common.py` 15~19행 한 곳
- 서버: `code/config.py` 9~10행, `exp/app_final/serve_final.py` 25~27행
- 분석 스크립트(`exp/ref/`)와 시연 녹화 스크립트(`exp/app_final/`)는 파일 위쪽에 같은 경로가 있다

**준비** — 자세한 내용은 [`docs/가중치와_재현.md`](docs/가중치와_재현.md)
1. 원 모델 코드: `git clone https://github.com/CHELSEA234/M2F2_Det.git M2F2_Det` 후 `third_party/M2F2_Det_patch/`의 패치를 적용한다.
2. 저자 가중치 2개를 `weights/`에 받는다.
3. 이 저장소 Releases의 `deepsight_experts_ckpt.zip`을 저장소 루트에 푼다(전문가 체크포인트, `exp/runs/` 경로 그대로).

**앱 + 최종 모델 서버** (데이터셋 없이 가능)
```bash
# 1) 서버 — 두 전문가를 병합해 앱 모델에 옮기고, 실험 모델과 출력이 같은지 확인한 뒤 띄운다
cd exp/app_final
python serve_final.py --host 127.0.0.1 --port 8000

# 2) 앱
cd app
npm install
cp .env.example .env      # 서버 주소. 휴대폰에서 쓰려면 ngrok 등으로 공개한 주소를 적는다
npx expo start            # w = 웹, 또는 Expo Go(SDK 54)
```
- `serve_final.py`는 시작할 때 `demo/1_한장분석/`, `demo/4_여러장분석/`의 얼굴 사진(jpg)으로 출력 일치를 확인한다. 데이터셋 약관 때문에 시연 이미지는 넣지 않았으니, 직접 준비한 테스트 이미지를 넣는다.
- `code/server.py`를 단독으로 실행하면 1학기 가중치를 찾는다. 이 가중치는 데이터 누수 문제로 폐기해 공개하지 않았다. 서버는 `serve_final.py`로 띄운다.

**최종 모델 파일만 불러오기**: Releases의 `deepsight_final_seed1.pt`(72.6MB, 앱에 쓴 seed 1) → [`docs/가중치와_재현.md`](docs/가중치와_재현.md) §4

**실험 재현**: [`docs/데이터셋.md`](docs/데이터셋.md)(데이터·캐시) → [`docs/가중치와_재현.md`](docs/가중치와_재현.md) §3(사전학습·전문가 학습·병합) → 평가 `exp/code/t5_merge.py full`, `s10_bootstrap.py`, `t5_loc.py`.
분석만 다시 보려면 데이터 없이 `exp/cache/scorebank*.npz`(모든 모델의 영상 점수)와 `exp/reports/`로 충분하다.

## 10. 한계

- **기준값 0.5의 정확도**: 병합 모델은 확률이 진짜 쪽으로 기울어 오탐은 줄고 미탐이 는다. 그래서 가짜가 80~85%인 FF++ test·DFD-test에서는 기준값 0.5의 정확도가 내려간다. 선택 세트로 고른 기준값을 쓰면 Celeb-DF 정확도가 오르고, 균형 정확도는 Celeb-DF·DFD에서 오른다(`exp/reports/t5_final.md` §3).
- **향상 폭**: Celeb-DF의 향상이 가장 작고 seed에 따른 변동이 가장 크다(seed별 77.3~79.9).
- **새로운 점의 범위**: 가중치 병합 기법(model soup, WiSE-FT, task arithmetic) 자체는 기존 연구다. 이 프로젝트의 기여는 서로 보완하는 학습 데이터 전문가를 찾아 병합하고, 그 효과와 원인을 통제 실험으로 보인 것이다.
- **열화에 약함**: SNS 업로드를 흉내 낸 축소·재압축(0.5배 + H.264 crf 28)에서는 모든 모델의 AUC가 크게 떨어지고, 최종 모델의 향상은 DFD(+5.38)에서만 남았다(Celeb-DF +0.29, FaceShifter +1.04로 불분명). 열화 증강 학습 등이 다음 과제다(`exp/reports/qa_followup.md` ⑫).
- 평가는 연구용 데이터셋(압축 영상에서 자른 얼굴)으로 했다. 최신 생성 방식(확산 모델 등) 데이터셋은 평가하지 않았다.

## 11. 출처와 라이선스

- **원 모델**: M2F2-Det — Guo et al., *Rethinking Vision-Language Model in Face Forensics: Multi-Modal Interpretable Forged Face Detector*, CVPR 2025. 코드 [CHELSEA234/M2F2_Det](https://github.com/CHELSEA234/M2F2_Det)(MIT). 로컬 수정과 라이선스는 `third_party/M2F2_Det_patch/`에 있다.
- **SBI**: Shiohara & Yamasaki, *Detecting Deepfakes with Self-Blended Images*, CVPR 2022 — 공식 구현의 변환을 참고해 NumPy·OpenCV로 새로 작성했다(`exp/code/sbi.py`).
- **데이터셋**: FaceForensics++ (Rössler et al., ICCV 2019), DeepFakeDetection·FaceShifter(FaceForensics++ 배포), Celeb-DF v2 (Li et al., CVPR 2020).
  모두 비상업 연구용이고 재배포가 금지되어 있어 **데이터와 얼굴 이미지는 이 저장소에 넣지 않았다**. 각 기관에 신청해 받는다([`docs/데이터셋.md`](docs/데이터셋.md)).
- **앱 예시 사진**: 앱 업로드 화면의 얼굴 사진 4장(`app/assets/images/good1·good2·bad1·bad2.png`)은 AI로 생성한 이미지다. 실제 인물 사진이 아니다.
- 이 저장소의 가중치는 위 데이터로 학습했으므로 같은 조건(비상업 연구용)으로만 쓴다.
