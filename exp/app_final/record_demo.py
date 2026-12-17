"""DeepSight 앱 시연 녹화(최종 모델 서버 + 앱 웹 버전, 휴대폰 화면 크기). 2026-11-03
사전 조건: serve_final.py(최종 모델, :8000)와 `npx expo start --port 8081`(EXPO_PUBLIC_API_URL=http://127.0.0.1:8000)이 떠 있어야 함.
결과: rec/raw.mp4(화면 녹화, 2배 해상도)와 rec/timeline.json(장면별 시작 시각, 초) → compose_demo.py가 자막을 넣어 mp4로 만든다.
시연 파일은 C:\\m2f2\\demo(Celeb-DF 연구용 프레임·ChatGPT C2PA 이미지)만 쓴다. 개인 사진은 쓰지 않는다."""
import json
import os
import shutil
import time

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
REC = os.path.join(HERE, 'rec')
APP = 'http://localhost:8081'
DEMO = r'C:\m2f2\demo'
REAL = os.path.join(DEMO, '1_한장분석', '진짜_REAL_1.jpg')
FAKE = os.path.join(DEMO, '1_한장분석', '딥페이크_FAKE_1.jpg')
BATCH = [os.path.join(DEMO, '4_여러장분석', f) for f in ('여러장_1_진짜.jpg', '여러장_2_진짜.jpg', '여러장_3_딥페이크.jpg',
                                                    '여러장_4_딥페이크.jpg', '여러장_5_AI생성_ChatGPT.png')]
VIDEO = os.path.join(DEMO, '5_영상분석', '딥페이크_영상.mp4')
LINK = 'https://github.com/yuezunli/celeb-deepfakeforensics/raw/master/Celeb-DF-v2/demo.png'
W, H = 412, 892

# 누른 위치를 보여 주는 원(자동 조작이라 손가락이 보이지 않으므로)
TAP_JS = """
document.addEventListener('pointerdown', e => {
  const d = document.createElement('div');
  Object.assign(d.style, {position:'fixed', left:(e.clientX-22)+'px', top:(e.clientY-22)+'px', width:'44px', height:'44px',
    borderRadius:'50%', background:'rgba(255,255,255,0.35)', border:'2px solid rgba(255,255,255,0.9)', zIndex:2147483647,
    pointerEvents:'none', transition:'transform .45s ease-out, opacity .45s ease-out'});
  document.documentElement.appendChild(d);
  requestAnimationFrame(() => { d.style.transform = 'scale(1.6)'; d.style.opacity = '0'; });
  setTimeout(() => d.remove(), 600);
}, true);
"""

timeline = []
T0 = [0.0]


def mark(key):
    t = round(time.time() - T0[0], 2)
    timeline.append({'key': key, 't': t})
    print(f'{t:7.2f}s  {key}', flush=True)


def vis(pg, text):
    """화면에 보이는 것만(앱이 이전 화면을 숨긴 채 남겨 두므로)"""
    return pg.get_by_text(text, exact=True).filter(visible=True)


def tap(pg, text, pause=700):
    loc = vis(pg, text).first
    loc.wait_for(timeout=30000)
    box = loc.bounding_box()
    pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    pg.wait_for_timeout(250)
    loc.click()
    pg.wait_for_timeout(pause)


def pick(pg, button_text, files, pause=1400):
    with pg.expect_file_chooser() as fc:
        tap(pg, button_text, pause=0)
    fc.value.set_files(files)
    pg.wait_for_timeout(pause)


def scroll(pg, total, steps=None, x=W / 2, y=H * 0.6, step_ms=28):
    steps = steps or max(8, int(abs(total) / 18))
    pg.mouse.move(x, y)
    for _ in range(steps):
        pg.mouse.wheel(0, total / steps)
        pg.wait_for_timeout(step_ms)


def drag_slider(pg):
    """히트맵 비교 슬라이더를 왼쪽 → 오른쪽 → 가운데로 끌어 원본과 의심 영역을 보여 준다"""
    handle = vis(pg, '‹ ›').first
    if not handle.count():
        return
    b = handle.bounding_box()
    cx, cy = b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
    pg.mouse.move(cx, cy)
    pg.mouse.down()
    for x in [cx - i * 9 for i in range(1, 17)] + [cx - 144 + i * 12 for i in range(1, 25)] + [cx + 144 - i * 9 for i in range(1, 17)]:
        pg.mouse.move(x, cy)
        pg.wait_for_timeout(30)
    pg.mouse.up()
    pg.wait_for_timeout(600)


def go_home(pg):
    """앱 안에서 처음 화면으로 돌아감(브라우저 뒤로 가기 = 앱의 뒤로 가기와 같음)"""
    for _ in range(4):
        if vis(pg, '처음으로').count():
            tap(pg, '처음으로', pause=900)
        if vis(pg, '분석 시작하기').count() and vis(pg, '여러 장 분석').count():
            return
        pg.go_back()
        pg.wait_for_timeout(900)
    pg.goto(APP)
    vis(pg, '분석 시작하기').first.wait_for(timeout=15000)


