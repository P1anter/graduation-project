import { useMemo, useRef, useState } from 'react';
import { Image, PanResponder, StyleSheet, Text, View } from 'react-native';
import theme from '../constants/theme';

type Props = {
  originalUri: string; // 서버가 보낸 얼굴 사진 (face_image)
  overlayUri: string; // 같은 얼굴 위에 의심 영역 지도를 겹친 사진 (heatmap_image)
};

// 원본 ↔ AI 의심 영역 비교: 좌우로 끌면 왼쪽은 원본, 오른쪽은 히트맵이 보임
export default function CompareSlider({ originalUri, overlayUri }: Props) {
  const [width, setWidth] = useState(0);
  const [sliderX, setSliderX] = useState(0);
  const widthRef = useRef(0);
  const startRef = useRef(0);
  const sliderRef = useRef(0);

  const moveTo = (x: number) => {
    const clamped = Math.min(Math.max(x, 0), widthRef.current);
    sliderRef.current = clamped;
    setSliderX(clamped);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        // 누른 위치로 바로 이동한 뒤 끄는 만큼 따라감
        onPanResponderGrant: (e) => {
          moveTo(e.nativeEvent.locationX);
          startRef.current = sliderRef.current;
        },
        onPanResponderMove: (_, g) => moveTo(startRef.current + g.dx),
      }),
    []
  );

  return (
    <View>
      <View style={styles.labelRow}>
        <Text style={styles.label}>◀ 원본</Text>
        <Text style={[styles.label, styles.labelAccent]}>AI 의심 영역 ▶</Text>
      </View>

      <View
        style={styles.box}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          widthRef.current = w;
          setWidth(w);
          if (sliderRef.current === 0) moveTo(w / 2); // 처음엔 가운데
        }}
        {...responder.panHandlers}
      >
        {/* 아래: 히트맵, 위(왼쪽만 보이게 잘라냄): 원본 */}
        <Image source={{ uri: overlayUri }} style={styles.image} />
        <View style={[styles.clip, { width: sliderX }]} pointerEvents="none">
          <Image source={{ uri: originalUri }} style={[styles.image, { width }]} />
        </View>

        {width > 0 && (
          <View style={[styles.line, { left: sliderX - 1 }]} pointerEvents="none">
            <View style={styles.handle}>
              <Text style={styles.handleText}>‹ ›</Text>
            </View>
          </View>
        )}
      </View>

      <Text style={styles.help}>
        좌우로 끌어 원본과 AI가 의심한 영역(빨강일수록 강함)을 비교해 보세요.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },

  label: {
    color: theme.subText,
    fontSize: 12,
    fontWeight: '700',
  },

  labelAccent: {
    color: theme.danger,
  },

  box: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: theme.card,
  },

  image: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
  },

  clip: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },

  line: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: theme.text,
    alignItems: 'center',
    justifyContent: 'center',
  },

  handle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.text,
    alignItems: 'center',
    justifyContent: 'center',
  },

  handleText: {
    color: theme.bg,
    fontSize: 16,
    fontWeight: '900',
  },

  help: {
    color: theme.subText,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
});
