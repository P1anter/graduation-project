"""최종 모델 가중치를 파일 하나로 내보낸다 (2026-12-15 추가).

최종 모델 = TASKS5 task vector 병합 (t5_merge.combine, 학습 없음)
    θ = θ0 + 0.5·(θ_FF++ − θ0) + 0.75·(θ_SBI − θ0)
    θ0     = UModel('U3', seed) 초기 상태 (저자 상단 + SBI 사전학습 분기 + seed 규칙 gating 초기화)
    θ_FF++ = runs/P3_d100_s{seed}/ckpt_best.pt (FF++ 전문가, 분기만 학습)
    θ_SBI  = runs/U3s_s{seed}/ckpt_best.pt     (SBI 전문가, 분기 + 저자 상단 학습)
    BN running 통계는 두 전문가 값의 볼록 결합 (0.5·A + 0.75·B)/1.25
seed 1 = 앱·시연 영상에 쓴 모델 (선택 세트 평균 AUC 최고, reports/t5_merge_sel.json, 테스트 세트는 보지 않음).

출력: exp/final_model/deepsight_final_seed{seed}.pt
    {'model': UModel('U3') state_dict (병합 결과), 'meta': {...}}
불러오기 (UModel을 만들 때 weights/current_model_180.pth, cache/base/adapter_const.npy,
          runs/sbi_pretrain/sbi_best.pt가 필요하다):
    import run_train_unfreeze as U, torch
    m = U.UModel('U3', 1)
    m.load_state_dict(torch.load(path, map_location='cpu', weights_only=False)['model'])
앱 서버 형식(M2F2DetImproved)으로 옮기는 방법은 exp/app_final/serve_final.py의 to_app_keys·build_app_model.

  python code/export_final.py            # seed 1
  python code/export_final.py --seed 0   # 다른 seed
"""
import argparse
import hashlib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import torch  # noqa: E402
import common as C  # noqa: E402
import t5_merge as M  # noqa: E402

A, B = 0.5, 0.75
OUT_DIR = os.path.join(C.EXP, 'final_model')


def merged_state(seed):
    s0 = M.init_state(seed)
    sa = M.expert_state('P3', 'best', seed, s0)
    sb = M.expert_state('U3s', 'best', seed, s0)
    return M.combine(s0, sa, sb, A, B)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--seed', type=int, default=1)
    args = ap.parse_args()
    sd = merged_state(args.seed)
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, f'deepsight_final_seed{args.seed}.pt')
    meta = {'formula': 'theta0 + 0.5*(P3best - theta0) + 0.75*(U3s_best - theta0), BN stats convex',
            'seed': args.seed, 'a': A, 'b': B, 'model_class': "run_train_unfreeze.UModel('U3', seed)",
            'experts': [f'runs/P3_d100_s{args.seed}/ckpt_best.pt', f'runs/U3s_s{args.seed}/ckpt_best.pt'],
            'init': 'weights/current_model_180.pth + runs/sbi_pretrain/sbi_best.pt',
            'torch': torch.__version__}
    torch.save({'model': sd, 'meta': meta}, path)

    # 다시 읽어 병합 결과와 같은지, UModel에 그대로 들어가는지 확인
    back = torch.load(path, map_location='cpu', weights_only=False)['model']
    again = merged_state(args.seed)
    assert back.keys() == again.keys()
    diff = max((back[k].float() - again[k].float()).abs().max().item() for k in back if back[k].numel())
    import run_train_unfreeze as U
    m = U.UModel('U3', args.seed)
    r = m.load_state_dict(back, strict=True)
    n = sum(v.numel() for v in back.values())
    print(f'[저장] {path}')
    print(f'  텐서 {len(back)}개, 원소 {n / 1e6:.2f}M, 크기 {os.path.getsize(path) / 1e6:.1f}MB, 재병합과 최대 차이 {diff:.1e}, UModel strict 로드 {r}')
    print(f'  sha256 {sha256(path)}')


if __name__ == '__main__':
    main()