def write_video(frames, end_t):
    """받은 프레임(바뀔 때만 옴)을 받은 시각대로 이어 붙여 고정 25fps mp4로 만든다(앞부분은 첫 프레임으로 채움)"""
    import base64
    import subprocess
    import imageio_ffmpeg
    fdir = os.path.join(REC, 'frames')
    if os.path.exists(fdir):
        shutil.rmtree(fdir)
    os.makedirs(fdir)
    lines = []
    ts = [max(0.0, t - T0[0]) for t, _ in frames]
    ts[0] = 0.0
    for i, (t, data) in enumerate(frames):
        name = f'{i:05d}.jpg'
        with open(os.path.join(fdir, name), 'wb') as f:
            f.write(base64.b64decode(data))
        nxt = ts[i + 1] if i + 1 < len(frames) else end_t + 0.5
        lines.append(f"file 'frames/{name}'")
        lines.append(f"duration {max(0.001, nxt - ts[i]):.4f}")
    lines.append(f"file 'frames/{len(frames) - 1:05d}.jpg'")
    with open(os.path.join(REC, 'frames.txt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0',
                    '-i', 'frames.txt', '-vf', 'fps=25,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'medium',
                    'raw.mp4'], cwd=REC, check=True)


def main():
    os.makedirs(REC, exist_ok=True)
    for f in os.listdir(REC):                     # 이전 녹화 파일만 지움(폴더는 둠)
        fp = os.path.join(REC, f)
        if os.path.isfile(fp):
            os.remove(fp)
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=2, is_mobile=True, has_touch=False,
                            locale='ko-KR')
        ctx.add_init_script(TAP_JS)
        pg = ctx.new_page()
        # Playwright 기본 녹화는 화면을 뷰포트 크기로 줄여 담으므로, 브라우저 화면 전송(CDP screencast)으로 2배 해상도 프레임을 직접 받는다
        frames = []
        cdp = ctx.new_cdp_session(pg)

        def on_frame(params):
            frames.append((params['metadata']['timestamp'], params['data']))
            cdp.send('Page.screencastFrameAck', {'sessionId': params['sessionId']})
        cdp.on('Page.screencastFrame', on_frame)
        cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 92, 'maxWidth': W * 2, 'maxHeight': H * 2,
                                          'everyNthFrame': 1})
        T0[0] = time.time()
        pg.goto(APP, wait_until='networkidle')
        pg.get_by_text('서버 연결됨', exact=True).wait_for(timeout=30000)
        mark('home')
        pg.wait_for_timeout(3500)

        # ① 사진 한 장 — 진짜 사진
        mark('single_real')
        tap(pg, '분석 시작하기')
        pick(pg, '갤러리에서 선택', REAL)
        tap(pg, 'AI 분석 시작', pause=300)
        mark('single_real_loading')
        vis(pg, 'AI 리포트 보기').first.wait_for(timeout=120000)
        mark('single_real_result')
        pg.wait_for_timeout(2800)
        scroll(pg, 520)
        pg.wait_for_timeout(3000)
        go_home(pg)

        # ② 사진 한 장 — 딥페이크 + 히트맵 + 판정 근거
        mark('single_fake')
        tap(pg, '분석 시작하기')
        pick(pg, '갤러리에서 선택', FAKE)
        tap(pg, 'AI 분석 시작', pause=300)
        mark('single_fake_loading')
        vis(pg, 'AI 리포트 보기').first.wait_for(timeout=120000)
        mark('single_fake_result')
        pg.wait_for_timeout(1500)
        mark('heatmap')
        drag_slider(pg)
        scroll(pg, 520)
        pg.wait_for_timeout(3000)
        mark('evidence')
        scroll(pg, 520)
        pg.wait_for_timeout(3200)
        go_home(pg)

        # ③ 여러 장 한 번에
        mark('batch')
        tap(pg, '여러 장 분석')
        pick(pg, '갤러리에서 추가', BATCH, pause=1800)
        tap(pg, 'AI 분석 시작 (5장)', pause=300)
        mark('batch_loading')
        vis(pg, '다른 사진 분석하기').first.wait_for(timeout=180000)
        mark('batch_result')
        pg.wait_for_timeout(3500)
        scroll(pg, 560)
        pg.wait_for_timeout(4000)
        go_home(pg)

        # ④ 영상
        mark('video')
        tap(pg, '영상 분석')
        pick(pg, '갤러리에서 선택', VIDEO, pause=1800)
        tap(pg, 'AI 영상 분석 시작', pause=300)
        mark('video_loading')
        vis(pg, '가장 의심되는 장면의 의심 영역').first.wait_for(timeout=240000)
        mark('video_result')
        pg.wait_for_timeout(3000)
        scroll(pg, 520)
        pg.wait_for_timeout(3200)
        scroll(pg, 600)
        pg.wait_for_timeout(3600)
        go_home(pg)

        # ⑤ 링크
        mark('link')
        tap(pg, '분석 시작하기')
        box = pg.get_by_placeholder('https://...').filter(visible=True).first
        box.click()
        pg.wait_for_timeout(300)
        box.type(LINK, delay=18)
        pg.wait_for_timeout(700)
        tap(pg, '분석', pause=300)
        mark('link_loading')
        vis(pg, 'AI 리포트 보기').first.wait_for(timeout=180000)
        mark('link_result')
        pg.wait_for_timeout(1800)
        drag_slider(pg)
        scroll(pg, 520)
        pg.wait_for_timeout(3500)
        go_home(pg)
        pg.wait_for_timeout(2500)
        mark('end')
        cdp.send('Page.stopScreencast')
        ctx.close()
        b.close()
    write_video(frames, timeline[-1]['t'])
    with open(os.path.join(REC, 'timeline.json'), 'w', encoding='utf-8') as f:
        json.dump(timeline, f, ensure_ascii=False, indent=1)
    print('saved', os.path.join(REC, 'raw.mp4'), f'frames {len(frames)}')


if __name__ == '__main__':
    main()
