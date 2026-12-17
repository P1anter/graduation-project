"""시연 영상 40초 이내판: rec/raw.mp4에서 필요한 구간만 잘라(이동·대기 구간은 빨리 감기) 이어 붙이고 자막을 넣는다.
빼는 장면: 진짜 사진 한 장(여러 장 결과에서 진짜 사진 2장이 REAL로 함께 나옴), 마지막 홈 복귀.
빨리 감은 구간(1.5배 이상)에는 휴대폰 화면 위에 '▶▶ n배속'을 표시한다(분석 대기 시간이 실제보다 짧아 보이지 않게)."""
import json
import os
import shutil
import subprocess

import imageio_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
REC = os.path.join(HERE, 'rec')
OUT = r'C:\m2f2\ppt\와그닥_시연영상_DeepSight앱_40초.mp4'
FF = imageio_ffmpeg.get_ffmpeg_exe()

R = {e['key']: e['t'] for e in json.load(open(os.path.join(REC, 'timeline.json'), encoding='utf-8'))}  # raw.mp4 시각

# (원본 시작, 원본 끝, 배속, 기능 번호, 큰 자막, 작은 자막)
SEG = [
    (R['home'], R['home'] + 1.6, 1.0, 0, 'DeepSight 앱 시연', '최종 모델 · 사진 · 여러 장 · 영상 · 링크'),
    (R['single_fake'], R['single_fake_result'], 2.5, 1, '딥페이크 사진 분석', '사진을 고르고 AI 분석 시작'),
    # 결과 화면 + 히트맵 슬라이더 끌기(원본 23.3~28.6초)
    (R['single_fake_result'], R['heatmap'] + 3.8, 1.0, 2, '딥페이크 사진 → FAKE 97.3%', '히트맵: 빨강일수록 AI가 강하게 의심한 영역'),
    # 아래로 내려 FAKE 결과와 판정 근거 태그가 함께 보이는 구간(원본 28.6~32.4초, 화면으로 확인)
    (R['heatmap'] + 3.8, R['heatmap'] + 7.6, 1.0, 2, '판정 근거 태그', '턱·얼굴 아래 경계 등 의심 부위와 분석별 점수'),
    (R['batch'], R['batch_result'], 3.0, 3, '여러 장 한 번에 분석', '진짜 2장 · 딥페이크 2장 · AI 생성 1장'),
    (R['batch_result'], R['batch_result'] + 5.4, 1.0, 3, '의심 3장 · 정상 2장', '진짜 사진은 REAL · AI 생성 이미지는 C2PA로 확인'),
    (R['video'], R['video_result'], 2.5, 4, '영상 분석', '16개 장면을 뽑아 장면마다 판정'),
    (R['video_result'], R['video_result'] + 8.8, 1.3, 4, '딥페이크 영상 → FAKE 71.5%', '16개 장면 중 14개 FAKE · 의심 장면에 히트맵'),
    (R['link'], R['link_result'], 2.5, 5, '링크로 바로 분석', '이미지 주소를 넣으면 서버가 받아 분석'),
    (R['link_result'], R['link_result'] + 5.4, 1.0, 5, '링크 속 얼굴 → FAKE 85.5%', '공개 데이터셋 이미지(빨간 테두리 = 합성 얼굴)'),
]
FEATURES = ['① 사진 한 장 분석', '② 히트맵 · 판정 근거', '③ 여러 장 한 번에 분석', '④ 영상 분석', '⑤ 링크로 바로 분석']
FOOT = '※ 앱 웹 버전 화면 녹화 · 이동·대기 구간 빨리 감기 · 시연 데이터: Celeb-DF 연구용, ChatGPT 생성 이미지'
BG, BORDER = '0x0B1020', '0x2A3550'
PH_X, PH_Y, PH_H = 200, 40, 1000
RX = 800


