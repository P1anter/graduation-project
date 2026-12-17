import { Ionicons } from '@expo/vector-icons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import theme from '../constants/theme';
import { getPhotoEditRequest } from '../services/photo-edit-store';

type Box = { x: number; y: number; w: number; h: number };
type Handle = 'move' | 'tl' | 'tr' | 'bl' | 'br';

const MIN_BOX = 48; // 자르기 영역 최소 크기 (화면 기준)
const HANDLE = 30; // 모서리 손잡이 크기
const WARNING = '#FFB547';

// 손잡이를 끈 만큼 자르기 영역을 바꾸되, 사진 밖으로 나가거나 너무 작아지지 않게 제한
const applyDrag = (start: Box, handle: Handle, dx: number, dy: number, maxW: number, maxH: number): Box => {
  if (handle === 'move') {
    return {
      ...start,
      x: Math.min(Math.max(0, start.x + dx), maxW - start.w),
      y: Math.min(Math.max(0, start.y + dy), maxH - start.h),
    };
  }

  const right = start.x + start.w;
  const bottom = start.y + start.h;
  let { x, y, w, h } = start;

  if (handle === 'tl' || handle === 'bl') {
    x = Math.min(Math.max(0, start.x + dx), right - MIN_BOX);
    w = right - x;
  } else {
    w = Math.min(Math.max(MIN_BOX, start.w + dx), maxW - start.x);
  }

  if (handle === 'tl' || handle === 'tr') {
    y = Math.min(Math.max(0, start.y + dy), bottom - MIN_BOX);
    h = bottom - y;
  } else {
    h = Math.min(Math.max(MIN_BOX, start.h + dy), maxH - start.y);
  }

  return { x, y, w, h };
};

