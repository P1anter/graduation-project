# M2F2-Det 로컬 수정

원 모델 코드는 저자 저장소 [CHELSEA234/M2F2_Det](https://github.com/CHELSEA234/M2F2_Det)(MIT, 같은 폴더의 `LICENSE`)를 쓴다.
이 환경(Windows, PyTorch 2.12, transformers 5.9)에서 돌리려고 세 파일을 고쳤고, 그 차이를 `local_changes.patch`로 남겼다.

| 파일 | 바꾼 것 |
|---|---|
| `sequence/models/M2F2_Det/models/model.py` | flash_attn의 `MHA` → PyTorch `nn.MultiheadAttention`(bfloat16 강제 변환 제거) |
| `sequence/models/M2F2_Det/models/text_encoder.py` | transformers 구·신 버전 호환(`text_model` 유무), 쓰지 않는 import 제거 |
| `sequence/models/M2F2_Det/models/vision_encoder.py` | transformers 구·신 버전 호환(`vision_model` 유무), 패치 임베딩 Conv2d를 unfold + 행렬곱으로 대체(당시 RTX 50 계열 sm_120에서 해당 연산 미지원) |

적용(저장소 루트에서):
```bash
git clone https://github.com/CHELSEA234/M2F2_Det.git M2F2_Det
cd M2F2_Det
git checkout $(cat ../third_party/M2F2_Det_patch/BASE_COMMIT.txt)
git apply ../third_party/M2F2_Det_patch/local_changes.patch
```