def main():
    for f in ('malgun.ttf', 'malgunbd.ttf'):
        shutil.copy(os.path.join(r'C:\Windows\Fonts', f), os.path.join(REC, f))
    n = [0]

    def txt(s):
        n[0] += 1
        name = f'scap_{n[0]:02d}.txt'
        with open(os.path.join(REC, name), 'w', encoding='utf-8') as fh:
            fh.write(s)
        return name

    def dt(text, x, y, size, color, bold=False, enable=None):
        font = 'malgunbd.ttf' if bold else 'malgun.ttf'
        e = f":enable='gte(t,{enable[0]:.2f})*lt(t,{enable[1]:.2f})'" if enable else ''
        return (f"drawtext=fontfile={font}:textfile={txt(text)}:x={x}:y={y}:fontsize={size}:fontcolor={color}"
                f":expansion=none{e}")

    # 새 영상에서 각 구간의 시작·끝
    spans, t = [], 0.0
    for a, b, sp, *_ in SEG:
        d = (b - a) / sp
        spans.append((t, t + d))
        t += d
    total = t
    f = []
    for i, (a, b, sp, *_) in enumerate(SEG):
        f.append(f"[0:v]trim=start={a:.3f}:end={b:.3f},setpts=(PTS-STARTPTS)/{sp}[s{i}]")
    f.append(''.join(f'[s{i}]' for i in range(len(SEG))) + f'concat=n={len(SEG)}:v=1:a=0,fps=25[cat]')
    ph_w = round(824 * PH_H / 1784 / 2) * 2
    f.append(f"[cat]scale={ph_w}:{PH_H}:flags=lanczos,setsar=1[ph]")
    f.append(f"color=c={BG}:s=1920x1080:r=25:d={total:.2f}[bg]")
    f.append(f"[bg]drawbox=x={PH_X - 4}:y={PH_Y - 4}:w={ph_w + 8}:h={PH_H + 8}:color={BORDER}:t=fill[bg2]")
    f.append(f"[bg2][ph]overlay=x={PH_X}:y={PH_Y}:shortest=1[v0]")
    chain = [dt('DeepSight 앱 시연', RX, 92, 30, '0x8FA3C8', bold=True)]
    y0, dy = 170, 76
    for k, label in enumerate(FEATURES, 1):
        y = y0 + (k - 1) * dy
        chain.append(dt(label, RX, y, 38, '0x4A5878', bold=True))
        on = [spans[i] for i, s in enumerate(SEG) if s[3] == k]
        if on:
            a, b = on[0][0], on[-1][1]
            chain.append(f"drawbox=x={RX - 26}:y={y + 4}:w=8:h=44:color=0x7C5CFF:t=fill:enable='gte(t,{a:.2f})*lt(t,{b:.2f})'")
            chain.append(dt(label, RX, y, 38, 'white', bold=True, enable=(a, b)))
    chain.append(f"drawbox=x={RX - 26}:y=600:w=1080:h=2:color={BORDER}:t=fill")
    for (a, b), s in zip(spans, SEG):
        chain.append(dt(s[4], RX, 650, 48, 'white', bold=True, enable=(a, b)))
        chain.append(dt(s[5], RX, 730, 32, '0xC7D2E8', enable=(a, b)))
        if s[2] >= 1.5:   # 빨리 감기 표시
            chain.append(f"drawbox=x={PH_X + ph_w - 196}:y={PH_Y + 14}:w=180:h=48:color=0x000000@0.6:t=fill"
                         f":enable='gte(t,{a:.2f})*lt(t,{b:.2f})'")
            chain.append(dt(f'▶▶ {s[2]:g}배속', PH_X + ph_w - 182, PH_Y + 22, 28, 'white', bold=True, enable=(a, b)))
    chain.append(dt(FOOT, RX - 26, 1022, 21, '0x6B7A99'))
    f.append('[v0]' + ','.join(chain) + '[out]')
    with open(os.path.join(REC, 'filter_short.txt'), 'w', encoding='utf-8') as fh:
        fh.write(';\n'.join(f))
    subprocess.run([FF, '-hide_banner', '-loglevel', 'error', '-y', '-i', 'raw.mp4', '-filter_complex_script', 'filter_short.txt',
                    '-map', '[out]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
                    '-movflags', '+faststart', '-an', 'demo_short.mp4'], cwd=REC, check=True)
    shutil.copy(os.path.join(REC, 'demo_short.mp4'), OUT)
    with open(os.path.join(REC, 'timeline_short.json'), 'w', encoding='utf-8') as fh:
        json.dump([{'start': round(a, 2), 'end': round(b, 2), 'speed': s[2], 'title': s[4]} for (a, b), s in zip(spans, SEG)],
                  fh, ensure_ascii=False, indent=1)
    for fn in ('malgun.ttf', 'malgunbd.ttf'):
        os.remove(os.path.join(REC, fn))
    print('saved', OUT, f'{os.path.getsize(OUT) / 1e6:.1f} MB, {total:.1f}s')
    for (a, b), s in zip(spans, SEG):
        print(f'  {a:5.1f}~{b:5.1f}s  x{s[2]:<4g} {s[4]}')


if __name__ == '__main__':
    main()
