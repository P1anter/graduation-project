"""DeepSight 앱 서버를 최종 모델로 띄운다(시연 영상용, 2026-11-03).

앱 서버 code/server.py를 그대로 모듈로 불러 쓰고, 전역 MODEL만 최종 병합 모델로 바꿔 넣는다.
원본 코드(code/, M2F2_Det/)와 weights/는 수정하지 않는다.

최종 모델 = TASKS5 task vector 병합(exp/code/t5_merge.py combine): θ0 + 0.5·(θ_FF++ − θ0) + 0.75·(θ_SBI − θ0),
BatchNorm 통계는 두 전문가 값의 볼록 결합. 앱에는 모델 하나가 필요하므로 seed는 선택 세트(FF++ val + DFD-val) 평균이
가장 높은 seed 1을 쓴다(reports/t5_merge_sel.json: seed 0 85.66, seed 1 86.01, seed 2 85.07 — 테스트 세트는 보지 않음).

구조 대응: 실험 모델 UModel('U3')의 top(저자 상단 재구성)·branch(P3 분기)를 앱 모델 M2F2DetImproved
(baseline = DataParallel(저자 M2F2Det))의 같은 모듈에 옮긴다. 옮긴 뒤 같은 입력에서 두 모델의 출력이 같은지 확인하고 띄운다.
  python serve_final.py --verify-only     # 대응 검증만
  python serve_final.py --port 8000       # 검증 후 서버 실행
"""
import argparse
import glob
import os
import sys

import cv2
import numpy as np
import torch
import torch.nn as nn

EXP_CODE = r'C:\m2f2\exp\code'
ORIG_CODE = r'C:\m2f2\code'
DEMO_DIR = r'C:\m2f2\demo'
sys.path.insert(0, EXP_CODE)
if ORIG_CODE not in sys.path:
    sys.path.append(ORIG_CODE)

import common as XC  # noqa: E402  (exp 공통: 저자 baseline 로더)
import run_train_unfreeze as U  # noqa: E402
import t5_merge as M  # noqa: E402

SEED = 1
TOP_MAP = {'top.f7.': 'baseline.module.deepfake_encoder.7.', 'top.f8.': 'baseline.module.deepfake_encoder.8.',
           'top.deepfake_proj.': 'baseline.module.deepfake_proj.', 'top.vision_proj.': 'baseline.module.vision_proj.',
           'top.output.': 'baseline.module.output.', 'top.clip_vision_alpha': 'baseline.module.clip_vision_alpha'}
BRANCH = ('heatmap_head.', 'detail_branch.', 'gating_network.')


def merged_state(seed):
    s0 = M.init_state(seed)
    sa = M.expert_state('P3', 'best', seed, s0)
    sb = M.expert_state('U3s', 'best', seed, s0)
    return M.combine(s0, sa, sb, 0.5, 0.75)


def to_app_keys(sd):
    out = {}
    for k, v in sd.items():
        if k == 'top.adapter':                    # 저자 bridge adapter의 상수 출력(원 모델이 직접 계산함)
            continue
        if k.startswith('branch.'):
            out[k[len('branch.'):]] = v
            continue
        for a, b in TOP_MAP.items():
            if k.startswith(a):
                out[b + k[len(a):]] = v
                break
        else:
            raise KeyError(k)
    return out


def build_app_model(sd, dev='cuda'):
    from improved_model import M2F2DetImproved   # 원본(읽기 전용)
    base = nn.DataParallel(XC.load_baseline(dev))
    model = M2F2DetImproved(base, k=3, crop_size=64, alpha='dynamic', aggregate_mode='weighted', min_distance=2).to(dev)
    app_sd = to_app_keys(sd)
    own = model.state_dict()
    for k, v in app_sd.items():
        assert k in own, f'앱 모델에 없는 키: {k}'
        assert own[k].shape == v.shape, (k, own[k].shape, v.shape)
    r = model.load_state_dict(app_sd, strict=False)
    assert not r.unexpected_keys, r.unexpected_keys
    branch_missing = [k for k in r.missing_keys if k.startswith(BRANCH)]
    assert not branch_missing, branch_missing                  # 분기는 전부 병합 가중치로 채워져야 함
    model.alpha = 'dynamic'
    return model.eval(), len(app_sd)


@torch.no_grad()
def verify(model, sd, dev='cuda'):
    """같은 입력에서 앱 모델(원본 이미지 → 전체 forward)과 실험 모델(UModel, 같은 b_3·CLS 입력)의 logit 비교"""
    import server as S                            # 앱 서버의 전처리(얼굴 crop → 224)를 그대로 씀
    um = U.UModel('U3', SEED)
    um.load_state_dict(sd)
    um = um.to(dev).eval()
    buf = {}
    h = model.baseline.module.vision_proj.register_forward_pre_hook(lambda m, inp: buf.__setitem__('cls', inp[0][:, 0]))
    files = sorted(glob.glob(os.path.join(DEMO_DIR, '1_한장분석', '*.jpg')) + glob.glob(os.path.join(DEMO_DIR, '4_여러장분석', '*.jpg')))
    xs = []
    for f in files:
        img = cv2.imdecode(np.fromfile(f, np.uint8), cv2.IMREAD_COLOR)
        face, _ = S.crop_face(img)
        xs.append(S.to_tensor(face))
    x = torch.cat(xs).to(dev)
    out_app = model(x, return_dict=True)
    h.remove()
    b3 = model.baseline.module.block_outputs['b_3']
    out_exp = um(x, b3, buf['cls'])
    d = (out_app['pred'].float() - out_exp['pred'].float()).abs().max().item()
    p_app = torch.softmax(out_app['pred'].float(), 1)[:, 1]
    p_exp = torch.softmax(out_exp['pred'].float(), 1)[:, 1]
    print(f'[검증] 이미지 {len(files)}장, logit 최대 차이 {d:.2e}, 가짜 확률 최대 차이 {(p_app - p_exp).abs().max().item():.2e}')
    for f, a in zip(files, p_app.tolist()):
        print(f'   {os.path.basename(f):28s} 가짜 확률(TTA 없이 1회) {a * 100:5.1f}%')
    return d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--host', default='0.0.0.0')
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--verify-only', action='store_true')
    args = ap.parse_args()
    sd = merged_state(SEED)
    model, n = build_app_model(sd)
    print(f'[최종 모델] seed {SEED} 병합 가중치 {n}개 텐서를 앱 모델에 옮김')
    d = verify(model, sd)
    assert d < 1e-3, f'앱 모델과 실험 모델의 출력이 다름: {d}'
    if args.verify_only:
        return
    os.chdir(ORIG_CODE)                           # server.py가 상대 경로를 쓰는 경우를 대비
    import server as S
    import uvicorn
    S.MODEL = model
    print(f'[서버 준비 완료] http://{args.host}:{args.port}  (최종 병합 모델 seed {SEED}, alpha=dynamic)', flush=True)
    uvicorn.run(S.app, host=args.host, port=args.port)


if __name__ == '__main__':
    main()
