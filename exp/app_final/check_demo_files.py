"""최종 모델 서버(serve_final.py)에 시연 파일을 실제 API로 보내 판정을 확인한다(앱과 같은 경로: 얼굴 crop·TTA·C2PA 포함)."""
import glob
import json
import os
import sys
import time

import requests

API = 'http://127.0.0.1:8000'
DEMO = r'C:\m2f2\demo'


def wait(url, key='status', done=('done', 'failed'), timeout=300):
    t0 = time.time()
    while time.time() - t0 < timeout:
        r = requests.get(url, timeout=30).json()
        if r.get(key) in done:
            return r
        time.sleep(1)
    raise TimeoutError(url)


def brief(r):
    keep = ('label', 'fake_probability', 'model_label', 'model_probability', 'verdict_basis', 'result_title')
    out = {k: r.get(k) for k in keep if k in r}
    if r.get('evidence'):
        out['evidence'] = [e.get('label', e) if isinstance(e, dict) else e for e in r['evidence']][:4]
    md = r.get('metadata') or {}
    if md:
        out['metadata'] = {k: md.get(k) for k in ('c2pa', 'ai_tool', 'exif_device', 'camera', 'software') if md.get(k)}
    return out


def single(path):
    with open(path, 'rb') as f:
        r = requests.post(f'{API}/predict', files={'file': (os.path.basename(path), f)}, timeout=60).json()
    return wait(f"{API}/result/{r['job_id']}")


def main():
    t0 = time.time()
    res = {}
    for p in sorted(glob.glob(os.path.join(DEMO, '1_한장분석', '*'))) + sorted(glob.glob(os.path.join(DEMO, '2_출처검사_C2PA', '*'))):
        res[os.path.basename(p)] = brief(single(p))
        print(os.path.basename(p), json.dumps(res[os.path.basename(p)], ensure_ascii=False), flush=True)
    files = sorted(glob.glob(os.path.join(DEMO, '4_여러장분석', '*')))
    fs = [('files', (os.path.basename(p), open(p, 'rb'))) for p in files]
    r = requests.post(f'{API}/predict_batch', files=fs, timeout=120).json()
    b = wait(f"{API}/batch/{r['batch_id']}")
    print('[여러 장]', [(it.get('filename'), it.get('label'), round(it.get('fake_probability') or -1, 1), it.get('verdict_basis'))
                        for it in b['items']], flush=True)
    for p in sorted(glob.glob(os.path.join(DEMO, '5_영상분석', '*.mp4'))):
        with open(p, 'rb') as f:
            r = requests.post(f'{API}/predict_video', files={'file': (os.path.basename(p), f, 'video/mp4')}, timeout=120).json()
        v = wait(f"{API}/video/{r['video_id']}")
        fr = v.get('frames') or []
        nfake = sum(1 for x in fr if x.get('label') == 'FAKE')
        print('[영상]', os.path.basename(p), v.get('label'), v.get('fake_probability'), f'FAKE 장면 {nfake}/{len(fr)}', flush=True)
    for url in sys.argv[1:]:
        r = requests.post(f'{API}/predict_url', json={'url': url, 'single': True}, timeout=120).json()
        if r.get('kind') == 'image':
            print('[링크]', url, json.dumps(brief(wait(f"{API}/result/{r['job_id']}")), ensure_ascii=False))
        else:
            print('[링크]', url, json.dumps(r, ensure_ascii=False)[:300])
    print(f'소요 {time.time() - t0:.0f}초')


if __name__ == '__main__':
    main()