export default function PhotoEditScreen() {
  const request = useMemo(() => getPhotoEditRequest(), []);
  const [uri, setUri] = useState(request?.uri ?? '');
  const [view, setView] = useState<'confirm' | 'crop'>(request?.mode ?? 'confirm');
  const [size, setSize] = useState<{ w: number; h: number } | null>(null); // 사진 원본 크기
  const [area, setArea] = useState<{ w: number; h: number } | null>(null); // 사진을 그릴 공간 크기
  const [box, setBox] = useState<Box | null>(null); // 자르기 영역 (화면에 그려진 사진 기준)
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!uri) return;
    setSize(null);
    Image.getSize(
      uri,
      (w, h) => setSize({ w, h }),
      () => setNotice('사진을 불러오지 못했습니다.')
    );
  }, [uri]);

  // 화면에 실제로 그려지는 사진 위치·크기 (비율 유지, 가운데 정렬)
  const disp = useMemo(() => {
    if (!size || !area) return null;
    const scale = Math.min(area.w / size.w, area.h / size.h);
    const w = size.w * scale;
    const h = size.h * scale;
    return { scale, w, h, left: (area.w - w) / 2, top: (area.h - h) / 2 };
  }, [size, area]);

  // 자르기 화면은 가운데 80% 영역에서 시작
  useEffect(() => {
    if (view === 'crop' && disp) {
      setBox({ x: disp.w * 0.1, y: disp.h * 0.1, w: disp.w * 0.8, h: disp.h * 0.8 });
    }
  }, [view, disp]);

  // 끄는 동안 최신 값을 읽기 위한 ref
  const boxRef = useRef<Box | null>(null);
  const dispRef = useRef(disp);
  const startRef = useRef<Box | null>(null);
  useEffect(() => {
    boxRef.current = box;
    dispRef.current = disp;
  }, [box, disp]);

  const responders = useMemo(() => {
    const make = (handle: Handle) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          startRef.current = boxRef.current;
        },
        onPanResponderMove: (_, g) => {
          const start = startRef.current;
          const d = dispRef.current;
          if (start && d) setBox(applyDrag(start, handle, g.dx, g.dy, d.w, d.h));
        },
      });
    return { move: make('move'), tl: make('tl'), tr: make('tr'), bl: make('bl'), br: make('br') };
  }, []);

  // 확인 화면에서 최종 사진을 돌려주고 이전 화면으로 (이전 화면이 이어서 분석/추가)
  const finish = (finalUri: string) => {
    router.back();
    request?.onDone(finalUri);
  };

  const retake = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setNotice('다시 촬영하려면 카메라 접근 권한이 필요합니다.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    if (!result.canceled) {
      setNotice(null);
      setUri(result.assets[0].uri);
    }
  };

  const applyCrop = async () => {
    if (!box || !disp || !size) return;

    setBusy(true);
    setNotice(null);
    try {
      // 화면 기준 영역 → 원본 사진 픽셀 기준
      const originX = Math.max(0, Math.round(box.x / disp.scale));
      const originY = Math.max(0, Math.round(box.y / disp.scale));
      const width = Math.min(size.w - originX, Math.round(box.w / disp.scale));
      const height = Math.min(size.h - originY, Math.round(box.h / disp.scale));

      const image = await ImageManipulator.manipulate(uri)
        .crop({ originX, originY, width, height })
        .renderAsync();
      const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 1 });

      if (request?.mode === 'crop') {
        finish(result.uri);
      } else {
        setUri(result.uri);
        setView('confirm');
      }
    } catch (error) {
      console.log(error);
      setNotice('사진을 자르지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  const cancelCrop = () => {
    if (request?.mode === 'crop') {
      router.back();
    } else {
      setView('confirm');
    }
  };

  if (!request) {
    return (
      <View style={[styles.container, styles.center]}>
        <Stack.Screen options={{ title: '사진 확인' }} />
        <Ionicons name="alert-circle-outline" size={52} color={WARNING} />
        <Text style={styles.emptyText}>편집할 사진이 없습니다. 이전 화면에서 다시 시도해 주세요.</Text>
        <Pressable style={[styles.btn, styles.primaryBtn, styles.fullWidth]} onPress={() => router.back()}>
          <Text style={styles.btnText}>돌아가기</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: view === 'crop' ? '사진 자르기' : '사진 확인' }} />

      <View
        style={styles.imageArea}
        onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {disp ? (
          <View
            style={{ position: 'absolute', left: disp.left, top: disp.top, width: disp.w, height: disp.h }}
          >
            <Image source={{ uri }} style={styles.image} />

            {view === 'crop' && box && (
              <>
                {/* 자르기 영역 바깥은 어둡게 */}
                <View style={[styles.mask, { left: 0, top: 0, right: 0, height: box.y }]} />
                <View style={[styles.mask, { left: 0, top: box.y + box.h, right: 0, bottom: 0 }]} />
                <View style={[styles.mask, { left: 0, top: box.y, width: box.x, height: box.h }]} />
                <View
                  style={[styles.mask, { left: box.x + box.w, top: box.y, right: 0, height: box.h }]}
                />

                {/* 영역 안쪽을 끌면 이동 */}
                <View
                  {...responders.move.panHandlers}
                  style={[styles.cropBox, { left: box.x, top: box.y, width: box.w, height: box.h }]}
                >
                  <View style={[styles.gridLine, { left: '33.3%', top: 0, bottom: 0, width: 1 }]} />
                  <View style={[styles.gridLine, { left: '66.6%', top: 0, bottom: 0, width: 1 }]} />
                  <View style={[styles.gridLine, { top: '33.3%', left: 0, right: 0, height: 1 }]} />
                  <View style={[styles.gridLine, { top: '66.6%', left: 0, right: 0, height: 1 }]} />
                </View>

                {/* 모서리 손잡이를 끌면 크기 조절 */}
                {(['tl', 'tr', 'bl', 'br'] as const).map((handle) => (
                  <View
                    key={handle}
                    {...responders[handle].panHandlers}
                    style={[
                      styles.handle,
                      {
                        left: (handle.endsWith('l') ? box.x : box.x + box.w) - HANDLE / 2,
                        top: (handle.startsWith('t') ? box.y : box.y + box.h) - HANDLE / 2,
                      },
                    ]}
                  />
                ))}
              </>
            )}
          </View>
        ) : (
          <ActivityIndicator size="large" color={theme.accent} />
        )}
      </View>

      <Text style={styles.tip}>
        {view === 'crop'
          ? '모서리를 끌어 크기를, 안쪽을 끌어 위치를 조절하세요'
          : '※ 얼굴이 잘 보이는지 확인하세요'}
      </Text>

      {notice && <Text style={styles.notice}>{notice}</Text>}

      <View style={styles.btnRow}>
        {view === 'confirm' ? (
          <>
            <Pressable style={styles.btn} onPress={retake}>
              <Ionicons name="camera-reverse-outline" size={18} color={theme.accent} />
              <Text style={styles.btnText}>다시 촬영</Text>
            </Pressable>
            <Pressable style={styles.btn} onPress={() => setView('crop')} disabled={!disp}>
              <Ionicons name="crop-outline" size={18} color={theme.accent} />
              <Text style={styles.btnText}>자르기</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.primaryBtn]} onPress={() => finish(uri)}>
              <Text style={styles.btnText}>{request.confirmLabel ?? '분석하기'}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable style={styles.btn} onPress={cancelCrop} disabled={busy}>
              <Text style={styles.btnText}>취소</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.primaryBtn, busy && styles.disabled]}
              onPress={applyCrop}
              disabled={busy || !box}
            >
              {busy ? (
                <ActivityIndicator color={theme.text} />
              ) : (
                <Text style={styles.btnText}>자르기 적용</Text>
              )}
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg,
    padding: 18,
  },

  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  imageArea: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: theme.card,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },

  image: {
    width: '100%',
    height: '100%',
  },

  mask: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },

  cropBox: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: theme.text,
  },

  gridLine: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.35)',
  },

  handle: {
    position: 'absolute',
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE / 2,
    backgroundColor: theme.accent,
    borderWidth: 3,
    borderColor: theme.text,
  },

  tip: {
    color: theme.subText,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 14,
  },

  notice: {
    color: WARNING,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },

  btnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    marginBottom: 6,
  },

  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 16,
    borderRadius: 16,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
  },

  primaryBtn: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },

  fullWidth: {
    flex: 0,
    alignSelf: 'stretch',
  },

  btnText: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
  },

  disabled: {
    opacity: 0.45,
  },

  emptyText: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 24,
  },
});
